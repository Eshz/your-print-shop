import 'server-only';

export class PayloadTooLarge extends Error {}

export async function readRequestBody(req: Request, maxBytes: number) {
  if (Number(req.headers.get('content-length')) > maxBytes) throw new PayloadTooLarge();
  if (!req.body) throw new Error('Missing request body');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new PayloadTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}
