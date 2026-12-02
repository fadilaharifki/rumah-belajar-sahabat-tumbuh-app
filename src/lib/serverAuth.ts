import type { Session } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { createIsolatedClient, supabase } from '@/lib/supabaseClient';

import { ACCESS_COOKIE, REFRESH_COOKIE, VERSION_COOKIE, getSessionVersion, getVerifiedSessionVersion, signSessionVersion } from '@/lib/session-version';

const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;
const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/'
};

export async function setSessionCookies(session: Session, verifiedVersion?: string) {
  const cookieStore = await cookies();
  const proof = signSessionVersion(verifiedVersion ?? await getSessionVersion(), session.access_token, session.refresh_token);
  cookieStore.set(ACCESS_COOKIE, session.access_token, { ...COOKIE_OPTIONS, maxAge: session.expires_in });
  cookieStore.set(REFRESH_COOKIE, session.refresh_token, { ...COOKIE_OPTIONS, maxAge: REFRESH_MAX_AGE });
  cookieStore.set(VERSION_COOKIE, proof, { ...COOKIE_OPTIONS, maxAge: REFRESH_MAX_AGE });
}

export async function clearSessionCookies() {
  const cookieStore = await cookies();
  cookieStore.delete(ACCESS_COOKIE);
  cookieStore.delete(REFRESH_COOKIE);
  cookieStore.delete(VERSION_COOKIE);
}

export async function getSessionClient() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  const version = await getVerifiedSessionVersion(cookieStore.get(VERSION_COOKIE)?.value, accessToken, refreshToken);
  if (!version) return null;
  if (accessToken) return createIsolatedClient(accessToken);

  const auth = createIsolatedClient().auth;
  const { data, error } = await auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) return null;

  await setSessionCookies(data.session, version);
  return createIsolatedClient(data.session.access_token);
}

export async function getWritableSessionClient() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  const version = await getVerifiedSessionVersion(cookieStore.get(VERSION_COOKIE)?.value, accessToken, refreshToken);
  if (!version) return null;

  const client = createIsolatedClient();
  const { data, error } = accessToken
    ? await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
    : await client.auth.refreshSession({ refresh_token: refreshToken });
  if (error) throw error;
  if (!data.session || !data.user) return null;
  if (accessToken !== data.session.access_token || refreshToken !== data.session.refresh_token) await setSessionCookies(data.session, version);
  return { client, user: data.user };
}

export async function checkServerPermission(roleId: string, requiredPermission: string, client = supabase): Promise<boolean> {
  // Full access for Admin / Pemilik UUID
  if (roleId === '11111111-1111-1111-1111-000000000001' || roleId === 'role-admin' || roleId === 'admin') {
    return true;
  }

  try {
    const { data } = await client
      .from('role_permissions')
      .select('permission_key')
      .eq('role_id', roleId)
      .eq('permission_key', requiredPermission)
      .single();

    return Boolean(data);
  } catch {
    if (requiredPermission.startsWith('teachers:')) return false;
    // Default fallback permission checks for demo mode
    if (roleId === '55555555-5555-5555-5555-000000000005' || roleId === 'senior-teacher') {
      return ['dashboard:read', 'attendance:read', 'attendance:create', 'attendance:approve', 'schedules:read', 'schedules:create', 'students:read', 'students:create', 'students:update', 'parents:read'].includes(requiredPermission);
    }
    if (roleId === '22222222-2222-2222-2222-000000000002' || roleId === 'teacher') {
      return ['dashboard:read', 'attendance:read', 'attendance:create', 'schedules:read', 'students:read', 'students:create', 'students:update', 'parents:read'].includes(requiredPermission);
    }
    if (roleId === '33333333-3333-3333-3333-000000000003' || roleId === 'parent') {
      return ['dashboard:read', 'attendance:read', 'schedules:read', 'students:read'].includes(requiredPermission);
    }
    if (roleId === '44444444-4444-4444-4444-000000000004' || roleId === 'staff') {
      return ['dashboard:read', 'staff:read', 'payroll:read', 'payroll:export'].includes(requiredPermission);
    }
    return false;
  }
}
