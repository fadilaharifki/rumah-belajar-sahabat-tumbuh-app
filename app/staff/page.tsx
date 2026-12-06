'use client';

import React, { useState, useCallback } from 'react';
import {
  PaginationState,
  SortingState,
  type Updater
} from '@tanstack/react-table';
import { Users, Trash2, Key, AlertTriangle } from 'lucide-react';
import {
  useStaffQuery,
  useUpdateStaffMutation,
  useDeleteStaffMutation,
  useBulkDeleteStaffMutation,
  ManagementStaffItem
} from '@/hooks/queries/useStaffQueries';
import { useAbility } from '@/hooks/useAbility';
import { ConfirmationModal } from '@/components/molecules/ConfirmationModal';
import { AccountCredentialsModal, type AccountCredentials } from '@/components/molecules/AccountCredentialsModal';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { BulkSelectionBar } from '@/components/molecules/BulkSelectionBar';
import { StaffFormModal } from './Components/StaffFormModal';
import { useStaffColumns } from './useStaffColumns';
import { DataTable } from '@/components/molecules/DataTable';

const emptyStaff: ManagementStaffItem[] = [];

export default function DataStaffPage() {
  const { can } = useAbility();

  const [globalFilter, setGlobalFilter] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState<SortingState>([]);
  const activeSortBy = sorting[0]?.id;
  const activeSortOrder = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;

  // TanStack Query Hooks for Staff with BE sorting
  const { data: staffResult, isLoading, error: staffError, refetch: refetchStaff } = useStaffQuery({
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
    search: globalFilter,
    sortBy: activeSortBy,
    sortOrder: activeSortOrder,
  });
  const staffList = staffResult?.staff ?? emptyStaff;
  const handleSearch = useCallback((query: string) => {
    setGlobalFilter(query);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }, []);
  const updateStaffMutation = useUpdateStaffMutation();
  const deleteStaffMutation = useDeleteStaffMutation();
  const bulkDeleteStaffMutation = useBulkDeleteStaffMutation();

  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);


  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ManagementStaffItem | null>(null);

  // Custom Modal States (No browser native confirm alerts)
  const [createdAccountInfo, setCreatedAccountInfo] = useState<AccountCredentials | null>(null);
  const [resetTargetStaff, setResetTargetStaff] = useState<ManagementStaffItem | null>(null);
  const [deleteTargetStaff, setDeleteTargetStaff] = useState<ManagementStaffItem | null>(null);

  const confirmResetPassword = async () => {
    if (!resetTargetStaff) return;
    const staff = resetTargetStaff;
    setResetTargetStaff(null);

    const res = await updateStaffMutation.mutateAsync({
      id: staff.id,
      reset_password: true
    });

    const newPass = res.data.new_password;
    if (!newPass) return;
    setCreatedAccountInfo({
      name: staff.name,
      email: res.data.email,
      pass: newPass,
      title: 'Password Berhasil Di-reset!'
    });
  };

  const confirmDeleteStaff = async () => {
    if (!deleteTargetStaff) return;
    const id = deleteTargetStaff.id;
    setDeleteTargetStaff(null);
    await deleteStaffMutation.mutateAsync(id);
    setSelectedIds((current) => current.filter((selected) => selected !== id));
    if (staffList.length === 1) {
      setPagination((current) => ({ ...current, pageIndex: Math.max(0, current.pageIndex - 1) }));
    }
  };

  const confirmBulkDelete = async () => {
    await bulkDeleteStaffMutation.mutateAsync(selectedIds);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
    setSelectedIds([]);
    setIsBulkDeleteModalOpen(false);
  };

  const columns = useStaffColumns({
    onEdit: can('update', 'staff') ? setEditingStaff : undefined,
    onDelete: can('delete', 'staff') ? setDeleteTargetStaff : undefined,
    deleting: deleteStaffMutation.isPending,
    onReset: can('update', 'staff') ? setResetTargetStaff : undefined,
  });

  const tableOptions = {
    data: staffList,
    columns,
    state: { sorting, pagination },
    manualPagination: true,
    manualSorting: true,
    enableMultiSort: false,
    rowCount: staffResult?.pagination.total ?? 0,
    onPaginationChange: setPagination,
    onSortingChange: (updater: Updater<SortingState>) => {
      setSorting(updater);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
  };

  return (
    <div className="space-y-3.5">
      <ListToolbar
        title="Data Staff Management & Admin"
        description="Daftar pengelola tempat les, staff admin, dan perizinan."
        icon={Users}
        iconTone="amber"
        search={{ placeholder: 'Cari nama, email, atau peran staf…', onSearch: handleSearch }}
        selection={can('create', 'staff') ? {
          active: isBulkMode,
          onToggle: () => {
            if (isBulkMode) setSelectedIds([]);
            setIsBulkMode(!isBulkMode);
          },
        } : undefined}
        addAction={can('create', 'staff') ? {
          label: 'Tambah Staf',
          onClick: () => setIsFormOpen(true),
        } : undefined}
      />

      <BulkSelectionBar
        count={selectedIds.length}
        itemLabel="data staf"
        onClear={() => setSelectedIds([])}
        action={can('delete', 'staff') ? {
          label: `Hapus ${selectedIds.length} Staf Terpilih`,
          icon: Trash2,
          onClick: () => setIsBulkDeleteModalOpen(true),
        } : undefined}
      />

      {resetTargetStaff && (
        <ConfirmationModal title="Konfirmasi Reset Password Staf" icon={Key} confirmLabel="Ya, Reset Password"
          onClose={() => setResetTargetStaff(null)} onConfirm={confirmResetPassword}>
          Buat password baru untuk <strong>{resetTargetStaff.name}</strong> ({resetTargetStaff.email})?
        </ConfirmationModal>
      )}
      {deleteTargetStaff && (
        <ConfirmationModal title="Konfirmasi Hapus Staf" icon={AlertTriangle} variant="danger" confirmLabel="Ya, Hapus"
          onClose={() => setDeleteTargetStaff(null)} onConfirm={confirmDeleteStaff}>
          Hapus data staf <strong>{deleteTargetStaff.name}</strong> ({deleteTargetStaff.email}) beserta akun penggunanya?
        </ConfirmationModal>
      )}
      {createdAccountInfo && (
        <AccountCredentialsModal account={createdAccountInfo} onClose={() => setCreatedAccountInfo(null)} />
      )}

      {((isFormOpen && can('create', 'staff')) || (editingStaff && can('update', 'staff'))) && (
        <StaffFormModal key={editingStaff?.id ?? 'new'} staff={editingStaff}
          onClose={() => { setIsFormOpen(false); setEditingStaff(null); }}
          onAccountCreated={setCreatedAccountInfo} />
      )}

      <DataTable
        options={tableOptions}
        loading={isLoading}
        error={staffError ? { message: staffError.message, onRetry: () => void refetchStaff() } : undefined}
        cardClassName="p-0 overflow-hidden bg-white shadow-sm border border-slate-200"
        emptyMessage="Tidak ada data staf yang cocok."
        getRowClassName={() => `hover:bg-amber-50/20 transition ${isBulkMode ? 'cursor-pointer' : ''}`}
        selection={isBulkMode ? {
          selectedIds,
          onChange: setSelectedIds,
          getId: (item) => item.id,
          getLabel: (item) => `Pilih ${item.name}`,
          selectAllLabel: 'Pilih semua staf di halaman ini',
          selectedRowClassName: 'bg-amber-50/60',
        } : undefined}
        pagination
        showRowNumbers
      />

      {isBulkDeleteModalOpen && (
        <ConfirmationModal title="Konfirmasi Hapus Banyak Staf" icon={AlertTriangle} maxWidth="md"
          variant="danger" confirmLabel={`Ya, Hapus ${selectedIds.length} Staf`} pendingLabel="Menghapus…"
          onClose={() => setIsBulkDeleteModalOpen(false)} onConfirm={confirmBulkDelete}>
          Hapus <strong>{selectedIds.length} data staf</strong> terpilih beserta akun penggunanya?
        </ConfirmationModal>
      )}
    </div>
  );
}
