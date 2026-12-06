'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import type { PaginationState, SortingState } from '@tanstack/react-table';
import { AlertTriangle, Key, Trash2, UserCheck } from 'lucide-react';
import {
  useGuruListQuery,
  useUpdateGuruMutation,
  useDeleteGuruMutation,
  useBulkDeleteGuruMutation,
  TeacherItem
} from '@/hooks/queries/useGuruQueries';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAbility } from '@/hooks/useAbility';
import { ConfirmationModal } from '@/components/molecules/ConfirmationModal';
import { AccountCredentialsModal, type AccountCredentials } from '@/components/molecules/AccountCredentialsModal';
import { BulkSelectionBar } from '@/components/molecules/BulkSelectionBar';
import { ListToolbar } from '@/components/molecules/ListToolbar';

import { DataTable } from '@/components/molecules/DataTable';
import { TeacherFormModal } from './Components/TeacherFormModal';
import { useTeacherColumns } from './useTeacherColumns';

const emptyTeachers: TeacherItem[] = [];

export default function DataGuruPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { can } = useAbility();

  const [globalFilter, setGlobalFilter] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState<SortingState>([]);
  const activeSortBy = sorting[0]?.id;
  const activeSortOrder = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;

  const canListGuru = can('list', 'teachers');
  const ownTeacherId = can('read_own', 'teachers') ? user?.teacher_id : undefined;

  useEffect(() => {
    if (!canListGuru && ownTeacherId) router.replace(`/teachers/${ownTeacherId}`);
  }, [canListGuru, ownTeacherId, router]);

  // TanStack Query Hooks for Guru with BE sorting
  const { data: guruList, isLoading, error: guruError, refetch: refetchGuru } = useGuruListQuery({
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
    search: globalFilter,
    enabled: canListGuru,
    sortBy: activeSortBy,
    sortOrder: activeSortOrder,
  });
  const teachers = guruList?.teachers ?? emptyTeachers;
  const handleSearch = useCallback((query: string) => {
    setGlobalFilter(query);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }, []);
  const updateGuruMutation = useUpdateGuruMutation();
  const deleteGuruMutation = useDeleteGuruMutation();
  const bulkDeleteGuruMutation = useBulkDeleteGuruMutation();

  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingGuru, setEditingGuru] = useState<TeacherItem | null>(null);
  // Custom Modal States
  const [createdAccountInfo, setCreatedAccountInfo] = useState<AccountCredentials | null>(null);
  const [resetTargetGuru, setResetTargetGuru] = useState<TeacherItem | null>(null);
  const [deleteTargetGuru, setDeleteTargetGuru] = useState<TeacherItem | null>(null);

  const confirmResetPassword = async () => {
    if (!resetTargetGuru) return;
    const guru = resetTargetGuru;
    setResetTargetGuru(null);

    const res = await updateGuruMutation.mutateAsync({
      id: guru.id,
      reset_password: true
    });

    const newPass = res.data.new_password;
    if (!newPass) return;
    setCreatedAccountInfo({
      name: guru.name,
      email: guru.email,
      pass: newPass,
      title: 'Password Guru Berhasil Di-reset!'
    });
  };

  const confirmDeleteGuru = async () => {
    if (!deleteTargetGuru) return;
    const id = deleteTargetGuru.id;
    setDeleteTargetGuru(null);
    await deleteGuruMutation.mutateAsync(id);
    setSelectedIds((current) => current.filter((selectedId) => selectedId !== id));
    if (teachers.length === 1) {
      setPagination((current) => ({ ...current, pageIndex: Math.max(0, current.pageIndex - 1) }));
    }
  };

  const confirmBulkDelete = async () => {
    await bulkDeleteGuruMutation.mutateAsync(selectedIds);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
    setSelectedIds([]);
    setIsBulkDeleteModalOpen(false);
  };

  const openTeacher = useCallback((guru: TeacherItem) => router.push(`/teachers/${guru.id}`), [router]);

  const columns = useTeacherColumns({
    onOpen: openTeacher,
    onEdit: can('update', 'teachers') ? setEditingGuru : undefined,
    onReset: can('update', 'teachers') ? setResetTargetGuru : undefined,
    onDelete: can('delete', 'teachers') ? setDeleteTargetGuru : undefined,
    deleting: deleteGuruMutation.isPending,
  });

  return (
    <div className="space-y-3.5">
      <ListToolbar
        title="Data Guru & Pengajar Pendamping"
        description="Daftar pengajar dan akun yang terkait."
        icon={UserCheck}
        search={{ placeholder: 'Cari nama guru, email, subjek...', onSearch: handleSearch }}
        selection={can('create', 'teachers') ? {
          active: isBulkMode,
          onToggle: () => {
            if (isBulkMode) setSelectedIds([]);
            setIsBulkMode(!isBulkMode);
          },
        } : undefined}
        addAction={can('create', 'teachers') ? {
          label: 'Tambah Guru',
          onClick: () => setIsFormOpen(true),
        } : undefined}
      />

      <BulkSelectionBar
        count={selectedIds.length}
        itemLabel="data guru"
        onClear={() => setSelectedIds([])}
        action={can('delete', 'teachers') ? {
          label: `Hapus ${selectedIds.length} Guru Terpilih`,
          icon: Trash2,
          onClick: () => setIsBulkDeleteModalOpen(true),
        } : undefined}
      />

      <DataTable
        options={{
          data: teachers,
          columns,
          state: { pagination, sorting },
          manualPagination: true,
          manualSorting: true,
          enableMultiSort: false,
          rowCount: guruList?.pagination.total ?? 0,
          onPaginationChange: setPagination,
          onSortingChange: (updater) => {
            setSorting(updater);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          },
        }}
        loading={!canListGuru || isLoading}
        error={guruError ? { message: guruError.message, onRetry: () => void refetchGuru() } : undefined}
        cardClassName="p-0 overflow-hidden bg-white shadow-sm border border-slate-200"
        emptyMessage="Tidak ada data guru yang cocok."
        getRowClassName={() => 'hover:bg-emerald-50/40 cursor-pointer transition group'}
        onRowClick={openTeacher}
        selection={isBulkMode ? {
          selectedIds,
          onChange: setSelectedIds,
          getId: (guru) => guru.id,
          getLabel: (guru) => `Pilih ${guru.name}`,
          selectAllLabel: 'Pilih semua guru di halaman ini',
        } : undefined}
        pagination
        showRowNumbers
      />

      {resetTargetGuru && (
        <ConfirmationModal title="Konfirmasi Reset Password Guru" icon={Key} confirmLabel="Ya, Reset Password"
          onClose={() => setResetTargetGuru(null)} onConfirm={confirmResetPassword}>
          Buat password baru untuk <strong>{resetTargetGuru.name}</strong> ({resetTargetGuru.email})?
        </ConfirmationModal>
      )}
      {deleteTargetGuru && (
        <ConfirmationModal title="Konfirmasi Hapus Guru" icon={AlertTriangle} variant="danger" confirmLabel="Ya, Hapus"
          onClose={() => setDeleteTargetGuru(null)} onConfirm={confirmDeleteGuru}>
          Hapus data guru <strong>{deleteTargetGuru.name}</strong> ({deleteTargetGuru.email}) beserta akun penggunanya?
        </ConfirmationModal>
      )}
      {createdAccountInfo && (
        <AccountCredentialsModal account={createdAccountInfo} onClose={() => setCreatedAccountInfo(null)} />
      )}

      {((isFormOpen && can('create', 'teachers')) || (editingGuru && can('update', 'teachers'))) && (
        <TeacherFormModal key={editingGuru?.id ?? 'new'} teacher={editingGuru}
          onClose={() => {
            setIsFormOpen(false);
            setEditingGuru(null);
          }}
          onAccountCreated={setCreatedAccountInfo} />
      )}


      {isBulkDeleteModalOpen && (
        <ConfirmationModal title="Konfirmasi Hapus Banyak Guru" icon={AlertTriangle} maxWidth="md"
          variant="danger" confirmLabel={`Ya, Hapus ${selectedIds.length} Guru`} pendingLabel="Menghapus…"
          onClose={() => setIsBulkDeleteModalOpen(false)} onConfirm={confirmBulkDelete}>
          Hapus <strong>{selectedIds.length} data guru</strong> terpilih beserta akun penggunanya?
        </ConfirmationModal>
      )}
    </div>
  );
}
