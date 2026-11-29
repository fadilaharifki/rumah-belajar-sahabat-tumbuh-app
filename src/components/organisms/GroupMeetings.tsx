'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/atoms/Button';
import { Label } from '@/components/atoms/Label';
import { Checkbox } from '@/components/atoms/Checkbox';
import { Card } from '@/components/atoms/Card';
import { Badge } from '@/components/atoms/Badge';
import { formatRupiah } from '@/utils/formatters';

interface Meeting {
  id: string;
  teacher_name: string;
  title: string;
  meeting_date: string;
  start_time: string;
  honor_amount: number | null;
  approved_at: string | null;
  paid: boolean;
  can_record: boolean;
  can_approve: boolean;
  students: { id: string; name: string; attendance_id: string | null }[];
}

type MeetingChange = { id: string; presentStudents: string[] } | { id: string; approve: boolean } |
  { attendanceId: string };

function MeetingCard({ meeting, today, currentTime, mode, pending, change }: {
  meeting: Meeting;
  today: string;
  currentTime: string;
  mode: 'attendance' | 'approval';
  pending: boolean;
  change: (payload: MeetingChange, onSaved?: () => void) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const present = meeting.students.filter((student) => student.attendance_id).length;
  const candidates = selected.filter((id) => meeting.students.some((student) => student.id === id && !student.attendance_id));
  const started = meeting.meeting_date < today ||
    (meeting.meeting_date === today && meeting.start_time.slice(0, 5) <= currentTime);
  const canRecord = mode === 'attendance' && meeting.can_record && !meeting.approved_at && started;
  const canApprove = mode === 'approval' && meeting.can_approve && !meeting.paid;

  return (
    <article className="space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900">{meeting.title}</h3>
          <p className="text-xs text-slate-600">{meeting.teacher_name} · {meeting.meeting_date} · {meeting.start_time.slice(0, 5)} WIB</p>
        </div>
        {meeting.honor_amount !== null && (
          <Badge variant={meeting.approved_at ? 'emerald' : 'amber'} size="sm">
            {meeting.approved_at
              ? meeting.paid ? 'Lunas' : 'Disetujui'
              : meeting.paid ? 'Periode lunas' : 'Belum disetujui'}
          </Badge>
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-700">
        <span>{present} dari {meeting.students.length} siswa hadir</span>
        {meeting.honor_amount !== null && <strong>{formatRupiah(meeting.honor_amount)} / pertemuan</strong>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700">
        {meeting.students.map((student) => (
          <div className="inline-flex items-center gap-1.5" key={student.id}>
            <Label className="mb-0 text-slate-700" contentClassName="inline-flex items-center gap-1.5">
              <Checkbox
                checked={Boolean(student.attendance_id) || (canRecord && selected.includes(student.id))}
                disabled={Boolean(student.attendance_id) || !canRecord || pending}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((ids) => checked ? [...ids, student.id] : ids.filter((id) => id !== student.id));
                }}
              />
              {student.name}
            </Label>
            {canRecord && student.attendance_id && (
              <Button variant="plain" type="button" className="text-rose-700 underline" disabled={pending}
                onClick={() => {
                  if (student.attendance_id && window.confirm(`Hapus presensi ${student.name}?`)) {
                    change({ attendanceId: student.attendance_id });
                  }
                }}>
                Hapus
              </Button>
            )}
          </div>
        ))}
      </div>
      {canRecord && present < meeting.students.length && (
        <Button size="sm" type="button" disabled={!candidates.length || pending}
          onClick={() => change({ id: meeting.id, presentStudents: candidates }, () => setSelected([]))}>
          Simpan kehadiran
        </Button>
      )}
      {canApprove && (
        <Button size="sm" type="button" variant={meeting.approved_at ? 'outline' : 'primary'}
          disabled={pending || present === 0}
          onClick={() => change({ id: meeting.id, approve: !meeting.approved_at })}>
          {meeting.approved_at ? 'Batalkan persetujuan' : 'Setujui honor'}
        </Button>
      )}
    </article>
  );
}

export function GroupMeetings({ mode, month }: {
  mode: 'attendance' | 'approval';
  month: string;
}) {
  const queryClient = useQueryClient();
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const currentTime = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
  const list = useQuery<Meeting[]>({
    queryKey: ['group-meetings', month],
    queryFn: async () => {
      const response = await fetch(`/api/pertemuan-kelompok?month=${encodeURIComponent(month)}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      return body.data;
    },
    retry: false
  });

  const update = useMutation({
    mutationFn: async (payload: MeetingChange) => {
      const removing = 'attendanceId' in payload;
      const response = await fetch(removing ? `/api/presensi/${payload.attendanceId}` : '/api/pertemuan-kelompok', {
        method: removing ? 'DELETE' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
    },
    onSuccess: () => {
      for (const key of ['group-meetings', 'presensi', 'presensi-infinite', 'guru-detail', 'approval-list', 'payroll']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
  });

  const visibleMeetings = (list.data ?? []).filter((meeting) => mode !== 'approval' || meeting.can_approve);

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Pertemuan kelompok</h2>
        {mode === 'attendance' && <p className="text-xs text-slate-600">Centang siswa yang hadir untuk membuat presensi dan jurnal per siswa.</p>}
        {mode === 'approval' && <p className="text-xs text-slate-600">Setujui honor satu kali untuk setiap pertemuan kelas.</p>}
      </div>
      {update.error && <p role="alert" className="text-sm text-rose-700">{update.error.message}</p>}
      {list.error && <p role="alert" className="text-sm text-rose-700">{list.error.message}</p>}
      {list.isLoading && <p className="text-xs text-slate-500">Memuat pertemuan…</p>}
      {list.isSuccess && visibleMeetings.length === 0 && <p className="text-xs text-slate-600">Belum ada pertemuan untuk periode ini.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {visibleMeetings.map((meeting) => (
          <MeetingCard key={meeting.id} meeting={meeting} mode={mode} today={today} currentTime={currentTime}
            pending={update.isPending} change={(payload, onSaved) => update.mutate(payload, { onSuccess: onSaved })} />
        ))}
      </div>
    </Card>
  );
}
