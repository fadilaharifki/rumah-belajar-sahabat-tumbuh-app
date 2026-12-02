import { toApiStatus } from '@/lib/account-api-values';
import { sql, type SQL } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import { deleteStaff, readStaffInput, resetStaffPassword, runStaffRequest, uuidPattern } from '../shared';

type Context = { params: Promise<{ id: string }> };
type Staff = { id: string; user_id: string | null; email: string; name: string };

export async function PUT(request: Request, { params }: Context) {
  return runStaffRequest('PUT /api/staff/[id]', 'staff:update', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid staff ID.');
    const input = await readStaffInput(request);
    if (input instanceof Response) return input;
    const { name, email, phone, avatarUrl, roleTitle, status, resetPassword } = input;

    return getDatabase().transaction(async (tx) => {
      const [staff] = await tx.execute<Staff>(sql`
        select id, user_id, email, name from public.staff where id = ${id} for update
      `);
      if (!staff) return apiError('NOT_FOUND', 'Staff member not found.');
      if (resetPassword) {
        const password = await resetStaffPassword(tx, staff.email);
        return apiSuccess({ new_password: password, email: staff.email, name: staff.name });
      }

      const staffUpdates: SQL[] = [];
      const userUpdates: SQL[] = [];
      if (name) {
        staffUpdates.push(sql`name = ${name}`);
        userUpdates.push(sql`full_name = ${name}`);
      }
      const targetEmail = email
        ? await getGuaranteedUniqueEmail(email, name || staff.name, 'staff', staff.user_id ?? undefined, staff.email)
        : undefined;
      if (targetEmail) {
        staffUpdates.push(sql`email = ${targetEmail}`);
        userUpdates.push(sql`email = ${targetEmail}`);
      }
      if (phone) {
        staffUpdates.push(sql`phone = ${phone}`);
        userUpdates.push(sql`phone = ${phone}`);
      }
      if (avatarUrl !== undefined) {
        staffUpdates.push(sql`avatar_url = ${avatarUrl}`);
        userUpdates.push(sql`avatar_url = ${avatarUrl}`);
      }
      if (roleTitle) staffUpdates.push(sql`role_title = ${roleTitle}`);
      if (status) {
        staffUpdates.push(sql`status = ${status}`);
        userUpdates.push(sql`status = ${status}`);
      }
      if (!staffUpdates.length) return apiError('VALIDATION_ERROR', 'No staff changes were provided.');

      if (userUpdates.length) {
        const [linked] = await tx.execute<{ id: string }>(sql`
          update public.users set ${sql.join(userUpdates, sql`, `)}
          where ${staff.user_id ? sql`id = ${staff.user_id}` : sql`email = ${staff.email} and category = 'Staff'`}
          returning id
        `);
        if (!staff.user_id && linked) staffUpdates.push(sql`user_id = ${linked.id}`);
      }

      const [updated] = await tx.execute(sql`
        update public.staff set ${sql.join(staffUpdates, sql`, `)} where id = ${id} returning *
      `);
      if (targetEmail && targetEmail !== staff.email.toLowerCase()) {
        const [result] = await tx.execute<{ synced: boolean }>(sql`
          select public.sync_user_email(${staff.email}, ${targetEmail}, ${name || staff.name}) as synced
        `);
        if (!result?.synced) throw new Error('Failed to synchronize the Supabase email address.');
      }
      return apiSuccess({ ...updated, status: toApiStatus(updated.status) });
    });
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return runStaffRequest('DELETE /api/staff/[id]', 'staff:delete', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid staff ID.');
    const [deleted] = await deleteStaff([id]);
    return deleted ? apiSuccess(deleted) : apiError('NOT_FOUND', 'Staff member not found.');
  });
}
