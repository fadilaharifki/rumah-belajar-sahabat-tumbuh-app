'use client';

import { isSessionLogLocked } from '@/lib/session-log-status';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Clock, FileText, Trash2, UserCheck, XCircle } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import { Checkbox } from '@/components/atoms/Checkbox';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select, type SelectOption } from '@/components/atoms/Select';
import { type GroupMeeting, type PresensiItem, useGroupParticipantAttendanceQuery } from '@/hooks/queries/usePresensiQueries';
import { hasEvaluation } from '@/utils/evaluation';

function hasStarted(meeting: GroupMeeting) {
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const time = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
  return meeting.meeting_date < today ||
    (meeting.meeting_date === today && meeting.start_time.slice(0, 5) <= time);
}

export function canRecordGroupAttendance(meeting: GroupMeeting) {
  return meeting.can_record && !meeting.approved_at && hasStarted(meeting);
}

export function GroupMeetingStatus({ meeting, revisionCount }: { meeting: GroupMeeting; revisionCount: number }) {
  if (revisionCount > 0) {
    return (
      <Badge size="sm" variant="amber" className="gap-1 border-orange-300 bg-orange-100 text-orange-900">
        <AlertCircle aria-hidden="true" className="h-3 w-3 shrink-0" />
        Perlu revisi · {revisionCount} siswa
      </Badge>
    );
  }
  if (meeting.students.some((student) => student.attendance_id)) {
    return <Badge size="sm" variant="blue">Presensi tercatat</Badge>;
  }
  return <Badge size="sm" variant="slate">{hasStarted(meeting) ? 'Belum check-in' : 'Belum mulai'}</Badge>;
}

const evaluationStatuses = {
  revision: { label: 'Perlu revisi', tone: 'amber', icon: AlertCircle, action: 'Revisi Evaluasi' },
  missing: { label: 'Belum dievaluasi', tone: 'slate', icon: FileText, action: 'Isi Evaluasi' },
  rejected: { label: 'Ditolak', tone: 'rose', icon: XCircle, action: 'Edit Evaluasi' },
  pending: { label: 'Menunggu persetujuan', tone: 'blue', icon: Clock, action: 'Edit Evaluasi' },
  approved: { label: 'Disetujui', tone: 'emerald', icon: CheckCircle2, action: 'Edit Evaluasi' },
  unknown: { label: 'Hadir', tone: 'blue', icon: UserCheck, action: null },
  absent: { label: 'Belum check-in', tone: 'slate', icon: Clock, action: null }
} as const satisfies Record<string, {
  label: string;
  tone: NonNullable<BadgeProps['variant']>;
  icon: typeof Clock;
  action: string | null;
}>;

const evaluationOrder = ['revision', 'missing', 'rejected', 'pending', 'approved', 'unknown', 'absent'] as const;

export function needsGroupEvaluationRevision(attendance: PresensiItem) {
  return attendance.status === 'NeedRevision' ||
    (attendance.status === 'Invalid' && Boolean(attendance.approval_notes));
}

function getEvaluationStatus(attendanceId: string | null, attendance?: PresensiItem): keyof typeof evaluationStatuses {
  if (!attendanceId) return 'absent';
  if (!attendance) return 'unknown';
  if (isSessionLogLocked(attendance)) return 'approved';
  if (needsGroupEvaluationRevision(attendance)) return 'revision';
  if (attendance.status === 'Invalid') return 'rejected';
  if (!hasEvaluation(attendance.session_log)) return 'missing';
  return 'pending';
}

