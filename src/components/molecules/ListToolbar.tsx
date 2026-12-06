'use client';

import { useId, useState } from 'react';
import { CheckSquare, Filter, Plus, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { DatePicker } from '@/components/atoms/DatePicker';
import { Modal } from '@/components/atoms/Modal';
import { Select, type SelectOption } from '@/components/atoms/Select';
import { SearchInput } from './SearchInput';

type SelectFilter = {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  searchable?: boolean;
  clearable?: boolean;
  disabled?: boolean;
};

type ListFilterProps = {
  selectFilter?: SelectFilter;
  additionalFilters?: SelectFilter[];
  monthFilter?: { value: Date; onChange: (date: Date) => void; placeholder?: string };
  compactFilters?: boolean | 'icon' | 'mobile-icon';
};

type ListToolbarProps = ListFilterProps & {
  title: string;
  description?: string;
  icon: LucideIcon;
  iconTone?: 'emerald' | 'amber';
  search?: { placeholder?: string; onSearch: (query: string) => void };
  selection?: { active: boolean; onToggle: () => void };
  addAction?: { label: string; onClick: () => void; icon?: LucideIcon };
};

function FilterSheet({ selectFilter, additionalFilters, monthFilter, compactFilters, onClose }: ListFilterProps & {
  onClose: () => void;
}) {
  const statusGroupName = useId();
  const [status, setStatus] = useState(selectFilter?.value);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [month, setMonth] = useState(monthFilter?.value);

  function applyFilters() {
    if (selectFilter && status !== undefined && status !== selectFilter.value) selectFilter.onChange(status);
    if (monthFilter && month && month.getTime() !== monthFilter.value.getTime()) monthFilter.onChange(month);
    for (const filter of additionalFilters ?? []) {
      const value = draft[filter.label];
      if (!filter.disabled && value !== undefined && value !== filter.value) filter.onChange(value);
    }
    onClose();
  }

  return (
    <Modal isOpen bottomSheet={compactFilters !== 'icon'} maxWidth={compactFilters === 'icon' ? 'md' : 'full'} title="Filter" icon={Filter} onClose={onClose}>
      {monthFilter && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-700">Periode</p>
          <DatePicker mode="month" value={month} onChange={setMonth} placeholder={monthFilter.placeholder ?? 'Pilih bulan'} />
        </div>
      )}
      {selectFilter && (
        <fieldset className="space-y-1.5">
          <legend className="mb-2 text-xs font-semibold text-slate-700">{selectFilter.label}</legend>
          {selectFilter.options.map((option) => (
            <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
              <input type="radio" name={statusGroupName} value={option.value} checked={status === option.value}
                onChange={() => setStatus(option.value)} className="size-4 accent-emerald-600" />
              {option.label}
            </label>
          ))}
        </fieldset>
      )}
      {additionalFilters?.map((filter) => (
        <div key={filter.label} className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-700">{filter.label}</p>
          <FilterSelect filter={filter} value={draft[filter.label] ?? filter.value}
            onChange={(value) => setDraft((current) => ({ ...current, [filter.label]: value }))} />
        </div>
      ))}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="outline" size="sm" onClick={onClose}>Batal</Button>
        <Button size="sm" onClick={applyFilters}>Terapkan Filter</Button>
      </div>
    </Modal>
  );
}

function CompactFilters({ selectFilter, additionalFilters, monthFilter, compactFilters }: ListFilterProps) {
  const [open, setOpen] = useState(false);
  const iconOnly = compactFilters === 'icon';
  const selected = selectFilter?.options.find((option) => option.value === selectFilter.value);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={iconOnly ? `Filter${selected ? ` · ${selected.label}` : ''}` : undefined}
        className={iconOnly ? 'size-9 shrink-0 p-0' : 'h-9 min-w-0 gap-1.5'}>
        <Filter className="size-3.5 shrink-0" aria-hidden="true" />
        {!iconOnly && <span className="truncate">Filter{selected ? ` · ${selected.label}` : ''}</span>}
      </Button>
      {open && <FilterSheet selectFilter={selectFilter} additionalFilters={additionalFilters} monthFilter={monthFilter}
        compactFilters={compactFilters} onClose={() => setOpen(false)} />}
    </>
  );
}

function FilterSelect({ filter, value, onChange }: {
  filter: SelectFilter;
  value: string;
  onChange: SelectFilter['onChange'];
}) {
  return (
    <Select aria-label={filter.label} options={filter.options} value={value} onChange={onChange}
      isSearchable={filter.searchable ?? false} isClearable={filter.clearable} disabled={filter.disabled} />
  );
}

