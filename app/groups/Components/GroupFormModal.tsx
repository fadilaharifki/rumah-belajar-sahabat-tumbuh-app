'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { CurrencyInput } from '@/components/atoms/CurrencyInput';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select, type SelectOption } from '@/components/atoms/Select';
import { useGuruOptionsQuery } from '@/hooks/queries/useGuruQueries';
import type { ApiResponse } from '@/lib/api-response';
import { toast } from '@/stores/useToastStore';

export function GroupFormModal({ studentOptions, onClose }: {
  studentOptions: SelectOption[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: teachers = [] } = useGuruOptionsQuery(true);
  const teacherOptions = teachers.filter((teacher) => teacher.status === 'Aktif')
    .map((teacher) => ({ value: teacher.id, label: teacher.name }));
  const [teacherId, setTeacherId] = useState('');
  const [honor, setHonor] = useState('');
  const [roster, setRoster] = useState<string[]>([]);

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
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['learning-groups'] });
      void queryClient.invalidateQueries({ queryKey: ['group-schedule-options'] });
      toast.success('Kelompok berhasil dibuat.');
    }
  });
  const canSave = Boolean(teacherId && honor) && roster.length >= 2 && !createMutation.isPending;

  function submitGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave) createMutation.mutate(new FormData(event.currentTarget).get('title'));
  }

  return (
    <Modal isOpen title="Tambah Kelompok" icon={Users} maxWidth="lg"
      onClose={() => { if (!createMutation.isPending) onClose(); }}>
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
            onClick={() => onClose()}>Batal</Button>
          <Button type="submit" size="sm" disabled={!canSave}>{createMutation.isPending ? 'Menyimpan…' : 'Simpan Kelompok'}</Button>
        </div>
      </form>
    </Modal>
  );
}
