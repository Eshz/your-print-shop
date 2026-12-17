import 'server-only';

import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {cookies} from 'next/headers';

const production = process.env.NODE_ENV === 'production';
const cookieName = production ? '__Host-lm_prodigi_admin' : 'lm_prodigi_admin';
const sessionSeconds = 8 * 60 * 60;
const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: 'strict',
  path: '/',
} as const;

function accessKey() {
  const key = process.env.PRODIGI_ADMIN_ACCESS_KEY?.trim();
  return key && /^[A-Za-z0-9+/=_-]{43,128}$/.test(key) ? key : null;
}

export function prodigiAdminConfigured() {
  return !!accessKey();
}

function sign(key: string, session: string) {
  return createHmac('sha256', key).update(`little-makes/prodigi-admin/v1/${session}`).digest('hex');
}

function secretEquals(first: string, second: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(first), digest(second));
}

export async function signInProdigiAdmin(input: FormDataEntryValue | null) {
  const key = accessKey();
  if (!key || typeof input !== 'string' || input.length > 128 || !secretEquals(key, input)) return false;

  const jar = await cookies();
  const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
  const session = `${expires}.${randomBytes(16).toString('hex')}`;
  jar.set(cookieName, `${session}.${sign(key, session)}`, {
    ...cookieOptions,
    maxAge: sessionSeconds,
  });
  return true;
}

export async function isProdigiAdmin() {
  const token = (await cookies()).get(cookieName)?.value;
  const key = accessKey();
  if (!key) return false;
  if (!token || !/^\d{1,12}\.[0-9a-f]{32}\.[0-9a-f]{64}$/.test(token)) return false;
  const [expires, nonce, signature] = token.split('.');
  return Number(expires) > Date.now() / 1000 && secretEquals(signature, sign(key, `${expires}.${nonce}`));
}

export async function signOutProdigiAdmin() {
  (await cookies()).set(cookieName, '', {...cookieOptions, maxAge: 0});
}
