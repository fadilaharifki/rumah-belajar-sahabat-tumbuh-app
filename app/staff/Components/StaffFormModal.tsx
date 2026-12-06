'use client';

import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Edit3, UserPlus } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { WhatsAppInput, toWhatsAppDigits } from '@/components/atoms/WhatsAppInput';
import type { AccountCredentials } from '@/components/molecules/AccountCredentialsModal';
import { ImageUpload } from '@/components/molecules/ImageUpload';
import { useCreateStaffMutation, useUpdateStaffMutation, type ManagementStaffItem } from '@/hooks/queries/useStaffQueries';
import { useState } from 'react';

const schema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(255, 'Nama maksimal 255 karakter.'),
  email: z.string().trim().max(255, 'Email maksimal 255 karakter.').pipe(z.email('Masukkan alamat email yang valid.')),
  phone: z.string().min(1, 'Nomor HP wajib diisi.').max(50, 'Nomor HP maksimal 50 digit.').regex(/^\d*$/, 'Nomor HP hanya boleh berisi angka.'),
  avatar: z.string(),
});

export function StaffFormModal({ staff, onClose, onAccountCreated }: {
  staff: ManagementStaffItem | null;
  onClose: () => void;
  onAccountCreated: (account: AccountCredentials) => void;
}) {
  const create = useCreateStaffMutation();
  const update = useUpdateStaffMutation();
  const [uploading, setUploading] = useState(false);
  const { control, setValue, setError, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: staff?.name ?? '',
      email: staff?.email ?? '',
      phone: toWhatsAppDigits(staff?.phone ?? ''),
      avatar: staff?.avatar_url ?? '',
    },
  });
  const [name, avatar] = useWatch({ control, name: ['name', 'avatar'] });
  const busy = uploading || isSubmitting;
  const save = handleSubmit(async (values) => {
    if (uploading) return;
    const payload = {
      name: values.name,
      email: values.email,
      phone: values.phone,
      avatar_url: values.avatar,
    };
    try {
      if (staff) {
        await update.mutateAsync({ ...payload, id: staff.id, role_title: staff.role_title || staff.role_name || '' });
      } else {
        const { data } = await create.mutateAsync({ ...payload, role_title: 'Staff Administrasi & Keuangan' });
        onAccountCreated({ name: values.name, email: data.email, pass: data.generated_password, title: 'Akun Supabase Berhasil Dibuat!' });
      }
      onClose();
    } catch (error) {
      setError('root', { message: error instanceof Error ? error.message : 'Data gagal disimpan.' });
    }
  });

  return (
    <Modal isOpen title={staff ? 'Edit Data Staf' : 'Tambah Staf Baru'}
      icon={staff ? Edit3 : UserPlus} maxWidth="md" onClose={() => { if (!busy) onClose(); }}>
      <form noValidate onSubmit={save} className="space-y-4">
        <div className="flex justify-center border-b border-slate-100 pb-2">
          <ImageUpload name={name} currentImageUrl={avatar} onUploadingChange={setUploading}
            onImageUploaded={(value) => setValue('avatar', value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Controller control={control} name="name" render={({ field }) => (
            <div>
              <Label htmlFor="account-name" required>Nama Lengkap Staf</Label>
              <Input {...field} id="account-name" disabled={busy} required error={Boolean(errors.name)}
                aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'account-name-error' : undefined} />
              {errors.name && <p id="account-name-error" className="mt-1 text-xs text-rose-700">{errors.name.message}</p>}
            </div>
          )} />
          <Controller control={control} name="email" render={({ field }) => (
            <div>
              <Label htmlFor="account-email" required>Email Akun</Label>
              <Input {...field} id="account-email" type="email" disabled={busy} required error={Boolean(errors.email)}
                aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'account-email-error' : undefined} />
              {errors.email && <p id="account-email-error" className="mt-1 text-xs text-rose-700">{errors.email.message}</p>}
            </div>
          )} />
          <Controller control={control} name="phone" render={({ field }) => (
            <div>
              <Label htmlFor="account-phone" required>No. WhatsApp / HP</Label>
              <WhatsAppInput {...field} id="account-phone" disabled={busy} required error={Boolean(errors.phone)}
                aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? 'account-phone-error' : undefined} />
              {errors.phone && <p id="account-phone-error" className="mt-1 text-xs text-rose-700">{errors.phone.message}</p>}
            </div>
          )} />
        </div>
        {errors.root && <p role="alert" className="text-xs text-rose-700">{errors.root.message}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={busy}>Batal</Button>
          <Button type="submit" size="sm" disabled={busy}>
            {uploading ? 'Mengunggah Foto…' : isSubmitting ? 'Menyimpan…' : staff ? 'Simpan Perubahan' : 'Simpan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
