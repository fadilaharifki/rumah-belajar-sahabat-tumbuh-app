import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import type { LearningGroup } from './GroupSchedules';

export function useGroupColumns(onOpen: (id: string) => void, onArchiveGroup?: (group: LearningGroup) => void) {
  return useMemo<ColumnDef<LearningGroup>[]>(() => [
    { accessorKey: 'title', header: 'Kelompok', cell: ({ row }) => <strong>{row.original.title}</strong> },
    { accessorKey: 'teacher_name', header: 'Guru' },
    {
      id: 'schedule',
      header: 'Jadwal',
      cell: ({ row: { original: group } }) => group.weekly_slots.length ? group.weekly_slots.map((slot) => (
        <div key={slot.day + slot.time} className="whitespace-nowrap">{slot.day}, {slot.time.slice(0, 5)} WIB</div>
      )) : 'Belum dijadwalkan',
    },
    {
      id: 'members',
      header: 'Anggota saat ini',
      cell: ({ row }) => row.original.students.filter((member) => member.active !== false).length,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row: { original: group } }) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button variant="outline" size="sm" onClick={() => onOpen(group.id)}>Lihat detail</Button>
          {onArchiveGroup && (
            <Button variant="ghost" size="sm" className="w-9 px-0 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              title="Arsipkan kelompok" aria-label={`Arsipkan ${group.title}`} onClick={() => onArchiveGroup(group)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
  ], [onOpen, onArchiveGroup]);
}
