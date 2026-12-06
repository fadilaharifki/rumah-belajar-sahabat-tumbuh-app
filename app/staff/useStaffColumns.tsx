import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Edit3, Key, Mail, Phone, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import type { ManagementStaffItem } from '@/hooks/queries/useStaffQueries';

type StaffColumnActions = {
  onEdit?: (item: ManagementStaffItem) => void;
  onDelete?: (item: ManagementStaffItem) => void;
  deleting: boolean;
  onReset?: (item: ManagementStaffItem) => void;
};

export function useStaffColumns({
  onEdit, onDelete, deleting, onReset,
}: StaffColumnActions) {
  return useMemo<ColumnDef<ManagementStaffItem>[]>(() => [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Nama Staff</span>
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
          <div className="font-semibold text-slate-900 text-sm group-hover:text-emerald-700 transition truncate min-w-0" title={info.getValue() as string}>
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
          <span>Kontak (Email & HP)</span>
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
          <div className="text-slate-800 font-semibold flex items-center gap-1.5 min-w-0">
            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate" title={info.getValue() as string}>{info.getValue() as string}</span>
          </div>
          <div className="text-slate-500 text-[11px] flex items-center gap-1.5 min-w-0">
            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{info.row.original.phone}</span>
          </div>
        </div>
      )
    },
    {
      accessorKey: 'role_name',
      header: 'Assigned Role (Peran)',
      cell: (info) => {
        const roleLabel = info.row.original.role_name;
        return (
          <Badge
            variant={info.row.original.role_id === '11111111-1111-1111-1111-000000000001' ? 'amber' : 'emerald'}
            size="md"
          >
            {roleLabel}
          </Badge>
        );
      }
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
              title="Reset Password Staff (Generate Password Baru)"
            >
              <Key className="w-4 h-4" />
            </button>
          )}

          {onEdit && (
            <button
              onClick={() => onEdit(info.row.original)}
              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              title="Edit Data Staff"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}

          {onDelete && info.row.original.role_id !== '11111111-1111-1111-1111-000000000001' && (
            <button
              onClick={() => onDelete(info.row.original)}
              disabled={deleting}
              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
              title="Hapus Data Staff"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      )
    },
  ], [onEdit, onDelete, deleting, onReset]);
}
