import { apiError, apiSuccess } from '@/lib/api-response';
import { createIsolatedClient } from '@/lib/supabaseClient';
import { setSessionCookies } from '@/lib/serverAuth';
import { authException, authPayload, authServiceError, withAuthProfile } from '../shared';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { email, password } = body ?? {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
    return apiError('VALIDATION_ERROR', 'Email and password are required.');
  }

  try {
    const { data, error } = await createIsolatedClient().auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error && (!error.status || error.status >= 500 || error.status === 429)) {
      return authServiceError(error, 'Sign-in failed.');
    }
    if (error || !data.user || !data.session) return apiError('UNAUTHENTICATED', 'Invalid email or password.');

    const { user, session } = data;
    const response = await withAuthProfile(user, async (profile) => apiSuccess(authPayload(user, profile)), { linkLegacy: true });
    if (response.ok) await setSessionCookies(session);
    return response;
  } catch (error) {
    return authException(error);
  }
}
