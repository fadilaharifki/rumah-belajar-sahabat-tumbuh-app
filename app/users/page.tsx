'use client';

import React, { useState, useMemo, useCallback } from 'react';
import type { PaginationState, SortingState } from '@tanstack/react-table';
import { UserCheck, Check } from 'lucide-react';
import { useRoleOptionsQuery } from '@/hooks/queries/useRolesQueries';
import {
  useUserListQuery,
  useUpdateUserMutation,
  UserAccountItem
} from '@/hooks/queries/useUsersQueries';
import { Button } from '@/components/atoms/Button';
import { Select } from '@/components/atoms/Select';

import { DataTable } from '@/components/molecules/DataTable';
import { BulkSelectionBar } from '@/components/molecules/BulkSelectionBar';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { useUserColumns } from './useUserColumns';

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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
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
    setSelectedIds([]);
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
    const selectedUsers = usersList.filter((user) => selectedIds.includes(user.id));
    if (!selectedUsers.length) return;

    const targetRole = availableRoles?.find((r) => r.id === bulkTargetRoleId);
    if (!targetRole) return;

    selectedUsers.forEach((u) => {
      updateUser({ userId: u.id, role_id: bulkTargetRoleId });
    });

    setSelectedIds([]);
  };

  const columns = useUserColumns({ roleOptions, rolePlaceholder, handleSingleRoleChange, handleToggleStatus });
  const selectedCount = usersList.filter((item) => selectedIds.includes(item.id)).length;

  return (
    <div className="space-y-3.5">
      <ListToolbar title="Data Pengguna & Penetapan Peran" icon={UserCheck}
        description="Kelola peran dan status akun terdaftar."
        search={{ placeholder: 'Cari pengguna, email...', onSearch: handleSearch }}
        selectFilter={{
          label: 'Kategori pengguna',
          options: [
            { value: 'all', label: 'Semua Kategori' },
            { value: 'Guru', label: 'Guru & Pengajar' },
            { value: 'Wali', label: 'Wali / Orang Tua' },
            { value: 'Staff', label: 'Staff & Admin' },
            { value: 'Pemilik', label: 'Pemilik / Super Admin' },
          ],
          value: selectedCategory,
          onChange: (value) => { setSelectedCategory(value); resetPage(); },
        }}
      />
      {isFetching && !isLoading && <p role="status" className="text-xs text-slate-600">Memperbarui daftar pengguna…</p>}

      {rolesError && (
        <div role="alert" className="flex items-center gap-2 text-xs text-rose-700">
          {rolesError.message}
          <button type="button" onClick={() => void refetchRoles()} className="font-semibold underline">
            Coba lagi
          </button>
        </div>
      )}

      <BulkSelectionBar count={selectedCount} itemLabel="pengguna" onClear={() => setSelectedIds([])}>
        <div className="w-48 sm:w-56">
          <Select aria-label="Peran untuk pengguna terpilih" options={roleOptions}
            placeholder={rolePlaceholder} disabled={!roleOptions.length}
            value={bulkTargetRoleId} onChange={setSelectedBulkRoleId} isSearchable isClearable={false} />
        </div>
        <Button size="sm" onClick={handleBulkAssignRole} disabled={!bulkTargetRoleId}>
          <Check className="mr-1 size-4 text-amber-300" /> Terapkan Peran
        </Button>
      </BulkSelectionBar>

      <DataTable
        options={{
          data: usersList, columns, state: { sorting, pagination },
          manualPagination: true, manualSorting: true, enableMultiSort: false,
          rowCount: userList?.pagination.total ?? 0,
          onSortingChange: (updater) => { setSorting(updater); resetPage(); },
          onPaginationChange: (updater) => { setPagination(updater); setSelectedIds([]); },
          getRowId: (row) => row.id,
        }}
        selection={{
          selectedIds,
          onChange: setSelectedIds,
          getId: (row) => row.id,
          getLabel: (row) => `Pilih ${row.full_name || row.email}`,
          selectAllLabel: 'Pilih semua pengguna di halaman ini',
          toggleOnRowClick: false,
          selectedRowClassName: 'bg-emerald-50/60 font-semibold',
        }}
        loading={isLoading}
        error={usersError ? { message: usersError.message, onRetry: () => void refetchUsers() } : undefined}
        emptyMessage="Tidak ada data pengguna yang cocok."
        cardClassName="p-0 overflow-hidden bg-white shadow-sm border border-slate-200"
        pagination
        showRowNumbers
      />
    </div>
  );
}
