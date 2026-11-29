import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { getSessionClient } from '@/lib/serverAuth';

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

// GET /api/payroll?month=YYYY-MM - Fetch all payroll records joined with teacher details (Decoupled Query for 100% PostgREST Safety)
export async function GET(request: Request) {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ data: [], source: 'mock' });
  }

  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');

    // 1. Query payrolls table directly
    let query = supabase
      .from('payrolls')
      .select('*')
      .order('period_month', { ascending: false });

    if (month) {
      query = query.eq('period_month', month);
    }

    const { data: payrollData, error } = await query;

    if (error) {
      console.warn('Payrolls query note:', error.message);
      return NextResponse.json({ data: [], error: error.message }, { status: 400 });
    }

    // 2. Fetch all teachers to map teacher names & photos cleanly without relying on schema cache relationships
    const teacherIds = Array.from(new Set((payrollData || []).map((p: any) => p.teacher_id).filter(Boolean)));
    const teacherMap: Record<string, any> = {};

    if (teacherIds.length > 0) {
      const { data: teacherList } = await supabase
        .from('teachers')
        .select('id, name, photo_url, phone, session_rate')
        .in('id', teacherIds);

      if (teacherList) {
        teacherList.forEach((t: any) => {
          teacherMap[t.id] = t;
        });
      }
    }

    const formatted = (payrollData || []).map((p: any) => {
      const t = teacherMap[p.teacher_id] || {};
      return {
        id: p.id,
        teacher_id: p.teacher_id,
        teacher_name: t.name || 'Guru Pengajar',
        teacher_photo: t.photo_url || '',
        period_month: p.period_month,
        total_sessions: p.total_sessions,
        rate_per_session: p.rate_per_session,
        total_amount: p.total_amount,
        missing_rate_sessions: p.missing_rate_sessions ?? 0,
        status: p.status || 'Draft',
        paid_at: p.paid_at
      };
    });

    return NextResponse.json({ data: formatted, source: 'supabase' });
  } catch (err: any) {
    return NextResponse.json({ data: [], error: err.message }, { status: 500 });
  }
}

// POST /api/payroll - Change the payment status of the database-calculated rekap.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { teacher_id, period_month, status } = body ?? {};
  if (typeof teacher_id !== 'string' || typeof period_month !== 'string' ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(period_month) ||
      !['Draft', 'Pending', 'Calculated', 'Lunas'].includes(status)) {
    return NextResponse.json({ success: false, error: 'Guru, periode, dan status wajib valid.' }, { status: 400 });
  }

  const client = await getSessionClient();
  if (!client) {
    return NextResponse.json({ success: false, error: 'Silakan masuk kembali untuk mengubah status honor.' }, { status: 401 });
  }

  const { data, error } = await client.rpc('set_session_payroll_status', {
    target_teacher: teacher_id,
    target_period: period_month,
    target_status: status
  });
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.code === '42501' ? 403 : 400 });
  }

  return NextResponse.json({ success: true, data, message: 'Status honor berhasil diperbarui.' });
}
