import {maxUploadedImageBytes} from './upload-limits';

export async function prepareUpload(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    if (file.size <= maxUploadedImageBytes) return file;

    // Vercel's default request limit includes multipart overhead. Keep the 10 MB picker
    // limit and send the same maximum image dimensions used by server normalization.
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare image');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.9));
    if (!blob || blob.type !== type || blob.size > maxUploadedImageBytes) throw new Error('Could not prepare image');
    return new File([blob], type === 'image/webp' ? 'drawing.webp' : 'drawing.jpg', {type});
  } finally {
    bitmap.close();
  }
}
