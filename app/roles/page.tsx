'use client';

import React, { useState, useMemo, useCallback } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  ColumnDef,
  PaginationState,
  SortingState
} from '@tanstack/react-table';
import { ShieldCheck, Plus, Edit3, Trash2, ArrowUpDown, ArrowUp, ArrowDown, Folder, CheckSquare, Square, Save } from 'lucide-react';
import {
  useRolesQuery,
  useCreateRoleMutation,
  useUpdateRolePermissionsMutation,
  useDeleteRoleMutation
} from '@/hooks/queries/useRolesQueries';
import { RoleItem, ALL_CRUD_PERMISSIONS } from '@/stores/useRoleStore';
import { Card } from '@/components/atoms/Card';
import { Checkbox } from '@/components/atoms/Checkbox';
import { Button } from '@/components/atoms/Button';
import { Badge } from '@/components/atoms/Badge';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { SearchInput } from '@/components/molecules/SearchInput';
import { TablePagination } from '@/components/molecules/TablePagination';
import { SkeletonTable } from '@/components/atoms/Skeleton';

// Hierarchical Grouped CRUD Permissions Definition
export const PERMISSION_GROUPS = [
  {
    name: 'Dashboard Utama',
    items: [
      { key: 'dashboard:read', label: 'Melihat Dashboard Utama (Read)' }
    ]
  },
  {
    name: 'Presensi & Check-In',
    items: [
      { key: 'attendance:read', label: 'Melihat Lembar Presensi (Read)' },
      { key: 'attendance:create', label: 'Check-In Presensi (Create)' },
      { key: 'attendance:update', label: 'Mengedit Status Presensi (Update)' },
      { key: 'attendance:approve', label: 'Approval & Validasi Evaluasi (Approve)' },
      { key: 'attendance:delete', label: 'Menghapus Data Presensi (Delete)' },
      { key: 'attendance:bypass_schedule', label: 'Bypass Jadwal & Bebas Waktu Check-In (Bypass)' }
    ]
  },
  {
    name: 'Jadwal Ngajar & Sesi',
    items: [
      { key: 'schedules:read', label: 'Melihat Jadwal Ngajar (Read)' },
      { key: 'schedules:create', label: 'Menambah Sesi Jadwal Baru (Create)' },
      { key: 'schedules:update', label: 'Mengedit Jam & Pengajar (Update)' },
      { key: 'schedules:delete', label: 'Menghapus Sesi Jadwal (Delete)' }
    ]
  },
  {
    name: 'Kelompok',
    items: ALL_CRUD_PERMISSIONS.filter((permission) => permission.group === 'Kelompok')
  },
  {
    name: 'Data Guru / Pengajar',
    items: [
      { key: 'teachers:list', label: 'Melihat daftar guru' },
      { key: 'teachers:read', label: 'Melihat detail guru' },
      { key: 'teachers:read_own', label: 'Melihat profil guru sendiri' },
      { key: 'teachers:create', label: 'Menambah Guru Baru (Create)' },
      { key: 'teachers:update', label: 'Mengedit Data Guru (Update)' },
      { key: 'teachers:delete', label: 'Menghapus Data Guru (Delete)' }
    ]
  },
  {
    name: 'Data Siswa Bimbingan',
    items: [
      { key: 'students:read', label: 'Melihat Data Siswa (Read)' },
      { key: 'students:create', label: 'Menambah Siswa Baru (Create)' },
      { key: 'students:update', label: 'Mengedit & Catatan Progress (Update)' },
      { key: 'students:delete', label: 'Menghapus Data Siswa (Delete)' }
    ]
  },
  {
    name: 'Data Wali Siswa',
    items: [
      { key: 'parents:read', label: 'Melihat Data Wali (Read)' },
      { key: 'parents:create', label: 'Menambah Wali Baru (Create)' },
      { key: 'parents:update', label: 'Mengedit Data Wali (Update)' },
      { key: 'parents:delete', label: 'Menghapus Data Wali (Delete)' }
    ]
  },
  {
    name: 'Data Staff Management',
    items: [
      { key: 'staff:read', label: 'Melihat Data Staff (Read)' },
      { key: 'staff:create', label: 'Menambah Staff Baru (Create)' },
      { key: 'staff:update', label: 'Mengedit Data Staff (Update)' },
      { key: 'staff:delete', label: 'Menghapus Data Staff (Delete)' }
    ]
  },
  {
    name: 'Penggajian & Keuangan',
    items: [
      { key: 'payroll:read', label: 'Melihat Rekap Payroll (Read)' },
      { key: 'payroll:export', label: 'Export Laporan PDF (Export)' }
    ]
  },
  ...['Pengiriman Laporan', 'Pengaturan Aplikasi', 'WhatsApp'].map((name) => ({
    name,
    items: ALL_CRUD_PERMISSIONS.filter((permission) => permission.group === name),
  })),
  {
    name: 'Manajemen Peran (RBAC)',
    items: [
      { key: 'roles:manage', label: 'Atur Peran & Ability (Manage)' }
    ]
  }
];

