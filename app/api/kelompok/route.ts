import { NextResponse } from 'next/server';
import { groupActionError, isGroupId } from '../jadwal/group';
import { requireSchedulePermission } from '../jadwal/permissions';

export async function GET() {
  const client = await requireSchedulePermission('kelompok', 'read');
  if (client instanceof NextResponse) return client;
  const { data, error } = await client.rpc('list_learning_groups');
  return error ? groupActionError(error) : NextResponse.json({ data });
}

export async function POST(request: Request) {
  const client = await requireSchedulePermission('kelompok', 'create');
  if (client instanceof NextResponse) return client;
  const { teacherId, title, honor, students } = await request.json().catch(() => null) ?? {};
  if (!isGroupId(teacherId) || typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
      typeof honor !== 'number' || !Number.isFinite(honor) || honor < 0 || honor > 9999999999.99 ||
      !/^\d+(?:\.\d{1,2})?$/.test(String(honor)) || !Array.isArray(students) ||
      !students.every(isGroupId) || new Set(students).size !== students.length || students.length < 2) {
    return NextResponse.json({ error: 'Lengkapi nama, guru, honor, dan minimal dua siswa aktif.' }, { status: 400 });
  }

  const { data, error } = await client.rpc('create_learning_group', {
    target_teacher: teacherId, group_title: title, amount: honor, roster: students
  });
  return error ? groupActionError(error) : NextResponse.json({ id: data }, { status: 201 });
}
