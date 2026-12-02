import { apiError, apiSuccess } from '@/lib/api-response';
import { getSessionClient } from '@/lib/serverAuth';
import { authException, authPayload, authServiceError, withAuthProfile } from '../shared';

export async function GET() {
  try {
    const client = await getSessionClient();
    const { data, error } = await client?.auth.getUser() ?? {};
    if (error) return authServiceError(error, 'The session could not be verified.');
    const user = data?.user;
    if (!user) return apiError('UNAUTHENTICATED', 'Sign in again to continue.');

    return await withAuthProfile(user, async (profile) => apiSuccess(authPayload(user, profile)));
  } catch (error) {
    return authException(error);
  }
}
