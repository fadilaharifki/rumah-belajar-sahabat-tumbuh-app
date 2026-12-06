import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronRight, Eye, MessageCircle } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import type { TeacherHonorEntry, TeacherPayrollItem } from '@/hooks/queries/useGuruQueries';
import { formatPendingHonorStatus, formatRupiah, formatWaUrl } from '@/utils/formatters';

export function usePayrollColumns(month: string, onOpen: (item: TeacherPayrollItem) => void) {
  return useMemo<ColumnDef<TeacherPayrollItem>[]>(() => [
    {
      accessorKey: 'name', header: 'Nama Pengajar',
      cell: ({ row: { original: item } }) => (
        <div className="flex min-w-0 max-w-[200px] items-center gap-2.5">
          <Avatar src={item.photo_url} name={item.name} size="sm" className="shrink-0" />
          <div className="min-w-0">
            <div className="truncate font-bold text-slate-900 group-hover:text-emerald-700" title={item.name}>{item.name}</div>
            <div className="truncate font-mono text-[10px] text-slate-500" title={item.email ?? undefined}>{item.email}</div>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'phone', header: 'Kontak WhatsApp',
      cell: ({ row: { original: item } }) => item.phone ? (
        <a href={formatWaUrl(item.phone)} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()}
          className="flex items-center gap-1.5 font-mono font-semibold text-emerald-700 hover:text-emerald-900"
          title="Chat langsung via WhatsApp">
          <MessageCircle className="size-3.5 shrink-0" />
          <span className="underline">{item.phone}</span>
        </a>
      ) : '—',
    },
    { accessorKey: 'status', header: 'Status' },
    {
      accessorKey: 'total_sessions', header: `Sesi Masuk Rekap (${month})`,
      cell: ({ row: { original: item } }) => (
        <>
          <Badge variant="emerald" size="sm">{item.total_sessions} Sesi</Badge>
          {item.missing_rate_sessions > 0 && <div className="mt-1 text-[10px] text-amber-700">{item.missing_rate_sessions} tanpa tarif</div>}
        </>
      ),
    },
    { accessorKey: 'total_pay', header: 'Total Honor Terakumulasi', cell: ({ row }) => formatRupiah(row.original.total_pay) },
    {
      id: 'actions', header: 'Detail & Struk',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={(event) => { event.stopPropagation(); onOpen(row.original); }}
          className="text-xs group-hover:bg-emerald-600 group-hover:text-white">
          <Eye className="mr-1 size-3.5" /> Rincian Sesi <ChevronRight className="ml-0.5 size-3.5" />
        </Button>
      ),
    },
  ], [month, onOpen]);
}

export function honorEntryApproved(status: string) {
  return status === 'Valid' || status === 'ManualVerified';
}

export function useHonorEntryColumns(paid: boolean) {
  return useMemo<ColumnDef<TeacherHonorEntry>[]>(() => [
    { accessorKey: 'date', header: 'Tanggal' },
    { accessorKey: 'student_name', header: 'Siswa / Kelas' },
    {
      id: 'time', header: 'Jam Masuk - Keluar',
      cell: ({ row: { original: item } }) => item.kind === 'group' ? item.check_in : `${item.check_in} - ${item.check_out || '—'}`,
    },
    {
      accessorKey: 'duration_minutes', header: 'Durasi',
      cell: ({ row: { original: item } }) => item.kind === 'group' ? '—' : `${item.duration_minutes || 60}m`,
    },
    {
      accessorKey: 'honor_amount', header: 'Honor Per Sesi',
      cell: ({ row: { original: item } }) => honorEntryApproved(item.status) ? (
        <span className="text-emerald-800">
          {item.honor_amount == null ? (paid ? '—' : 'Tarif belum diatur') : formatRupiah(item.honor_amount)}
        </span>
      ) : (
        <div>
          <span className="block font-mono text-xs text-slate-400 line-through">Rp 0</span>
          <span className="text-[10px] font-semibold text-amber-700">{formatPendingHonorStatus(item.status)}</span>
        </div>
      ),
    },
  ], [paid]);
}
