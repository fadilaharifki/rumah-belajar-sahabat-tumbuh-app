import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Edit3, Trash2 } from 'lucide-react';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import type { RoleItem } from '@/stores/useRoleStore';
import { ownerRoleId } from './Components/RoleFormModal';

export function useRoleColumns(onEdit: (role: RoleItem) => void, onDelete: (id: string) => void, deleting: boolean) {
  return useMemo<ColumnDef<RoleItem>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
          >
            <span>Nama Peran (Role)</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600 font-bold" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600 font-bold" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => (
          <div className="font-semibold text-slate-900 text-sm">{info.getValue() as string}</div>
        )
      },
      {
        accessorKey: 'description',
        header: 'Deskripsi Hak Akses',
        cell: (info) => <div className="text-slate-600 text-xs">{info.getValue() as string}</div>
      },
      {
        accessorKey: 'permissions',
        header: 'Total Izin Terpasang',
        cell: (info) => {
          const perms = (info.getValue() as string[]) || [];
          return (
            <Badge variant={perms.length > 10 ? 'emerald' : 'amber'} size="sm">
              ⚡ {perms.length} CRUD Abilities
            </Badge>
          );
        }
      },
      {
        id: 'actions',
        header: () => <div className="text-right">Aksi & Edit Peran</div>,
        cell: (info) => (
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onEdit(info.row.original)}
              className="text-xs font-semibold"
            >
              <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit Peran & Ability
            </Button>

            {info.row.original.id !== ownerRoleId && (
              <button
                onClick={() => onDelete(info.row.original.id)}
                disabled={deleting}
                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                title="Hapus Role"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )
      }
    ],
    [onEdit, onDelete, deleting]
  );
}
