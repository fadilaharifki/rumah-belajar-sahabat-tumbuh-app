import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { twMerge } from 'tailwind-merge';

type CheckboxProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'>;

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(({ className, ...props }, ref) => (
  <input
    {...props}
    ref={ref}
    type="checkbox"
    className={twMerge('size-4 shrink-0 cursor-pointer rounded border-slate-300 accent-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-500/30 disabled:cursor-not-allowed', className)}
  />
));

Checkbox.displayName = 'Checkbox';
