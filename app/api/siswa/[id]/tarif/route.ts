import { NextResponse } from 'next/server';
import { getSessionClient } from '@/lib/serverAuth';

type RouteContext = { params: Promise<{ id: string }> };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) &&
    value >= 0 && value <= 9999999999.99 && /^\d+(?:\.\d{1,2})?$/.test(String(value));
}

export async function GET(_request: Request, { params }: RouteContext) {
  const client = await getSessionClient();
  if (!client) {
    return NextResponse.json({ error: 'Silakan masuk kembali untuk melihat tarif.' }, { status: 401 });
  }

  const { id } = await params;
  if (!uuid.test(id)) {
    return NextResponse.json({ error: 'ID siswa tidak valid.' }, { status: 400 });
  }

  const { data: allowed, error: permissionError } = await client.rpc('can_manage_session_honor');
  if (permissionError) {
    return NextResponse.json({ error: 'Izin tarif gagal diperiksa.' }, { status: 503 });
  }
  if (!allowed) {
    return NextResponse.json({ error: 'Anda tidak memiliki izin untuk melihat tarif.' }, { status: 403 });
  }

  const { data, error } = await client.from('student_session_rates')
    .select('id, teacher_id, effective_from, tuition_amount, honor_amount')
    .eq('student_id', id)
    .order('effective_from', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'Tarif siswa gagal dimuat.' }, { status: 500 });
  }
  return NextResponse.json({ data });
}

export async function POST(request: Request, { params }: RouteContext) {
  const client = await getSessionClient();
  if (!client) {
    return NextResponse.json({ error: 'Silakan masuk kembali untuk mengubah tarif.' }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const { teacher_id, effective_from, tuition_amount = null, honor_amount } = body ?? {};
  const effectiveDate = typeof effective_from === 'string' ? new Date(effective_from) : null;

  if (!uuid.test(id) || (teacher_id !== null && (typeof teacher_id !== 'string' || !uuid.test(teacher_id))) ||
      typeof effective_from !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(effective_from) ||
      !effectiveDate || !Number.isFinite(effectiveDate.getTime()) ||
      effectiveDate.toISOString().slice(0, 10) !== effective_from ||
      !isAmount(honor_amount) || (tuition_amount !== null && (teacher_id !== null || !isAmount(tuition_amount)))) {
    return NextResponse.json({ error: 'Periksa guru, tanggal berlaku, dan nominal tarif.' }, { status: 400 });
  }

  const { error } = await client.from('student_session_rates').insert({
    student_id: id, teacher_id, effective_from, tuition_amount, honor_amount
  });

  if (error?.code === '23505') {
    return NextResponse.json({ error: 'Tarif untuk pilihan guru dan tanggal ini sudah ada.' }, { status: 409 });
  }
  if (error?.code === '42501') {
    return NextResponse.json({ error: 'Anda tidak memiliki izin untuk mengubah tarif.' }, { status: 403 });
  }
  if (error?.code === '23514' && teacher_id === null && tuition_amount === null &&
      error.message.includes('"student_session_rates_check"')) {
    return NextResponse.json({
      error: 'Database masih mewajibkan tarif belajar untuk pilihan Semua guru. Terapkan migrasi 22 lalu coba lagi.'
    }, { status: 503 });
  }
  if (error) {
    return NextResponse.json({ error: 'Tarif siswa gagal disimpan.' }, { status: 400 });
  }

  return NextResponse.json({ success: true }, { status: 201 });
}
