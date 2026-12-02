import { CheckCircle2, Clock, ShieldCheck, AlertTriangle, X, Check, AlertCircle, Edit3, Trash2, Hash, Sparkles, Eye, BookOpen } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/molecules/DataTable';
import { TablePagination } from '@/components/molecules/TablePagination';
import { Card } from '@/components/atoms/Card';
import { GroupMeetingStatus } from '@/components/organisms/GroupMeetingAttendance';
import { useAbility } from '@/hooks/useAbility';
import { useAuthStore } from '@/stores/useAuthStore';
import { GroupAttendanceActions } from './GroupAttendanceActions';
import { getPlainTextSnippet, type AttendanceListProps } from './attendance-list-utils';
import type { Pagination } from '@/lib/api-response';

const columnClasses = {
  date: { cell: 'font-mono' },
  teacher: { cell: 'max-w-[150px]' },
  student: { cell: 'max-w-[150px]' },
  journal: { cell: 'max-w-xs' },
  status: { header: 'text-center', cell: 'text-center whitespace-nowrap' },
  actions: { header: 'text-right', cell: 'text-right whitespace-nowrap' },
};

type Props = AttendanceListProps & {
  pagination?: Pagination;
  page: number;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  onPageChange: (page: number) => void;
};

export function AttendanceDesktop({
  rows, activeTab, monthLabel, groupRevisionCounts, approvalPending, onOpenGroup, onDeleteGroup,
  onViewLog, onEditLog, onApprove, onReject, onManualVerify, onDelete,
  pagination, page, pageSize, onPageChange, onPageSizeChange,
}: Props) {
  const { can } = useAbility();
  const user = useAuthStore((state) => state.user);

  const columns: ColumnDef<AttendanceListProps['rows'][number]>[] = [
    {
      id: 'date',
      header: 'Tanggal & Jam',
      cell: ({ row: { original } }) => {
        if (original.kind === 'group') {
          const { meeting } = original;
          return (
            <>
              <p className="font-bold text-slate-900">{meeting.meeting_date}</p>
              <p className="text-[11px] text-slate-500">{meeting.start_time.slice(0, 5)} WIB</p>
            </>
          );
        }
        const { item } = original;
        return (
          <>
            <div className="font-bold text-slate-900">{item.date}</div>
            <div className="text-[11px] text-slate-500 font-medium">{item.check_in} WIB ({item.duration_minutes || 60}m)</div>
          </>
        );
      },
    },
    {
      id: 'teacher',
      header: 'Pengajar',
      cell: ({ row: { original } }) => {
        if (original.kind === 'group') {
          const { meeting } = original;
          return (
            <div className="flex items-center gap-2">
              <Avatar name={meeting.teacher_name} size="sm" className="shrink-0" />
              <span className="font-bold text-slate-900">{meeting.teacher_name}</span>
            </div>
          );
        }
        const { item } = original;
        return (
          <div className="flex items-center gap-2 min-w-0">
            <Avatar src={item.teacher_photo} name={item.teacher_name} size="sm" className="shrink-0" />
            <span className="font-bold text-slate-900 truncate" title={item.teacher_name}>{item.teacher_name}</span>
          </div>
        );
      },
    },
    {
      id: 'student',
      header: 'Siswa / Kelas',
      cell: ({ row: { original } }) => {
        if (original.kind === 'group') {
          const { meeting } = original;
          return (
            <>
              <p className="font-bold text-slate-900">{meeting.title}</p>
              <Badge size="sm" variant="blue" className="mt-1">Kelompok</Badge>
            </>
          );
        }
        const { item } = original;
        return (
          <div className="flex items-center gap-2 min-w-0">
            <Avatar src={item.student_avatar} name={item.student_name} size="sm" className="shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-slate-900 truncate" title={item.student_name}>{item.student_name}</div>
              {item.group_meeting_id && <span className="text-[10px] text-slate-500">Kelas kelompok</span>}
              <span className="text-[10px] text-amber-800 font-bold block truncate">{item.student_grade}</span>
            </div>
          </div>
        );
      },
    },
    {
      id: 'journal',
      header: 'Jurnal & Laporan',
      cell: ({ row: { original } }) => {
        if (original.kind === 'group') {
          const { meeting } = original;
          return (
            <p>{meeting.students.filter((student) => student.attendance_id).length} dari {meeting.students.length} hadir</p>
          );
        }
        const { item } = original;
        return (
          item.session_log ? (
            <div
              onClick={() => onViewLog(item)}
              className="space-y-0.5 cursor-pointer hover:bg-emerald-50/50 p-1.5 rounded-xl transition border border-transparent hover:border-emerald-200"
              title="Klik untuk lihat detail laporan"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-bold text-[9px] bg-emerald-100 text-emerald-900">
                  <Hash className="w-2.5 h-2.5" /> ke-{item.session_log.session_number || 1}
                </span>
                <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-0.5">
                  <Eye className="w-3 h-3" /> Detail
                </span>
              </div>
              <div className="space-y-1 text-xs pt-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <p className="text-slate-800 font-medium line-clamp-1 truncate text-xs">
                    {getPlainTextSnippet(item.session_log.activities) || 'Belum ada materi'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                  <p className="text-emerald-950 font-medium italic line-clamp-1 truncate text-[11px]">
                    {getPlainTextSnippet(item.session_log.results_recommendations) || 'Belum ada evaluasi'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={() => onEditLog(item)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${item.status === 'NeedRevision'
                ? 'bg-orange-100 text-orange-900 hover:bg-orange-200 border border-orange-300'
                : item.status === 'Invalid'
                  ? 'bg-rose-100 text-rose-900 hover:bg-rose-200 border border-rose-300'
                  : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                }`}
            >
              <Edit3 className="w-3 h-3" />
              <span>{item.status === 'NeedRevision' ? '✏️ Revisi Laporan' : item.status === 'Invalid' ? 'Tolak (Invalid)' : '+ Isi Laporan'}</span>
            </button>
          )
        );
      },
    },
    {
      id: 'status',
      header: 'Status Sesi',
      cell: ({ row: { original } }) => {
        if (original.kind === 'group') {
          const { meeting } = original;
          return (
            <GroupMeetingStatus meeting={meeting} revisionCount={groupRevisionCounts?.[meeting.id] ?? 0} />
          );
        }
        const { item } = original;
        return (
          item.status === 'Valid' ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              <span>Valid</span>
            </span>
          ) : item.status === 'ManualVerified' ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-300">
              <ShieldCheck className="w-3 h-3 text-blue-600" />
              <span>Manual</span>
            </span>
          ) : item.status === 'PendingApproval' ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
              <Clock className="w-3 h-3 text-amber-700" />
              <span>Menunggu Approval</span>
            </span>
          ) : item.status === 'NeedRevision' ? (
            <div className="inline-flex flex-col items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-900 border border-orange-300">
                <AlertCircle className="w-3 h-3 text-orange-600" />
                <span>Perlu Revisi</span>
              </span>
              {item.approval_notes && (
                <div className="text-[10px] text-orange-900 bg-orange-50 border border-orange-200 px-2 py-1 rounded-lg text-left max-w-[210px] whitespace-normal leading-tight shadow-2xs">
                  <strong className="block text-orange-950 font-bold">Catatan Revisi:</strong>
                  <span className="line-clamp-2">{item.approval_notes}</span>
                </div>
              )}
            </div>
          ) : item.status === 'Invalid' ? (
            <div className="inline-flex flex-col items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-300">
                <AlertTriangle className="w-3 h-3 text-rose-600" />
                <span>Tidak Valid</span>
              </span>
              {item.approval_notes && (
                <div className="text-[10px] text-rose-800 bg-rose-50 border border-rose-200 px-2 py-1 rounded-lg text-left max-w-[210px] whitespace-normal leading-tight shadow-2xs">
                  <strong className="block text-rose-900 font-bold">Alasan Penolakan:</strong>
                  <span className="line-clamp-2">{item.approval_notes}</span>
                </div>
              )}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
              <Clock className="w-3 h-3 text-slate-500" />
              <span>Check-In</span>
            </span>
          )
        );
      },
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row: { original } }) => {
        if (original.kind === 'group') {
          const { meeting } = original;
          return (
            <GroupAttendanceActions meeting={meeting} onOpen={onOpenGroup}
              onDelete={onDeleteGroup} />
          );
        }
        const { item } = original;
        return (
          <div className="flex items-center justify-end gap-1">
            {/* Quick Approver Actions */}
            {can('approve', 'attendance') && (
              <>
                {user?.teacher_id && user.teacher_id === item.teacher_id ? (
                  <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded" title="Guru tidak bisa meng-approve laporannya sendiri">
                    Perlu ACC Pemilik
                  </span>
                ) : (
                  <>
                    {item.status !== 'Valid' && item.session_log && (
                      <button
                        onClick={() => onApprove(item)}
                        disabled={approvalPending}
                        className="p-1 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer shadow-xs transition"
                        title="Setujui Laporan Evaluasi (Valid)"
                      >
                        <Check className="w-3.5 h-3.5" /> ACC
                      </button>
                    )}
                    {item.status !== 'Invalid' && item.session_log && (
                      <button
                        onClick={() => onReject(item)}
                        className="p-1 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition"
                        title="Tolak Laporan Evaluasi (Tidak Valid)"
                      >
                        <X className="w-3.5 h-3.5" /> Tolak
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {item.session_log && (
              <button
                onClick={() => onViewLog(item)}
                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                title="Lihat Detail Laporan"
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
            {item.status !== 'Valid' && item.status !== 'ManualVerified' && can('update', 'attendance') && !can('approve', 'attendance') && (
              <button
                onClick={() => onManualVerify(item)}
                className="p-1 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                title="Validasi Manual Admin"
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => onEditLog(item)}
              className="p-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              title="Edit Laporan"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            {can('delete', 'attendance') && (
              <button
                onClick={() => onDelete(item)}
                className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                title="Hapus Presensi"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      },
    },
  ];
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.kind === 'group' ? `group-${row.meeting.id}` : row.item.id,
    manualPagination: true,
    rowCount: pagination?.total ?? 0,
    state: { pagination: { pageIndex: page - 1, pageSize } },
    onPaginationChange: (updater) => {
      const previous = { pageIndex: page - 1, pageSize };
      const next = typeof updater === 'function' ? updater(previous) : updater;
      if (next.pageSize !== previous.pageSize) onPageSizeChange(next.pageSize);
      else onPageChange(next.pageIndex + 1);
    },
  });
  const emptyMessage = {
    all: `Belum ada rekaman presensi pada periode ${monthLabel}.`,
    pending_approval: `Tidak ada sesi yang menunggu approval di periode ${monthLabel}.`,
    need_report: `Tidak ada sesi yang menunggu laporan di periode ${monthLabel}.`,
    valid: `Belum ada sesi valid di periode ${monthLabel}.`,
    invalid: `Tidak ada laporan yang ditolak di periode ${monthLabel}.`,
    revision: `Tidak ada laporan yang perlu direvisi di periode ${monthLabel}.`,
  }[activeTab];

  return (
    <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-sm">
      <DataTable
        table={table}
        emptyMessage={emptyMessage}
        columnClasses={columnClasses}
        getRowClassName={(row) => row.kind === 'group'
          ? 'bg-emerald-50/20 hover:bg-emerald-50/40'
          : 'transition hover:bg-emerald-50/20'}
      />
      {pagination && <TablePagination table={table} />}
    </Card>
  );
}
