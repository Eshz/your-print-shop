import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {Pool} from 'pg';

const [existingUser] = process.argv.slice(2);
if (!process.env.DATABASE_URL || (existingUser && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(existingUser))) {
  console.error('Set DATABASE_URL and optionally pass the existing user UUID for rotation.');
  process.exit(1);
}

const code = randomBytes(32).toString('hex');
const hash = createHash('sha256').update(code).digest('hex');
const user = existingUser ?? randomUUID();
const pool = new Pool({connectionString: process.env.DATABASE_URL});
const directory = '.private';
const filename = `${directory}/invitation-${user}-${randomUUID()}.txt`;

try {
  await mkdir(directory, {recursive: true, mode: 0o700});
  await writeFile(filename, code + '\n', {mode: 0o600, flag: 'wx'});
  const result = existingUser
    ? await pool.query(`
        UPDATE lm_generation_access SET code_hash = $2, expires_at = now() + interval '30 days', revoked_at = NULL
        WHERE user_id = $1
      `, [user, hash])
    : await pool.query(`
        INSERT INTO lm_generation_access (user_id, code_hash, expires_at) VALUES ($1, $2, now() + interval '30 days')
      `, [user, hash]);
  if (!result.rowCount) throw new Error('Identity missing');
  console.log(`Invitation for ${user} saved in ${filename}. It expires in 30 days.`);
} catch {
  console.error(`Invitation issuance failed. If created, securely remove ${filename}.`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
