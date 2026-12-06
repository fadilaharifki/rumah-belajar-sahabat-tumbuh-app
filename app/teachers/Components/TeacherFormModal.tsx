'use client';

import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Edit3, UserPlus } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select } from '@/components/atoms/Select';
import { WhatsAppInput, toWhatsAppDigits } from '@/components/atoms/WhatsAppInput';
import { ImageUpload } from '@/components/molecules/ImageUpload';
import type { AccountCredentials } from '@/components/molecules/AccountCredentialsModal';
import {
  useCreateGuruMutation, useSupervisorOptionsQuery, useUpdateGuruMutation, type TeacherItem,
} from '@/hooks/queries/useGuruQueries';

const schema = z.object({
  name: z.string().trim().min(1, 'Nama guru wajib diisi.').max(255, 'Nama guru maksimal 255 karakter.'),
  email: z.string().trim().max(255, 'Email maksimal 255 karakter.').pipe(z.email('Masukkan alamat email yang valid.')),
  phone: z.string().min(1, 'Nomor WhatsApp atau HP wajib diisi.').max(50, 'Nomor HP maksimal 50 digit.')
    .regex(/^\d*$/, 'Nomor HP hanya boleh berisi angka.'),
  subjects: z.string().trim(),
  supervisorId: z.union([z.literal(''), z.guid()], 'Pilih supervisor yang valid.'),
  photo: z.string(),
});
const editSchema = schema.extend({ email: z.string() });
type TeacherForm = z.infer<typeof schema>;

const defaultSupervisor = { value: '', label: 'Pemilik Utama' };

function suggestEmail(name: string) {
  const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/).slice(0, 2).join('.');
  return slug ? `${slug}@sahabattumbuh.com` : '';
}

