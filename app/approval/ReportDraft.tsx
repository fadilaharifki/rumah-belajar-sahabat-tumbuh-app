'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/atoms/Button';
import { Label } from '@/components/atoms/Label';
import { Textarea } from '@/components/atoms/Textarea';
import type { ApiResponse } from '@/lib/api-response';

type Draft = {
  id: string; state: string; draft_error: string | null; final_text: string | null;
  ai_draft_text: string | null; updated_at: string; parent_id: string | null;
  parent_name: string | null; parent_phone: string | null;
  recipient_confirmed: boolean; can_confirm_recipient: boolean; delivery_mode: string;
  deliveries: { id: string; status: string; error_code: string | null; created_at: string }[];
};
type Change =
  | { action: 'edit'; text: string }
  | { action: 'generate'; confirmOverwrite: boolean }
  | { action: 'send'; confirmSend: true }
  | { action: 'consent'; confirmed: boolean };
const deliveryLabels: Record<string, string> = {
  queued: 'Menunggu kirim', sending: 'Mengirim', sent: 'Diterima WAHA', delivered: 'Sampai ke perangkat',
  read: 'Dibaca', failed: 'Gagal', unknown: 'Status kirim belum diketahui',
};
const deliveryErrors: Record<string, string> = {
  waha_rejected: 'WAHA menolak permintaan.',
  waha_ack_error: 'WAHA mengonfirmasi pesan gagal.',
  unconfirmed: 'Periksa chat sebelum mengambil tindakan.',
  review_required: 'Periksa kembali mode, isi, dan penerima.',
};
const labels: Record<string, string> = {
  manual: 'Draf manual', queued: 'Menunggu AI', running: 'AI sedang membuat draf',
  ready: 'Siap ditinjau', failed: 'Draf AI gagal dibuat',
};
const reasons: Record<string, string> = {
  ai_disabled: 'Pembuatan draf AI dinonaktifkan.',
  provider_not_configured: 'Provider atau API key AI belum dikonfigurasi di server.',
  provider_not_found: 'Provider AI mengembalikan 404. Periksa base URL dan ID model di Pengaturan Aplikasi.',
  provider_unauthorized: 'Provider AI menolak akses. Periksa API key dan izin model di Pengaturan Aplikasi.',
  generation_failed: 'AI belum menghasilkan ringkasan yang bisa dipakai.',
};

async function data<T>(response: Response): Promise<T> {
  const body: ApiResponse<T> = await response.json();
  if (!body.success) throw new Error(body.error.message);
  return body.data;
}

