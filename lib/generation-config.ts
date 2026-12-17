import 'server-only';

const supportedModel = 'gpt-image-2.6-sunburst';

export function generationConfig() {
  const {ARTWORK_PROVIDER, OPENAI_API_KEY, OPENAI_IMAGE_MODEL, DATABASE_URL, DRAWING_VALIDATION_URL, DRAWING_VALIDATION_KEY} = process.env;
  if (ARTWORK_PROVIDER !== 'openai' || OPENAI_IMAGE_MODEL !== supportedModel ||
      !OPENAI_API_KEY || !DATABASE_URL || !DRAWING_VALIDATION_URL || !DRAWING_VALIDATION_KEY) return null;
  return {apiKey: OPENAI_API_KEY, model: supportedModel};
}
