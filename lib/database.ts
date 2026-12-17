import 'server-only';
import {Pool, type PoolClient} from 'pg';

let pool: Pool | undefined;

export function database() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('Private database unavailable');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 4,
      connectionTimeoutMillis: 5_000,
      query_timeout: 8_000,
    });
    // Idle connections can be dropped by the pooler. There is no request to fail.
    pool.on('error', () => {});
  }
  return pool;
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await database().connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
