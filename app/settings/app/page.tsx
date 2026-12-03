'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { useAbility } from '@/hooks/useAbility';
import { normalizeReportProvider } from '@/lib/report-ai-provider';
import type { ApiResponse } from '@/lib/api-response';
import type { AppSettingKey, AppSettings } from '@/lib/app-settings';
import { useAuthStore } from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';

type Provider = { id: string; configured: boolean; source: 'database' | 'vault' | 'environment' };
type SettingsData = { settings: AppSettings; reportProviders: Provider[] };
type Change = {
  [Key in AppSettingKey]: { key: Key; value: AppSettings[Key]; confirmSessionReset?: boolean };
}[AppSettingKey];

const endpoint = '/api/settings/app';
const queryKey = ['app-settings'];

async function readResponse<T>(response: Response): Promise<T> {
  const result: ApiResponse<T> = await response.json();
  if (!result.success) throw new Error(result.error.message);
  return result.data;
}

function ReportGenerationForm({ value, providers, busy, canManageCredentials }: {
  value: AppSettings['ai.report_generation'];
  providers: Provider[];
  canManageCredentials: boolean;
  busy: boolean;
}) {
  const [providerId, setProviderId] = useState(value.provider ?? '');
  const [model, setModel] = useState(value.model ?? '');
  const [enabled, setEnabled] = useState(value.enabled);
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const client = useQueryClient();
  const disabled = busy || saving || checking;
  const normalizedProvider = normalizeReportProvider(providerId);
  const provider = providers.find(({ id }) => id === normalizedProvider);
  const invalidProvider = Boolean(providerId.trim()) && !normalizedProvider;
  const normalizedModel = model.trim();
  const newKey = apiKey.trim();
  const canUseNewKey = canManageCredentials && Boolean(normalizedProvider);
  const configured = Boolean(provider?.configured);
  const keyMatchesProvider = !newKey || canUseNewKey;
  const canEnable = (configured || (canUseNewKey && Boolean(newKey))) && Boolean(normalizedModel);

  async function checkConnection() {
    if (!canManageCredentials || disabled || !canEnable || !keyMatchesProvider) return;
    setChecking(true);
    try {
      await readResponse(await fetch(endpoint + '/test-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: normalizedProvider,
          model: normalizedModel,
          ...(newKey ? { apiKey: newKey } : {}),
        }),
      }));
      toast.success('Koneksi AI berhasil. Model bisa membuat draf contoh.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Koneksi AI gagal.');
    } finally {
      setChecking(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || invalidProvider || !keyMatchesProvider || (enabled && !canEnable)) return;

    const value: AppSettings['ai.report_generation'] = enabled && normalizedProvider
      ? { enabled: true, provider: normalizedProvider, model: normalizedModel }
      : { enabled: false, provider: normalizedProvider || null, model: normalizedModel || null };
    setSaving(true);
    try {
      await readResponse(await fetch(endpoint + '/ai.report_generation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value, ...(canUseNewKey && newKey ? { apiKey: newKey } : {}) }),
      }));
      setApiKey('');
      await client.invalidateQueries({ queryKey });
      toast.success('Pengaturan AI berhasil disimpan.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Pengaturan AI gagal disimpan.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="space-y-5">
      <form className="space-y-4" onSubmit={submit} autoComplete="off">
        <h2 className="font-bold text-slate-900">AI</h2>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" className="size-4 accent-emerald-600" checked={enabled}
            disabled={disabled || (!enabled && !canEnable)}
            onChange={(event) => setEnabled(event.target.checked)} />
          Aktifkan pembuatan draf AI
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="report-provider">Provider</Label>
            <Input id="report-provider" value={providerId} disabled={disabled} placeholder="Nama provider atau https://router.example/v1"
              onChange={(event) => setProviderId(event.target.value)} />
          </div>
          <div>
            <Label htmlFor="report-model">Model</Label>
            <Input id="report-model" value={model} disabled={disabled} placeholder="gpt-4o-mini"
              onChange={(event) => setModel(event.target.value)} />
          </div>
        </div>
        {canManageCredentials && (
          <div className="space-y-1">
            <Label htmlFor="report-api-key">API Key</Label>
            <Input id="report-api-key" type="password" autoComplete="new-password"
              placeholder={provider?.configured ? 'Kosongkan untuk tetap memakai key tersimpan' : 'Masukkan API key'}
              isClearable={false} maxLength={1024} disabled={disabled} value={apiKey}
              onChange={(event) => setApiKey(event.target.value)} />
            <p className="text-sm text-slate-600">
              {provider?.source === 'database' && !provider.configured
                ? 'API key tersimpan tetapi tidak bisa dibuka. Periksa kunci enkripsi server.'
                : provider?.configured ? 'API key sudah dikonfigurasi.' : 'API key belum tersimpan.'}
            </p>
          </div>
        )}
        {normalizedProvider && !configured && !(canUseNewKey && newKey) && (
          <p className="text-sm text-amber-700">Provider belum dikonfigurasi. Kamu bisa menyimpan pengaturannya saat AI nonaktif.</p>
        )}
        {(invalidProvider || !keyMatchesProvider) && (
          <p className="text-sm text-amber-700">Isi nama provider atau base URL HTTPS yang valid.</p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={disabled || invalidProvider || !keyMatchesProvider || (enabled && !canEnable)}>
            {saving ? 'Menyimpan…' : 'Simpan pengaturan AI'}
          </Button>
          {canManageCredentials && (
            <Button type="button" variant="outline" onClick={checkConnection}
              disabled={disabled || !canEnable || !keyMatchesProvider}>
              {checking ? 'Mengecek koneksi…' : 'Cek koneksi AI'}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

export default function AppSettingsPage() {
  const { can } = useAbility();
  const allowed = can('manage', 'settings');
  const query = useQuery({
    queryKey,
    enabled: allowed,
    retry: false,
    queryFn: async () => {
      try {
        return await readResponse<SettingsData>(await fetch(endpoint, {
          cache: 'no-store',
          signal: AbortSignal.timeout(15_000),
        }));
      } catch (error) {
        if (error instanceof DOMException && error.name === 'TimeoutError') {
          throw new Error('Pengaturan belum merespons. Coba lagi.');
        }
        throw error;
      }
    },
  });
  const client = useQueryClient();
  const [pendingVersion, setPendingVersion] = useState<string | null>(null);
  const save = useMutation({
    retry: false,
    mutationFn: async (change: Change) => readResponse<{ value: Change['value']; sessionInvalidated: boolean }>(
      await fetch(endpoint + '/' + encodeURIComponent(change.key), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: change.value, confirmSessionReset: change.confirmSessionReset }),
      }),
    ),
    onSuccess: (result, change) => {
      setPendingVersion(null);
      if (result.sessionInvalidated) {
        useAuthStore.getState().logout();
        window.location.replace('/login');
        return;
      }
      client.setQueryData<SettingsData>(queryKey, (previous) => previous && ({
        ...previous, settings: { ...previous.settings, [change.key]: result.value },
      }));
      toast.success('Pengaturan berhasil disimpan.');
    },
    onError: (error) => {
      setPendingVersion(null);
      toast.error(error.message);
    },
  });

  const data = allowed ? query.data : undefined;
  const busy = save.isPending;
  const automaticDelivery = data?.settings['reports.delivery'].mode === 'automatic';
  const savingDelivery = busy && save.variables?.key === 'reports.delivery';

  return (
    <div className="w-full space-y-4 pb-24 sm:pb-8">
      <Link href="/settings" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">
        <ArrowLeft size={16} /> Pengaturan Profil
      </Link>
      <h1 className="text-xl font-bold text-slate-900">Pengaturan Aplikasi</h1>
      {!allowed && <p className="text-sm text-slate-600">Halaman ini memerlukan izin Kelola Pengaturan Aplikasi.</p>}
      {allowed && query.isPending && <p role="status" className="text-sm text-slate-600">Memuat pengaturan…</p>}
      {allowed && query.error && (
        <div className="flex items-center gap-3">
          <p role="alert" className="text-sm text-rose-700">{query.error.message}</p>
          <Button variant="outline" onClick={() => query.refetch()}>Coba lagi</Button>
        </div>
      )}
      {data && (
        <>
          <Card>
            <form className="space-y-3" key={data.settings['auth.session_version']} onSubmit={(event) => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get('version')).trim();
              if (value === data.settings['auth.session_version']) return;
              setPendingVersion(value);
            }}>
              <h2 className="font-bold text-slate-900">Versi sesi</h2>
              <div>
                <Label htmlFor="session-version">Versi (major.minor.patch)</Label>
                <Input id="session-version" name="version" defaultValue={data.settings['auth.session_version']}
                  pattern="[0-9]+\.[0-9]+\.[0-9]+" placeholder="1.0.1" required disabled={busy} />
              </div>
              <p className="text-sm text-slate-600">Naikkan versi agar semua pengguna diminta login ulang.</p>
              <Button type="submit" disabled={busy}>Simpan versi sesi</Button>
            </form>
          </Card>
          <ReportGenerationForm key={JSON.stringify(data.settings['ai.report_generation'])}
            value={data.settings['ai.report_generation']} providers={data.reportProviders} busy={busy}
            canManageCredentials={can('manage_ai_credentials', 'settings')} />
          <Card>
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 id="automatic-delivery-label" className="font-bold text-slate-900">Pengiriman Laporan Otomatis</h2>
                <p id="delivery-mode-status" role="status" className="text-sm text-slate-600">
                  {savingDelivery ? 'Menyimpan…' : automaticDelivery ? 'Mode Otomatis' : 'Mode Manual'}
                </p>
              </div>
              <button type="button" role="switch" aria-checked={automaticDelivery}
                aria-labelledby="automatic-delivery-label" aria-describedby="delivery-mode-status"
                disabled={busy} onClick={() => save.mutate({
                  key: 'reports.delivery',
                  value: { mode: automaticDelivery ? 'manual' : 'automatic' },
                })}
                className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 disabled:cursor-wait disabled:opacity-60 ${automaticDelivery ? 'bg-emerald-600' : 'bg-slate-500'}`}>
                <span aria-hidden="true" className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow-sm transition-transform ${automaticDelivery ? 'translate-x-5' : ''}`} />
              </button>
            </div>
            <p className="mt-3 text-sm text-slate-600">
              {automaticDelivery
                ? 'Laporan yang lolos pemeriksaan dikirim otomatis untuk evaluasi yang baru disetujui.'
                : 'Laporan menunggu tinjauan sebelum dikirim ke WhatsApp.'}
            </p>
          </Card>
          <Card>
            <form className="space-y-3" key={data.settings['reports.parent_link'].expiry_days} onSubmit={(event) => {
              event.preventDefault();
              const days = Number(new FormData(event.currentTarget).get('expiry-days'));
              save.mutate({ key: 'reports.parent_link', value: { expiry_days: days } });
            }}>
              <h2 className="font-bold text-slate-900">Tautan laporan orang tua</h2>
              <div>
                <Label htmlFor="expiry-days">Masa berlaku (hari)</Label>
                <Input id="expiry-days" name="expiry-days" type="number" inputMode="numeric" min={1} step={1}
                  defaultValue={data.settings['reports.parent_link'].expiry_days} required disabled={busy} />
              </div>
              <p className="text-sm text-slate-600">Masa berlaku ini dipakai saat tautan baru dibuat.</p>
              <Button type="submit" disabled={busy}>Simpan masa berlaku</Button>
            </form>
          </Card>
        </>
      )}
      <Modal isOpen={pendingVersion !== null} onClose={() => { if (!busy) setPendingVersion(null); }}
        title="Ubah versi sesi?" maxWidth="sm" showCloseButton={!busy}>
        <p className="text-sm text-slate-700">
          Setelah versi {pendingVersion} disimpan, semua pengguna, termasuk kamu, perlu masuk ulang.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setPendingVersion(null)}>Batal</Button>
          <Button disabled={busy || pendingVersion === null} onClick={() => {
            if (pendingVersion !== null) {
              save.mutate({ key: 'auth.session_version', value: pendingVersion, confirmSessionReset: true });
            }
          }}>{busy ? 'Menyimpan…' : 'Simpan dan minta login ulang'}</Button>
        </div>
      </Modal>
    </div>
  );
}
