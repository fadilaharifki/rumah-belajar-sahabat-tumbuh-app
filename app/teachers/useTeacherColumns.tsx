import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Edit3, Eye, Key, Mail, MessageCircle, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import type { TeacherItem } from '@/hooks/queries/useGuruQueries';
import { formatWaUrl } from '@/utils/formatters';

type TeacherColumnActions = {
  onOpen: (teacher: TeacherItem) => void;
  onEdit?: (teacher: TeacherItem) => void;
  onReset?: (teacher: TeacherItem) => void;
  onDelete?: (teacher: TeacherItem) => void;
  deleting: boolean;
};

export function useTeacherColumns({
  onOpen, onEdit, onReset, onDelete, deleting,
}: TeacherColumnActions): ColumnDef<TeacherItem>[] {
  return useMemo<ColumnDef<TeacherItem>[]>(() => [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Foto & Nama Guru</span>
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
        <div className="flex items-center gap-3 min-w-0 max-w-[200px]">
          <Avatar src={info.row.original.photo_url || info.row.original.avatar_url} name={info.getValue() as string} size="md" className="shrink-0" />
          <div className="font-bold text-slate-900 text-sm group-hover:text-emerald-700 transition truncate min-w-0" title={info.getValue() as string}>
            {info.getValue() as string}
          </div>
        </div>
      )
    },
    {
      accessorKey: 'email',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Kontak (Email & WA)</span>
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
            href={`mailto:${info.getValue()}`}
            className="text-slate-800 font-semibold flex items-center gap-1.5 hover:text-emerald-700 transition min-w-0"
            onClick={(e) => e.stopPropagation()}
          >
            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate" title={info.getValue() as string}>{info.getValue() as string}</span>
          </a>
          <a
            href={formatWaUrl(info.row.original.phone)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-700 hover:text-emerald-900 font-semibold flex items-center gap-1.5 text-[11px] font-mono transition min-w-0"
            onClick={(e) => e.stopPropagation()}
            title="Chat langsung via WhatsApp"
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="underline decoration-emerald-300 underline-offset-2 truncate">{info.row.original.phone}</span>
          </a>
        </div>
      )
    },
    {
      accessorKey: 'subjects',
      header: 'Bidang / Subjek',
      cell: (info) => {
        const raw = info.getValue() as string[];
        const subs = Array.isArray(raw) && raw.length > 0 ? raw : ['Umum', 'Pendampingan'];
        return (
          <div className="flex flex-wrap gap-1">
            {subs.map((sub) => (
              <Badge key={sub} variant="slate" size="sm">
                {sub}
              </Badge>
            ))}
          </div>
        );
      }
    },
    {
      id: 'supervisor',
      header: 'Supervisor Pembimbing',
      cell: ({ row }) => {
        const supervisorName = row.original.supervisor_name;
        return (
          <div className="flex items-center gap-1.5">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${supervisorName ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-slate-100 text-slate-600'}`}>
              {supervisorName || 'Pemilik Langsung'}
            </span>
          </div>
        );
      }
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Aksi & Detail</div>,
      cell: (info) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(info.row.original);
            }}
            className="text-xs group-hover:bg-emerald-600 group-hover:text-white group-hover:border-emerald-600 transition"
          >
            <Eye className="w-3.5 h-3.5 mr-1" /> Lihat Detail <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
          </Button>

          {onReset && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onReset(info.row.original);
              }}
              className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer"
              title="Reset Password Guru (Generate Password Baru)"
            >
              <Key className="w-4 h-4" />
            </button>
          )}

          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(info.row.original);
              }}
              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              title="Edit Data Guru"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}

          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(info.row.original);
              }}
              disabled={deleting}
              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
              title="Hapus Data Guru"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      )
    },
  ], [onOpen, onEdit, onReset, onDelete, deleting]);
}
