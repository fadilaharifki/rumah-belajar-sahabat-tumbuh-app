import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { runStudentRequest, uuidPattern } from '../../shared';

type RouteContext = { params: Promise<{ id: string }> };

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) &&
    value >= 0 && value <= 9999999999.99 && /^\d+(?:\.\d{1,2})?$/.test(String(value));
}

export async function GET(_request: Request, { params }: RouteContext) {
  return runStudentRequest('GET /api/students/[id]/rates', 'rates', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid student ID.');
    const rows = await getDatabase().execute(sql`
      select id, teacher_id, effective_from::text, tuition_amount::float8, honor_amount::float8
      from public.student_session_rates
      where student_id = ${id}
      order by effective_from desc, id
    `);
    return apiSuccess(Array.from(rows));
  });
}

export async function POST(request: Request, { params }: RouteContext) {
  return runStudentRequest('POST /api/students/[id]/rates', 'rates', async () => {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const { teacher_id, effective_from, tuition_amount = null, honor_amount } = body ?? {};
    const effectiveDate = typeof effective_from === 'string' ? new Date(effective_from) : null;

    if (!uuidPattern.test(id) || (teacher_id !== null && (typeof teacher_id !== 'string' || !uuidPattern.test(teacher_id))) ||
        typeof effective_from !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(effective_from) ||
        effective_from.startsWith('0000') || !effectiveDate || !Number.isFinite(effectiveDate.getTime()) ||
        effectiveDate.toISOString().slice(0, 10) !== effective_from ||
        !isAmount(honor_amount) || (tuition_amount !== null && (teacher_id !== null || !isAmount(tuition_amount)))) {
      return apiError('VALIDATION_ERROR', 'Check the teacher, effective date, and rate amounts.');
    }

    const [rate] = await getDatabase().execute(sql`
      insert into public.student_session_rates (student_id, teacher_id, effective_from, tuition_amount, honor_amount)
      select s.id, ${teacher_id}::uuid, ${effective_from}::date, ${tuition_amount}::numeric, ${honor_amount}::numeric
      from public.students s where s.id = ${id}
        and (${teacher_id}::uuid is null or exists (select 1 from public.teachers t where t.id = ${teacher_id}::uuid))
      returning id
    `);
    return rate ? apiSuccess(rate, { status: 201 }) : apiError('NOT_FOUND', 'Student or teacher not found.');
  });
}
