'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { MessageCircle } from 'lucide-react';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Modal } from '@/components/atoms/Modal';
import { SkeletonTable } from '@/components/atoms/Skeleton';
import { DataTable } from '@/components/molecules/DataTable';
import { PaginationControls } from '@/components/molecules/TablePagination';
import { useAbility } from '@/hooks/useAbility';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { SummaryDialog } from './SummaryDialog';
import { ReportDraft, deliveryLabels, deliveryErrors } from './ReportDraft';

const tabs = [
  { id: 'pending', label: 'Belum Dikirim' },
  { id: 'review', label: 'Perlu Dicek' },
  { id: 'history', label: 'Riwayat' },
] as const;

type Tab = typeof tabs[number]['id'];
type Report = {
  report_id: string;
  journal_id: string | null;
  report_type: 'session' | 'summary';
  summary_sessions: number[];
  student_name: string;
  parent_name: string | null;
  recipient_phone: string | null;
  recipient_phone_valid: boolean;
  session_number: number | null;
  session_date: string | null;
  draft_state: string;
  delivery_status: string;
  delivery_error: string | null;
  attempt_count: number;
  sent_at: string | null;
  last_attempt_at: string | null;
  can_edit: boolean;
};
type ReportDetail = Report & {
  final_text: string | null;
  attempts: {
    id: string;
    recipient_phone: string;
    message_text: string;
    status: string;
    error_code: string | null;
    created_at: string;
    sent_at: string | null;
    delivered_at: string | null;
    read_at: string | null;
  }[];
};

const dateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
});

function formatTime(value: string | null) {
  return value ? dateTime.format(new Date(value)) + ' WIB' : '—';
}

async function readReports<T>(params: URLSearchParams) {
  const response = await fetch('/api/report-deliveries?' + params, { cache: 'no-store' });
  const body: ApiResponse<T, { pagination?: Pagination }> = await response.json();
  if (!body.success) throw new Error(body.error.message);
  return body;
}

function ReportStatus({ report }: { report: Report }) {
  if (report.delivery_status === 'not_sent') {
    if (!report.recipient_phone_valid) {
      return <Badge variant="amber">{report.recipient_phone ? 'Nomor WA tidak valid' : 'Nomor WA belum tersedia'}</Badge>;
    }
    if (report.draft_state === 'ready') return <Badge variant="emerald">Siap dikirim</Badge>;
    if (['queued', 'running'].includes(report.draft_state)) return <Badge variant="blue">Menunggu draf AI</Badge>;
    if (report.draft_state === 'failed') return <Badge variant="rose">Draf AI gagal</Badge>;
    return <Badge variant="amber">Draf belum siap</Badge>;
  }

  const status = report.delivery_status;
  return (
    <div className="space-y-1">
      <Badge variant={status === 'failed' ? 'rose' : status === 'unknown' ? 'amber' : 'blue'}>
        {deliveryLabels[status] ?? status}
      </Badge>
      {report.delivery_error && <p className="text-slate-600">{deliveryErrors[report.delivery_error] ?? report.delivery_error}</p>}
    </div>
  );
}

function meetingLabel(report: Report) {
  if (report.report_type === 'summary') {
    return 'Rangkuman pertemuan ' + report.summary_sessions.map((number) => 'ke-' + number).join(', ');
  }
  return `Pertemuan ke-${report.session_number}${report.session_date ? ' · ' + report.session_date : ''}`;
}

