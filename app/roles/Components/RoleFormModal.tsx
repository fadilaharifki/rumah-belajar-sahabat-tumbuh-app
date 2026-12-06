'use client';

import { useState, type FormEvent } from 'react';
import { Folder, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { Checkbox } from '@/components/atoms/Checkbox';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { useCreateRoleMutation, useUpdateRolePermissionsMutation } from '@/hooks/queries/useRolesQueries';
import type { PermissionItem, RoleItem } from '@/stores/useRoleStore';

export const ownerRoleId = '11111111-1111-1111-1111-000000000001';

export function RoleFormModal({ role, catalog, onClose }: {
  role: RoleItem | null;
  catalog: PermissionItem[] | undefined;
  onClose: () => void;
}) {
  const create = useCreateRoleMutation();
  const update = useUpdateRolePermissionsMutation();
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [selected, setSelected] = useState(() => new Set(role?.permissions ?? ['students:read']));
  const [error, setError] = useState<string>();
  const protectedRole = role?.id === ownerRoleId;
  const busy = create.isPending || update.isPending;
  const groups = new Map<string, PermissionItem[]>();
  for (const permission of catalog ?? []) {
    const items = groups.get(permission.group) ?? [];
    items.push(permission);
    groups.set(permission.group, items);
  }
  const allKeys = catalog?.map(({ key }) => key) ?? [];

  function toggle(keys: string[]) {
    setSelected((previous) => {
      const next = new Set(previous);
      const remove = keys.every((key) => previous.has(key));
      for (const key of keys) {
        if (remove) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (protectedRole || !catalog || !name.trim() || busy) return;
    setError(undefined);
    const permissions = allKeys.filter((key) => selected.has(key));
    const options = { onSuccess: onClose, onError: (failure: Error) => setError(failure.message) };
    if (role) {
      update.mutate({ roleId: role.id, name: name.trim(), description: description.trim(), permissions }, options);
    } else {
      create.mutate({ name: name.trim(), description: description.trim() || 'Peran kustom buatan admin', permissions }, options);
    }
  }

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} icon={ShieldCheck} maxWidth="2xl"
      title={role ? `Edit Peran · ${role.name}` : 'Tambah Peran Kustom'}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="role-name" required>Nama Peran</Label>
            <Input id="role-name" required maxLength={100} value={name}
              disabled={protectedRole || busy} onChange={(event) => setName(event.target.value)} />
          </div>
          <div>
            <Label htmlFor="role-description">Deskripsi Peran</Label>
            <Input id="role-description" value={description}
              disabled={protectedRole || busy} onChange={(event) => setDescription(event.target.value)} />
          </div>
        </div>
        {protectedRole && <p className="text-xs text-slate-600">Role Pemilik Utama dilindungi sistem.</p>}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">{allKeys.filter((key) => selected.has(key)).length} dari {allKeys.length} izin terpilih</p>
          {!protectedRole && allKeys.length > 0 && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => toggle(allKeys)}>
              {allKeys.every((key) => selected.has(key)) ? 'Batal Pilih Semua' : 'Pilih Semua Izin'}
            </Button>
          )}
        </div>
        <div className="max-h-[50vh] space-y-3 overflow-y-auto pr-1">
          {Array.from(groups, ([group, items]) => (
            <section key={group} className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold"><Folder className="size-3.5 text-emerald-600" /> {group}</h3>
                {!protectedRole && (
                  <Button type="button" size="sm" variant="plain" disabled={busy} onClick={() => toggle(items.map(({ key }) => key))}>
                    {items.every(({ key }) => selected.has(key)) ? 'Batal Pilih Modul' : 'Pilih Semua Modul'}
                  </Button>
                )}
              </div>
              <div className="grid gap-2 p-2.5 sm:grid-cols-2">
                {items.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs">
                    <Checkbox checked={selected.has(key)} disabled={protectedRole || busy} onChange={() => toggle([key])} />
                    {label}
                  </label>
                ))}
              </div>
            </section>
          ))}
        </div>
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={busy}>{protectedRole ? 'Tutup' : 'Batal'}</Button>
          {!protectedRole && <Button type="submit" size="sm" disabled={busy || !catalog}>{busy ? 'Menyimpan…' : 'Simpan Peran'}</Button>}
        </div>
      </form>
    </Modal>
  );
}
