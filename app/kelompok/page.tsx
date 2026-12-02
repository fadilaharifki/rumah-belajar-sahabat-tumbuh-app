'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { CurrencyInput } from '@/components/atoms/CurrencyInput';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select } from '@/components/atoms/Select';
import { Skeleton } from '@/components/atoms/Skeleton';
import { GroupSchedules, type LearningGroup } from '@/components/organisms/GroupSchedules';
import { useGuruOptionsQuery } from '@/hooks/queries/useGuruQueries';
import { useStudentOptionsQuery } from '@/hooks/queries/useSiswaQueries';
import { useAbility } from '@/hooks/useAbility';
import { useAuthStore } from '@/stores/useAuthStore';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { toast } from '@/stores/useToastStore';

export default function KelompokPage() {
  const { user } = useAuthStore();
  const { can } = useAbility();
  const queryClient = useQueryClient();
  const canCreate = can('create', 'kelompok');
  const canManage = can('update', 'kelompok');
  const canArchive = can('soft_delete', 'kelompok');
  const [formOpen, setFormOpen] = useState(false);
  const { data: teachers = [] } = useGuruOptionsQuery(formOpen && canCreate);
  const { data: students = [] } = useStudentOptionsQuery(canManage || (formOpen && canCreate));
  const [teacherId, setTeacherId] = useState('');
  const [honor, setHonor] = useState('');
  const [roster, setRoster] = useState<string[]>([]);
  const [archiveTarget, setArchiveTarget] = useState<LearningGroup | null>(null);

  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const groupsQuery = useQuery({
    queryKey: ['learning-groups', user?.id, pageIndex, pageSize],
    enabled: Boolean(user?.id) && can('read', 'kelompok'),
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(pageIndex + 1), pageSize: String(pageSize) });
      const response = await fetch(`/api/groups?${params}`);
      const body: ApiResponse<LearningGroup[], { pagination: Pagination }> = await response.json();
      if (!body.success) throw new Error(body.error.message);
      if (!body.meta?.pagination) throw new Error('Informasi halaman kelompok tidak tersedia.');
      return { groups: body.data, pagination: body.meta.pagination };
    }
  });
  const teacherOptions = teachers.filter((teacher) => teacher.status === 'Aktif')
    .map((teacher) => ({ value: teacher.id, label: teacher.name }));
  const studentOptions = students
    .map((student) => ({ value: student.id, label: `${student.name} - ${student.grade}` }));
  const groups = groupsQuery.data?.groups ?? [];

  const createMutation = useMutation({
    mutationFn: async (title: FormDataEntryValue | null) => {
      const response = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, teacherId, honor: Number(honor), students: roster })
      });
      const body: ApiResponse<{ id: string }> = await response.json();
      if (!body.success) throw new Error(body.error.message);
    },
    onSuccess: () => {
      setFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['learning-groups'] });
      void queryClient.invalidateQueries({ queryKey: ['group-schedule-options'] });
      toast.success('Kelompok berhasil dibuat.');
    }
  });
  const archiveMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/groups/${id}`, { method: 'DELETE' });
      const body: ApiResponse<{ id: string }> = await response.json();
      if (!body.success) throw new Error(body.error.message);
    },
    onSuccess: () => {
      setArchiveTarget(null);
      if (groups.length === 1 && pageIndex > 0) setPageIndex(pageIndex - 1);
      for (const key of ['learning-groups', 'group-schedule-options', 'weekly-group-schedules', 'group-meetings']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast.success('Kelompok berhasil diarsipkan.');
    }
  });

  const canSave = canCreate && Boolean(teacherId && honor) && roster.length >= 2 && !createMutation.isPending;
  function submitGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave) createMutation.mutate(new FormData(event.currentTarget).get('title'));
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-emerald-100 p-1.5 text-emerald-700"><Users className="h-4 w-4" /></div>
          <h1 className="text-base font-bold text-slate-900 sm:text-lg">Kelompok</h1>
        </div>
        {canCreate && (
          <Button size="sm" onClick={() => {
            setTeacherId('');
            setHonor('');
            setRoster([]);
            createMutation.reset();
            setFormOpen(true);
          }}><Plus className="mr-1 h-3.5 w-3.5 text-amber-300" /> Tambah Kelompok</Button>
        )}
      </div>

      {groupsQuery.isLoading ? <Skeleton className="h-32 rounded-xl" /> : groupsQuery.isError ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{groupsQuery.error.message}</p>
      ) : (
        <GroupSchedules groups={groups} students={studentOptions} canManage={canManage}
          pagination={{ pageIndex, pageSize }} totalGroups={groupsQuery.data?.pagination.total ?? 0}
          onPaginationChange={(next) => {
            setPageIndex(next.pageSize === pageSize ? next.pageIndex : 0);
            setPageSize(next.pageSize);
          }}
          onArchiveGroup={canArchive ? (group) => { archiveMutation.reset(); setArchiveTarget(group); } : undefined} />
      )}

      <Modal isOpen={formOpen && canCreate} title="Tambah Kelompok" icon={Users} maxWidth="lg"
        onClose={() => { if (!createMutation.isPending) setFormOpen(false); }}>
        <form className="space-y-3.5" onSubmit={submitGroup}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="group-title" required>Nama kelompok</Label>
              <Input id="group-title" name="title" placeholder="Masukkan nama kelompok" maxLength={100} required />
            </div>
            <div>
              <Label id="group-teacher-label" required>Guru</Label>
              <Select aria-labelledby="group-teacher-label" options={teacherOptions} value={teacherId} onChange={setTeacherId}
                placeholder="Pilih guru" disabled={createMutation.isPending} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="group-honor" required>Honor per pertemuan</Label>
              <CurrencyInput id="group-honor" value={honor} onValueChange={setHonor} disabled={createMutation.isPending} required />
            </div>
            <div className="sm:col-span-2">
              <Label id="group-roster-label" required>Peserta kelompok</Label>
              <Select aria-labelledby="group-roster-label" isMulti value={roster} onChange={setRoster} options={studentOptions}
                placeholder="Pilih minimal dua siswa" disabled={createMutation.isPending} />
            </div>
          </div>
          {createMutation.error && <p role="alert" className="text-xs text-rose-700">{createMutation.error.message}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" size="sm" disabled={createMutation.isPending}
              onClick={() => setFormOpen(false)}>Batal</Button>
            <Button type="submit" size="sm" disabled={!canSave}>{createMutation.isPending ? 'Menyimpan…' : 'Simpan Kelompok'}</Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(archiveTarget && canArchive)} title="Arsipkan Kelompok" icon={Users} maxWidth="sm"
        onClose={() => { if (!archiveMutation.isPending) setArchiveTarget(null); }}>
        {archiveTarget && (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">
              <strong>{archiveTarget.title}</strong> akan hilang dari daftar aktif. Semua jadwal mingguannya berhenti mulai besok. Riwayat presensi, evaluasi, dan honor tetap tersimpan.
            </p>
            {archiveMutation.error && <p role="alert" className="text-xs text-rose-700">{archiveMutation.error.message}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={archiveMutation.isPending} onClick={() => setArchiveTarget(null)}>Batal</Button>
              <Button variant="danger" size="sm" disabled={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate(archiveTarget.id)}>{archiveMutation.isPending ? 'Mengarsipkan…' : 'Arsipkan'}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
