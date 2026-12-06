'use client';

import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | 'full';
  className?: string;
  showCloseButton?: boolean;
  bottomSheet?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon: Icon,
  children,
  maxWidth = 'xl',
  className = '',
  showCloseButton = true,
  bottomSheet = false,
}) => {
  const titleId = useId();
  // Prevent body scrolling when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const maxWidthClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl',
    full: 'max-w-full sm:max-w-6xl',
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs animate-backdrop ${bottomSheet ? '' : 'sm:items-center sm:p-4'}`}>
      {/* Backdrop Overlay Click to Close */}
      <div className="absolute inset-0" onClick={onClose} />

      {/* Modal (Desktop) / Bottom Sheet (Mobile) Container */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={twMerge(
          clsx(
            'absolute bottom-0 inset-x-0 w-full max-h-[92vh] flex flex-col bg-white rounded-t-3xl rounded-b-none shadow-2xl border-t border-x border-b-0 border-slate-200 p-4 pb-6 space-y-4 animate-bottom-sheet overflow-hidden shrink-0 transform-gpu mx-auto',
            !bottomSheet && 'sm:relative sm:inset-auto sm:max-h-[90vh] sm:rounded-2xl sm:border sm:p-6 sm:animate-modal-desktop',
            maxWidthClasses[maxWidth],
            className
          )
        )}
      >
        {/* Mobile Drag Indicator Handle */}
        <div className={`mx-auto mb-1 h-1.5 w-12 shrink-0 rounded-full bg-slate-300 ${bottomSheet ? '' : 'sm:hidden'}`} />

        {/* Header */}
        {(title || showCloseButton) && (
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 pr-2">
              {Icon && (
                <div className="p-1.5 sm:p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h3 id={titleId} className="font-bold text-slate-900 text-sm sm:text-base leading-tight break-words sm:truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition cursor-pointer shrink-0 ml-1"
                title="Tutup Modal"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Modal Body / Children */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden pr-0.5 space-y-4">{children}</div>
      </div>
    </div>
  );
};
