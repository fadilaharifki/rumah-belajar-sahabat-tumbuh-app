import { flexRender, getCoreRowModel, getPaginationRowModel, useReactTable, type Table, type TableOptions } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { Card } from '@/components/atoms/Card';
import { Checkbox } from '@/components/atoms/Checkbox';
import { SkeletonTable } from '@/components/atoms/Skeleton';
import { TablePagination } from './TablePagination';

type TableSelection<TData> = {
  selectedIds: string[];
  onChange: (update: (previous: string[]) => string[]) => void;
  getId: (row: TData) => string;
  getLabel?: (row: TData) => string;
  selectAllLabel?: string;
  toggleOnRowClick?: boolean;
  selectedRowClassName?: string;
};

type TableDisplayProps<TData> = {
  emptyMessage: ReactNode;
  columnClasses?: Record<string, { header?: string; cell?: string }>;
  getRowClassName?: (row: TData) => string;
  onRowClick?: (row: TData) => void;
  pagination?: boolean;
  showRowNumbers?: boolean;
  loading?: boolean;
  error?: { message: string; onRetry?: () => void };
  cardClassName?: string;
  selection?: TableSelection<TData>;
};

type TableConfiguration<TData> = Omit<TableOptions<TData>, 'getCoreRowModel'>;

type DataTableProps<TData> = TableDisplayProps<TData> & (
  | { table: Table<TData>; options?: never }
  | { table?: never; options: TableConfiguration<TData> }
);

export function DataTable<TData>({ table, options, ...display }: DataTableProps<TData>) {
  if (table) return <DataTableContent table={table} {...display} />;
  return <ConfiguredDataTable options={options} {...display} />;
}

function ConfiguredDataTable<TData>({ options, ...display }: TableDisplayProps<TData> & {
  options: TableConfiguration<TData>;
}) {
  const table = useReactTable({
    getPaginationRowModel: display.pagination ? getPaginationRowModel() : undefined,
    ...options,
    getCoreRowModel: getCoreRowModel(),
  });
  return <DataTableContent table={table} {...display} />;
}

function DataTableContent<TData>({
  table,
  emptyMessage,
  getRowClassName,
  onRowClick,
  columnClasses,
  pagination = false,
  showRowNumbers = false,
  loading = false,
  error,
  cardClassName,
  selection,
}: TableDisplayProps<TData> & { table: Table<TData> }) {
  if (loading) return <SkeletonTable rows={4} />;
  if (error) {
    return (
      <div role="alert" className="flex items-center gap-2 text-sm text-rose-700">
        {error.message}
        {error.onRetry && (
          <button type="button" onClick={error.onRetry} className="font-semibold underline">Coba lagi</button>
        )}
      </div>
    );
  }

  const { rows } = table.getRowModel();
  const { pageIndex, pageSize } = table.getState().pagination;
  const rowNumberOffset = (pagination || table.options.manualPagination || table.options.getPaginationRowModel)
    ? pageIndex * pageSize : 0;
  const headers = table.getHeaderGroups();
  const selectedIds = new Set(selection?.selectedIds);
  const pageIds = selection ? rows.map((row) => selection.getId(row.original)) : [];
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));

  function toggleSelection(ids: string[]) {
    selection?.onChange((previous) => {
      const current = new Set(previous);
      if (ids.every((id) => current.has(id))) {
        ids.forEach((id) => current.delete(id));
      } else {
        ids.forEach((id) => current.add(id));
      }
      return Array.from(current);
    });
  }

  const content = (
    <>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs font-medium">
          <thead>
            {headers.map((group, index) => (
              <tr key={group.id} className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                {selection && index === 0 && (
                  <th rowSpan={headers.length} className="px-3.5 py-2.5">
                    <Checkbox
                      aria-label={selection.selectAllLabel ?? 'Pilih semua baris di halaman ini'}
                      checked={allSelected}
                      disabled={!pageIds.length}
                      onChange={() => toggleSelection(pageIds)}
                    />
                  </th>
                )}
                {showRowNumbers && index === 0 && (
                  <th scope="col" rowSpan={headers.length} className="w-px px-3.5 py-2.5 text-right">No.</th>
                )}
                {group.headers.map((header) => (
                  <th key={header.id} colSpan={header.colSpan} className={`px-3.5 py-2.5 ${columnClasses?.[header.column.id]?.header ?? ''}`}>
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length ? rows.map((row, index) => {
              const selectionId = selection?.getId(row.original);
              const selected = selectionId !== undefined && selectedIds.has(selectionId);
              const rowClassName = getRowClassName?.(row.original) ?? 'transition hover:bg-emerald-50/20';
              return (
                <tr
                  key={row.id}
                  onClick={selectionId !== undefined && selection?.toggleOnRowClick !== false
                    ? () => toggleSelection([selectionId]) : onRowClick && (() => onRowClick(row.original))}
                  className={selected ? rowClassName + ' ' + (selection?.selectedRowClassName ?? 'bg-emerald-50/60') : rowClassName}
                >
                  {selection && selectionId !== undefined && (
                    <td className="px-3.5 py-2.5">
                      <Checkbox
                        aria-label={selection.getLabel?.(row.original) ?? 'Pilih baris'}
                        checked={selected}
                        onClick={(event) => event.stopPropagation()}
                        onChange={() => toggleSelection([selectionId])}
                      />
                    </td>
                  )}
                  {showRowNumbers && (
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-600">{rowNumberOffset + index + 1}</td>
                  )}
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className={`px-3.5 py-2.5 ${columnClasses?.[cell.column.id]?.cell ?? ''}`}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              );
            }) : (
              <tr>
                <td colSpan={table.getVisibleLeafColumns().length + Number(Boolean(selection)) + Number(showRowNumbers)} className="py-12 text-center text-slate-400">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pagination && <TablePagination table={table} />}
    </>
  );

  return cardClassName ? <Card className={cardClassName}>{content}</Card> : content;
}
