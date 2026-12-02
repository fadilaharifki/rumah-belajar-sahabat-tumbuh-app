import type { GroupMeeting, PresensiItem } from '@/hooks/queries/usePresensiQueries';
import type { AttendanceFilter } from '@/lib/attendance-filters';

export function getPlainTextSnippet(htmlText?: string): string {
  if (!htmlText) return '';
  return htmlText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function mergeAttendanceRows(attendance: PresensiItem[], meetings: GroupMeeting[]) {
  return [
    ...attendance.map((item) => ({
      kind: 'attendance' as const, date: item.date, time: item.check_in ?? '', item
    })),
    ...meetings.map((meeting) => ({
      kind: 'group' as const, date: meeting.meeting_date, time: meeting.start_time, meeting
    }))
  ].sort((a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time));
}

export type AttendanceListProps = {
  rows: ReturnType<typeof mergeAttendanceRows>;
  activeTab: AttendanceFilter;
  monthLabel: string;
  groupRevisionCounts?: Record<string, number>;
  approvalPending: boolean;
  onOpenGroup: (id: string) => void;
  onDeleteGroup?: (meeting: GroupMeeting) => void;
  onViewLog: (item: PresensiItem) => void;
  onEditLog: (item: PresensiItem) => void;
  onApprove: (item: PresensiItem) => Promise<void>;
  onReject: (item: PresensiItem) => void;
  onManualVerify: (item: PresensiItem) => void;
  onDelete: (item: PresensiItem) => void;
};
