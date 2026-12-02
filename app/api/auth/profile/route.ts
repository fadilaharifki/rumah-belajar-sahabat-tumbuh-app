import { sql } from 'drizzle-orm';
import { isAuthError } from '@supabase/supabase-js';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getWritableSessionClient } from '@/lib/serverAuth';
import { authException, authPayload, authServiceError, updateProfile, withAuthProfile } from '../shared';

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return apiError('VALIDATION_ERROR', 'Invalid profile body.');

  const { full_name, email, phone, avatar_url, new_password } = body;
  if ((full_name !== undefined && (typeof full_name !== 'string' || !full_name.trim() || full_name.length > 255)) ||
      (email !== undefined && (typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) ||
      (phone !== undefined && (typeof phone !== 'string' || phone.length > 50)) ||
      (avatar_url !== undefined && typeof avatar_url !== 'string') ||
      (new_password !== undefined && (typeof new_password !== 'string' || !new_password))) {
    return apiError('VALIDATION_ERROR', 'Provide valid profile fields.');
  }
  const changes = {
    full_name: full_name?.trim() as string | undefined,
    phone: phone?.trim() as string | undefined,
    avatar_url: avatar_url as string | undefined,
  };
  const hasProfileChanges = Object.values(changes).some((value) => value !== undefined) || email !== undefined;
  if (Boolean(new_password) === hasProfileChanges) {
    return apiError('VALIDATION_ERROR', 'Submit profile changes and password changes separately.');
  }

  try {
    const session = await getWritableSessionClient();
    if (!session) return apiError('UNAUTHENTICATED', 'Sign in again to continue.');

    return await withAuthProfile(session.user, async (profile, tx) => {
      if (new_password) {
        const { error } = await session.client.auth.updateUser({ password: new_password });
        if (error) throw error;
        return apiSuccess(null);
      }

      const requestedEmail = email?.trim().toLowerCase();
      const emailChanged = requestedEmail && requestedEmail !== session.user.email?.toLowerCase();
      if (emailChanged) {
        const [conflict] = await tx.execute(sql`
          select id from public.users where lower(email) = ${requestedEmail} and id <> ${profile.id} limit 1
        `);
        if (conflict) return apiError('CONFLICT', 'This email is already in use.');
      }

      await updateProfile(tx, profile.id, changes);
      let authUser = session.user;
      if (emailChanged) {
        const { data, error } = await session.client.auth.updateUser({ email: requestedEmail });
        if (error) throw error;
        authUser = data.user;
        if (authUser.email === requestedEmail) await updateProfile(tx, profile.id, { email: requestedEmail });
      }
      const emailConfirmationPending = Boolean(emailChanged && authUser.email !== requestedEmail);
      const { user } = authPayload(authUser, {
        ...profile,
        full_name: changes.full_name ?? profile.full_name,
        phone: changes.phone ?? profile.phone,
        avatar_url: changes.avatar_url ?? profile.avatar_url,
      });
      return apiSuccess({ user, emailConfirmationPending });
    }, { lock: true });
  } catch (error) {
    if (isAuthError(error)) return authServiceError(error, 'Supabase Auth rejected the account change. Check the requested email or password.');
    return authException(error);
  }
}
