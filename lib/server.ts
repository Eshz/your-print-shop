import 'server-only';
import {cookies} from 'next/headers';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, writeFile, readFile, unlink} from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {database} from './database';
import {createDrawingValidator, type DrawingCheck} from './drawing-validation';
import {imageFormats, type ImageMime} from './upload-limits';

const root = process.env.PRIVATE_STORAGE_PATH || path.join(process.cwd(), '.private');
const sessionCookie = process.env.NODE_ENV === 'production' ? '__Host-lm_session' : 'lm_session';

export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export async function session(create: true): Promise<string>;
export async function session(create?: false): Promise<string | undefined>;
export async function session(create = false) {
  const jar = await cookies();
  const existing = jar.get(sessionCookie)?.value;
  if (isId(existing)) return existing;
  if (!create) return undefined;

  const id = randomUUID();
  jar.set(sessionCookie, id, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 86_400, path: '/',
  });
  return id;
}

function databaseStorageEnabled() {
  if (process.env.DATABASE_URL) return true;
  if (process.env.VERCEL) throw new Error('Private storage not configured');
  return false;
}

function filePath(owner: string, id: string) {
  if (!isId(owner) || !isId(id)) throw new Error('Invalid identifier');
  return path.join(root, owner, id);
}

export async function saveUpload(owner: string, id: string, image: Buffer) {
  if (databaseStorageEnabled()) {
    await database().query('INSERT INTO lm_uploads (owner, id, image) VALUES ($1, $2, $3)', [owner, id, image]);
    return;
  }
  const file = filePath(owner, id);
  await mkdir(path.dirname(file), {recursive: true, mode: 0o700});
  await writeFile(file, image, {mode: 0o600});
}

export async function readUpload(owner: string, id: string) {
  if (!databaseStorageEnabled()) return readFile(filePath(owner, id));
  const {rows: [row]} = await database().query<{image: Buffer}>(`
    SELECT image FROM lm_uploads WHERE owner = $1 AND id = $2 AND expires_at > now()
  `, [owner, id]);
  if (!row) throw new Error('Drawing unavailable');
  return row.image;
}

export async function deleteDrawing(owner: string, id: string) {
  if (databaseStorageEnabled()) {
    const result = await database().query('DELETE FROM lm_uploads WHERE owner = $1 AND id = $2', [owner, id]);
    if (!result.rowCount) throw new Error('Drawing unavailable');
    return;
  }
  const file = filePath(owner, id);
  await unlink(file);
  for (const suffix of ['.check.json', '.artwork.png']) {
    try {
      await unlink(file + suffix);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}

export async function readArtwork(owner: string, id: string, jobId: string | null) {
  if (!databaseStorageEnabled()) {
    if (jobId) throw new Error('Artwork unavailable');
    await readUpload(owner, id);
    return readFile(filePath(owner, id) + '.artwork.png');
  }
  const {rows: [row]} = await database().query<{image: Buffer}>(`
    SELECT artwork.image FROM lm_artwork AS artwork
    JOIN lm_uploads AS upload ON upload.id = artwork.upload_id
    JOIN lm_generation_requests AS job ON job.id = artwork.request_id
    WHERE upload.owner = $1 AND upload.id = $2 AND upload.expires_at > now()
      AND ($3::uuid IS NULL OR artwork.request_id = $3) AND job.status = 'ready'
    ORDER BY job.created_at DESC LIMIT 1
  `, [owner, id, jobId]);
  if (!row) throw new Error('Artwork unavailable');
  return row.image;
}

export async function normalizeImage(bytes: Buffer, mime: ImageMime) {
  const image = sharp(bytes, {limitInputPixels: 25_000_000, failOn: 'warning'});
  const {format, pages, hasAlpha} = await image.metadata();
  if (format !== imageFormats[mime] || (pages ?? 1) !== 1) throw new Error('Invalid image type');
  image.rotate().resize(1800, 1800, {fit: 'inside', withoutEnlargement: true});
  return hasAlpha ? image.png().toBuffer() : image.jpeg({quality: 90}).toBuffer();
}

export function storedDrawingMime(image: Buffer) {
  // Normalized drawings are PNG if uploaded with alpha, or JPEG for photos and older uploads.
  return image[0] === 0x89 ? 'image/png' : 'image/jpeg';
}

export function streamDrawing(bytes: Buffer) {
  let offset = 0;
  // Stream full-resolution PNGs through the serverless response limit.
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const end = Math.min(offset + 64 * 1024, bytes.length);
      controller.enqueue(bytes.subarray(offset, end));
      offset = end;
      if (offset === bytes.length) controller.close();
    },
  });
}

async function drawingForValidation(image: Buffer) {
  // Keep the classifier's JPEG contract. A neutral backing reveals both white and black marks.
  return storedDrawingMime(image) === 'image/png'
    ? sharp(image).flatten({background: '#b5b5b5'}).jpeg({quality: 90}).toBuffer()
    : image;
}

function freshCheck(record?: DrawingCheck | null) {
  return record?.source === 'vision' && Date.now() - Date.parse(record.checkedAt) < 3_600_000 ? record : null;
}

export async function validateUpload(owner: string, id: string) {
  const config = {url: process.env.DRAWING_VALIDATION_URL, key: process.env.DRAWING_VALIDATION_KEY};
  const configId = createHash('sha256').update(config.url || 'unconfigured').digest('hex');
  if (databaseStorageEnabled()) {
    const {rows: [row]} = await database().query<{
      image: Buffer; check_config: string; drawing_check: DrawingCheck | null;
    }>(`
      SELECT image, check_config, drawing_check FROM lm_uploads WHERE owner = $1 AND id = $2 AND expires_at > now()
    `, [owner, id]);
    if (!row) throw new Error('Drawing unavailable');
    const cached = config.url && config.key && row.check_config === configId && freshCheck(row.drawing_check);
    if (cached) return cached;
    const check = await createDrawingValidator(config).check(await drawingForValidation(row.image));
    if (check.source === 'vision') {
      await database().query('UPDATE lm_uploads SET check_config = $3, drawing_check = $4 WHERE owner = $1 AND id = $2',
        [owner, id, configId, check]);
    }
    return check;
  }

  const image = await readUpload(owner, id);
  const recordPath = filePath(owner, id) + '.check.json';
  if (config.url && config.key) {
    try {
      const record = JSON.parse(await readFile(recordPath, 'utf8'));
      const cached = record.configId === configId && freshCheck(record.check);
      if (cached) return cached;
    } catch { /* Re-check expired or missing decisions. */ }
  }
  const check = await createDrawingValidator(config).check(await drawingForValidation(image));
  if (check.source === 'vision') await writeFile(recordPath, JSON.stringify({configId, check}), {mode: 0o600});
  return check;
}
