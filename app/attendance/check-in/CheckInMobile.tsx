import type { CheckInLayoutProps } from './CheckInDialog';

export function CheckInMobile({ onSubmit, date, selection, details, time, actions }: CheckInLayoutProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {date}
      <div className="space-y-3">{selection}</div>
      {details}
      {time}
      <div className="grid grid-cols-[auto_1fr] gap-2 border-t border-slate-100 pt-3">{actions}</div>
    </form>
  );
}