export default function ManajemenPeranPage() {
  // TanStack Query Hooks
  const createRoleMutation = useCreateRoleMutation();
  const updatePermissionsMutation = useUpdateRolePermissionsMutation();
  const deleteRoleMutation = useDeleteRoleMutation();

  const [globalFilter, setGlobalFilter] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const activeSort = sorting[0];
  const { data: roleList, isLoading, error: rolesError, refetch: refetchRoles } = useRolesQuery({
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
    search: globalFilter,
    sortOrder: activeSort ? (activeSort.desc ? 'desc' : 'asc') : undefined,
  });

  const handleSearch = useCallback((query: string) => {
    setGlobalFilter(query);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }, []);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);

  // Form State for creating new role
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<string[]>(['students:read']);

  // Form State for editing role details
  const [editRoleName, setEditRoleName] = useState('');
  const [editRoleDesc, setEditRoleDesc] = useState('');

  const handleOpenEditRole = (role: RoleItem) => {
    setEditingRole({ ...role, permissions: [...role.permissions] });
    setEditRoleName(role.name);
    setEditRoleDesc(role.description || '');
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;

    await createRoleMutation.mutateAsync({
      name: newRoleName,
      description: newRoleDesc || 'Peran kustom buatan admin',
      permissions: newRolePerms
    });

    setNewRoleName('');
    setNewRoleDesc('');
    setNewRolePerms(['students:read']);
    setIsFormOpen(false);
  };

  // Master Select All for Form Create Role
  const allPermKeys = ALL_CRUD_PERMISSIONS.map((p) => p.key);
  const isFormAllSelected = allPermKeys.every((k) => newRolePerms.includes(k));

  const handleFormSelectAll = () => {
    if (isFormAllSelected) {
      setNewRolePerms([]);
    } else {
      setNewRolePerms(allPermKeys);
    }
  };

  // Section Select All for Form Create Role
  const handleFormSelectSection = (groupItems: { key: string }[]) => {
    const groupKeys = groupItems.map((i) => i.key);
    const allSectionSelected = groupKeys.every((k) => newRolePerms.includes(k));

    if (allSectionSelected) {
      setNewRolePerms((prev) => prev.filter((k) => !groupKeys.includes(k)));
    } else {
      setNewRolePerms((prev) => Array.from(new Set([...prev, ...groupKeys])));
    }
  };

  const handleFormToggleItem = (permKey: string) => {
    setNewRolePerms((prev) =>
      prev.includes(permKey) ? prev.filter((k) => k !== permKey) : [...prev, permKey]
    );
  };

  // Local State Toggle for Modal Permission (No API Request On Checkbox Toggle)
  const toggleModalPermission = (permKey: string) => {
    if (!editingRole || editingRole.id === '11111111-1111-1111-1111-000000000001') return;

    const hasPerm = editingRole.permissions.includes(permKey);
    const updatedPerms = hasPerm
      ? editingRole.permissions.filter((p) => p !== permKey)
      : [...editingRole.permissions, permKey];

    setEditingRole({ ...editingRole, permissions: updatedPerms });
  };

  // Local State Section Toggle for Modal Permission
  const toggleGroupAll = (groupItems: { key: string }[]) => {
    if (!editingRole || editingRole.id === '11111111-1111-1111-1111-000000000001') return;

    const groupKeys = groupItems.map((item) => item.key);
    const allChecked = groupKeys.every((k) => editingRole.permissions.includes(k));

    let updatedPerms: string[];
    if (allChecked) {
      updatedPerms = editingRole.permissions.filter((k) => !groupKeys.includes(k));
    } else {
      const added = groupKeys.filter((k) => !editingRole.permissions.includes(k));
      updatedPerms = [...editingRole.permissions, ...added];
    }

    setEditingRole({ ...editingRole, permissions: updatedPerms });
  };

  // Batch Save Handler: Saves role name, description, and permissions together
  const handleSaveAbilities = async () => {
    if (!editingRole) return;
    if (!editRoleName.trim()) return;

    await updatePermissionsMutation.mutateAsync({
      roleId: editingRole.id,
      name: editRoleName.trim(),
      description: editRoleDesc.trim(),
      permissions: editingRole.permissions
    });

    setEditingRole(null);
  };

  const columns = useMemo<ColumnDef<RoleItem>[]>(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <button
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
            className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs hover:text-emerald-700 cursor-pointer"
          >
            <span>Nama Peran (Role)</span>
            {column.getIsSorted() === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-emerald-600 font-bold" />
            ) : column.getIsSorted() === 'desc' ? (
              <ArrowDown className="w-3.5 h-3.5 text-emerald-600 font-bold" />
            ) : (
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        ),
        cell: (info) => (
          <div className="font-semibold text-slate-900 text-sm">{info.getValue() as string}</div>
        )
      },
      {
        accessorKey: 'description',
        header: 'Deskripsi Hak Akses',
        cell: (info) => <div className="text-slate-600 text-xs">{info.getValue() as string}</div>
      },
      {
        accessorKey: 'permissions',
        header: 'Total Izin Terpasang',
        cell: (info) => {
          const perms = (info.getValue() as string[]) || [];
          return (
            <Badge variant={perms.length > 10 ? 'emerald' : 'amber'} size="sm">
              ⚡ {perms.length} CRUD Abilities
            </Badge>
          );
        }
      },
      {
        id: 'actions',
        header: () => <div className="text-right">Aksi & Edit Peran</div>,
        cell: (info) => (
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenEditRole(info.row.original)}
              className="text-xs font-semibold"
            >
              <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit Peran & Ability
            </Button>

            {info.row.original.id !== '11111111-1111-1111-1111-000000000001' && (
              <button
                onClick={() => deleteRoleMutation.mutate(info.row.original.id, {
                  onSuccess: () => {
                    if (roleList?.roles.length === 1) {
                      setPagination((current) => ({ ...current, pageIndex: Math.max(0, current.pageIndex - 1) }));
                    }
                  },
                })}
                disabled={deleteRoleMutation.isPending}
                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                title="Hapus Role"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )
      }
    ],
    [deleteRoleMutation, roleList?.roles.length]
  );

  const table = useReactTable({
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
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-3.5">
      {/* Integrated Header & Search Toolbar Bar */}
      <div className="bg-white p-3 sm:p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
            <ShieldCheck className="w-4.5 h-4.5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
              Manajemen Peran Kustom & Access Control (RBAC)
            </h1>
            <p className="text-xs text-slate-500 font-medium hidden md:block">
              Atur peran kustom baru dan centang modul ability perizinan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto w-full sm:w-auto">
          <div className="w-full sm:w-64">
            <SearchInput placeholder="Cari peran, deskripsi..." onSearch={handleSearch} />
          </div>

          <Button variant="primary" size="sm" onClick={() => setIsFormOpen(!isFormOpen)} className="shadow-xs text-xs font-bold h-9 px-4 rounded-xl shrink-0">
            <Plus className="w-3.5 h-3.5 mr-1 text-amber-300" /> Tambah Role
          </Button>
        </div>
      </div>

      {/* TanStack Table dengan Skeleton State */}
      {isLoading ? (
        <SkeletonTable rows={5} />
      ) : rolesError ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-rose-700">
          {rolesError.message}
          <button type="button" onClick={() => void refetchRoles()} className="font-semibold underline">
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
              <tbody className="divide-y divide-slate-100 text-xs">
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="text-center py-8 text-slate-400 font-medium">
                      Belum ada data peran ditemukan.
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80 transition">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-3.5 py-2.5">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TablePagination table={table} />
        </Card>
      )}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title="Form Buat Role Kustom Baru"
        icon={ShieldCheck}
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">Pilih Hak Akses (Ability) Peran:</span>
            {/* MASTER SELECT ALL BUTTON */}
            <button
              type="button"
              onClick={handleFormSelectAll}
              className="px-3 py-1 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              {isFormAllSelected ? (
                <>
                  <Square className="w-3.5 h-3.5 text-amber-300" /> Hapus Semua Centang
                </>
              ) : (
                <>
                  <CheckSquare className="w-3.5 h-3.5 text-amber-300" /> Pilih Semua Ability ({allPermKeys.length})
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleCreateRole} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label required className="text-xs font-bold text-slate-700 mb-1">Nama Peran Baru:</Label>
                <Input required value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="Misal: Guru Piket / Pendamping Lapangan" />
              </div>
              <div>
                <Label className="text-xs font-bold text-slate-700 mb-1">Deskripsi Peran:</Label>
                <Input value={newRoleDesc} onChange={(e) => setNewRoleDesc(e.target.value)} placeholder="Penjelasan singkat hak akses..." />
              </div>
            </div>

            {/* SECTION-BY-SECTION ABILITY CHECKBOXES */}
            <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {PERMISSION_GROUPS.map((group) => {
                  const groupKeys = group.items.map((i) => i.key);
                  const isGroupAllSelected = groupKeys.every((k) => newRolePerms.includes(k));

                  return (
                    <div key={group.name} className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                      <div className="p-2.5 bg-slate-100/90 flex items-center justify-between border-b border-slate-200">
                        <span className="font-semibold text-xs text-slate-800 flex items-center gap-1.5">
                          <Folder className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{group.name}</span>
                        </span>

                        {/* SECTION SELECT ALL TOGGLE */}
                        <Button variant="plain"
                          type="button"
                          onClick={() => handleFormSelectSection(group.items)}
                          className="text-[10px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer bg-white px-2 py-0.5 rounded-lg border border-slate-200"
                        >
                          {isGroupAllSelected ? 'Batal Centang' : '✓ Select Section'}
                        </Button>
                      </div>

                      <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50/50">
                        {group.items.map((item) => {
                          const isChecked = newRolePerms.includes(item.key);
                          return (
                            <Label
                              key={item.key}
                              contentClassName="flex min-w-0 items-center gap-2"
                              className={`mb-0 p-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition ${isChecked
                                  ? 'bg-emerald-100/80 border-emerald-300 text-emerald-950'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                            >
                              <Checkbox
                                checked={isChecked}
                                onChange={() => handleFormToggleItem(item.key)}
                                className="size-3.5"
                              />
                              <span className="truncate">{item.label}</span>
                            </Label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" size="sm" type="button" onClick={() => setIsFormOpen(false)} className="h-9 px-4 text-xs font-bold rounded-xl">
                Batal
              </Button>
              <Button variant="primary" size="sm" type="submit" disabled={createRoleMutation.isPending} className="h-9 px-5 text-xs font-bold rounded-xl shadow-md">
                {createRoleMutation.isPending ? 'Menyimpan...' : 'Simpan Role Baru'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* 2. REUSABLE MODAL: EDIT PERAN & ABILITY */}
      <Modal
        isOpen={!!editingRole}
        onClose={() => setEditingRole(null)}
        title={editingRole ? `Edit Peran & Ability — ${editingRole.name}` : 'Edit Peran'}
        icon={ShieldCheck}
        maxWidth="2xl"
      >
        {editingRole && (
          <div className="space-y-4">
            {/* ROLE NAME & DESCRIPTION INPUTS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50/80 rounded-2xl border border-slate-200">
              <div>
                <Label required className="text-xs font-bold text-slate-700 mb-1">Nama Peran (Role):</Label>
                <Input
                  required
                  value={editRoleName}
                  onChange={(e) => setEditRoleName(e.target.value)}
                  disabled={editingRole.id === '11111111-1111-1111-1111-000000000001'}
                  placeholder="Misal: Guru Senior / Koordinator"
                />
                {editingRole.id === '11111111-1111-1111-1111-000000000001' && (
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Role Pemilik Utama dilindungi sistem.</span>
                )}
              </div>
              <div>
                <Label className="text-xs font-bold text-slate-700 mb-1">Deskripsi Peran:</Label>
                <Input
                  value={editRoleDesc}
                  onChange={(e) => setEditRoleDesc(e.target.value)}
                  disabled={editingRole.id === '11111111-1111-1111-1111-000000000001'}
                  placeholder="Deskripsi tugas dan hak akses..."
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold text-slate-600">Hak Akses (Ability) Terpasang:</span>
              <span className="text-[11px] text-slate-500 font-medium">
                {editingRole.permissions.length} dari {allPermKeys.length} ability aktif
              </span>
            </div>

            <div className="max-h-[50vh] overflow-y-auto pr-1 space-y-3">
              {PERMISSION_GROUPS.map((group) => {
                const groupKeys = group.items.map((i) => i.key);
                const allChecked = groupKeys.every((k) => editingRole.permissions.includes(k));

                return (
                  <div key={group.name} className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/50">
                    <div className="p-2.5 bg-slate-100/80 flex items-center justify-between border-b border-slate-200">
                      <span className="font-semibold text-xs text-slate-800 flex items-center gap-1.5">
                        <Folder className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{group.name}</span>
                      </span>

                      <Button variant="plain"
                        type="button"
                        onClick={() => toggleGroupAll(group.items)}
                        disabled={editingRole.id === '11111111-1111-1111-1111-000000000001'}
                        className="text-[10px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer disabled:opacity-50"
                      >
                        {allChecked ? 'Batal Pilih Semua' : '✓ Pilih Semua Modul Ini'}
                      </Button>
                    </div>

                    <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white">
                      {group.items.map((item) => {
                        const isChecked = editingRole.permissions.includes(item.key);
                        return (
                          <Label
                            key={item.key}
                            contentClassName="flex min-w-0 items-center gap-2"
                            className={`mb-0 p-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition ${isChecked
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                          >
                            <Checkbox
                              checked={isChecked}
                              disabled={editingRole.id === '11111111-1111-1111-1111-000000000001'}
                              onChange={() => toggleModalPermission(item.key)}
                              className="size-3.5"
                            />
                            <span className="truncate">{item.label}</span>
                          </Label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* BATCH SAVE BUTTON CONTAINER */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => setEditingRole(null)}
                disabled={updatePermissionsMutation.isPending}
                className="h-9 px-4 text-xs font-bold rounded-xl"
              >
                Batal
              </Button>

              <Button
                variant="primary"
                size="sm"
                type="button"
                onClick={handleSaveAbilities}
                disabled={updatePermissionsMutation.isPending}
                className="shadow-md font-bold text-xs h-9 px-5 rounded-xl"
              >
                <Save className="w-3.5 h-3.5 mr-1 text-amber-300" />
                <span>
                  {updatePermissionsMutation.isPending ? 'Menyimpan Perubahan...' : 'Simpan Perubahan Peran'}
                </span>
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
