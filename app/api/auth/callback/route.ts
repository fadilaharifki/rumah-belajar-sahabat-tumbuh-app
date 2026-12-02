import { NextResponse } from 'next/server';
import { apiSuccess } from '@/lib/api-response';
import { setSessionCookies } from '@/lib/serverAuth';
import { createIsolatedClient } from '@/lib/supabaseClient';
import { authException, withAuthProfile } from '../shared';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  if (!code) return NextResponse.redirect(new URL('/', origin));

  try {
    const { data, error } = await createIsolatedClient().auth.exchangeCodeForSession(code);
    if (error || !data.user || !data.session) return NextResponse.redirect(new URL('/login', origin));
    const response = await withAuthProfile(data.user, async () => apiSuccess(null), { linkLegacy: true });
    if (!response.ok) return NextResponse.redirect(new URL('/login', origin));

    await setSessionCookies(data.session);
    return NextResponse.redirect(new URL('/', origin));
  } catch (error) {
    return authException(error);
  }
}
