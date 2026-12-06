'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Key } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { Modal } from '@/components/atoms/Modal';

export type AccountCredentials = { name: string; email: string; pass: string; title?: string };

export function AccountCredentialsModal({ account, onClose }: {
  account: AccountCredentials;
  onClose: () => void;
}) {
  const [copyState, setCopyState] = useState<'copied' | 'failed' | null>(null);

  useEffect(() => {
    if (copyState !== 'copied') return;
    const timer = setTimeout(() => setCopyState(null), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copyCredentials() {
    try {
      await navigator.clipboard.writeText(`Email: ${account.email}\nPassword: ${account.pass}`);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={account.title || 'Kredensial Akun'} icon={Key} maxWidth="sm">
      <div className="space-y-4">
        <p className="text-xs text-slate-600">Kredensial login untuk <strong>{account.name}</strong>.</p>
        <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">Email Akun</span>
            <p className="break-all font-mono text-sm font-bold text-slate-900">{account.email}</p>
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">Password Terbaru</span>
            <p className="break-all font-mono text-base font-bold text-emerald-700">{account.pass}</p>
          </div>
        </div>
        <Button variant="outline" onClick={copyCredentials} className="w-full gap-2 border-emerald-300 text-emerald-800">
          {copyState === 'copied' ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copyState === 'copied' ? 'Berhasil Disalin' : 'Salin Email & Password'}
        </Button>
        {copyState === 'failed' && <p role="alert" className="text-xs text-rose-700">Gagal menyalin. Salin email dan password secara manual.</p>}
        <Button onClick={onClose} className="w-full">Selesai & Tutup</Button>
      </div>
    </Modal>
  );
}
