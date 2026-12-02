import type { CheckInLayoutProps } from './CheckInDialog';

export function CheckInDesktop({ onSubmit, date, selection, details, time, actions }: CheckInLayoutProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {date}
        {time}
      </div>
      <div className="grid auto-cols-fr grid-flow-col gap-3">{selection}</div>
      {details}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">{actions}</div>
    </form>
  );
}
