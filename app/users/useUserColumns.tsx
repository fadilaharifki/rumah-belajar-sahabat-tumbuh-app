import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Mail, Power } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { Select, type SelectOption } from '@/components/atoms/Select';
import type { UserAccountItem } from '@/hooks/queries/useUsersQueries';

export function useUserColumns({ roleOptions, rolePlaceholder, handleSingleRoleChange, handleToggleStatus }: {
  roleOptions: SelectOption[];
  rolePlaceholder: string;
  handleSingleRoleChange: (userId: string, roleId: string) => void;
  handleToggleStatus: (user: UserAccountItem) => void;
}) {
  return useMemo<ColumnDef<UserAccountItem>[]>(
    () => [
      {
        accessorKey: 'full_name',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
          >
            <span>Nama & Email Pengguna</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => {
          const userName = (info.getValue() as string) || info.row.original.email?.split('@')[0] || 'Pengguna';
          const avatarUrl = info.row.original.avatar_url;
          return (
            <div className="flex items-center gap-3 min-w-0 max-w-[220px]">
              <Avatar name={userName} src={avatarUrl} size="md" className="shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 text-sm truncate" title={userName}>{userName}</div>
                <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 min-w-0">
                  <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate" title={info.row.original.email}>{info.row.original.email}</span>
                </div>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: 'category',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
          >
            <span>Kategori Entitas</span>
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
          <Badge variant={info.getValue() === 'Pemilik' ? 'amber' : 'emerald'} size="sm">
            {info.getValue() as string}
          </Badge>
        )
      },
      {
        accessorKey: 'role_id',
        header: 'Peran Akun (Assigned Role)',
        cell: (info) => (
          <div className="w-56">
            <Select
              options={roleOptions}
              placeholder={rolePlaceholder}
              disabled={roleOptions.length === 0}
              value={info.getValue() as string}
              onChange={(val) => handleSingleRoleChange(info.row.original.id, val)}
              isSearchable
              isClearable={false}
            />
          </div>
        )
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center justify-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer w-full text-center"
          >
            <span>Status Akun</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => {
          const isAktif = info.getValue() === 'Aktif';
          return (
            <div className="text-center">
              <button
                type="button"
                onClick={() => handleToggleStatus(info.row.original)}
                title={isAktif ? 'Klik untuk menonaktifkan akun' : 'Klik untuk mengaktifkan akun'}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition transform active:scale-95 cursor-pointer shadow-2xs ${
                  isAktif
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-rose-100 hover:text-rose-800 hover:border-rose-300'
                    : 'bg-slate-100 text-slate-600 border border-slate-300 hover:bg-emerald-100 hover:text-emerald-800 hover:border-emerald-300'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{isAktif ? '● Aktif' : '○ Nonaktif'}</span>
              </button>
            </div>
          );
        }
      }
    ],
    [roleOptions, rolePlaceholder, handleSingleRoleChange, handleToggleStatus]
  );
}
