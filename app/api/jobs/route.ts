import {randomUUID} from 'node:crypto';
import {collection} from '@/lib/collection';
import {canPreview} from '@/lib/drawing-validation';
import {generateArtwork, logArtworkFailure, providerRetryAfter} from '@/lib/generated-artwork';
import {generationConfig} from '@/lib/generation-config';
import {invitationIdentity, reserveGeneration, settleGeneration} from '@/lib/generation-ledger';
import {readRequestBody} from '@/lib/request-body';
import {isId, readUpload, session, validateUpload} from '@/lib/server';
import {findArtworkTemplate} from '@/lib/server-templates';

export const maxDuration = 300;

const headers = {'Cache-Control': 'private, no-store'};
const invalidInvite = 'Enter a valid invitation code for AI artwork.';
const unavailable = 'AI artwork is unavailable right now. You can still make a demo preview.';
const failed = 'AI artwork could not be prepared. You can still make a demo preview.';
const rateLimited = 'AI artwork is busy. Please try again later.';

function errorResponse(error: string, status: number, retryAfter?: number) {
  return Response.json({error}, {
    status,
    headers: retryAfter ? {...headers, 'Retry-After': String(retryAfter)} : headers,
  });
}

export async function POST(req: Request) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') ?? '')) {
    return errorResponse('A JSON request is required.', 415);
  }

  let body;
  try {
    body = JSON.parse((await readRequestBody(req, 2048)).toString());
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request');
  } catch {
    return errorResponse('Invalid preview request.', 400);
  }

  const {uploadId, templateId, productId, unverifiedDemo, generate, providerConsent, invitationCode} = body;
  const template = findArtworkTemplate(templateId);
  if (!template) return errorResponse('Choose a drawing template first.', 400);
  const giftId = productId ?? template.productId;
  if (giftId !== template.productId && !collection.some(product => product.id === giftId)) {
    return errorResponse('Choose an available gift.', 400);
  }

  const owner = await session();
  if (!owner || !isId(uploadId)) return errorResponse('Your drawing is unavailable. Please upload it again.', 400);

  const wantsGeneration = generate === true;
  const config = wantsGeneration ? generationConfig() : null;
  let userId: string | null = null;
  if (wantsGeneration) {
    if (!config) return errorResponse(unavailable, 503);
    if (providerConsent !== true) return errorResponse('AI artwork requires your permission.', 403);
    try {
      userId = await invitationIdentity(invitationCode);
    } catch {
      return errorResponse(unavailable, 503);
    }
    if (!userId) return errorResponse(invalidInvite, 403);
  }

  let check;
  try {
    check = await validateUpload(owner, uploadId);
  } catch {
    return errorResponse('Your drawing is unavailable. Please upload it again.', 400);
  }
  if (wantsGeneration ? check.status !== 'drawing' : !canPreview(check, unverifiedDemo === true)) {
    return Response.json({check, error: 'Please check your drawing before creating a preview.'}, {status: 422, headers});
  }

  const originalUrl = `/api/uploads/${uploadId}`;
  const mockup = {imageUrl: originalUrl, productId: giftId, demo: true};
  const job = {uploadId, templateId: template.id};

  if (!config || !userId) {
    return Response.json({
      job: {...job, id: randomUUID(), status: 'demo_ready', provider: 'original-drawing-demo', createdAt: new Date().toISOString()},
      mockup, check, templateId: template.id,
    }, {headers});
  }

  try {
    const drawing = await readUpload(owner, uploadId);
    if (req.signal.aborted) return errorResponse('Preview cancelled.', 409);
    const admission = await reserveGeneration({userId, owner, uploadId, templateId: template.id, productId: giftId});
    switch (admission.status) {
      case 'unavailable':
      case 'budget':
        return errorResponse(unavailable, 503);
      case 'forbidden':
        return errorResponse(invalidInvite, 403);
      case 'busy':
        return errorResponse('Your AI artwork is already being prepared. Check again shortly.', 409);
      case 'duplicate':
        return errorResponse('This AI artwork request has already been used. You can still make a demo preview.', 409);
      case 'user_limit':
        return errorResponse('You’ve reached your daily limit of 5 AI designs.', 429, admission.retryAfter);
      case 'day_limit':
        return errorResponse('Today’s AI artwork limit has been reached.', 429, admission.retryAfter);
      case 'month_limit':
        return errorResponse('This month’s AI artwork limit has been reached.', 429, admission.retryAfter);
      case 'rate_limited':
        return errorResponse(rateLimited, 429, admission.retryAfter);
      case 'started': {
        let artwork;
        try {
          // Complete accounting even if the browser closes after this request has been admitted.
          artwork = await generateArtwork(config, drawing, giftId);
        } catch (error) {
          logArtworkFailure(error, admission.id);
          const retryAfter = providerRetryAfter(error);
          if (retryAfter !== null) {
            await settleGeneration(admission.id, owner, uploadId, {retryAfter});
            return errorResponse(rateLimited, 429, retryAfter);
          }
          await settleGeneration(admission.id, owner, uploadId, {failed: true});
          return errorResponse(failed, 502);
        }
        if (!await settleGeneration(admission.id, owner, uploadId, artwork)) {
          return errorResponse('Your drawing is unavailable. Please upload it again.', 400);
        }
        break;
      }
    }

    return Response.json({
      job: {...job, id: admission.id, status: 'ready', provider: 'openai', createdAt: admission.createdAt.toISOString()},
      mockup: {...mockup, demo: false, imageUrl: `${originalUrl}/artwork?job=${admission.id}`, originalUrl},
      check, templateId: template.id,
    }, {headers});
  } catch {
    return errorResponse(unavailable, 503);
  }
}