export function GroupMeetingDetails({ meeting, onClose, onOpenEvaluation, onRemove, removing }: {
  meeting: GroupMeeting;
  onClose: () => void;
  onOpenEvaluation: (attendance: PresensiItem) => void;
  onRemove?: (attendanceId: string) => void;
  removing: boolean;
}) {
  const attendanceQuery = useGroupParticipantAttendanceQuery(meeting);
  const attendanceById = new Map((attendanceQuery.data ?? []).map((item) => [item.id, item]));
  const participants = meeting.students.map((student) => {
    const attendance = student.attendance_id ? attendanceById.get(student.attendance_id) : undefined;
    return { student, attendance, status: getEvaluationStatus(student.attendance_id, attendance) };
  }).sort((a, b) => evaluationOrder.indexOf(a.status) - evaluationOrder.indexOf(b.status));
  const present = participants.filter(({ status }) => status !== 'absent').length;
  const evaluated = participants.filter(({ attendance }) => hasEvaluation(attendance?.session_log)).length;
  const showProgress = present > 0 && participants.every(({ status }) => status !== 'unknown');
  return (
    <Modal isOpen onClose={onClose} icon={UserCheck} title={meeting.title} maxWidth="md"
      subtitle={`${meeting.teacher_name} · ${meeting.meeting_date} · ${meeting.start_time.slice(0, 5)} WIB`}>
      <div className="space-y-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-slate-600">
            <p><strong className="text-slate-900">{present}/{meeting.students.length}</strong> peserta check-in</p>
            {showProgress && <p><strong className="text-slate-900">{evaluated}/{present}</strong> evaluasi terisi</p>}
          </div>
          {showProgress && (
            <progress aria-label="Evaluasi peserta yang hadir" value={evaluated} max={present}
              className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-slate-200 accent-emerald-600 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-emerald-600" />
          )}
        </div>
        {onRemove && meeting.can_record && meeting.paid && (
          <p className="text-xs text-slate-600">
            Periode sudah lunas. Kehadiran terkunci.
          </p>
        )}
        {attendanceQuery.isLoading && <p role="status" className="text-xs text-slate-500">Memuat evaluasi peserta…</p>}
        {attendanceQuery.error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700">
            <span>{attendanceQuery.error.message}</span>
            <Button variant="outline" size="sm" type="button" onClick={() => void attendanceQuery.refetch()}>Coba lagi</Button>
          </div>
        )}
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {participants.map(({ student, attendance, status }) => {
            const attendanceId = student.attendance_id;
            const { label, tone, icon: StatusIcon, action } = evaluationStatuses[status];
            return (
              <li key={student.id} className="flex items-start justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0 space-y-1.5">
                  <p className="wrap-anywhere text-xs font-semibold text-slate-900">{student.name}</p>
                  <Badge size="sm" variant={tone} className="gap-1">
                    <StatusIcon aria-hidden="true" className="h-3 w-3 shrink-0" /> {label}
                  </Badge>
                  {status === 'revision' && attendance?.approval_notes && (
                    <p className="wrap-anywhere text-[11px] leading-relaxed text-slate-600">{attendance.approval_notes}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {meeting.can_record && attendance?.student_id === student.id && action && (
                    <Button type="button" size="sm" variant={status === 'revision' ? 'secondary' : 'ghost'}
                      className="px-2.5" disabled={removing} aria-label={`${action} ${student.name}`}
                      onClick={() => onOpenEvaluation(attendance)}>
                      {action}
                    </Button>
                  )}
                  {onRemove && meeting.can_record && !meeting.paid && attendanceId && (
                    <Button type="button" size="sm" variant="plain" className="rounded-lg p-2 text-rose-700 hover:bg-rose-50" disabled={removing}
                      aria-label={`Hapus check-in ${student.name}`} title="Hapus check-in siswa"
                      onClick={() => {
                        if (window.confirm(`Hapus check-in ${student.name}? Evaluasi yang terhubung juga akan dihapus.`)) onRemove(attendanceId);
                      }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end">
          <Button variant="outline" type="button" onClick={onClose}>Tutup</Button>
        </div>
      </div>
    </Modal>
  );
}

export function GroupCheckInParticipants({ meeting, selected, pending, onToggle, onRemove }: {
  meeting: GroupMeeting;
  selected: string[];
  pending: boolean;
  onToggle: (id: string, checked: boolean) => void;
  onRemove?: (attendanceId: string) => void;
}) {
  const present = meeting.students.filter((student) => student.attendance_id).length;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-700">Siswa dalam kelompok</p>
        <p className="text-xs text-slate-500">{present} dari {meeting.students.length} sudah check-in</p>
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {meeting.students.map((student) => (
          <li key={student.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <Label className="mb-0" contentClassName="inline-flex items-center gap-2">
              <Checkbox
                checked={Boolean(student.attendance_id) || selected.includes(student.id)}
                disabled={Boolean(student.attendance_id) || pending}
                onChange={(event) => onToggle(student.id, event.target.checked)}
              />
              {student.name}
            </Label>
            {onRemove && student.attendance_id && (
              <Button variant="plain" type="button" className="shrink-0 text-rose-700" disabled={pending}
                aria-label={`Hapus presensi ${student.name}`}
                onClick={() => {
                  if (student.attendance_id && window.confirm(`Hapus check-in ${student.name}? Evaluasi yang terhubung juga akan dihapus.`)) {
                    onRemove(student.attendance_id);
                  }
                }}>
                Hapus
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AddGroupMeetingGuest({ meeting, students, disabled }: {
  meeting: GroupMeeting;
  students: SelectOption[];
  disabled: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const queryClient = useQueryClient();
  const guest = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch('/api/attendance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'group', id: meeting.id, addStudentId: id })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || 'Peserta tambahan gagal disimpan.');
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      setStudentId('');
      setIsOpen(false);
    }
  });
  const availableStudents = students.filter((student) => !meeting.students.some((member) => member.id === student.value));
  if (!availableStudents.length) return null;
  if (!isOpen) {
    return <Button type="button" size="sm" variant="outline" disabled={disabled}
      onClick={() => setIsOpen(true)}>Tambah peserta untuk sesi ini</Button>;
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      <Label id="group-guest-label">Peserta tambahan</Label>
      <Select aria-labelledby="group-guest-label" options={availableStudents} value={studentId}
        onChange={setStudentId} placeholder="Cari siswa aktif" disabled={disabled || guest.isPending} />
      <p className="text-xs text-slate-600">Siswa ini hanya ditambahkan ke pertemuan yang dipilih.</p>
      {guest.error && <p role="alert" className="text-xs text-rose-700">{guest.error.message}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={guest.isPending}
          onClick={() => { setIsOpen(false); setStudentId(''); guest.reset(); }}>Batal</Button>
        <Button type="button" size="sm" disabled={!studentId || disabled || guest.isPending}
          onClick={() => guest.mutate(studentId)}>{guest.isPending ? 'Menambahkan…' : 'Tambahkan peserta'}</Button>
      </div>
    </div>
  );
}
