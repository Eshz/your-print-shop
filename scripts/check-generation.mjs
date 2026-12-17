import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile, readdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {Pool} from 'pg';
import sharp from 'sharp';

const dbUrl = process.env.TEST_DATABASE_URL;
if (!dbUrl) throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database.');

const schema = `lm_test_${randomBytes(8).toString('hex')}`;
const admin = new Pool({connectionString: dbUrl});
const appUrl = new URL(dbUrl);
appUrl.searchParams.set('options', `-c search_path=${schema}`);
const db = new Pool({connectionString: appUrl.href});
const servers = [];
let calls = 0;
let behavior = 'success';
let drawingKind = 'drawing';
let providerError;
const apiKey = 'local-test-api-sentinel';
const png = await sharp({create: {width: 240, height: 240, channels: 3, background: '#dfe8d6'}}).png().toBuffer();
const transparentDrawing = await sharp({create: {width: 60, height: 100, channels: 4, background: '#ffffff'}})
  .extend({top: 10, bottom: 10, left: 10, right: 10, background: '#00000000'}).png().toBuffer();
const results = new Map();
const provider = createServer(async (req, res) => {
  try {
    if (req.url === '/validate') {
      assert.equal(req.headers.authorization, 'Bearer local-test-validator');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const {image} = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(image.mimeType, 'image/jpeg');
      assert.equal((await sharp(Buffer.from(image.base64, 'base64')).metadata()).format, 'jpeg');
      res.end(JSON.stringify({kind: drawingKind, confidence: 0.99}));
      return;
    }
    assert.equal(req.url, '/v1/images/edits');
    assert.equal(req.headers.authorization, `Bearer ${apiKey}`);
    calls++;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = new Response(Buffer.concat(chunks), {headers: {'Content-Type': req.headers['content-type']}});
    const form = await body.formData();
    assert.equal(form.get('model'), 'gpt-image-2.6-sunburst');
    assert.equal(form.get('quality'), 'medium');
    assert.equal(form.get('complexity'), 'medium');
    assert.equal(form.get('background'), 'transparent');
    assert.equal(form.get('output_format'), 'png');
    assert.equal(form.get('n'), '1');
    const prompt = form.get('prompt');
    assert.match(prompt, /Remove stray dots/);
    assert.match(prompt, /true PNG transparency/);
    if (behavior === 'stickers') {
      assert.match(prompt, /Separate touching subjects/);
      assert.match(prompt, /white contour around each individual silhouette/);
      assert.equal(form.get('size'), '1760x2480');
    } else if (behavior === 'engraved') {
      assert.match(prompt, /Silver-tone engraved pendant necklace/);
      assert.match(prompt, /one dark ink/);
    } else {
      assert.match(prompt, /Ceramic coffee mug, front print/);
      assert.match(prompt, /Keep interacting characters together/);
      assert.equal(form.get('size'), '2048x2048');
    }
    const reference = form.get('image') ?? form.get('image[]');
    const input = sharp(Buffer.from(await reference.arrayBuffer()));
    const {format, hasAlpha} = await input.metadata();
    if (behavior === 'transparent_input') {
      assert.equal(format, 'png');
      assert.equal(hasAlpha, true);
      assert.equal(reference.type, 'image/png');
      const {channels} = await input.stats();
      assert.equal(channels[3].min, 0);
      assert.equal(channels[3].max, 255);
    } else {
      assert.equal(format, 'jpeg');
    }
    if (behavior === 'rate_limited') {
      res.writeHead(429, {'Content-Type': 'application/json', 'Retry-After': '75'});
      res.end(JSON.stringify({error: {code: 'rate_limit_exceeded', message: 'provider-private-error'}}));
      return;
    }
    if (behavior === 'fail') {
      res.writeHead(500, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({error: {message: 'provider-private-error'}}));
      return;
    }
    const size = form.get('size');
    const [width, height] = size.split('x').map(Number);
    if (behavior === 'opaque_result') {
      results.set('opaque', (await sharp({
        create: {width, height, channels: 4, background: '#ffffff'},
      }).png().toBuffer()).toString('base64'));
    } else if (!results.has(size)) {
      const image = await sharp(randomBytes(width * height * 4), {raw: {width, height, channels: 4}})
        .png({compressionLevel: 1}).toBuffer();
      results.set(size, image.toString('base64'));
    }
    await wait(900);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      data: [{b64_json: results.get(behavior === 'opaque_result' ? 'opaque' : size)}],
      usage: {
        input_tokens: 1_100, input_tokens_details: {text_tokens: 100, image_tokens: 1_000},
        output_tokens: 2_000, total_tokens: 3_100,
      },
    }));
  } catch (error) {
    providerError = error;
    res.writeHead(500);
    res.end();
  }
});

