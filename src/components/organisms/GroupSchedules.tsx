'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCoreRowModel, useReactTable, type ColumnDef, type PaginationState } from '@tanstack/react-table';
import { DataTable } from '@/components/molecules/DataTable';
import { TablePagination } from '@/components/molecules/TablePagination';
import { useAuthStore } from '@/stores/useAuthStore';
import type { ApiResponse } from '@/lib/api-response';
import { format } from 'date-fns';
import { Trash2, Users } from 'lucide-react';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { DatePicker } from '@/components/atoms/DatePicker';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select, type SelectOption } from '@/components/atoms/Select';
import { toast } from '@/stores/useToastStore';
import { formatRupiah } from '@/utils/formatters';

interface GroupMember {
  id: string;
  name: string;
  active?: boolean;
  starts_on?: string | null;
  ends_on?: string | null;
}

export interface GroupSchedule {
  id: string;
  teacher_id: string;
  teacher_name: string;
  title: string;
  weekday: number;
  start_time: string;
  honor_amount: number | null;
  students: GroupMember[];
}

export interface LearningGroup {
  id: string;
  title: string;
  teacher_name: string;
  honor_amount: number;
  students: GroupMember[];
  weekly_slots: { day: string; time: string }[];
}

type MemberChange = { action: 'add' } | { action: 'remove' | 'move'; member: GroupMember };

