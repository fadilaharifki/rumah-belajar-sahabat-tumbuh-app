import { apiSuccess } from '@/lib/api-response';
import { clearSessionCookies } from '@/lib/serverAuth';
import { authException } from '../shared';

export async function POST() {
  try {
    await clearSessionCookies();
    return apiSuccess(null);
  } catch (error) {
    return authException(error);
  }
}
