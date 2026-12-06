import { after } from 'next/server';
import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { runReportDraftsSafely } from '@/lib/learning-report-drafts';
import { isDate, runSession } from '../../attendance/shared';
import { isId } from '../../attendance/group';
import { reportPermission, reportTeacherScope } from '../../approval/reports/scope';

function eligibleJournals(userId: string) {
  return sql`
    from public.learning_sessions j
    join public.teachers t on t.id = j.teacher_id
    join public.users u on u.auth_user_id = ${userId} and u.status = 'Aktif'
    where j.kind = 'journal' and j.approval_status = 'Valid'
      and ${reportPermission('read')} and ${reportPermission('manage')} and ${reportTeacherScope}
  `;
}

function readDateRange(from: unknown, to: unknown) {
  if (from == null && to == null) return sql.empty();
  if (!isDate(from) || !isDate(to) || from > to) return null;
  return sql`and j.session_date between ${from}::date and ${to}::date`;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const studentId = params.get('studentId');
  const pagination = readPagination(params);
  const dateRange = readDateRange(params.get('from'), params.get('to'));
  if (!pagination || !dateRange || (studentId !== null && !isId(studentId))) {
    return apiError('VALIDATION_ERROR', 'Invalid summary filters.');
  }

  const response = await runSession((_, userId) => getDatabase().transaction(async (tx) => {
    const [actor] = await tx.execute(sql`
      select u.id from public.users u where u.auth_user_id = ${userId} and u.status = 'Aktif'
        and ${reportPermission('read')} and ${reportPermission('manage')}
    `);
    if (!actor) return apiError('FORBIDDEN', 'You do not have permission to create report summaries.');
    const source = eligibleJournals(userId);
    if (!studentId) {
      const students = await tx.execute(sql`
        select s.id, s.name from public.students s
        where exists (select 1 ${source} and j.student_id = s.id)
        order by s.name, s.id
      `);
      return apiSuccess(Array.from(students));
    }
    const [{ total }] = await tx.execute<{ total: number }>(sql`
      select count(*)::int as total ${source} and j.student_id = ${studentId} ${dateRange}
    `);
    const journals = await tx.execute(sql`
      select j.id, j.session_number, j.session_date::text, t.name as teacher_name,
        exists (
          select 1 from public.learning_reports r join public.learning_report_deliveries d on d.report_id = r.id
          where r.student_id = j.student_id and (r.session_log_id = j.id
            or (r.report_type = 'summary' and r.source_session_log_ids @> array[j.id]))
            and d.status in ('sent', 'delivered', 'read')
        ) as reported
      ${source} and j.student_id = ${studentId} ${dateRange}
      order by j.session_date desc, j.session_number desc, j.id
      limit ${pagination.pageSize} offset ${pagination.offset}
    `);
    return apiPaginated(Array.from(journals), { ...pagination, total });
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' }));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return apiError('VALIDATION_ERROR', 'Send a same-origin JSON request.');
  }
  const input = await request.json().catch(() => null);
  const ids = input?.journalIds;
  const studentId = input?.studentId;
  const dateRange = readDateRange(input?.from, input?.to);
  if (!dateRange) return apiError('VALIDATION_ERROR', 'Select a valid date range.');
  if (!isId(studentId) || !Array.isArray(ids) || ids.length < 2 || ids.length > 10 ||
      !ids.every(isId) || new Set(ids.map((id: string) => id.toLowerCase())).size !== ids.length) {
    return apiError('VALIDATION_ERROR', 'Select between two and ten different journals for one student.');
  }
  const selected = sql`array[${sql.join(ids.map((id: string) => sql`${id}`), sql`, `)}]::uuid[]`;

  let queuedId: string | undefined;
  const response = await runSession((_, userId) => getDatabase().transaction(async (tx) => {
    const journals = await tx.execute<{ actor_id: string }>(sql`
      select u.id as actor_id ${eligibleJournals(userId)}
      and j.student_id = ${studentId} and j.id = any(${selected}) ${dateRange}
      order by j.id for share of j
    `);
    if (journals.length !== ids.length) {
      return apiError('FORBIDDEN', 'One or more selected journals are unavailable for this summary.');
    }
    const [report] = await tx.execute<{ id: string }>(sql`
      with source as (
        select array(select id from unnest(${selected}) as journal(id) order by id) as ids
      )
      insert into public.learning_reports
        (student_id, report_type, source_session_log_ids, created_by, source_fingerprint, delivery_mode, draft_state)
      select ${studentId}, 'summary', source.ids, ${journals[0].actor_id},
        public.learning_report_summary_source(${studentId}, source.ids), 'manual', 'queued'
      from source
      on conflict (student_id, source_session_log_ids, source_fingerprint)
        where report_type = 'summary' and status = 'draft' do nothing
      returning id
    `);
    if (!report) {
      const [existing] = await tx.execute<{ id: string }>(sql`
        select r.id from public.learning_reports r
        where r.student_id = ${studentId} and r.report_type = 'summary' and r.status = 'draft'
          and r.source_session_log_ids = array(select id from unnest(${selected}) as journal(id) order by id)
          and public.learning_report_has_current_source(r)
      `);
      return existing ? apiSuccess(existing) : apiError('CONFLICT', 'The summary changed. Refresh and try again.');
    }
    queuedId = report.id;
    return apiSuccess(report, { status: 201 });
  }));
  const reportId = queuedId;
  if (response.ok && reportId) after(() => runReportDraftsSafely(undefined, reportId));
  return response;
}