export function GroupSchedules({ groups, students, canManage, onArchiveGroup, pagination, totalGroups, onPaginationChange }: {
  groups: LearningGroup[];
  students: SelectOption[];
  canManage: boolean;
  onArchiveGroup?: (group: LearningGroup) => void;
  pagination: PaginationState;
  totalGroups: number;
  onPaginationChange: (pagination: PaginationState) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = groups.find((group) => group.id === selectedId);
  const columns: ColumnDef<LearningGroup>[] = [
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
          <Button variant="outline" size="sm" onClick={() => setSelectedId(group.id)}>Lihat detail</Button>
          {onArchiveGroup && (
            <Button variant="ghost" size="sm" className="w-9 px-0 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              title="Arsipkan kelompok" aria-label={`Arsipkan ${group.title}`} onClick={() => onArchiveGroup(group)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
  ];
  const table = useReactTable({
    data: groups,
    columns,
    getRowId: (group) => group.id,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: totalGroups,
    state: { pagination },
    onPaginationChange: (update) => onPaginationChange(typeof update === 'function' ? update(pagination) : update),
  });

  return (
    <>
      <Card className="overflow-hidden p-0">
        <DataTable table={table} emptyMessage="Belum ada kelompok untuk ditampilkan."
          columnClasses={{ actions: { header: 'text-right' } }} />
        <TablePagination table={table} />
      </Card>
      {selected && <GroupDetails key={selected.id} group={selected} hasDestinations={totalGroups > 1}
        students={students} canManage={canManage} onClose={() => setSelectedId(null)} />}
    </>
  );
}

function GroupDetails({ group, hasDestinations, students, canManage, onClose }: {
  group: LearningGroup;
  hasDestinations: boolean;
  students: SelectOption[];
  canManage: boolean;
  onClose: () => void;
}) {
  const [change, setChange] = useState<MemberChange | null>(null);
  const [studentId, setStudentId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [date, setDate] = useState('');
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (selected: MemberChange) => {
      const response = await fetch(`/api/groups/${group.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: selected.action, startDate: date,
          studentId: selected.action === 'add' ? studentId : selected.member.id,
          ...(selected.action === 'move' ? { destinationId } : {})
        })
      });
      const body: ApiResponse<{ id: string }> = await response.json();
      if (!body.success) throw new Error(body.error.message);
    },
    onSuccess: async () => {
      await Promise.all(['learning-groups', 'group-schedule-options', 'weekly-group-schedules', 'group-meetings'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })));
      setChange(null);
      toast.success('Perubahan anggota kelompok tersimpan.');
    }
  });
  const startChange = (next: MemberChange | null) => {
    mutation.reset();
    setDate(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
    setStudentId('');
    setDestinationId('');
    setChange(next);
  };
  const userId = useAuthStore((state) => state.user?.id);
  const destinations = useQuery({
    queryKey: ['learning-groups', 'options', userId],
    enabled: Boolean(userId) && canManage && change?.action === 'move',
    queryFn: async () => {
      const response = await fetch('/api/groups?view=options');
      const body: ApiResponse<Pick<LearningGroup, 'id' | 'title' | 'teacher_name'>[]> = await response.json();
      if (!body.success) throw new Error(body.error.message);
      return body.data;
    },
  });
  const otherGroups = (destinations.data ?? []).filter((item) => item.id !== group.id);
  const eligibleStudents = students.filter((student) => !group.students.some((member) => member.id === student.value));
  const title = change?.action === 'add' ? 'Tambah siswa'
    : change?.action === 'move' ? `Pindahkan ${change.member.name}`
    : change ? `Keluarkan ${change.member.name}` : '';

  return (
    <Modal isOpen title={group.title} icon={Users} maxWidth="lg"
      subtitle={`${group.teacher_name} · ${formatRupiah(group.honor_amount)} per pertemuan`}
      onClose={() => { if (!mutation.isPending) onClose(); }}>
      {change ? (
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending && date && (change.action !== 'add' || studentId) &&
            (change.action !== 'move' || destinationId)) mutation.mutate(change);
        }}>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          {change.action === 'add' && (
            <div>
              <Label id="group-member-student" required>Siswa</Label>
              <Select aria-labelledby="group-member-student" options={eligibleStudents}
                value={studentId} onChange={setStudentId} placeholder="Cari siswa aktif" disabled={mutation.isPending} />
            </div>
          )}
          {change.action === 'move' && (
            <div>
              <Label id="group-member-destination" required>Kelompok tujuan</Label>
              <Select aria-labelledby="group-member-destination" options={otherGroups.map((item) => ({
                value: item.id, label: item.title, subLabel: item.teacher_name
              }))} value={destinationId} onChange={setDestinationId} placeholder={destinations.isLoading ? 'Memuat kelompok…' : 'Pilih kelompok tujuan'}
                disabled={mutation.isPending || destinations.isLoading || destinations.isError} />
              {destinations.isError && (
                <p role="alert" className="mt-1 text-xs text-rose-700">
                  Kelompok tujuan gagal dimuat. <button type="button" className="underline" onClick={() => void destinations.refetch()}>Coba lagi</button>
                </p>
              )}
            </div>
          )}
          <fieldset disabled={mutation.isPending}>
            <Label htmlFor="group-member-date" required>Tanggal mulai</Label>
            <DatePicker id="group-member-date" mode="date" value={date}
              onChange={(value) => setDate(format(value, 'yyyy-MM-dd'))} />
          </fieldset>
          <p className="text-xs text-slate-600">Perubahan berlaku untuk pertemuan yang belum dimulai sejak tanggal ini.</p>
          {mutation.error && <p role="alert" className="text-xs text-rose-700">{mutation.error.message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" disabled={mutation.isPending} onClick={() => startChange(null)}>Batal</Button>
            <Button type="submit" size="sm" variant={change.action === 'remove' ? 'danger' : 'primary'}
              disabled={mutation.isPending || !date || (change.action === 'add' && !studentId) || (change.action === 'move' && !destinationId)}>
              {mutation.isPending ? 'Menyimpan…' : 'Simpan perubahan'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          {canManage && <Button size="sm" onClick={() => startChange({ action: 'add' })}>Tambah siswa</Button>}
          {group.students.length ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {group.students.map((member) => (
                <li key={`${member.id}-${member.starts_on ?? ''}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-900">{member.name}</p>
                    {member.active === false && <Badge variant="blue" size="sm">Mulai {member.starts_on}</Badge>}
                    {member.ends_on && <Badge variant="amber" size="sm">Keluar {member.ends_on}</Badge>}
                  </div>
                  {canManage && member.active !== false && !member.ends_on && (
                    <div className="flex gap-1">
                      {hasDestinations && <Button variant="ghost" size="sm"
                        onClick={() => startChange({ action: 'move', member })}>Pindahkan</Button>}
                      <Button variant="ghost" size="sm" className="text-rose-700"
                        onClick={() => startChange({ action: 'remove', member })}>Keluarkan</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-slate-600">Kelompok ini belum punya anggota.</p>}
        </div>
      )}
    </Modal>
  );
}
