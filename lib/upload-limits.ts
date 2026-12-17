export const maxSelectedImageBytes = 10_000_000;
export const maxUploadedImageBytes = 4_000_000;
export const maxUploadBodyBytes = 4_200_000;
export const imageFormats = {'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp'} as const;
export type ImageMime = keyof typeof imageFormats;

export function isImageMime(value: string): value is ImageMime {
  return Object.hasOwn(imageFormats, value);
}
