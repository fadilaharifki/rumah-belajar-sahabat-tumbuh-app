'use client';

import { useCallback, useState } from 'react';
import type { PaginationState, SortingState } from '@tanstack/react-table';
import { ShieldCheck } from 'lucide-react';
import { DataTable } from '@/components/molecules/DataTable';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { useDeleteRoleMutation, useRolesQuery } from '@/hooks/queries/useRolesQueries';
import type { RoleItem } from '@/stores/useRoleStore';
import { RoleFormModal } from './Components/RoleFormModal';
import { useRoleColumns } from './useRoleColumns';

export default function ManajemenPeranPage() {
  const [search, setSearch] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [formOpen, setFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const activeSort = sorting[0];
  const { data: roleList, isLoading, error, refetch } = useRolesQuery({
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
    search,
    sortOrder: activeSort ? (activeSort.desc ? 'desc' : 'asc') : undefined,
  });
  const { mutate: deleteRole, isPending: deleting } = useDeleteRoleMutation();
  const pageRoleCount = roleList?.roles.length;
  const removeRole = useCallback((id: string) => {
    deleteRole(id, {
      onSuccess: () => {
        if (pageRoleCount === 1) setPagination((current) => ({ ...current, pageIndex: Math.max(0, current.pageIndex - 1) }));
      },
    });
  }, [deleteRole, pageRoleCount]);

  const handleSearch = useCallback((value: string) => {
    setSearch(value);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }, []);

  const columns = useRoleColumns(setEditingRole, removeRole, deleting);

  return (
    <div className="space-y-3.5">
      <ListToolbar title="Manajemen Peran & Hak Akses" icon={ShieldCheck}
        search={{ placeholder: 'Cari peran, deskripsi...', onSearch: handleSearch }}
        addAction={{ label: 'Tambah Peran', onClick: () => setFormOpen(true) }} />
      <DataTable
        options={{
          data: roleList?.roles ?? [],
          columns,
          state: { sorting, pagination },
          manualPagination: true,
          manualSorting: true,
          enableMultiSort: false,
          rowCount: roleList?.pagination.total ?? 0,
          onPaginationChange: setPagination,
          onSortingChange: (updater) => {
            setSorting(updater);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          },
          getRowId: (role) => role.id,
        }}
        loading={isLoading}
        error={error ? { message: error.message, onRetry: () => void refetch() } : undefined}
        emptyMessage="Tidak ada data peran yang cocok."
        cardClassName="p-0 overflow-hidden bg-white shadow-sm border border-slate-200"
        columnClasses={{ actions: { header: 'text-right' } }}
        pagination
        showRowNumbers
      />
      {(formOpen || editingRole) && (
        <RoleFormModal key={editingRole?.id ?? 'new'} role={editingRole} catalog={roleList?.permissions}
          onClose={() => { setFormOpen(false); setEditingRole(null); }} />
      )}
    </div>
  );
}
