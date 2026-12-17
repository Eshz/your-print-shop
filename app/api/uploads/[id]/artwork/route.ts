import {isId, readArtwork, session, streamDrawing} from '@/lib/server';

const headers = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};

export async function GET(req: Request, {params}: {params: Promise<{id: string}>}) {
  try {
    const {id} = await params;
    const jobId = new URL(req.url).searchParams.get('job');
    const owner = await session();
    if (owner && isId(id) && (jobId === null || isId(jobId))) {
      const bytes = await readArtwork(owner, id, jobId);
      return new Response(streamDrawing(bytes), {headers: {...headers, 'Content-Type': 'image/png'}});
    }
  } catch { /* Return the same response for missing and inaccessible artwork. */ }
  return new Response('Not found', {status: 404, headers});
}
