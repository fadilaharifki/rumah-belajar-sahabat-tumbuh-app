'use client';

import React, { useState, useCallback } from 'react';
import {
  PaginationState,
  SortingState,
  type Updater
} from '@tanstack/react-table';
import { Trash2, Key, AlertTriangle, HeartHandshake } from 'lucide-react';
import {
  useWaliQuery,
  useUpdateWaliMutation,
  useDeleteWaliMutation,
  useBulkDeleteWaliMutation,
  WaliItem
} from '@/hooks/queries/useWaliQueries';
import { useAbility } from '@/hooks/useAbility';
import { ConfirmationModal } from '@/components/molecules/ConfirmationModal';
import { AccountCredentialsModal, type AccountCredentials } from '@/components/molecules/AccountCredentialsModal';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { BulkSelectionBar } from '@/components/molecules/BulkSelectionBar';
import { GuardianFormModal } from './Components/GuardianFormModal';
import { useGuardianColumns } from './useGuardianColumns';
import { DataTable } from '@/components/molecules/DataTable';

const emptyGuardians: WaliItem[] = [];

export default function DataWaliPage() {
  const { can } = useAbility();

  const [globalFilter, setGlobalFilter] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState<SortingState>([]);
  const activeSortBy = sorting[0]?.id;
  const activeSortOrder = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;

  // TanStack Query Hooks for Wali with BE sorting
  const { data: list, isLoading, error: listError, refetch } = useWaliQuery({
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
    search: globalFilter,
    sortBy: activeSortBy,
    sortOrder: activeSortOrder,
  });
  const waliList = list?.guardians ?? emptyGuardians;
  const handleSearch = useCallback((query: string) => {
    setGlobalFilter(query);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }, []);
  const updateWaliMutation = useUpdateWaliMutation();
  const deleteWaliMutation = useDeleteWaliMutation();
  const bulkDeleteWaliMutation = useBulkDeleteWaliMutation();

  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);


  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingWali, setEditingWali] = useState<WaliItem | null>(null);

  // Custom Modal States
  const [createdAccountInfo, setCreatedAccountInfo] = useState<AccountCredentials | null>(null);
  const [resetTargetWali, setResetTargetWali] = useState<WaliItem | null>(null);
  const [deleteTargetWali, setDeleteTargetWali] = useState<WaliItem | null>(null);

  const confirmResetPassword = async () => {
    if (!resetTargetWali) return;
    const wali = resetTargetWali;
    setResetTargetWali(null);

    const res = await updateWaliMutation.mutateAsync({
      id: wali.id,
      reset_password: true
    });

    if (!res.data.new_password || !res.data.email) return;
    setCreatedAccountInfo({
      name: wali.name,
      email: res.data.email,
      pass: res.data.new_password,
      title: 'Password Wali Berhasil Di-reset!',
    });
  };

  const confirmDeleteWali = async () => {
    if (!deleteTargetWali) return;
    const id = deleteTargetWali.id;
    setDeleteTargetWali(null);
    await deleteWaliMutation.mutateAsync(id);
    setSelectedIds((current) => current.filter((selected) => selected !== id));
    if (waliList.length === 1) {
      setPagination((current) => ({ ...current, pageIndex: Math.max(0, current.pageIndex - 1) }));
    }
  };

  const confirmBulkDelete = async () => {
    await bulkDeleteWaliMutation.mutateAsync(selectedIds);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
    setSelectedIds([]);
    setIsBulkDeleteModalOpen(false);
  };

  const columns = useGuardianColumns({
    onEdit: can('update', 'parents') ? setEditingWali : undefined,
    onDelete: can('delete', 'parents') ? setDeleteTargetWali : undefined,
    deleting: deleteWaliMutation.isPending,
    onReset: can('update', 'parents') ? setResetTargetWali : undefined,
  });

  const tableOptions = {
    data: waliList,
    columns,
    state: { sorting, pagination },
    manualPagination: true,
    manualSorting: true,
    enableMultiSort: false,
    rowCount: list?.pagination.total ?? 0,
    onPaginationChange: setPagination,
    onSortingChange: (updater: Updater<SortingState>) => {
      setSorting(updater);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
  };

  return (
    <div className="space-y-3.5">
      <ListToolbar
        title="Data Orang Tua / Wali Siswa"
        description="Daftar kontak orang tua, WhatsApp wali, dan keterikatan siswa."
        icon={HeartHandshake}
        search={{ placeholder: 'Cari wali, WhatsApp, email…', onSearch: handleSearch }}
        selection={can('create', 'parents') ? {
          active: isBulkMode,
          onToggle: () => {
            if (isBulkMode) setSelectedIds([]);
            setIsBulkMode(!isBulkMode);
          },
        } : undefined}
        addAction={can('create', 'parents') ? {
          label: 'Tambah Wali',
          onClick: () => setIsFormOpen(true),
        } : undefined}
      />

      <BulkSelectionBar
        count={selectedIds.length}
        itemLabel="data wali"
        onClear={() => setSelectedIds([])}
        action={can('delete', 'parents') ? {
          label: `Hapus ${selectedIds.length} Wali Terpilih`,
          icon: Trash2,
          onClick: () => setIsBulkDeleteModalOpen(true),
        } : undefined}
      />

      {resetTargetWali && (
        <ConfirmationModal title="Konfirmasi Reset Password Wali" icon={Key} confirmLabel="Ya, Reset Password"
          onClose={() => setResetTargetWali(null)} onConfirm={confirmResetPassword}>
          Buat password baru untuk <strong>{resetTargetWali.name}</strong> ({resetTargetWali.email})?
        </ConfirmationModal>
      )}
      {deleteTargetWali && (
        <ConfirmationModal title="Konfirmasi Hapus Wali" icon={AlertTriangle} variant="danger" confirmLabel="Ya, Hapus"
          onClose={() => setDeleteTargetWali(null)} onConfirm={confirmDeleteWali}>
          Hapus data wali <strong>{deleteTargetWali.name}</strong> ({deleteTargetWali.email}) beserta akun penggunanya?
        </ConfirmationModal>
      )}
      {createdAccountInfo && (
        <AccountCredentialsModal account={createdAccountInfo} onClose={() => setCreatedAccountInfo(null)} />
      )}

      {((isFormOpen && can('create', 'parents')) || (editingWali && can('update', 'parents'))) && (
        <GuardianFormModal key={editingWali?.id ?? 'new'} guardian={editingWali}
          onClose={() => { setIsFormOpen(false); setEditingWali(null); }}
          onAccountCreated={setCreatedAccountInfo} />
      )}

      <DataTable
        options={tableOptions}
        loading={isLoading}
        error={listError ? { message: listError.message, onRetry: () => void refetch() } : undefined}
        cardClassName="p-0 overflow-hidden bg-white shadow-sm border border-slate-200"
        emptyMessage="Tidak ada data wali yang cocok."
        getRowClassName={() => `hover:bg-emerald-50/20 transition ${isBulkMode ? 'cursor-pointer' : ''}`}
        selection={isBulkMode ? {
          selectedIds,
          onChange: setSelectedIds,
          getId: (item) => item.id,
          getLabel: (item) => `Pilih ${item.name}`,
          selectAllLabel: 'Pilih semua wali di halaman ini',
        } : undefined}
        pagination
        showRowNumbers
      />

      {isBulkDeleteModalOpen && (
        <ConfirmationModal title="Konfirmasi Hapus Banyak Wali" icon={AlertTriangle} maxWidth="md"
          variant="danger" confirmLabel={`Ya, Hapus ${selectedIds.length} Wali`} pendingLabel="Menghapus…"
          onClose={() => setIsBulkDeleteModalOpen(false)} onConfirm={confirmBulkDelete}>
          Hapus <strong>{selectedIds.length} data wali</strong> terpilih beserta akun penggunanya?
        </ConfirmationModal>
      )}
    </div>
  );
}