export function ListFilters({ selectFilter, additionalFilters = [], monthFilter, compactFilters }: ListFilterProps) {
  if (!selectFilter && !additionalFilters.length && !monthFilter) return null;

  const filters = selectFilter ? [selectFilter, ...additionalFilters] : additionalFilters;

  const mobileIcon = compactFilters === 'mobile-icon';
  if (compactFilters && !mobileIcon) {
    return (
      <CompactFilters selectFilter={selectFilter} additionalFilters={additionalFilters}
        monthFilter={monthFilter} compactFilters={compactFilters} />
    );
  }

  return (
    <>
      {mobileIcon && (
        <div className="order-last md:hidden">
          <CompactFilters selectFilter={selectFilter} additionalFilters={additionalFilters}
            monthFilter={monthFilter} compactFilters="icon" />
        </div>
      )}
      <div className={mobileIcon
        ? 'hidden flex-wrap items-center gap-2 md:flex'
        : 'flex w-full flex-wrap items-center gap-2 sm:w-auto'}>
      {filters.map((filter) => (
        <div key={filter.label} className="w-full sm:w-48">
          <FilterSelect filter={filter} value={filter.value} onChange={filter.onChange} />
        </div>
      ))}
      {monthFilter && (
        <div className="w-full sm:w-48">
          <DatePicker mode="month" value={monthFilter.value} onChange={monthFilter.onChange}
            placeholder={monthFilter.placeholder ?? 'Pilih bulan'} />
        </div>
      )}
      </div>
    </>
  );
}

export function ListToolbar({
  title, description, icon: Icon, iconTone = 'emerald', search, selectFilter, additionalFilters, monthFilter, compactFilters, selection, addAction,
}: ListToolbarProps) {
  const AddIcon = addAction?.icon ?? Plus;
  const stretchMobileActions = compactFilters === 'mobile-icon' && Boolean(addAction);
  const filterOnlyOnMobile = compactFilters === 'mobile-icon' && !addAction && !search && !selection;
  const controlsWidth = filterOnlyOnMobile ? 'w-auto shrink-0 md:shrink' : stretchMobileActions ? 'w-full md:w-auto' : 'w-full sm:w-auto';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs sm:p-3.5">
      <div className={`flex items-center gap-2.5 ${filterOnlyOnMobile ? 'min-w-0 flex-1 md:flex-none' : ''}`}>
        <div className={`shrink-0 rounded-xl p-1.5 ${iconTone === 'amber' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
          <Icon className="size-4.5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="break-words text-base font-bold leading-tight text-slate-900 sm:text-lg">{title}</h1>
          {description && <p className="hidden text-xs font-medium text-slate-500 md:block">{description}</p>}
        </div>
      </div>

      <div className={`ml-auto flex max-w-full items-center gap-2 ${controlsWidth} ${compactFilters
        ? `flex-wrap ${typeof compactFilters === 'string' ? 'justify-end' : 'justify-between'}`
        : 'flex-col md:flex-row md:flex-wrap'}`}>
        {search && (
          <div className="w-full max-w-full sm:w-72 lg:w-80">
            <SearchInput placeholder={search.placeholder} onSearch={search.onSearch} />
          </div>
        )}
        <ListFilters selectFilter={selectFilter} additionalFilters={additionalFilters}
          monthFilter={monthFilter} compactFilters={compactFilters} />
        {(selection || addAction) && (
          <div className={`flex flex-wrap items-center gap-2 ${stretchMobileActions ? 'flex-1 md:flex-none' : compactFilters ? 'w-auto' : 'w-full md:w-auto'}`}>
            {selection && (
              <Button variant="outline" size="sm" onClick={selection.onToggle} aria-pressed={selection.active}
                className={`h-9 flex-1 shrink-0 rounded-xl px-3 text-xs font-bold shadow-xs ${selection.active
                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                <CheckSquare className="mr-1 size-3.5" />
                {selection.active ? 'Tutup Mode Massal' : 'Pilih Massal'}
              </Button>
            )}
            {addAction && (
              <Button size="sm" onClick={addAction.onClick} className="h-9 flex-1 shrink-0 rounded-xl px-4 text-xs font-bold shadow-xs">
                <AddIcon className="mr-1 size-3.5 text-amber-300" />
                {addAction.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
