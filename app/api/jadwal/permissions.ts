import { NextResponse } from 'next/server';
import { getSessionClient } from '@/lib/serverAuth';

export type ScheduleScope = 'jadwal' | 'kelompok';
type ScheduleAction = 'read' | 'create' | 'update' | 'delete' | 'soft_delete';

export async function requireSchedulePermission(
  scope: ScheduleScope,
  action: ScheduleAction,
  { allowPresensi = false } = {}
) {
  const client = await getSessionClient();
  if (!client) {
    return NextResponse.json({ error: 'Silakan masuk kembali untuk mengakses jadwal.' }, { status: 401 });
  }

  const permission = await client.rpc('has_schedule_permission', { access_scope: scope, action });
  if (!permission.error && permission.data === true) return client;
  if (permission.error) {
    return NextResponse.json({ error: permission.error.message }, { status: 503 });
  }

  if (allowPresensi && action === 'read') {
    // Presensi uses the same private schedule list to populate check-in options.
    const presensi = await client.rpc('has_schedule_permission', { access_scope: 'presensi', action });
    if (!presensi.error && presensi.data === true) return client;
    if (presensi.error) {
      return NextResponse.json({ error: presensi.error.message }, { status: 503 });
    }
  }

  return NextResponse.json({ error: 'Anda tidak memiliki izin untuk mengakses jadwal ini.' }, { status: 403 });
}