function ReportDeliveryDetail({ reportId }: { reportId: string }) {
  const query = useQuery({
    queryKey: ['report-deliveries', 'detail', reportId],
    queryFn: async () => (await readReports<ReportDetail>(new URLSearchParams({ id: reportId }))).data,
    refetchInterval: 10_000,
  });
  if (query.isPending) return <p role="status">Memuat detail laporan…</p>;
  if (query.isError) return <p role="alert" className="text-rose-700">{query.error.message}</p>;
  const report = query.data;
  if (!report) return null;

  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1 rounded-xl bg-slate-50 p-3">
        <p className="font-semibold">{report.student_name} · {meetingLabel(report)}</p>
        <p className="text-slate-600">{report.parent_name ?? 'Wali belum tersedia'} · {report.recipient_phone ?? 'Nomor belum tersedia'}</p>
        {report.delivery_status === 'unknown' && (
          <p className="text-amber-800">Periksa chat WhatsApp sebelum mengambil tindakan agar laporan tidak terkirim dua kali.</p>
        )}
      </div>
      {report.can_edit && <ReportDraft journalId={report.journal_id} reportId={report.report_id} />}
      {!report.can_edit && report.final_text && (
        <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3">{report.final_text}</p>
      )}
      {report.attempts.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Riwayat percobaan kirim</h3>
          {report.attempts.map((attempt) => (
            <details key={attempt.id} className="rounded-xl border border-slate-200 p-3">
              <summary className="cursor-pointer">{deliveryLabels[attempt.status] ?? attempt.status} · {formatTime(attempt.created_at)}</summary>
              <div className="mt-2 space-y-1 text-slate-600">
                <p>Tujuan {attempt.recipient_phone}</p>
                {attempt.sent_at && <p>Dikirim {formatTime(attempt.sent_at)}</p>}
                {attempt.delivered_at && <p>Sampai {formatTime(attempt.delivered_at)}</p>}
                {attempt.read_at && <p>Dibaca {formatTime(attempt.read_at)}</p>}
                {attempt.error_code && <p>{deliveryErrors[attempt.error_code] ?? attempt.error_code}</p>}
                <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2">{attempt.message_text}</p>
              </div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}

const emptyReports: Report[] = [];

export default function ReportDeliveriesPage() {
  return <Suspense fallback={<SkeletonTable rows={4} />}><ReportDeliveries /></Suspense>;
}

function ReportDeliveries() {
  const search = useSearchParams();
  const initialStudent = search.get('studentId') ?? '';
  const studentId = search.get('createSummary') === '1' ? '' : initialStudent;
  const client = useQueryClient();
  const { can } = useAbility();
  const allowed = can('read', 'report_deliveries');
  const canCreate = allowed && can('manage', 'report_deliveries');
  const [summaryOpen, setSummaryOpen] = useState(search.get('createSummary') === '1');
  const [tab, setTab] = useState<Tab>(search.get('tab') === 'history' ? 'history' : 'pending');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['report-deliveries', tab, page, pageSize, studentId],
    queryFn: () => readReports<Report[]>(new URLSearchParams({ tab, page: String(page), pageSize: String(pageSize), ...(studentId ? { studentId } : {}) })),
    enabled: allowed,
    refetchInterval: 10_000,
  });
  const pagination = query.data?.meta?.pagination;
  const columns: ColumnDef<Report>[] = [
    { accessorKey: 'student_name', header: 'Siswa', cell: ({ row }) => (
      <div>
        <p className="font-semibold">{row.original.student_name}</p>
        <p className="text-slate-600">{meetingLabel(row.original)}</p>
      </div>
    ) },
    { accessorKey: 'parent_name', header: 'Wali', cell: ({ row }) => row.original.parent_name ?? '—' },
    { id: 'status', header: 'Status WhatsApp', cell: ({ row }) => <ReportStatus report={row.original} /> },
    { id: 'sent', header: 'Waktu kirim', cell: ({ row }) => formatTime(row.original.sent_at ?? row.original.last_attempt_at) },
    { id: 'actions', header: 'Aksi', cell: ({ row }) => (
      <Button size="sm" variant="outline" onClick={() => setSelectedId(row.original.report_id)}>Lihat detail</Button>
    ) },
  ];
  const table = useReactTable({ data: query.data?.data ?? emptyReports, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><MessageCircle className="size-5 text-emerald-700" /> Pengiriman Laporan</h1>
        {canCreate && <Button size="sm" onClick={() => setSummaryOpen(true)}>Buat Rangkuman</Button>}
      </div>
      {!allowed ? <p>Menu ini memerlukan izin melihat pengiriman laporan.</p> : (
        <Card className="space-y-3 overflow-hidden p-3">
          <div role="group" aria-label="Filter pengiriman" className="flex flex-wrap gap-2">
            {tabs.map(({ id, label }) => (
              <Button key={id} size="sm" variant={tab === id ? 'primary' : 'outline'} aria-pressed={tab === id}
                onClick={() => { setTab(id); setPage(1); }}>{label}</Button>
            ))}
          </div>
          {query.isPending ? <SkeletonTable rows={4} /> : query.isError ? (
            <div role="alert" className="space-y-2 text-rose-700">
              <p>{query.error.message}</p>
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Coba lagi</Button>
            </div>
          ) : (
            <>
              <DataTable table={table} emptyMessage="Belum ada laporan pada daftar ini." />
              {pagination && <PaginationControls
                pageIndex={pagination.page - 1} pageSize={pagination.pageSize}
                totalPages={pagination.totalPages} totalRows={pagination.total}
                canGoBack={pagination.hasPreviousPage} canGoForward={pagination.hasNextPage}
                onPageChange={(index) => setPage(index + 1)}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
              />}
            </>
          )}
        </Card>
      )}
      {canCreate && summaryOpen && (
        <SummaryDialog initialStudent={initialStudent} onClose={() => setSummaryOpen(false)}
          onCreated={(id) => {
            setSummaryOpen(false);
            setTab('pending');
            setPage(1);
            setSelectedId(id);
            void client.invalidateQueries({ queryKey: ['report-deliveries'] });
          }} />
      )}
      {allowed && selectedId && (
        <Modal isOpen onClose={() => setSelectedId(null)} title="Detail Pengiriman Laporan" icon={MessageCircle}>
          <ReportDeliveryDetail key={selectedId} reportId={selectedId} />
        </Modal>
      )}
    </div>
  );
}
