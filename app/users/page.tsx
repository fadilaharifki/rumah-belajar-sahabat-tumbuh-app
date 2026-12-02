'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  ColumnDef,
  SortingState,
  PaginationState,
  RowSelectionState
} from '@tanstack/react-table';
import { UserCheck, Mail, ArrowUpDown, ArrowUp, ArrowDown, Check, Power } from 'lucide-react';
import { useRoleOptionsQuery } from '@/hooks/queries/useRolesQueries';
import {
  useUserListQuery,
  useUpdateUserMutation,
  UserAccountItem
} from '@/hooks/queries/useUsersQueries';
import { Card } from '@/components/atoms/Card';
import { Checkbox } from '@/components/atoms/Checkbox';
import { Button } from '@/components/atoms/Button';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { SearchInput } from '@/components/molecules/SearchInput';
import { Select } from '@/components/atoms/Select';
import { TablePagination } from '@/components/molecules/TablePagination';
import { SkeletonTable } from '@/components/atoms/Skeleton';

export default function DataPenggunaPage() {
  const { data: availableRoles, isPending: rolesPending, error: rolesError, refetch: refetchRoles } = useRoleOptionsQuery();
  const roleOptions = useMemo(
    () => availableRoles?.map(({ id, name }) => ({ value: id, label: name })) ?? [],
    [availableRoles]
  );
  const rolePlaceholder = rolesPending ? 'Memuat peran…' : 'Pilih peran';

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [globalFilter, setGlobalFilter] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const activeSort = sorting[0];

  const { data: userList, isLoading, isFetching, error: usersError, refetch: refetchUsers } =
    useUserListQuery({
      category: selectedCategory,
      search: globalFilter,
      page: pagination.pageIndex + 1,
      pageSize: pagination.pageSize,
      sortBy: activeSort?.id,
      sortOrder: activeSort ? (activeSort.desc ? 'desc' : 'asc') : undefined,
    });
  const usersList = userList?.data ?? [];
  const { mutate: updateUser } = useUpdateUserMutation();

  const resetPage = useCallback(() => {
    setPagination((current) => ({ ...current, pageIndex: 0 }));
    setRowSelection({});
  }, []);

  const handleSearch = useCallback((query: string) => {
    setGlobalFilter(query);
    resetPage();
  }, [resetPage]);

  // Bulk Assign Target Role State
  const [selectedBulkRoleId, setSelectedBulkRoleId] = useState('');
  const bulkTargetRoleId = roleOptions.some(({ value }) => value === selectedBulkRoleId)
    ? selectedBulkRoleId
    : roleOptions[0]?.value ?? '';

  // Single Role Change Handler
  const handleSingleRoleChange = useCallback((userId: string, targetRoleId: string) => {
    updateUser({ userId, role_id: targetRoleId });
  }, [updateUser]);

  // Toggle Account Active / Inactive Status
  const handleToggleStatus = useCallback((user: UserAccountItem) => {
    const nextStatus = user.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    updateUser({ userId: user.id, status: nextStatus });
  }, [updateUser]);

  // Bulk Assign Roles Handler
  const handleBulkAssignRole = () => {
    const selectedUsers = usersList.filter((user) => rowSelection[user.id]);
    if (!selectedUsers.length) return;

    const targetRole = availableRoles?.find((r) => r.id === bulkTargetRoleId);
    if (!targetRole) return;

    selectedUsers.forEach((u) => {
      updateUser({ userId: u.id, role_id: bulkTargetRoleId });
    });

    setRowSelection({});
  };

  const columns = useMemo<ColumnDef<UserAccountItem>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            aria-label="Pilih semua pengguna di halaman ini"
            checked={table.getIsAllPageRowsSelected()}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label={`Pilih ${row.original.full_name}`}
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
          />
        )
      },
      {
        accessorKey: 'full_name',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
          >
            <span>Nama & Email Pengguna</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => {
          const userName = (info.getValue() as string) || info.row.original.email?.split('@')[0] || 'Pengguna';
          const avatarUrl = info.row.original.avatar_url;
          return (
            <div className="flex items-center gap-3 min-w-0 max-w-[220px]">
              <Avatar name={userName} src={avatarUrl} size="md" className="shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 text-sm truncate" title={userName}>{userName}</div>
                <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 min-w-0">
                  <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate" title={info.row.original.email}>{info.row.original.email}</span>
                </div>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: 'category',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
          >
            <span>Kategori Entitas</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => (
          <Badge variant={info.getValue() === 'Pemilik' ? 'amber' : 'emerald'} size="sm">
            {info.getValue() as string}
          </Badge>
        )
      },
      {
        accessorKey: 'role_id',
        header: 'Peran Akun (Assigned Role)',
        cell: (info) => (
          <div className="w-56">
            <Select
              options={roleOptions}
              placeholder={rolePlaceholder}
              disabled={roleOptions.length === 0}
              value={info.getValue() as string}
              onChange={(val) => handleSingleRoleChange(info.row.original.id, val)}
              isSearchable
              isClearable={false}
            />
          </div>
        )
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center justify-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer w-full text-center"
          >
            <span>Status Akun</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => {
          const isAktif = info.getValue() === 'Aktif';
          return (
            <div className="text-center">
              <button
                type="button"
                onClick={() => handleToggleStatus(info.row.original)}
                title={isAktif ? 'Klik untuk menonaktifkan akun' : 'Klik untuk mengaktifkan akun'}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition transform active:scale-95 cursor-pointer shadow-2xs ${
                  isAktif
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-rose-100 hover:text-rose-800 hover:border-rose-300'
                    : 'bg-slate-100 text-slate-600 border border-slate-300 hover:bg-emerald-100 hover:text-emerald-800 hover:border-emerald-300'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{isAktif ? '● Aktif' : '○ Nonaktif'}</span>
              </button>
            </div>
          );
        }
      }
    ],
    [roleOptions, rolePlaceholder, handleSingleRoleChange, handleToggleStatus]
  );

  const table = useReactTable({
    data: usersList,
    columns,
    state: { sorting, rowSelection, pagination },
    manualPagination: true,
    manualSorting: true,
    enableMultiSort: false,
    rowCount: userList?.pagination.total ?? 0,
    onSortingChange: (updater) => {
      setSorting(updater);
      resetPage();
    },
    onPaginationChange: (updater) => {
      setPagination(updater);
      setRowSelection({});
    },
    onRowSelectionChange: setRowSelection,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
  });

  const selectedCount = table.getSelectedRowModel().rows.length;

  return (
    <div className="space-y-3.5">
      {/* Integrated Header, Search & Bulk Action Toolbar Bar */}
      <div className="bg-white p-3 sm:p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
              <UserCheck className="w-4.5 h-4.5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                Data Pengguna & Penetapan Peran
              </h1>
              <p className="text-xs text-slate-500 font-medium hidden md:block">
                Kelola peran (Role Assignment) dan status akun terdaftar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto w-full sm:w-auto">
            {/* Backend Entity Category Filter */}
            <div className="w-full sm:w-48">
              <Select
                options={[
                  { value: 'all', label: 'Semua Kategori' },
                  { value: 'Guru', label: 'Guru & Pengajar' },
                  { value: 'Wali', label: 'Wali / Orang Tua' },
                  { value: 'Staff', label: 'Staff & Admin' },
                  { value: 'Pemilik', label: 'Pemilik / Super Admin' }
                ]}
                value={selectedCategory}
                onChange={(val) => {
                  setSelectedCategory(val);
                  resetPage();
                }}
                placeholder="Filter Kategori..."
                isSearchable={false}
              />
            </div>

            <div className="w-full sm:w-56">
              <SearchInput placeholder="Cari pengguna, email..." onSearch={handleSearch} />
            </div>

            {isFetching && (
              <span className="text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 animate-pulse hidden xl:inline">
                🔄 Memuat Data BE...
              </span>
            )}
          </div>
        </div>

        {rolesError && (
          <div role="alert" className="flex items-center gap-2 text-xs text-rose-700">
            {rolesError.message}
            <button type="button" onClick={() => void refetchRoles()} className="font-semibold underline">
              Coba lagi
            </button>
          </div>
        )}

        {/* BULK ACTION BAR INTEGRATED */}
        {selectedCount > 0 && (
          <div className="flex flex-wrap items-center gap-2 p-2 bg-emerald-50 rounded-xl border border-emerald-200 animate-in fade-in w-full">
            <span className="text-xs font-semibold text-emerald-950 px-2">
              ⚡ {selectedCount} Pengguna Dipilih
            </span>

            <div className="w-48 sm:w-56">
              <Select
                options={roleOptions}
                placeholder={rolePlaceholder}
                disabled={roleOptions.length === 0}
                value={bulkTargetRoleId}
                onChange={(val) => setSelectedBulkRoleId(val)}
                isSearchable
                isClearable={false}
              />
            </div>

            <Button variant="primary" size="sm" onClick={handleBulkAssignRole} disabled={!bulkTargetRoleId} className="shadow-xs text-xs">
              <Check className="w-4 h-4 mr-1 text-amber-300" /> Terapkan Role Terpilih
            </Button>
          </div>
        )}
      </div>

      {/* TanStack Table dengan Skeleton State */}
      {isLoading ? (
        <SkeletonTable rows={5} />
      ) : usersError ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-rose-700">
          {usersError.message}
          <button type="button" onClick={() => void refetchUsers()} className="font-semibold underline">
            Coba lagi
          </button>
        </div>
      ) : (
        <Card className="p-0 overflow-hidden bg-white shadow-sm border border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className="bg-slate-50 border-b border-slate-200">
                    {headerGroup.headers.map((header) => (
                      <th key={header.id} className="px-3.5 py-2.5 text-[11px] font-extrabold text-slate-700 uppercase tracking-wider">
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-medium">
                {table.getRowModel().rows.length > 0 ? (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className={`hover:bg-emerald-50/30 transition ${
                        row.getIsSelected() ? 'bg-emerald-50/60 font-semibold' : ''
                      }`}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-3.5 py-2.5 align-middle">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={columns.length} className="text-center py-12 text-slate-400">
                      Tidak ada data pengguna yang cocok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <TablePagination table={table} />
        </Card>
      )}
    </div>
  );
}
