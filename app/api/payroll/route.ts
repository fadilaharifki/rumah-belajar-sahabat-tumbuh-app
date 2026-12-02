import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, handleApiError, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getSessionClient } from '@/lib/serverAuth';

const storedStatuses = { draft: 'Draft', pending: 'Pending', calculated: 'Calculated', paid: 'Lunas' } as const;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function isMonth(value: unknown): value is string {
  return typeof value === 'string' && !value.startsWith('0000') && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

async function runPayrollRequest(
  handler: (client: NonNullable<Awaited<ReturnType<typeof getSessionClient>>>, userId: string) => Promise<Response>,
) {
  try {
    const client = await getSessionClient();
    const { data, error } = await client?.auth.getUser() ?? {};
    if (error?.status && error.status >= 500) {
      return apiError('DATABASE_UNAVAILABLE', 'The authentication service is temporarily unavailable.');
    }
    if (!client || !data?.user) return apiError('UNAUTHENTICATED', 'Sign in again to access payroll.');
    return await handler(client, data.user.id);
  } catch (error) {
    return handleApiError(error, {
      context: 'Payroll request failed',
      message: 'The payroll request could not be completed.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable.',
    });
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const month = params.get('month');
  if (month !== null && !isMonth(month)) return apiError('VALIDATION_ERROR', 'Invalid payroll month.');

  const teacherView = params.get('view') === 'teachers';
  if (teacherView && !month) return apiError('VALIDATION_ERROR', 'A month is required for teacher payroll.');
  const paginated = teacherView || params.has('page') || params.has('pageSize');
  const pagination = paginated ? readPagination(params) : null;
  if (paginated && !pagination) return apiError('VALIDATION_ERROR', 'Invalid page or page size.');

  return runPayrollRequest(async (_client, userId) => {
    if (!process.env.DATABASE_URL) return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');

    return getDatabase().transaction(async (tx) => {
      const [access] = await tx.execute<{ allowed: boolean; teacher_list: boolean }>(sql`
        select exists (
          select 1 from public.users u
          where u.auth_user_id = ${userId} and u.status = 'Aktif'
            and (u.category = 'Pemilik' or exists (
              select 1 from public.role_permissions rp
              where rp.role_id = u.role_id and rp.permission_key = 'payroll:read'
            ))
        ) as allowed, exists (
          select 1 from public.users u where u.auth_user_id = ${userId} and u.status = 'Aktif'
            and (u.role_id = '11111111-1111-1111-1111-000000000001' or exists (
              select 1 from public.role_permissions rp
              where rp.role_id = u.role_id and rp.permission_key = 'teachers:list'
            ))
        ) as teacher_list
      `);
      if (!access.allowed) return apiError('FORBIDDEN', 'You do not have permission to view payroll.');

      if (teacherView && pagination) {
        const teacherScope = access.teacher_list ? sql`true` : sql`p.id is not null`;
        const from = sql`
          from public.teachers t
          left join public.payrolls p on p.teacher_id = t.id and p.period_month = ${month}
        `;
        const [summary] = await tx.execute<{ total: number; sessions: number; amount: number; missingRates: number }>(sql`
          select count(*)::int as total, coalesce(sum(p.total_sessions), 0)::int as sessions,
            coalesce(sum(p.total_amount), 0)::float8 as amount,
            coalesce(sum(p.missing_rate_sessions), 0)::int as "missingRates"
          ${from} where ${teacherScope}
        `);
        const rows = await tx.execute(sql`
          select t.id, t.name,
            ${access.teacher_list ? sql`t.email, t.phone,` : sql`null as email, null as phone,`}
            coalesce(nullif(t.photo_url, ''), u.avatar_url, '') as photo_url,
            coalesce(p.total_sessions, 0) as total_sessions,
            coalesce(p.total_amount, 0)::float8 as total_pay,
            coalesce(p.missing_rate_sessions, 0) as missing_rate_sessions,
            case when p.status = 'Lunas' then 'paid' else lower(coalesce(p.status::text, 'Draft')) end as status
          ${from}
          left join public.users u on u.id = t.user_id
          where ${teacherScope}
          order by t.name, t.id
          limit ${pagination.pageSize} offset ${pagination.offset}
        `);
        const { total, ...totals } = summary;
        return apiPaginated(Array.from(rows), { ...pagination, total }, { totals });
      }

      const where = month ? sql`where p.period_month = ${month}` : sql.empty();
      const rows = await tx.execute(sql`
        select p.id, p.teacher_id, p.period_month, p.total_sessions,
          p.rate_per_session::double precision as rate_per_session, p.total_amount::double precision as total_amount,
          coalesce(p.missing_rate_sessions, 0) as missing_rate_sessions, p.paid_at,
          coalesce(nullif(t.name, ''), 'Teacher') as teacher_name, coalesce(t.photo_url, '') as teacher_photo,
          case when p.status = 'Lunas' then 'paid' else lower(coalesce(p.status::text, 'Draft')) end as status
        from public.payrolls p left join public.teachers t on t.id = p.teacher_id
        ${where}
        order by p.period_month desc, p.id
        ${pagination ? sql`limit ${pagination.pageSize} offset ${pagination.offset}` : sql.empty()}
      `);
      if (!pagination) return apiSuccess(Array.from(rows));

      const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total from public.payrolls p ${where}`);
      return apiPaginated(Array.from(rows), { ...pagination, total: count.total });
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { teacher_id, period_month, status } = body ?? {};
  if (typeof teacher_id !== 'string' || !uuidPattern.test(teacher_id) || !isMonth(period_month) ||
      typeof status !== 'string' || !Object.hasOwn(storedStatuses, status)) {
    return apiError('VALIDATION_ERROR', 'Provide a valid teacher, payroll month, and status.');
  }
  const payrollStatus = status as keyof typeof storedStatuses;

  return runPayrollRequest(async (client) => {
    const { data, error } = await client.rpc('set_session_payroll_status', {
      target_teacher: teacher_id,
      target_period: period_month,
      target_status: storedStatuses[payrollStatus],
    });
    if (!error) return apiSuccess({ ...data, status: payrollStatus });

    switch (error.code) {
      case '42501':
        return apiError('FORBIDDEN', 'You do not have permission to update payroll.');
      case 'P0002':
        return apiError('NOT_FOUND', 'Payroll was not found for this teacher and month.');
      case '22023':
        return apiError('CONFLICT', 'Paid payroll is locked, and all valid sessions must have a rate before payment.');
      case 'PGRST202':
        return apiError('DATABASE_UNAVAILABLE', 'The payroll status function is unavailable.');
      default:
        throw error;
    }
  });
}
