import 'server-only';
import {createHash, randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {database, transaction} from './database';
import {generationBudget, generationReservation} from './generation-cost';

export async function invitationIdentity(code: unknown) {
  if (typeof code !== 'string' || !/^[a-f0-9]{64}$/.test(code.trim())) return null;
  const hash = createHash('sha256').update(code.trim()).digest('hex');
  const {rows} = await database().query<{user_id: string}>(`
    SELECT user_id FROM lm_generation_access
    WHERE code_hash = $1 AND revoked_at IS NULL AND expires_at > now()
  `, [hash]);
  return rows[0]?.user_id ?? null;
}

type Admission =
  | {status: 'started' | 'ready'; id: string; createdAt: Date}
  | {status: 'busy' | 'duplicate' | 'unavailable' | 'budget' | 'forbidden'}
  | {status: 'user_limit' | 'day_limit' | 'month_limit' | 'rate_limited'; retryAfter: number};

function lockControl(client: PoolClient) {
  // All reservations and settlements share this row lock across function instances.
  return client.query<{enabled: boolean; cooldown: number}>(`
    SELECT enabled, greatest(0, ceil(extract(epoch FROM (cooldown_until - clock_timestamp()))))::int AS cooldown
    FROM lm_generation_control WHERE id = 1 FOR UPDATE
  `);
}

export async function reserveGeneration({userId, owner, uploadId, templateId, productId}: {
  userId: string; owner: string; uploadId: string; templateId: string; productId: string;
}): Promise<Admission> {
  return transaction(async client => {
    const {rows: [control]} = await lockControl(client);
    if (!control?.enabled) return {status: 'unavailable'};
    const access = await client.query(`
      SELECT 1 FROM lm_generation_access
      WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()
    `, [userId]);
    if (!access.rowCount) return {status: 'forbidden'};
    const uploads = await client.query(`
      SELECT 1 FROM lm_uploads WHERE owner = $1 AND id = $2 AND expires_at > clock_timestamp() FOR KEY SHARE
    `, [owner, uploadId]);
    if (!uploads.rowCount) return {status: 'unavailable'};

    const {rows: [existing]} = await client.query<{
      id: string; status: 'pending' | 'ready' | 'failed'; user_id: string; active: boolean; created_at: Date;
    }>(`
      SELECT id, status, user_id, created_at, lease_until > clock_timestamp() AS active
      FROM lm_generation_requests
      WHERE upload_id = $1 AND product_id = $2 AND status <> 'rate_limited'
    `, [uploadId, productId]);
    if (existing) {
      if (existing.user_id === userId && existing.status === 'ready') {
        return {status: 'ready', id: existing.id, createdAt: existing.created_at};
      }
      return {status: existing.active && existing.status === 'pending' ? 'busy' : 'duplicate'};
    }

    // Day and month boundaries are UTC regardless of the database connection's time zone.
    const {rows: [limits]} = await client.query<{
      busy: boolean; user_day: number; all_day: number; all_month: number;
      minute: number; spend: number; day_wait: number; month_wait: number; minute_wait: number;
    }>(`
      WITH bounds AS (
        SELECT clock_timestamp() AS anchor_time,
               date_trunc('day', clock_timestamp(), 'UTC') AS today,
               date_trunc('month', clock_timestamp(), 'UTC') AS this_month
      )
      SELECT
        count(*) FILTER (WHERE user_id = $1 AND status IN ('pending', 'failed') AND lease_until > anchor_time) > 0 AS busy,
        count(*) FILTER (WHERE user_id = $1 AND status <> 'rate_limited' AND created_at >= today)::int AS user_day,
        count(*) FILTER (WHERE status <> 'rate_limited' AND created_at >= today)::int AS all_day,
        count(*) FILTER (WHERE status <> 'rate_limited' AND created_at >= this_month)::int AS all_month,
        count(*) FILTER (WHERE created_at > anchor_time - interval '60 seconds')::int AS minute,
        coalesce(sum(micros), 0)::int AS spend,
        ceil(extract(epoch FROM (today + interval '24 hours' - anchor_time)))::int AS day_wait,
        ceil(extract(epoch FROM (((this_month AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC') - anchor_time))::int AS month_wait,
        coalesce(ceil(extract(epoch FROM (min(created_at) FILTER (
          WHERE created_at > anchor_time - interval '60 seconds') + interval '60 seconds' - anchor_time))), 0)::int AS minute_wait
      FROM bounds LEFT JOIN lm_generation_requests ON true
      GROUP BY anchor_time, today, this_month
    `, [userId]);

    if (limits.busy) return {status: 'busy'};
    if (limits.user_day >= 5) return {status: 'user_limit', retryAfter: limits.day_wait};
    if (limits.all_day >= 15) return {status: 'day_limit', retryAfter: limits.day_wait};
    if (limits.all_month >= 50) return {status: 'month_limit', retryAfter: limits.month_wait};
    if (limits.spend + generationReservation > generationBudget) return {status: 'budget'};
    if (control.cooldown > 0 || limits.minute >= 3) {
      return {status: 'rate_limited', retryAfter: Math.max(control.cooldown, limits.minute_wait, 1)};
    }

    const id = randomUUID();
    const {rows: [job]} = await client.query<{created_at: Date}>(`
      INSERT INTO lm_generation_requests
        (id, user_id, upload_id, template_id, product_id, status, micros, created_at, lease_until)
      VALUES ($1, $2, $3, $4, $5, 'pending', $6, clock_timestamp(), clock_timestamp() + interval '6 minutes')
      RETURNING created_at
    `, [id, userId, uploadId, templateId, productId, generationReservation]);
    return {status: 'started', id, createdAt: job.created_at};
  });
}

type Outcome = {image: Buffer; micros: number} | {retryAfter: number} | {failed: true};

export async function settleGeneration(id: string, owner: string, uploadId: string, outcome: Outcome) {
  return transaction(async client => {
    await lockControl(client);
    if ('retryAfter' in outcome) {
      await client.query(`
        UPDATE lm_generation_requests SET status = 'rate_limited', micros = 0 WHERE id = $1 AND status = 'pending'
      `, [id]);
      await client.query(`
        UPDATE lm_generation_control
        SET cooldown_until = greatest(cooldown_until, clock_timestamp() + $1 * interval '1 second') WHERE id = 1
      `, [outcome.retryAfter]);
      return false;
    }
    if ('failed' in outcome) {
      // The provider might have accepted this request. Keep its charge and block a duplicate.
      await client.query("UPDATE lm_generation_requests SET status = 'failed' WHERE id = $1 AND status = 'pending'", [id]);
      return false;
    }

    const stored = await client.query(`
      INSERT INTO lm_artwork (request_id, upload_id, image)
      SELECT $1, id, $4 FROM lm_uploads
      WHERE owner = $2 AND id = $3 AND expires_at > clock_timestamp()
      FOR KEY SHARE
    `, [id, owner, uploadId, outcome.image]);
    await client.query(`
      UPDATE lm_generation_requests SET status = $2, micros = $3, lease_until = clock_timestamp()
      WHERE id = $1 AND status = 'pending'
    `, [id, stored.rowCount ? 'ready' : 'failed', outcome.micros]);
    if (outcome.micros > generationReservation) {
      await client.query("UPDATE lm_generation_control SET enabled = false WHERE id = 1");
    }
    return Boolean(stored.rowCount);
  });
}