function DraftEditor({ draft, submit, busy }: { draft: Draft; submit: (change: Change) => void; busy: boolean }) {
  const [text, setText] = useState(draft.final_text ?? '');
  const [confirm, setConfirm] = useState<'generate' | 'send' | 'consent' | 'revoke' | null>(null);
  const latest = draft.deliveries[0];
  const sentOrPending = draft.deliveries.some(({ status }) => status !== 'failed');
  const canSend = draft.state === 'ready' && Boolean(draft.final_text) && draft.recipient_confirmed && !sentOrPending;
  const generating = draft.state === 'queued' || draft.state === 'running';
  const changed = text.trim() !== (draft.final_text ?? '');
  const requiresConfirm = changed || Boolean(draft.final_text && draft.final_text !== draft.ai_draft_text);

  return (
    <div className="space-y-2">
      <p role="status" className="text-sm font-semibold">{labels[draft.state] ?? draft.state}</p>
      <p className="text-xs text-slate-600">
        {draft.parent_name && draft.parent_phone
          ? `Tujuan WA: ${draft.parent_name} · ${draft.parent_phone}`
          : 'Nomor wali belum tersedia.'}
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span>{draft.recipient_confirmed ? 'Nomor dan persetujuan wali terkonfirmasi' : 'Nomor atau persetujuan wali belum dikonfirmasi'}</span>
        {draft.can_confirm_recipient && draft.parent_phone && (
          <Button size="sm" variant="ghost" disabled={busy}
            onClick={() => setConfirm(draft.recipient_confirmed ? 'revoke' : 'consent')}>
            {draft.recipient_confirmed ? 'Cabut persetujuan' : 'Konfirmasi penerima'}
          </Button>
        )}
      </div>
      {draft.delivery_mode === 'automatic' && !sentOrPending && draft.state === 'ready' && !latest && (
        <p className="text-xs text-slate-600">Draf tetap bisa ditinjau dan dikirim manual jika belum memenuhi syarat kirim otomatis.</p>
      )}
      {draft.draft_error && <p className="text-xs text-amber-700">{reasons[draft.draft_error]}</p>}
      <Label htmlFor={`report-draft-${draft.id}`}>Teks laporan</Label>
      <Textarea id={`report-draft-${draft.id}`} value={text} onChange={(event) => setText(event.target.value)}
        rows={5} maxLength={4000} disabled={busy || generating || sentOrPending} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || generating || sentOrPending || !changed || !text.trim()}
          onClick={() => submit({ action: 'edit', text })}>Simpan draf</Button>
        <Button size="sm" variant="outline" disabled={busy || generating || sentOrPending}
          onClick={() => requiresConfirm ? setConfirm('generate') : submit({ action: 'generate', confirmOverwrite: false })}>
          {draft.ai_draft_text ? 'Buat ulang dengan AI' : 'Buat draf dengan AI'}
        </Button>
      </div>
      {canSend && (
        <Button size="sm" disabled={busy || changed} onClick={() => setConfirm('send')}>
          {latest?.status === 'failed' ? 'Coba kirim ulang' : 'Kirim ke WhatsApp'}
        </Button>
      )}
      {draft.deliveries.length > 0 && (
        <div className="space-y-1 text-xs text-slate-600">
          <h4 className="font-semibold text-slate-900">Riwayat pengiriman</h4>
          <ul className="space-y-1">
            {draft.deliveries.map(({ id, status, error_code, created_at }) => (
              <li key={id}>
                {deliveryLabels[status] ?? status} · {new Date(created_at).toLocaleString('id-ID')}
                {error_code && deliveryErrors[error_code] && ` · ${deliveryErrors[error_code]}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {confirm && (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3">
          <p className="text-sm">
            {confirm === 'generate' && 'Jika AI berhasil, hasil baru akan mengganti teks draf saat ini.'}
            {confirm === 'send' && `Kirim teks yang tersimpan ke ${draft.parent_name} (${draft.parent_phone})?`}
            {confirm === 'consent' && `Konfirmasi bahwa kamu sudah memverifikasi nomor ${draft.parent_phone} dan wali setuju menerima laporan belajar melalui WhatsApp.`}
            {confirm === 'revoke' && 'Cabut persetujuan menerima laporan WhatsApp untuk nomor ini?'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirm(null)}>Batal</Button>
            <Button size="sm" disabled={busy} onClick={() => {
              setConfirm(null);
              if (confirm === 'send') submit({ action: 'send', confirmSend: true });
              else if (confirm === 'generate') submit({ action: 'generate', confirmOverwrite: true });
              else submit({ action: 'consent', confirmed: confirm === 'consent' });
            }}>Konfirmasi</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CollapsibleReportDraft({ journalId }: { journalId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="mt-2 cursor-pointer text-xs font-semibold text-emerald-700">Laporan WhatsApp</summary>
      {open && <ReportDraft journalId={journalId} />}
    </details>
  );
}

export function ReportDraft({ journalId }: { journalId: string }) {
  const endpoint = '/api/approval/reports/' + encodeURIComponent(journalId);
  const queryKey = ['approval-report-draft', journalId];
  const client = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: async () => data<Draft | null>(await fetch(endpoint, { cache: 'no-store' })),
    staleTime: 0,
    retry: false,
    refetchInterval: ({ state }) => {
      if (state.error || !state.data) return false;
      if (['queued', 'running'].includes(state.data.state)) return 3_000;
      const latest = state.data.deliveries[0];
      return latest && ['queued', 'sending', 'sent', 'delivered'].includes(latest.status) &&
        Date.now() - Date.parse(latest.created_at) < 120_000 ? 5_000 : false;
    },
  });
  const change = useMutation({
    mutationFn: async ({ draft, input }: { draft: Draft; input: Change }) => data<null>(await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input, draftId: draft.id, updatedAt: draft.updated_at, parentId: draft.parent_id, parentPhone: draft.parent_phone,
      }),
    })),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const draft = query.data;

  return (
    <section className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <h3 className="text-sm font-bold">Draf laporan WhatsApp</h3>
      {query.isPending && <p className="text-xs text-slate-600">Memuat draf…</p>}
      {query.data === null && <p className="text-xs text-slate-600">Belum ada draf untuk evaluasi ini.</p>}
      {(query.error || change.error) && <p role="alert" className="text-xs text-rose-700">{(query.error || change.error)?.message}</p>}
      {draft?.deliveries.length ? (
        <Button size="sm" variant="ghost" disabled={query.isFetching} onClick={() => query.refetch()}>Cek status kirim</Button>
      ) : null}
      {draft && <DraftEditor key={JSON.stringify([draft.id, draft.updated_at, draft.parent_id, draft.parent_phone, draft.recipient_confirmed, draft.deliveries[0]?.status])}
        draft={draft} busy={change.isPending} submit={(input) => change.mutate({ draft, input })} />}
    </section>
  );
}
