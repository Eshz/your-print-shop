import {randomUUID} from 'node:crypto';
import {normalizeImage, saveUpload, session} from '@/lib/server';
import {isImageMime, maxUploadBodyBytes, maxUploadedImageBytes} from '@/lib/upload-limits';
import {PayloadTooLarge, readRequestBody} from '@/lib/request-body';

const headers = {'Cache-Control': 'private, no-store'};

export async function POST(req: Request) {
  const contentType = req.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data;/i.test(contentType)) {
    return Response.json({error: 'Choose a JPG, PNG or WebP image.'}, {status: 415, headers});
  }

  let image: Buffer;
  try {
    const body = await readRequestBody(req, maxUploadBodyBytes);
    const form = await new Response(new Uint8Array(body), {headers: {'Content-Type': contentType}}).formData();
    const file = form.get('image');
    if (form.get('consent') !== 'true') return Response.json({error: 'Permission is required.'}, {status: 400, headers});
    if (!(file instanceof File) || !isImageMime(file.type) || !file.size || form.getAll('image').length !== 1) {
      return Response.json({error: 'Choose a JPG, PNG or WebP image.'}, {status: 400, headers});
    }
    if (file.size > maxUploadedImageBytes) throw new PayloadTooLarge();
    image = await normalizeImage(Buffer.from(await file.arrayBuffer()), file.type);
  } catch (error) {
    if (error instanceof PayloadTooLarge) {
      return Response.json({error: 'Please choose a smaller image.'}, {status: 413, headers});
    }
    return Response.json({error: 'We could not read that image. Try a different photo.'}, {status: 400, headers});
  }

  try {
    const id = randomUUID();
    await saveUpload(await session(true), id, image);
    return Response.json({id, url: `/api/uploads/${id}`}, {headers});
  } catch {
    return Response.json({error: 'Private uploads are temporarily unavailable.'}, {status: 503, headers});
  }
}