async function app(port) {
  const output = [];
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port], {
    env: {
      ...process.env,
      DATABASE_URL: appUrl.href,
      ARTWORK_PROVIDER: 'openai',
      OPENAI_API_KEY: apiKey,
      OPENAI_IMAGE_MODEL: 'gpt-image-2.6-sunburst',
      DRAWING_VALIDATION_URL: 'https://validator.test/validate',
      DRAWING_VALIDATION_KEY: 'local-test-validator',
      LM_TEST_PROVIDER_URL: `http://127.0.0.1:${provider.address().port}`,
      NODE_OPTIONS: `--import=${pathToFileURL(resolve('scripts/fixtures/mock-providers.mjs')).href}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  servers.push(child);
  for (const pipe of [child.stdout, child.stderr]) pipe.on('data', chunk => output.push(String(chunk)));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    try {
      if ((await fetch(base + '/api/orders', {method: 'POST'})).status === 503) return base;
    } catch { /* Wait until the port is ready. */ }
    await wait(100);
  }
  throw new Error(`Local server did not start: ${output.join('')}`);
}

async function invite(expires = '1 day') {
  const identity = {id: randomUUID(), code: randomBytes(32).toString('hex')};
  await db.query(`
    INSERT INTO lm_generation_access (user_id, code_hash, expires_at) VALUES ($1, $2, now() + $3::interval)
  `, [identity.id, createHash('sha256').update(identity.code).digest('hex'), expires]);
  return identity;
}

function uploadForm(bytes = png, mime = 'image/png') {
  const form = new FormData();
  form.set('consent', 'true');
  form.set('image', new Blob([bytes], {type: mime}), 'synthetic.png');
  return form;
}

async function upload(base, cookie, bytes = png) {
  const response = await fetch(base + '/api/uploads', {method: 'POST', body: uploadForm(bytes), headers: cookie ? {cookie} : {}});
  assert.equal(response.status, 200);
  const session = response.headers.get('set-cookie');
  if (!cookie) {
    for (const attribute of ['__Host-lm_session=', 'HttpOnly', 'Secure', 'SameSite=strict', 'Path=/']) {
      assert.ok(session.includes(attribute), attribute);
    }
  }
  return {...await response.json(), cookie: cookie || session.split(';')[0]};
}

const job = (base, drawing, identity, fields = {}) => fetch(base + '/api/jobs', {
  method: 'POST',
  headers: {cookie: drawing.cookie, 'Content-Type': 'application/json'},
  body: JSON.stringify({
    uploadId: drawing.id, templateId: 'ceramic-mug', providerConsent: true,
    generate: true, invitationCode: identity?.code, ...fields,
  }),
});

async function seed(identity, count, age, micros = 10) {
  await db.query(`
    INSERT INTO lm_generation_requests
      (id, user_id, upload_id, template_id, product_id, status, micros, created_at, lease_until)
    SELECT gen_random_uuid(), $1, gen_random_uuid(), 'test', 'test', 'ready', $4, $3, now()
    FROM generate_series(1, $2::int)
  `, [identity.id, count, age, micros]);
}

const clearLedger = () => db.query("TRUNCATE lm_artwork, lm_generation_requests; UPDATE lm_generation_control SET cooldown_until = '1970-01-01 UTC'");
const defaultPort = Number(process.env.TEST_GENERATION_PORT || 3215);

try {
  await admin.query(`CREATE SCHEMA ${schema}`);
  await db.query(await readFile('db/001-artwork.sql', 'utf8'));
  provider.listen(0, '127.0.0.1');
  await once(provider, 'listening');
  const [base, second] = await Promise.all([app(defaultPort), app(defaultPort + 1)]);
  const user = await invite();
  const other = await invite();
  const third = await invite();
  const expired = await invite('-1 day');
  const revoked = await invite();
  await db.query('UPDATE lm_generation_access SET revoked_at = now() WHERE user_id = $1', [revoked.id]);
  const drawing = await upload(base);
  const secondDrawing = await upload(second); // Independent cookie for the same invitation holder.

  assert.equal((await fetch(base + '/api/uploads', {method: 'POST', body: uploadForm(png, 'image/jpeg')})).status, 400);
  assert.equal((await fetch(base + '/api/uploads', {method: 'POST', body: uploadForm(Buffer.alloc(4_210_000))})).status, 413);
  assert.equal((await job(base, drawing, null)).status, 403);
  assert.equal((await job(base, drawing, expired)).status, 403);
  assert.equal((await job(base, drawing, revoked)).status, 403);
  assert.equal((await job(base, drawing, {code: 'a'.repeat(64)})).status, 403);
  assert.equal((await job(base, drawing, user, {providerConsent: false})).status, 403);
  assert.equal((await job(base, {...drawing, cookie: secondDrawing.cookie}, user)).status, 400);
  assert.equal((await job(base, drawing, user)).status, 503, 'DB kill switch starts disabled');
  assert.equal((await job(base, drawing, null, {generate: false})).status, 200);
  await db.query('UPDATE lm_generation_control SET enabled = true');
  drawingKind = 'not_drawing';
  const wrong = await upload(base);
  assert.equal((await job(base, wrong, user, {unverifiedDemo: true})).status, 422);
  drawingKind = 'drawing';
  assert.equal(calls, 0);

  const first = job(base, drawing, user);
  for (let index = 0; calls === 0 && index < 100; index++) await wait(20);
  assert.equal(calls, 1);
  const [duplicate, busy] = await Promise.all([job(second, drawing, user), job(second, secondDrawing, user)]);
  const ready = await first;
  if (providerError) throw providerError;
  assert.equal(ready.status, 200);
  assert.equal(duplicate.status, 409);
  assert.equal(busy.status, 409);
  const result = await ready.json();
  assert.equal(result.job.status, 'ready');
  assert.equal(result.mockup.demo, false);
  assert.equal((await (await job(second, drawing, user)).json()).job.id, result.job.id);
  assert.equal(calls, 1);
  const bytes = await fetch(second + result.mockup.imageUrl, {headers: {cookie: drawing.cookie}});
  assert.equal(bytes.headers.get('cache-control'), 'private, no-store');
  assert.equal(bytes.headers.get('content-type'), 'image/png');
  assert.ok((await bytes.arrayBuffer()).byteLength > 4_500_000, 'large transparent PNG streams through the route');
  assert.equal((await fetch(second + result.mockup.imageUrl, {headers: {cookie: secondDrawing.cookie}})).status, 404);
  assert.equal((await fetch(base + drawing.url, {method: 'DELETE', headers: {cookie: drawing.cookie}})).status, 204);
  assert.equal((await fetch(second + result.mockup.imageUrl, {headers: {cookie: drawing.cookie}})).status, 404);
  assert.equal((await db.query('SELECT micros FROM lm_generation_requests')).rows[0].micros, 68_500);

  behavior = 'rate_limited';
  const rate = await job(base, secondDrawing, user);
  assert.equal(rate.status, 429);
  assert.equal(rate.headers.get('retry-after'), '75');
  assert.doesNotMatch(await rate.text(), /provider-private-error/);
  assert.equal((await job(second, secondDrawing, other)).status, 429);
  assert.equal(calls, 2);
  assert.equal((await db.query("SELECT micros FROM lm_generation_requests WHERE status = 'rate_limited'")).rows[0].micros, 0);

  await clearLedger();
  behavior = 'fail';
  const fail = await job(base, secondDrawing, user);
  assert.equal(fail.status, 502);
  assert.doesNotMatch(await fail.text(), /provider-private-error/);
  assert.equal((await job(second, secondDrawing, user)).status, 409);
  assert.equal(calls, 3);
  assert.equal((await db.query('SELECT micros FROM lm_generation_requests')).rows[0].micros, 400_000);

  await clearLedger();
  behavior = 'success';
  const pending = job(base, secondDrawing, user);
  for (let index = 0; calls < 4 && index < 100; index++) await wait(20);
  assert.equal((await fetch(second + secondDrawing.url, {method: 'DELETE', headers: {cookie: secondDrawing.cookie}})).status, 204);
  assert.equal((await pending).status, 400);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM lm_artwork')).rows[0].count, 0);

  const newDrawing = await upload(base);
  const now = new Date().toISOString();
  await clearLedger();
  await seed(user, 5, now);
  const personal = await job(base, newDrawing, user);
  assert.equal(personal.status, 429);
  assert.match((await personal.json()).error, /daily limit of 5/);
  await seed(other, 10, now);
  assert.match((await (await job(base, newDrawing, third)).json()).error, /Today’s/);

  await clearLedger();
  await seed(other, 50, new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString());
  // The month boundary is also today's boundary on the first day.
  const monthly = await job(base, newDrawing, user);
  assert.equal(monthly.status, 429);
  if (new Date().getUTCDate() !== 1) assert.match((await monthly.json()).error, /This month’s/);

  await clearLedger();
  const previousMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString();
  await seed(other, 1, previousMonth, 7_200_000);
  const heldDrawing = await upload(second);
  const pendingBudget = job(base, newDrawing, user);
  for (let index = 0; calls < 5 && index < 100; index++) await wait(20);
  const blockedDrawing = await upload(second);
  const pendingBudget2 = job(second, heldDrawing, other);
  for (let index = 0; calls < 6 && index < 100; index++) await wait(20);
  assert.equal((await job(second, blockedDrawing, third)).status, 503);
  assert.equal((await pendingBudget).status, 200);
  assert.equal((await pendingBudget2).status, 200);
  assert.equal(calls, 6);

  await clearLedger();
  await seed(other, 3, now);
  const rolling = await job(base, newDrawing, user);
  assert.equal(rolling.status, 429);
  assert.ok(Number(rolling.headers.get('retry-after')) > 0);
  assert.equal(calls, 6);
  assert.equal(providerError, undefined);

  await clearLedger();
  behavior = 'transparent_input';
  const digital = await upload(base, undefined, transparentDrawing);
  const privateOriginal = await fetch(base + digital.url, {headers: {cookie: digital.cookie}});
  assert.equal(privateOriginal.headers.get('content-type'), 'image/png');
  assert.equal((await sharp(Buffer.from(await privateOriginal.arrayBuffer())).metadata()).hasAlpha, true);
  assert.equal((await job(base, digital, user)).status, 200);
  assert.equal(calls, 7);

  behavior = 'opaque_result';
  assert.equal((await job(base, newDrawing, user)).status, 502);
  assert.equal(calls, 8);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM lm_artwork')).rows[0].count, 1);
  assert.equal(providerError, undefined);

  await clearLedger();
  behavior = 'stickers';
  const stickerRequest = {templateId: 'sticker-universe', productId: 'stickers'};
  const stickers = await job(base, newDrawing, user, stickerRequest);
  assert.equal(stickers.status, 200);
  const sheet = await stickers.json();
  assert.equal((await (await job(second, newDrawing, user, stickerRequest)).json()).job.id, sheet.job.id);
  behavior = 'engraved';
  const pendant = await job(base, newDrawing, user, {productId: 'pendant'});
  assert.equal(pendant.status, 200);
  assert.notEqual((await pendant.json()).mockup.imageUrl, sheet.mockup.imageUrl);
  assert.equal(calls, 10);
  assert.equal(providerError, undefined);

  const clientChunks = await readdir('.next/static', {recursive: true});
  for (const file of clientChunks.filter(filename => filename.endsWith('.js'))) {
    assert.doesNotMatch(await readFile(resolve('.next/static', file), 'utf8'),
      /local-test-api-sentinel|gpt-image-2\.6-sunburst|Edit the supplied drawing into flat print artwork|Separate touching subjects|Preserve the exact characters, linework/);
  }
  console.log('PASS: SDK edit contract, private streaming and deletion, invite and drawing gates, cross-instance deduplication, cooldown, quotas, pending and settled costs, kill switch, and client bundle isolation');
} finally {
  for (const server of servers) {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
  }
  provider.close();
  await db.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
}
