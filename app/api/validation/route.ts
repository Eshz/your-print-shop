import {isId, session, validateUpload} from '@/lib/server';
import {readRequestBody} from '@/lib/request-body';

const headers = {'Cache-Control': 'private, no-store'};

export async function POST(req: Request) {
  try {
    const {uploadId} = JSON.parse((await readRequestBody(req, 1024)).toString());
    const owner = await session();
    if (owner && isId(uploadId)) {
      return Response.json({check: await validateUpload(owner, uploadId)}, {headers});
    }
  } catch { /* Do not disclose storage or validator details. */ }
  return Response.json({error: 'Your drawing is unavailable. Please upload it again.'}, {status: 400, headers});
}
