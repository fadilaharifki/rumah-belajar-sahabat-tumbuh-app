'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, RefreshCw } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { useAbility } from '@/hooks/useAbility';
import type { ApiResponse } from '@/lib/api-response';

type TestFormat = 'text' | 'webp' | 'jpeg';
type TestMessage = { format: TestFormat; id: string };
type Session = { status: string; qrImage?: string; allowTest: boolean };
type Action = 'connect' | TestFormat;
const endpoint = '/api/settings/whatsapp';
const queryKey = ['whatsapp-settings'];
const testLabels = { text: 'Teks', webp: 'WebP', jpeg: 'JPEG' };
const labels: Record<string, string> = {
  WORKING: 'Terhubung',
  STARTING: 'Sedang menghubungkan',
  SCAN_QR_CODE: 'Menunggu scan QR',
  NOT_CREATED: 'Belum terhubung',
  STOPPED: 'Terputus',
  FAILED: 'Koneksi gagal',
};

async function readResponse<T>(response: Response): Promise<T> {
  const result: ApiResponse<T> = await response.json();
  if (!result.success) throw new Error(result.error.message);
  return result.data;
}

export default function WhatsAppSettingsPage() {
  const { can } = useAbility();
  const allowed = can('manage', 'whatsapp');
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<TestMessage[]>([]);
  const session = useQuery({
    queryKey,
    enabled: allowed,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => readResponse<Session>(await fetch(endpoint, { signal, cache: 'no-store' })),
    refetchInterval: ({ state }) => {
      if (state.error || !state.data) return false;
      if (['STARTING', 'SCAN_QR_CODE'].includes(state.data.status)) return 4_000;
      return state.data.status === 'WORKING' ? 8_000 : false;
    },
  });

  const action = useMutation({
    retry: false,
    mutationFn: async (kind: Action) => readResponse<{ messageId?: string }>(await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: kind }),
    })),
    onSuccess: ({ messageId }, kind) => {
      if (kind === 'connect') return queryClient.invalidateQueries({ queryKey });
      if (messageId) setMessages((previous) => [...previous, { format: kind, id: messageId }]);
    },
  });

  const current = session.isError ? undefined : session.data;
  const status = current?.status;
  const busy = action.isPending;
  const canConnect = status && !['WORKING', 'STARTING', 'SCAN_QR_CODE'].includes(status);

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-24 sm:pb-8">
      <Link href="/settings" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">
        <ArrowLeft size={16} /> Pengaturan
      </Link>
      <Card className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-emerald-100 p-3 text-emerald-700"><MessageCircle size={22} /></span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">WhatsApp</h1>
            <p role="status" className="text-sm text-slate-600">
              {allowed && (status ? labels[status] ?? status : session.isPending ? 'Memeriksa koneksi…' : 'Status tidak tersedia')}
            </p>
          </div>
        </div>

        {!allowed && <p className="text-sm text-slate-600">Pengaturan ini memerlukan izin Kelola WhatsApp.</p>}
        {allowed && (
          <>
            {session.error && <p role="alert" className="text-sm text-rose-700">{session.error.message}</p>}
            {status === 'SCAN_QR_CODE' && (
              <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-center">
                <p className="text-sm text-slate-700">Di HP pengirim, buka WhatsApp → Perangkat tertaut → Tautkan perangkat.</p>
                {current?.qrImage ? (
                  <Image unoptimized src={current.qrImage} alt="Kode QR untuk menautkan WhatsApp" width={240} height={240} className="mx-auto h-auto max-w-full" />
                ) : <p className="text-sm text-slate-600">Menunggu kode QR…</p>}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {canConnect && <Button disabled={busy} onClick={() => action.mutate('connect')}>Hubungkan WhatsApp</Button>}
              <Button variant="outline" disabled={busy || session.isFetching} onClick={() => session.refetch()}>
                <RefreshCw size={15} /> Cek status
              </Button>
            </div>
            {action.error && <p role="alert" className="text-sm text-rose-700">{action.error.message}</p>}
          </>
        )}
      </Card>

      {allowed && status === 'WORKING' && (
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">Uji pengiriman</h2>
          <p className="text-sm text-slate-600">
            {current?.allowTest
              ? 'Pesan tes dikirim ke nomor internal. Gunakan JPEG jika WebP gagal tampil sebagai foto.'
              : 'Atur WAHA_TEST_PHONE di environment server untuk mengaktifkan pengiriman tes.'}
          </p>
          {current?.allowTest && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => action.mutate('text')}>Kirim teks</Button>
              <Button disabled={busy} variant="outline" onClick={() => action.mutate('webp')}>Kirim WebP</Button>
              <Button disabled={busy} variant="outline" onClick={() => action.mutate('jpeg')}>Kirim JPEG</Button>
            </div>
          )}
          {messages.length > 0 && (
            <ul aria-live="polite" className="space-y-1 break-all text-sm text-emerald-700">
              {messages.map(({ format, id }) => (
                <li key={id}>{testLabels[format]} diterima WAHA. ID pesan <code>{id}</code></li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
