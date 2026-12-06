'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/atoms/Button';

type BulkSelectionBarProps = {
  count: number;
  itemLabel: string;
  onClear: () => void;
  children?: ReactNode;
  action?: { label: string; onClick: () => void; icon?: LucideIcon };
};

export function BulkSelectionBar({ count, itemLabel, onClear, children, action }: BulkSelectionBarProps) {
  if (!count) return null;

  const ActionIcon = action?.icon;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-rose-200 bg-rose-50 p-3.5 shadow-lg shadow-rose-100/50">
      <p role="status" className="flex items-center gap-3 text-xs font-bold text-rose-950">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">{count}</span>
        <span>{itemLabel} terpilih</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <Button variant="ghost" size="sm" onClick={onClear} className="text-xs text-slate-600 hover:text-slate-900">
          Batal Pilih
        </Button>
        {action && (
          <Button variant="danger" size="sm" onClick={action.onClick} className="gap-1.5 text-xs font-bold shadow-md shadow-rose-200">
            {ActionIcon && <ActionIcon className="size-4" aria-hidden="true" />}
            {action.label}
          </Button>
        )}
      </div>
    </div>
  );
}
