import 'server-only';
import {artworkInstructions} from './artwork-instructions';
import OpenAI, {toFile} from 'openai';
import sharp from 'sharp';
import {artworkCost} from './generation-cost';
import type {generationConfig} from './generation-config';

type Config = NonNullable<ReturnType<typeof generationConfig>>;

export async function generateArtwork(config: Config, drawing: Buffer, productId: string) {
  const {format} = await sharp(drawing).metadata();
  const {size, prompt} = artworkInstructions(productId);
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: 'https://api.openai.com/v1',
    logLevel: 'off',
    fetchOptions: {redirect: 'error'},
    maxRetries: 0,
    timeout: 220_000,
  });
  const result = await client.images.edit({
    image: format === 'png'
      ? await toFile(drawing, 'drawing.png', {type: 'image/png'})
      : await toFile(drawing, 'drawing.jpg', {type: 'image/jpeg'}),
    model: config.model,
    quality: 'medium',
    complexity: 'medium',
    size,
    n: 1,
    background: 'transparent',
    output_format: 'png',
    prompt,
  }, {signal: AbortSignal.timeout(220_000)});

  const encoded = result.data?.[0]?.b64_json;
  if (result.data?.length !== 1 || typeof encoded !== 'string' || encoded.length > 26_000_000) {
    throw new Error('Invalid image output');
  }
  const image = sharp(Buffer.from(encoded, 'base64'), {limitInputPixels: 8_000_000, failOn: 'warning'});
  const output = await image.metadata();
  if (`${output.width}x${output.height}` !== size || output.format !== 'png' || !output.hasAlpha) {
    throw new Error('Unexpected image format');
  }
  const {channels, isOpaque} = await image.stats();
  if (isOpaque || channels.at(-1)!.max <= 12) throw new Error('Expected visible artwork on transparency');
  return {image: await image.png().toBuffer(), micros: artworkCost(result.usage)};
}

export function logArtworkFailure(error: unknown, jobId: string) {
  // SDK error messages can include request details. Keep logs free of private input.
  console.error('Artwork generation failed', error instanceof OpenAI.APIError
    ? {jobId, kind: error.name, status: error.status, requestId: error.requestID}
    : {jobId, kind: 'invalid_artwork_or_processing_failure'});
}

export function providerRetryAfter(error: unknown) {
  if (!(error instanceof OpenAI.RateLimitError)) return null;
  const header = error.headers?.get('retry-after');
  const seconds = header && (Number.isFinite(Number(header))
    ? Number(header)
    : Math.ceil((Date.parse(header) - Date.now()) / 1000));
  return Math.min(86_400, Math.max(error.code === 'insufficient_quota' ? 300 : 60, Math.ceil(Number(seconds)) || 0));
}
