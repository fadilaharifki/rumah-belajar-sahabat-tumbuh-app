import { NextResponse } from 'next/server';
import { groupActionError, isGroupId } from '../../jadwal/group';
import { requireSchedulePermission } from '../../jadwal/permissions';

type GroupParams = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: GroupParams) {
  const client = await requireSchedulePermission('kelompok', 'update');
  if (client instanceof NextResponse) return client;
  const { id } = await params;
  const { action, studentId, startDate, destinationId } = await request.json().catch(() => null) ?? {};
  if (!isGroupId(id) || !isGroupId(studentId) || typeof startDate !== 'string' ||
      !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(startDate) ||
      (action !== 'add' && action !== 'remove' && action !== 'move') ||
      (action === 'move' ? !isGroupId(destinationId) || destinationId === id : destinationId !== undefined)) {
    return NextResponse.json({ error: 'Periksa siswa, kelompok, dan tanggal mulai.' }, { status: 400 });
  }
  const { error } = await client.rpc('change_learning_group_member', {
    target_group: id, target_student: studentId, member_action: action,
    start_date: startDate, destination_group: destinationId ?? null
  });
  return error ? groupActionError(error) : NextResponse.json({ success: true });
}

export async function DELETE(_request: Request, { params }: GroupParams) {
  const client = await requireSchedulePermission('kelompok', 'soft_delete');
  if (client instanceof NextResponse) return client;
  const { id } = await params;
  if (!isGroupId(id)) return NextResponse.json({ error: 'Kelompok tidak valid.' }, { status: 400 });
  const { error } = await client.rpc('archive_learning_group', { target_group: id });
  return error ? groupActionError(error) : NextResponse.json({ success: true });
}