export function TeacherFormModal({ teacher, onClose, onAccountCreated }: {
  teacher: TeacherItem | null;
  onClose: () => void;
  onAccountCreated: (account: AccountCredentials) => void;
}) {
  const create = useCreateGuruMutation();
  const update = useUpdateGuruMutation();
  const supervisors = useSupervisorOptionsQuery(true);
  const [uploading, setUploading] = useState(false);
  const { control, setValue, setError, handleSubmit, formState: { errors, isSubmitting } } = useForm<TeacherForm>({
    resolver: zodResolver(teacher ? editSchema : schema),
    defaultValues: {
      name: teacher?.name ?? '',
      email: teacher?.email ?? '',
      phone: toWhatsAppDigits(teacher?.phone ?? ''),
      subjects: teacher
        ? (Array.isArray(teacher.subjects) ? teacher.subjects.join(', ') : 'Umum, Pendampingan')
        : 'Matematika, IPA',
      supervisorId: teacher?.supervisor_id ?? '',
      photo: teacher?.photo_url || teacher?.avatar_url || '',
    },
  });
  const [name, photo] = useWatch({ control, name: ['name', 'photo'] });
  const busy = uploading || isSubmitting;
  const supervisorOptions = (supervisors.data ?? []).map(({ id, name, category }) => ({
    value: id,
    label: name,
    subLabel: category === 'Staff' ? 'Staf' : category,
  }));
  const currentSupervisor = teacher?.supervisor_id;
  if (currentSupervisor && !supervisorOptions.some(({ value }) => value === currentSupervisor)) {
    supervisorOptions.push({ value: currentSupervisor, label: teacher.supervisor_name || 'Supervisor saat ini', subLabel: '' });
  }

  const save = handleSubmit(async (values) => {
    if (uploading) return;
    const payload = {
      name: values.name,
      phone: values.phone,
      photo_url: values.photo,
      subjects: values.subjects ? values.subjects.split(',').map((subject) => subject.trim()).filter(Boolean) : ['Umum', 'Pendampingan'],
      supervisor_id: values.supervisorId || null,
    };
    try {
      if (teacher) {
        await update.mutateAsync({ ...payload, id: teacher.id });
      } else {
        const { data } = await create.mutateAsync({ ...payload, email: values.email });
        if (data.generated_password) {
          onAccountCreated({
            name: values.name, email: data.email, pass: data.generated_password,
            title: 'Akun Supabase Guru Berhasil Dibuat!',
          });
        }
      }
      onClose();
    } catch (error) {
      setError('root', { message: error instanceof Error ? error.message : 'Data guru gagal disimpan.' });
    }
  });

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} maxWidth="lg"
      title={teacher ? 'Edit Data Guru Pengajar' : 'Tambah Guru Pengajar Baru'} icon={teacher ? Edit3 : UserPlus}>
      <div className="space-y-4">
        <div className="flex justify-center border-b border-slate-100 pb-2">
          <ImageUpload name={name} currentImageUrl={photo} onImageUploaded={(value) => setValue('photo', value)}
            onUploadingChange={setUploading} />
        </div>
        <form noValidate onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
            <Controller control={control} name="name" render={({ field }) => (
              <div>
                <Label htmlFor="teacher-form-name" required>Nama Lengkap & Gelar</Label>
                <Input {...field} id="teacher-form-name" required disabled={busy} placeholder="Siti Nurhaliza, S.Pd."
                  error={Boolean(errors.name)} aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'teacher-name-error' : undefined}
                  onChange={(event) => {
                    const value = event.target.value;
                    field.onChange(value);
                    if (!teacher) {
                      const suggested = suggestEmail(value);
                      if (suggested) setValue('email', suggested, { shouldValidate: Boolean(errors.email) });
                    }
                  }} />
                {errors.name && <p id="teacher-name-error" className="mt-1 text-xs text-rose-700">{errors.name.message}</p>}
              </div>
            )} />
            <Controller control={control} name="email" render={({ field }) => (
              <div>
                <Label htmlFor="teacher-form-email" required={!teacher}>Email Akun Guru</Label>
                <Input {...field} id="teacher-form-email" type="email" required={!teacher} disabled={busy || Boolean(teacher)}
                  placeholder="guru@sahabattumbuh.com" error={Boolean(errors.email)} aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'teacher-email-error' : undefined} />
                {errors.email && <p id="teacher-email-error" className="mt-1 text-xs text-rose-700">{errors.email.message}</p>}
              </div>
            )} />
            <Controller control={control} name="phone" render={({ field }) => (
              <div>
                <Label htmlFor="teacher-form-phone" required>No. WhatsApp / HP</Label>
                <WhatsAppInput {...field} id="teacher-form-phone" required disabled={busy} placeholder="081234567890"
                  error={Boolean(errors.phone)} aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? 'teacher-phone-error' : undefined} />
                {errors.phone && <p id="teacher-phone-error" className="mt-1 text-xs text-rose-700">{errors.phone.message}</p>}
              </div>
            )} />
            <Controller control={control} name="subjects" render={({ field }) => (
              <div>
                <Label htmlFor="teacher-form-subjects">Subjek Mengajar</Label>
                <Input {...field} id="teacher-form-subjects" disabled={busy} placeholder="Matematika, IPA"
                  aria-describedby="teacher-subjects-help" />
                <p id="teacher-subjects-help" className="mt-1.5 text-[11px] text-slate-500">Pisahkan subjek dengan koma.</p>
              </div>
            )} />
            <Controller control={control} name="supervisorId" render={({ field }) => (
              <div className="min-w-0 sm:col-span-2">
                <Label id="teacher-supervisor-label">Supervisor Evaluasi</Label>
                <Select aria-labelledby="teacher-supervisor-label" options={[defaultSupervisor, ...supervisorOptions]}
                  value={field.value} onChange={field.onChange} isClearable={false} isSearchable
                  placeholder={supervisors.isLoading ? 'Memuat pilihan supervisor…' : defaultSupervisor.label}
                  disabled={busy || supervisors.isLoading || supervisors.isError} />
                {errors.supervisorId && <p role="alert" className="mt-1 text-xs text-rose-700">{errors.supervisorId.message}</p>}
                {supervisors.error && (
                  <p role="alert" className="mt-1 text-xs text-rose-700">
                    {supervisors.error.message}{' '}
                    <button type="button" className="underline" onClick={() => void supervisors.refetch()}>Coba lagi</button>
                  </p>
                )}
                <p className="mt-1.5 text-[11px] text-slate-500">Supervisor meninjau laporan evaluasi guru.</p>
              </div>
            )} />
          </div>
          {errors.root && <p role="alert" className="text-xs text-rose-700">{errors.root.message}</p>}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={busy}>Batal</Button>
            <Button size="sm" type="submit" disabled={busy}>
              {uploading ? 'Mengunggah Foto…' : isSubmitting ? 'Menyimpan…' : teacher ? 'Simpan Perubahan' : 'Simpan Guru Baru'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
