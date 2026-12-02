import { Trash2 } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import type { GroupMeeting } from '@/hooks/queries/usePresensiQueries';

export function GroupAttendanceActions({ meeting, onOpen, onDelete }: {
  meeting: GroupMeeting;
  onOpen: (id: string) => void;
  onDelete?: (meeting: GroupMeeting) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => onOpen(meeting.id)}>
        Lihat peserta
      </Button>
      {onDelete && meeting.can_record && (
        <button type="button" aria-label={`Hapus presensi ${meeting.title}`} title="Hapus presensi kelompok"
          className="cursor-pointer rounded-lg p-1.5 text-rose-600 hover:bg-rose-50" onClick={() => onDelete(meeting)}>
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
