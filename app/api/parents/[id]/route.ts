import { sql, type SQL } from 'drizzle-orm';
import { toApiStatus } from '@/lib/account-api-values';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import { deleteParents, readParentInput, resetParentPassword, runParentRequest, uuidPattern } from '../shared';

type Context = { params: Promise<{ id: string }> };
type Parent = { id: string; user_id: string | null; email: string | null; name: string };

export async function PUT(request: Request, { params }: Context) {
  return runParentRequest('PUT /api/parents/[id]', 'parents:update', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid parent ID.');
    const input = await readParentInput(request);
    if (input instanceof Response) return input;
    const { name, phone, email, address, avatarUrl, status, resetPassword } = input;

    return getDatabase().transaction(async (tx) => {
      const [parent] = await tx.execute<Parent>(sql`
        select id, user_id, email, name from public.parents where id = ${id} for update
      `);
      if (!parent) return apiError('NOT_FOUND', 'Parent not found.');
      if (resetPassword) {
        if (!parent.email) return apiError('VALIDATION_ERROR', 'The parent needs an email address before resetting the password.');
        const password = await resetParentPassword(tx, parent.email);
        return apiSuccess({ new_password: password, email: parent.email, name: parent.name });
      }

      const targetEmail = email
        ? await getGuaranteedUniqueEmail(email, name || parent.name, 'wali', parent.user_id ?? undefined, parent.email)
        : undefined;
      const parentUpdates: SQL[] = [];
      const userUpdates: SQL[] = [];
      if (name) {
        parentUpdates.push(sql`name = ${name}`);
        userUpdates.push(sql`full_name = ${name}`);
      }
      if (phone) {
        parentUpdates.push(sql`phone = ${phone}`);
        userUpdates.push(sql`phone = ${phone}`);
      }
      if (targetEmail) {
        parentUpdates.push(sql`email = ${targetEmail}`);
        userUpdates.push(sql`email = ${targetEmail}`);
      }
      if (address !== undefined) parentUpdates.push(sql`address = ${address}`);
      if (avatarUrl !== undefined) {
        parentUpdates.push(sql`avatar_url = ${avatarUrl}`);
        userUpdates.push(sql`avatar_url = ${avatarUrl}`);
      }
      if (status) userUpdates.push(sql`status = ${status}`);
      if (!parentUpdates.length && !userUpdates.length) {
        return apiError('VALIDATION_ERROR', 'No parent changes were provided.');
      }

      let account: { id: string; status: string } | undefined;
      if (userUpdates.length && (parent.user_id || parent.email)) {
        [account] = await tx.execute<{ id: string; status: string }>(sql`
          update public.users set ${sql.join(userUpdates, sql`, `)}
          where ${parent.user_id ? sql`id = ${parent.user_id}` : sql`email = ${parent.email} and category = 'Wali'`}
          returning id, status
        `);
        if (!parent.user_id && account) parentUpdates.push(sql`user_id = ${account.id}`);
      }
      if (status && !account) return apiError('CONFLICT', 'The parent has no linked account.');

      if (parentUpdates.length) {
        await tx.execute(sql`update public.parents set ${sql.join(parentUpdates, sql`, `)} where id = ${id}`);
      }
      if (targetEmail && parent.email && targetEmail !== parent.email.toLowerCase()) {
        const [result] = await tx.execute<{ synced: boolean }>(sql`
          select public.sync_user_email(${parent.email}, ${targetEmail}, ${name || parent.name}) as synced
        `);
        if (!result?.synced) throw new Error('Failed to synchronize the Supabase email address.');
      }

      return apiSuccess({ id, ...(account ? { status: toApiStatus(account.status) } : {}) });
    });
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return runParentRequest('DELETE /api/parents/[id]', 'parents:delete', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid parent ID.');
    const [deleted] = await deleteParents([id]);
    return deleted ? apiSuccess(deleted) : apiError('NOT_FOUND', 'Parent not found.');
  });
}
