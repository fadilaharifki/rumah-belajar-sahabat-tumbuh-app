import { useId } from 'react';
import { Button } from '@/components/atoms/Button';
import { NativeSelect } from '@/components/atoms/NativeSelect';
import type { Table } from '@tanstack/react-table';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

export interface TablePaginationProps<TData> {
  table: Table<TData>;
  pageSizeOptions?: number[];
}

export function TablePagination<TData>({
  table,
  pageSizeOptions = [5, 10, 20, 50],
}: TablePaginationProps<TData>) {
  const { pageIndex, pageSize } = table.getState().pagination;
  return (
    <PaginationControls
      pageIndex={pageIndex}
      pageSize={pageSize}
      totalPages={table.getPageCount()}
      totalRows={table.getRowCount()}
      canGoBack={table.getCanPreviousPage()}
      canGoForward={table.getCanNextPage()}
      pageSizeOptions={pageSizeOptions}
      onPageChange={(index) => table.setPageIndex(index)}
      onPageSizeChange={(size) => table.setPageSize(size)}
    />
  );
}

export function PaginationControls({
  pageIndex, pageSize, totalPages, totalRows, canGoBack, canGoForward,
  pageSizeOptions = [5, 10, 20, 50], onPageChange, onPageSizeChange,
}: {
  pageIndex: number;
  pageSize: number;
  totalPages: number;
  totalRows: number;
  canGoBack: boolean;
  canGoForward: boolean;
  pageSizeOptions?: number[];
  onPageChange: (index: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const pageSizeId = useId();
  const offset = pageIndex * pageSize;
  const hasRowsOnPage = offset < totalRows;
  const sizes = [...new Set([...pageSizeOptions, pageSize])].sort((a, b) => a - b);
  const navigation = [
    { label: 'Halaman pertama', Icon: ChevronsLeft, action: () => onPageChange(0), enabled: canGoBack },
    { label: 'Halaman sebelumnya', Icon: ChevronLeft, action: () => onPageChange(pageIndex - 1), enabled: canGoBack },
    { label: 'Halaman berikutnya', Icon: ChevronRight, action: () => onPageChange(pageIndex + 1), enabled: canGoForward },
    { label: 'Halaman terakhir', Icon: ChevronsRight, action: () => onPageChange(totalPages - 1), enabled: canGoForward },
  ];

  return (
    <nav aria-label="Paginasi tabel" className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
      <p className="font-medium tabular-nums" aria-live="polite">
        {hasRowsOnPage ? (
          <>
            <strong className="text-slate-900">{offset + 1}–{Math.min(offset + pageSize, totalRows)}</strong>
            {' '}dari <strong className="text-slate-900">{totalRows}</strong> data
          </>
        ) : totalRows ? (
          <>{totalRows} data</>
        ) : (
          <>Belum ada data</>
        )}
      </p>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <label htmlFor={pageSizeId} className="whitespace-nowrap font-medium">Baris per halaman</label>
          <div className="relative">
            <NativeSelect
              id={pageSizeId}
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              className="h-8 w-16 appearance-none rounded-lg py-0 pl-2.5 pr-6 font-bold tabular-nums hover:border-emerald-400"
            >
              {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </NativeSelect>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {totalPages > 0 && (
            <span className="whitespace-nowrap font-medium tabular-nums">
              Halaman <strong className="text-slate-900">{pageIndex + 1} / {totalPages}</strong>
            </span>
          )}
          <div className="grid shrink-0 grid-cols-4 rounded-lg border border-slate-200 bg-white">
            {navigation.map(({ label, Icon, action, enabled }) => (
              <Button
                key={label}
                type="button"
                variant="plain"
                onClick={action}
                disabled={!enabled}
                aria-label={label}
                title={label}
                className="relative grid size-8 place-items-center rounded-none p-0 text-slate-600 not-first:before:pointer-events-none not-first:before:absolute not-first:before:inset-y-0 not-first:before:left-0 not-first:before:w-px not-first:before:bg-slate-200 not-first:before:content-[''] first:rounded-l-md last:rounded-r-md enabled:hover:bg-emerald-50 enabled:hover:text-emerald-700 focus-visible:z-10 disabled:opacity-40"
              >
                <Icon aria-hidden="true" className="block size-4" />
              </Button>
            ))}
          </div>
        </div>
      </div>
    </nav>
  );
}
