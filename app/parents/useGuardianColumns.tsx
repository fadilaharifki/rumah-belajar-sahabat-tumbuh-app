import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Edit3, GraduationCap, Key, Mail, MapPin, MessageCircle, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import type { WaliItem } from '@/hooks/queries/useWaliQueries';
import { formatWaUrl } from '@/utils/formatters';

type GuardianColumnActions = {
  onEdit?: (item: WaliItem) => void;
  onDelete?: (item: WaliItem) => void;
  deleting: boolean;
  onReset?: (item: WaliItem) => void;
};

export function useGuardianColumns({
  onEdit, onDelete, deleting, onReset,
}: GuardianColumnActions) {
  return useMemo<ColumnDef<WaliItem>[]>(() => [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Nama Wali / Orang Tua</span>
          {column.getIsSorted() === 'asc' ? (
            <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
          ) : column.getIsSorted() === 'desc' ? (
            <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-400" />
          )}
        </button>
      ),
      cell: (info) => (
        <div className="flex items-center gap-3 min-w-0 max-w-[220px]">
          <Avatar name={info.getValue() as string} src={info.row.original.avatar_url} size="md" className="shrink-0" />
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-sm group-hover:text-emerald-700 transition truncate" title={info.getValue() as string}>
              {info.getValue() as string}
            </div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 min-w-0">
              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate max-w-[170px]" title={info.row.original.address}>{info.row.original.address}</span>
            </div>
          </div>
        </div>
      )
    },
    {
      accessorKey: 'phone',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Kontak (No. WA & Email)</span>
          {column.getIsSorted() === 'asc' ? (
            <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
          ) : column.getIsSorted() === 'desc' ? (
            <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-400" />
          )}
        </button>
      ),
      cell: (info) => (
        <div className="space-y-0.5 min-w-0 max-w-[200px]">
          <a
            href={formatWaUrl(info.getValue() as string)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-emerald-700 hover:text-emerald-900 text-xs flex items-center gap-1.5 transition min-w-0"
            title="Chat langsung via WhatsApp"
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="underline decoration-emerald-300 underline-offset-2 truncate">{info.getValue() as string}</span>
          </a>
          <a
            href={`mailto:${info.row.original.email}`}
            className="text-slate-500 hover:text-emerald-700 text-[11px] flex items-center gap-1.5 font-mono transition min-w-0"
          >
            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate" title={info.row.original.email ?? undefined}>{info.row.original.email}</span>
          </a>
        </div>
      )
    },
    {
      accessorKey: 'children_count',
      header: 'Jumlah Anak Bimbingan',
      cell: (info) => (
        <div className="flex items-center gap-1.5">
          <Badge variant="amber" size="md" className="flex items-center gap-1">
            <GraduationCap className="w-3.5 h-3.5 text-amber-800" />
            <span>{info.getValue() as number} Anak</span>
          </Badge>
        </div>
      )
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Aksi</div>,
      cell: (info) => (
        <div className="flex items-center justify-end gap-1">
          {onReset && (
            <button
              onClick={() => onReset(info.row.original)}
              className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer"
              title="Reset Password Wali (Generate Password Baru)"
            >
              <Key className="w-4 h-4" />
            </button>
          )}

          {onEdit && (
            <button
              onClick={() => onEdit(info.row.original)}
              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              title="Edit Data Wali"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}

          {onDelete && (
            <button
              onClick={() => onDelete(info.row.original)}
              disabled={deleting}
              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
              title="Hapus Data Wali"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      )
    },
  ], [onEdit, onDelete, deleting, onReset]);
}
