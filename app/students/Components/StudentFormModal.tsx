'use client';

import { useState, type FormEvent } from 'react';
import { Edit3, UserPlus } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select } from '@/components/atoms/Select';
import { ImageUpload } from '@/components/molecules/ImageUpload';
import { RichTextEditor } from '@/components/molecules/RichTextEditor';
import { StudentSessionRates } from '@/components/organisms/StudentSessionRates';
import { useCreateSiswaMutation, useUpdateSiswaMutation, type StudentItem } from '@/hooks/queries/useSiswaQueries';
import { useParentOptionsQuery } from '@/hooks/queries/useWaliQueries';

function useGuardianOptions() {
  const { data: parents = [], isLoading: loadingGuardians, error: guardiansError, refetch: refetchGuardians } = useParentOptionsQuery(true);
  const parentOptions = parents.map((parent) => ({
    value: parent.id, label: parent.name,
  }));
  const guardianFeedback = guardiansError && (
    <p role="alert" className="mt-1 text-xs text-rose-700">
      Pilihan wali gagal dimuat.{' '}
      <button type="button" className="underline" onClick={() => void refetchGuardians()}>Coba lagi</button>
    </p>
  );
  return { parentOptions, loadingGuardians, guardiansError, guardianFeedback };
}

export function CreateStudentModal({ onClose }: { onClose: () => void }) {
  const createSiswaMutation = useCreateSiswaMutation();
  const { parentOptions, loadingGuardians, guardiansError, guardianFeedback } = useGuardianOptions();
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  // Form Mode: 'select' (pilih orang tua yang sudah ada) vs 'new' (buat orang tua baru)
  const [parentMode, setParentMode] = useState<'select' | 'new'>('select');

  // Form State for Adding Student
  const [sName, setSName] = useState('');
  const [sGrade, setSGrade] = useState('SD Kelas 1');
  const [sParentId, setSParentId] = useState('');
  const [sStatus, setSStatus] = useState<'Aktif' | 'Nonaktif'>('Aktif');
  const [sNotes, setSNotes] = useState('');
  const [sAvatarUrl, setSAvatarUrl] = useState('');

  // Dual-mode Parent creation
  const [newParentName, setNewParentName] = useState('');
  const [newParentPhone, setNewParentPhone] = useState('');

  const busy = isUploadingPhoto || createSiswaMutation.isPending;
  const close = () => { if (!busy) onClose(); };

  function handleSiswaSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const guardian = parentMode === 'select'
      ? { parent_id: sParentId || undefined }
      : { new_parent_name: newParentName, new_parent_phone: newParentPhone };
    createSiswaMutation.mutate({
      name: sName,
      grade: sGrade,
      status: sStatus,
      notes: sNotes || undefined,
      avatar_url: sAvatarUrl || undefined,
      ...guardian,
    }, { onSuccess: onClose });
  }

  return (
    <Modal
      isOpen
      onClose={close}
      title="Tambah Siswa Bimbingan Baru"
      icon={UserPlus}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-6 items-center">
          <ImageUpload currentImageUrl={sAvatarUrl} onImageUploaded={setSAvatarUrl} onUploadingChange={setIsUploadingPhoto} />

          <form onSubmit={handleSiswaSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
            <div className="sm:col-span-2">
              <Label required>Nama Lengkap Siswa:</Label>
              <Input required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Ananda Bintang Pratama" disabled={isUploadingPhoto} />
            </div>
            <div>
              <Label required>Tingkat / Jenjang Kelas:</Label>
              <Input required value={sGrade} onChange={(e) => setSGrade(e.target.value)} placeholder="SD Kelas 3" disabled={isUploadingPhoto} />
            </div>
            <div>
              <Label required>Status Siswa:</Label>
              <Select
                options={[
                  { label: 'Aktif', value: 'Aktif' },
                  { label: 'Nonaktif', value: 'Nonaktif' }
                ]}
                value={sStatus}
                onChange={(val) => setSStatus(val as 'Aktif' | 'Nonaktif')}
                isSearchable={false}
                isClearable={false}
                disabled={isUploadingPhoto}
              />
            </div>

            {/* Dual-Mode Selector for Parent */}
            <div className="sm:col-span-2 space-y-2 p-3.5 rounded-2xl bg-white border border-slate-200">
              <div className="flex items-center justify-between">
                <Label required>Tautan Orang Tua / Wali Siswa:</Label>
                <div className="flex gap-2">
                  <Button variant="plain"
                    type="button"
                    disabled={isUploadingPhoto}
                    onClick={() => setParentMode('select')}
                    className={`text-xs font-bold px-2.5 py-1 rounded-lg transition ${parentMode === 'select'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                  >
                    Pilih Yang Ada
                  </Button>
                  <Button variant="plain"
                    type="button"
                    disabled={isUploadingPhoto}
                    onClick={() => setParentMode('new')}
                    className={`text-xs font-bold px-2.5 py-1 rounded-lg transition ${parentMode === 'new'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                  >
                    + Buat Wali Baru
                  </Button>
                </div>
              </div>

              {parentMode === 'select' ? (
                <>
                  <Select
                    options={parentOptions}
                    value={sParentId}
                    onChange={(val) => setSParentId(val)}
                    placeholder={loadingGuardians ? 'Memuat pilihan wali…' : 'Cari wali terdaftar'}
                    isSearchable
                    isClearable
                    disabled={isUploadingPhoto || loadingGuardians || Boolean(guardiansError)}
                  />
                  {guardianFeedback}
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <Label required>Nama Orang Tua Baru:</Label>
                    <Input required value={newParentName} onChange={(e) => setNewParentName(e.target.value)} placeholder="Ibu Ratna" disabled={isUploadingPhoto} />
                  </div>
                  <div>
                    <Label required>No. WA Orang Tua Baru:</Label>
                    <Input required value={newParentPhone} onChange={(e) => setNewParentPhone(e.target.value)} placeholder="081987654321" disabled={isUploadingPhoto} />
                  </div>
                </div>
              )}
            </div>

            <div className="sm:col-span-2">
              <Label>Catatan Khusus Belajar / Kebutuhan Siswa:</Label>
              <RichTextEditor
                value={sNotes}
                onChange={setSNotes}
                placeholder="Contoh: Perlu bimbingan ekstra matematika dasar, fokus latihan membaca..."
                minHeight="90px"
              />
            </div>

            <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" size="sm" type="button" onClick={close} disabled={busy} className="h-9 px-4 text-xs font-bold rounded-xl">
                Batal
              </Button>
              <Button variant="primary" size="sm" type="submit" disabled={createSiswaMutation.isPending || isUploadingPhoto} className="h-9 px-5 text-xs font-bold rounded-xl shadow-md">
                {isUploadingPhoto ? 'Mengunggah Foto...' : createSiswaMutation.isPending ? 'Menyimpan...' : 'Simpan Siswa Baru'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Modal>
  );
}

export function EditStudentModal({ editingStudent, canManageRates, onClose }: {
  editingStudent: StudentItem;
  canManageRates: boolean;
  onClose: () => void;
}) {
  const updateSiswaMutation = useUpdateSiswaMutation();
  const { parentOptions, loadingGuardians, guardiansError, guardianFeedback } = useGuardianOptions();
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [editSection, setEditSection] = useState<'profile' | 'rates'>('profile');
  const showEditRates = canManageRates && editSection === 'rates';
  const [editName, setEditName] = useState(editingStudent.name);
  const [editGrade, setEditGrade] = useState(editingStudent.grade);
  const [editParentId, setEditParentId] = useState(editingStudent.parent_id || '');
  const [editStatus, setEditStatus] = useState<'Aktif' | 'Nonaktif'>(editingStudent.status || 'Aktif');
  const [editNotes, setEditNotes] = useState(editingStudent.notes || '');
  const [editAvatarUrl, setEditAvatarUrl] = useState(editingStudent.avatar_url || '');

  const busy = isUploadingPhoto || updateSiswaMutation.isPending;
  const close = () => { if (!busy) onClose(); };

  function handleEditSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    updateSiswaMutation.mutate({
      id: editingStudent.id,
      name: editName,
      grade: editGrade,
      status: editStatus,
      parent_id: editParentId || undefined,
      notes: editNotes,
      avatar_url: editAvatarUrl,
    }, { onSuccess: onClose });
  }

  return (
    <Modal
      isOpen
      onClose={close}
      title="Edit Data Siswa Bimbingan"
      icon={Edit3}
      maxWidth="2xl"
    >
      {canManageRates && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Bagian edit siswa">
          <Button type="button" size="sm" variant={showEditRates ? 'outline' : 'primary'}
            aria-pressed={!showEditRates} onClick={() => setEditSection('profile')}>
            Data Siswa
          </Button>
          <Button type="button" size="sm" variant={showEditRates ? 'primary' : 'outline'}
            aria-pressed={showEditRates} disabled={isUploadingPhoto || updateSiswaMutation.isPending}
            onClick={() => setEditSection('rates')}>
            Tarif Privat
          </Button>
        </div>
      )}

      {showEditRates && (
        <StudentSessionRates key={editingStudent.id} studentId={editingStudent.id} />
      )}

      <div className="space-y-4" hidden={showEditRates}>
        <ImageUpload currentImageUrl={editAvatarUrl} onImageUploaded={setEditAvatarUrl} onUploadingChange={setIsUploadingPhoto} />

        <form id="edit-student-profile" onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <Label required>Nama Lengkap Siswa:</Label>
            <Input required value={editName} onChange={(e) => setEditName(e.target.value)} disabled={isUploadingPhoto} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label required>Tingkat Kelas:</Label>
              <Input required value={editGrade} onChange={(e) => setEditGrade(e.target.value)} disabled={isUploadingPhoto} />
            </div>
            <div>
              <Label required>Status Siswa:</Label>
              <Select
                options={[
                  { label: 'Aktif', value: 'Aktif' },
                  { label: 'Nonaktif', value: 'Nonaktif' }
                ]}
                value={editStatus}
                onChange={(val) => setEditStatus(val as 'Aktif' | 'Nonaktif')}
                isSearchable={false}
                isClearable={false}
                disabled={isUploadingPhoto}
              />
            </div>
          </div>
          <div>
            <Label>Tautan Orang Tua / Wali:</Label>
            <Select
              options={editParentId && !parentOptions.some(({ value }) => value === editParentId)
                ? [...parentOptions, { value: editParentId, label: editingStudent?.parent_name || 'Wali saat ini' }]
                : parentOptions}
              value={editParentId}
              onChange={(val) => setEditParentId(val)}
              placeholder={loadingGuardians ? 'Memuat pilihan wali…' : 'Cari wali terdaftar'}
              isSearchable
              isClearable
              disabled={isUploadingPhoto || loadingGuardians || Boolean(guardiansError)}
            />
            {guardianFeedback}
          </div>
          <div>
            <Label>Catatan Khusus Belajar / Kebutuhan Siswa:</Label>
            <RichTextEditor
              value={editNotes}
              onChange={setEditNotes}
              placeholder="Contoh: Perlu bimbingan ekstra matematika dasar..."
              minHeight="90px"
            />
          </div>
        </form>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="outline" size="sm" type="button" onClick={close} disabled={busy} className="h-9 px-4 text-xs font-bold rounded-xl">
            Batal
          </Button>
          <Button variant="primary" size="sm" type="submit" form="edit-student-profile" disabled={updateSiswaMutation.isPending || isUploadingPhoto} className="h-9 px-5 text-xs font-bold rounded-xl shadow-md">
            {isUploadingPhoto ? 'Mengunggah Foto...' : updateSiswaMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
