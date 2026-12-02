import { flexRender, type Table } from '@tanstack/react-table';
import type { ReactNode } from 'react';

export function DataTable<TData>({
  table,
  emptyMessage,
  getRowClassName,
  columnClasses,
}: {
  table: Table<TData>;
  emptyMessage: ReactNode;
  columnClasses?: Record<string, { header?: string; cell?: string }>;
  getRowClassName?: (row: TData) => string;
}) {
  const { rows } = table.getRowModel();

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs font-medium">
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
              {group.headers.map((header) => (
                <th key={header.id} colSpan={header.colSpan} className={`px-3.5 py-2.5 ${columnClasses?.[header.column.id]?.header ?? ''}`}>
                  {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length ? rows.map((row) => (
            <tr key={row.id} className={getRowClassName?.(row.original) ?? 'transition hover:bg-emerald-50/20'}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className={`px-3.5 py-2.5 ${columnClasses?.[cell.column.id]?.cell ?? ''}`}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          )) : (
            <tr>
              <td colSpan={table.getVisibleLeafColumns().length} className="py-12 text-center text-slate-400">
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
