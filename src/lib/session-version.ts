import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { getAppSetting } from '@/lib/app-settings';

export const ACCESS_COOKIE = 'sahabat_tumbuh_access_token';
export const REFRESH_COOKIE = 'sahabat_tumbuh_refresh_token';
export const VERSION_COOKIE = 'sahabat_tumbuh_session_version';

export async function getSessionVersion() {
  const version = await getAppSetting('auth.session_version');
  const deploymentId = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_DEPLOYMENT_ID : undefined;
  return JSON.stringify([version, deploymentId ?? null]);
}

function accessDigest(accessToken: string) {
  return createHash('sha256').update(accessToken).digest('base64url');
}

function signature(version: string, refreshToken: string, digest: string) {
  const secret = process.env.SESSION_SIGNING_SECRET || process.env.DATABASE_URL;
  if (!secret) return null;
  return createHmac('sha256', secret)
    .update(JSON.stringify(['sahabat-tumbuh/session-version', version, refreshToken, digest]))
    .digest();
}

export function signSessionVersion(version: string, accessToken: string, refreshToken: string) {
  const digest = accessDigest(accessToken);
  const proof = signature(version, refreshToken, digest);
  if (!proof) throw new Error('Session signing is not configured.');
  return `${digest}.${proof.toString('base64url')}`;
}

export async function getVerifiedSessionVersion(
  cookie: string | undefined,
  accessToken: string | undefined,
  refreshToken: string | undefined,
) {
  if (!refreshToken || !cookie || !/^[\w-]{43}\.[\w-]{43}$/.test(cookie)) return null;

  const [digest, encodedProof] = cookie.split('.');
  if (accessToken && accessDigest(accessToken) !== digest) return null;
  const version = await getSessionVersion();
  const proof = Buffer.from(encodedProof, 'base64url');
  const expected = signature(version, refreshToken, digest);
  return expected && proof.length === expected.length && timingSafeEqual(proof, expected) ? version : null;
}
