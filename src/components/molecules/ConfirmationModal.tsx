'use client';

import { useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/components/atoms/Button';
import { Modal, type ModalProps } from '@/components/atoms/Modal';

type ConfirmationModalProps = Pick<ModalProps, 'title' | 'icon' | 'maxWidth' | 'onClose'> & {
  children: ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  variant?: ComponentProps<typeof Button>['variant'];
  onConfirm: () => void | Promise<void>;
};

export function ConfirmationModal({
  title, icon, maxWidth = 'sm', children, confirmLabel, pendingLabel = 'Memproses…',
  variant = 'primary', onClose, onConfirm,
}: ConfirmationModalProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm() {
    setError(undefined);
    setPending(true);
    try {
      await onConfirm();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Tindakan gagal. Coba lagi.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal isOpen title={title} icon={icon} maxWidth={maxWidth} onClose={() => { if (!pending) onClose(); }}>
      <div className="space-y-4">
        <div className="text-sm leading-relaxed text-slate-600">{children}</div>
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button variant="outline" size="sm" onClick={onClose} disabled={pending}>Batal</Button>
          <Button variant={variant} size="sm" onClick={confirm} disabled={pending}>
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
