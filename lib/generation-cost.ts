// In USD millionths. Charge uncached input rates and reserve with headroom before calling OpenAI.
export const generationBudget = 8_000_000;
export const generationReservation = 400_000;

type Usage = {
  input_tokens: number;
  input_tokens_details?: {text_tokens: number; image_tokens: number};
  output_tokens: number;
  total_tokens: number;
};

export function artworkCost(usage?: Usage) {
  const text = usage?.input_tokens_details?.text_tokens;
  const image = usage?.input_tokens_details?.image_tokens;
  const output = usage?.output_tokens;
  if (text === undefined || image === undefined || output === undefined ||
      ![text, image, output].every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000) ||
      text + image <= 0 || image === 0 || output === 0 ||
      text + image !== usage?.input_tokens || text + image + output !== usage.total_tokens) {
    return generationReservation;
  }
  return text * 5 + image * 8 + output * 30;
}
