import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, ClipboardList, Edit3, Eye, Phone, RotateCcw, Trash2, User } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import type { StudentItem } from '@/hooks/queries/useSiswaQueries';
import { Button } from '@/components/atoms/Button';
import { formatWaUrl } from '@/utils/formatters';

type StudentColumnActions = {
  onEdit?: (item: StudentItem) => void;
  onDelete?: (item: StudentItem) => void;
  deleting: boolean;
  onOpen: (item: StudentItem) => void;
  onDiagnosis: (item: StudentItem) => void;
  onUpdateStatus?: (input: { id: string; status: 'Aktif' | 'Nonaktif' }) => Promise<unknown>;
  onRestore?: (id: string) => Promise<unknown>;
  updating: boolean;
  restoring: boolean;
};

export function useStudentColumns({
  onEdit, onDelete, deleting, onOpen, onDiagnosis, onUpdateStatus, onRestore, updating, restoring,
}: StudentColumnActions) {
  return useMemo<ColumnDef<StudentItem>[]>(() => [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Siswa Bimbingan</span>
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
            <div className="text-[11px] text-slate-400 font-mono truncate">ID: {info.row.original.id}</div>
          </div>
        </div>
      )
    },
    {
      accessorKey: 'grade',
      header: ({ column }) => (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
        >
          <span>Tingkat / Jenjang</span>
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
        <Badge variant="amber" size="md">
          {info.getValue() as string}
        </Badge>
      )
    },
    {
      accessorKey: 'parent_name',
      header: 'Nama Orang Tua & Kontak WA',
      cell: (info) => (
        <div className="space-y-0.5 min-w-0 max-w-[200px]">
          <div className="font-semibold text-slate-900 flex items-center gap-1 text-xs min-w-0">
            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate" title={info.getValue() as string || 'Belum Ditautkan'}>
              {info.getValue() as string || 'Belum Ditautkan'}
            </span>
          </div>
          <a
            href={formatWaUrl(info.row.original.parent_phone)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[11px] text-emerald-700 font-mono font-bold flex items-center gap-1 hover:text-emerald-900 transition"
          >
            <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
            <span>{info.row.original.parent_phone}</span>
          </a>
        </div>
      )
    },
    {
      accessorKey: 'status',
      header: 'Status Siswa',
      cell: (info) => {
        const st = (info.getValue() as string) || 'Aktif';
        const isDeleted = Boolean(info.row.original.is_deleted || info.row.original.deleted_at);

        if (isDeleted) {
          return (
            <div className="space-y-1">
              <Badge variant="rose" size="sm">
                Terhapus
              </Badge>
              {info.row.original.deleted_at && (
                <span className="text-[10px] text-slate-400 block font-mono">
                  {new Date(info.row.original.deleted_at).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short'
                  })}
                </span>
              )}
            </div>
          );
        }

        return (
          <div className="space-y-1">
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                if (!onUpdateStatus) return;
                const nextStatus = st === 'Aktif' ? 'Nonaktif' : 'Aktif';
                await onUpdateStatus({
                  id: info.row.original.id,
                  status: nextStatus
                });
              }}
              disabled={updating || !onUpdateStatus}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer border shadow-2xs group/btn ${st === 'Aktif'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 hover:border-emerald-400'
                : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                }`}
              title={`Klik tombol ini untuk mengubah status menjadi ${st === 'Aktif' ? 'Nonaktif' : 'Aktif'}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${st === 'Aktif' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
              />
              <span>{st}</span>
            </button>
            {st === 'Nonaktif' && (
              <span className="text-[10px] text-amber-700 font-medium block">
                ⚠️ Jadwal disembunyikan
              </span>
            )}
          </div>
        );
      }
    },
    {
      id: 'actions',
      header: () => <div className="text-right">Aksi & Detail</div>,
      cell: (info) => {
        const isDeleted = Boolean(info.row.original.is_deleted || info.row.original.deleted_at);

        return (
          <div className="flex items-center justify-end gap-1">
            {isDeleted ? (
              onRestore && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await onRestore(info.row.original.id);
                  }}
                  disabled={restoring}
                  className="text-xs text-emerald-700 hover:bg-emerald-50 border-emerald-300 font-bold"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Pulihkan
                </Button>
              )
            ) : (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDiagnosis(info.row.original);
                  }}
                  className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                  title="Lihat Diagnosa Awal Siswa"
                >
                  <ClipboardList className="w-4 h-4 text-amber-600" />
                </button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(info.row.original);
                  }}
                  className="text-xs group-hover:bg-emerald-600 group-hover:text-white group-hover:border-emerald-600 transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 mr-1" /> Detail <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                </Button>

                {onEdit && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(info.row.original);
                    }}
                    className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                    title="Edit Data Siswa"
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
                    title="Hapus / Nonaktifkan Data Siswa"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
          </div>
        );
      }
    },
  ], [onEdit, onDelete, deleting, onOpen, onDiagnosis, onUpdateStatus, onRestore, updating, restoring]);
}
