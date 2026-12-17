import {deleteDrawing, isId, readUpload, session, storedDrawingMime, streamDrawing} from '@/lib/server';

const headers = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};

export async function GET(_: Request, {params}: {params: Promise<{id: string}>}) {
  try {
    const {id} = await params;
    const owner = await session();
    if (owner && isId(id)) {
      const image = await readUpload(owner, id);
      return new Response(streamDrawing(image), {
        headers: {...headers, 'Content-Type': storedDrawingMime(image)},
      });
    }
  } catch { /* Return the same response for missing and inaccessible drawings. */ }
  return new Response('Not found', {status: 404, headers});
}

export async function DELETE(_: Request, {params}: {params: Promise<{id: string}>}) {
  try {
    const {id} = await params;
    const owner = await session();
    if (owner && isId(id)) {
      await deleteDrawing(owner, id);
      return new Response(null, {status: 204, headers});
    }
  } catch { /* Return the same response for missing and inaccessible drawings. */ }
  return new Response('Not found', {status: 404, headers});
}
