'use client';

import React, { useState, useCallback, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  PaginationState,
  SortingState,
  type Updater
} from '@tanstack/react-table';
import { Phone, Eye, Edit3, Trash2, ArrowDown, AlertTriangle, ChevronRight, GraduationCap, ClipboardList, RotateCcw, Archive } from 'lucide-react';
import {
  useSiswaListQuery,
  useInfiniteSiswaQuery,
  useUpdateSiswaMutation,
  useDeleteSiswaMutation,
  useBulkDeleteSiswaMutation,
  useRestoreSiswaMutation,
  StudentItem
} from '@/hooks/queries/useSiswaQueries';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAbility } from '@/hooks/useAbility';
import { Card } from '@/components/atoms/Card';
import { Checkbox } from '@/components/atoms/Checkbox';
import { Button } from '@/components/atoms/Button';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { ConfirmationModal } from '@/components/molecules/ConfirmationModal';
import { CreateStudentModal, EditStudentModal } from './Components/StudentFormModal';
import { StudentDiagnosisModal } from './Components/StudentDiagnosisModal';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { BulkSelectionBar } from '@/components/molecules/BulkSelectionBar';
import { useStudentColumns } from './useStudentColumns';
import { DataTable } from '@/components/molecules/DataTable';
import { SkeletonTable } from '@/components/atoms/Skeleton';
import { formatWaUrl } from '@/utils/formatters';

const emptyStudents: StudentItem[] = [];
const mobileBreakpoint = '(width < 48rem)';

function subscribeToMobile(onChange: () => void) {
  const media = window.matchMedia(mobileBreakpoint);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function isMobileViewport() {
  return window.matchMedia(mobileBreakpoint).matches;
}

export default function DataSiswaPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { can } = useAbility();
  const canManageRates = user?.role === 'admin' || user?.role === 'staff';

  const isMobile = useSyncExternalStore<boolean | null>(subscribeToMobile, isMobileViewport, () => null);
  const [globalFilter, setGlobalFilter] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState<SortingState>([]);
  const activeSortBy = sorting[0]?.id;
  const activeSortOrder: 'asc' | 'desc' | undefined = sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined;
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Aktif' | 'Nonaktif' | 'Terhapus'>('Semua');

  const filters = { sortBy: activeSortBy, sortOrder: activeSortOrder, status: statusFilter, search: globalFilter };
  const desktop = useSiswaListQuery(filters, pagination.pageIndex + 1, pagination.pageSize, isMobile === false);
  const mobile = useInfiniteSiswaQuery(6, filters, isMobile === true);
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = mobile;
  const activeQuery = isMobile ? mobile : desktop;
  const { isLoading, error: listError, refetch: refetchList } = activeQuery;
  const students = desktop.data?.items ?? emptyStudents;
  const mobileStudents = mobile.data?.pages.flatMap(({ items }) => items) ?? emptyStudents;
  const counts = isMobile ? mobile.data?.pages[0]?.counts : desktop.data?.counts;
  const handleSearch = useCallback((query: string) => {
    setGlobalFilter(query);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  }, []);

  const updateSiswaMutation = useUpdateSiswaMutation();
  const deleteSiswaMutation = useDeleteSiswaMutation();
  const restoreSiswaMutation = useRestoreSiswaMutation();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentItem | null>(null);
  const [deleteTargetStudent, setDeleteTargetStudent] = useState<StudentItem | null>(null);

  const confirmDeleteStudent = async () => {
    if (!deleteTargetStudent) return;
    const id = deleteTargetStudent.id;
    setDeleteTargetStudent(null);
    await deleteSiswaMutation.mutateAsync(id);
    setSelectedIds((current) => current.filter((selected) => selected !== id));
    if (!isMobile && students.length === 1) {
      setPagination((current) => ({ ...current, pageIndex: Math.max(0, current.pageIndex - 1) }));
    }
  };

  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [diagnosaTargetStudent, setDiagnosaTargetStudent] = useState<StudentItem | null>(null);

  const bulkDeleteSiswaMutation = useBulkDeleteSiswaMutation();

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const openStudent = useCallback((student: StudentItem) => router.push(`/students/${student.id}`), [router]);
  const columns = useStudentColumns({
    onEdit: can('update', 'students') ? setEditingStudent : undefined,
    onDelete: can('delete', 'students') ? setDeleteTargetStudent : undefined,
    deleting: deleteSiswaMutation.isPending,
    onOpen: openStudent,
    onDiagnosis: setDiagnosaTargetStudent,
    onUpdateStatus: can('update', 'students') ? updateSiswaMutation.mutateAsync : undefined,
    onRestore: can('update', 'students') ? restoreSiswaMutation.mutateAsync : undefined,
    updating: updateSiswaMutation.isPending,
    restoring: restoreSiswaMutation.isPending,
  });

  const tableOptions = {
    data: students,
    columns,
    state: { sorting, pagination },
    manualPagination: true,
    manualSorting: true,
    enableMultiSort: false,
    rowCount: desktop.data?.pagination.total ?? 0,
    onPaginationChange: setPagination,
    onSortingChange: (updater: Updater<SortingState>) => {
      setSorting(updater);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
  };

  return (
    <div className="space-y-3.5">
      <ListToolbar
        title={user?.role === 'parent' ? 'Data Putra / Putri Saya' : 'Data Siswa & Anak Bimbingan'}
        description={user?.role === 'parent' ? 'Daftar putra/putri Anda yang terdaftar bimbingan belajar.' : 'Daftar murid, jenjang kelas, dan tautan wali siswa.'}
        icon={GraduationCap}
        search={{ placeholder: 'Cari siswa, jenjang, wali…', onSearch: handleSearch }}
        selection={can('create', 'students') ? {
          active: isBulkMode,
          onToggle: () => {
            if (isBulkMode) setSelectedIds([]);
            setIsBulkMode(!isBulkMode);
          },
        } : undefined}
        addAction={can('create', 'students') ? {
          label: 'Tambah Siswa',
          onClick: () => setIsFormOpen(true),
        } : undefined}
      />

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(['Semua', 'Aktif', 'Nonaktif', 'Terhapus'] as const).map((tab) => {
          const isActive = statusFilter === tab;
          const count = counts?.[tab];

          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatusFilter(tab);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${isActive
                ? tab === 'Terhapus'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'bg-emerald-600 text-white shadow-2xs'
                : 'bg-white text-slate-600 hover:bg-slate-50 border border-slate-200/60'
                }`}
            >
              {tab === 'Terhapus' && <Archive className="w-3.5 h-3.5" />}
              <span>{tab === 'Terhapus' ? 'Sampah / Terhapus' : tab}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
              >
                {count ?? '–'}
              </span>
            </button>
          );
        })}
      </div>

      <BulkSelectionBar
        count={selectedIds.length}
        itemLabel="data siswa"
        onClear={() => setSelectedIds([])}
        action={can('delete', 'students') ? {
          label: `Hapus ${selectedIds.length} Siswa Terpilih`,
          icon: Trash2,
          onClick: () => setIsBulkDeleteModalOpen(true),
        } : undefined}
      />

      {deleteTargetStudent && (
        <ConfirmationModal title="Konfirmasi Nonaktifkan Siswa" icon={AlertTriangle} variant="danger"
          confirmLabel="Ya, Nonaktifkan Siswa" onClose={() => setDeleteTargetStudent(null)} onConfirm={confirmDeleteStudent}>
          <p>Nonaktifkan <strong>{deleteTargetStudent.name}</strong> ({deleteTargetStudent.grade})?</p>
          <p className="mt-2 text-xs text-slate-500">Riwayat jadwal, hasil belajar, dan presensi tetap tersimpan.</p>
        </ConfirmationModal>
      )}
      {isFormOpen && can('create', 'students') && <CreateStudentModal onClose={() => setIsFormOpen(false)} />}
      {editingStudent && (
        <EditStudentModal key={editingStudent.id} editingStudent={editingStudent} canManageRates={canManageRates}
          onClose={() => setEditingStudent(null)} />
      )}
      {diagnosaTargetStudent && (
        <StudentDiagnosisModal diagnosaTargetStudent={diagnosaTargetStudent}
          onClose={() => setDiagnosaTargetStudent(null)}
          onEdit={can('update', 'students') ? (student) => {
            setDiagnosaTargetStudent(null);
            setEditingStudent(student);
          } : undefined} />
      )}

      {isMobile === false && (
        <DataTable
          options={tableOptions}
          loading={isLoading}
          error={listError ? { message: listError.message, onRetry: () => void refetchList() } : undefined}
          cardClassName="p-0 overflow-hidden bg-white shadow-sm border border-slate-200 rounded-3xl"
          emptyMessage="Tidak ada data siswa yang cocok."
          getRowClassName={() => 'hover:bg-emerald-50/40 cursor-pointer transition group'}
          onRowClick={openStudent}
          selection={isBulkMode ? {
            selectedIds,
            onChange: setSelectedIds,
            getId: (item) => item.id,
            getLabel: (item) => `Pilih ${item.name}`,
            selectAllLabel: 'Pilih semua siswa di halaman ini',
          } : undefined}
          pagination
          showRowNumbers
        />
      )}

      {isMobile !== false && (isMobile === null || isLoading ? (
        <SkeletonTable rows={4} />
      ) : listError ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-rose-700">
          {listError.message}
          <button type="button" onClick={() => void refetchList()} className="font-semibold underline">
            Coba lagi
          </button>
        </div>
      ) : (
          <div className="block md:hidden space-y-3">
            {mobileStudents.length > 0 ? (
              mobileStudents.map((std) => (
                <Card
                  key={std.id}
                  onClick={() => {
                    if (isBulkMode) {
                      toggleSelectOne(std.id);
                    } else {
                      router.push(`/students/${std.id}`);
                    }
                  }}
                  className={`p-4 space-y-3 bg-white border transition cursor-pointer rounded-2xl min-w-0 overflow-hidden ${selectedIds.includes(std.id)
                    ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-400/40'
                    : 'border-slate-200 hover:border-emerald-300'
                    }`}
                >
                  <div className="flex items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0">
                      {isBulkMode && (
                        <Checkbox
                          aria-label={`Pilih ${std.name}`}
                          checked={selectedIds.includes(std.id)}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleSelectOne(std.id);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                        />
                      )}
                      <Avatar name={std.name} src={std.avatar_url} size="lg" className="ring-2 ring-emerald-400/40 shrink-0" />
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-slate-900 text-sm truncate" title={std.name}>{std.name}</h3>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <Badge variant="amber" size="sm">{std.grade}</Badge>
                          {std.is_deleted ? (
                            <Badge variant="rose" size="sm">Terhapus</Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!can('update', 'students')) return;
                                const nextStatus = std.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
                                await updateSiswaMutation.mutateAsync({
                                  id: std.id,
                                  status: nextStatus
                                });
                              }}
                              disabled={updateSiswaMutation.isPending || !can('update', 'students')}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer border ${std.status === 'Aktif'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                                }`}
                              title="Klik untuk ubah status"
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${std.status === 'Aktif' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                                  }`}
                              />
                              <span>{std.status || 'Aktif'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1 min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-[10px] font-bold uppercase text-slate-400 shrink-0">Orang Tua / Wali:</span>
                      <a
                        href={formatWaUrl(std.parent_phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-emerald-700 font-mono font-bold flex items-center gap-1 hover:underline text-[11px] shrink-0"
                      >
                        <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>{std.parent_phone}</span>
                      </a>
                    </div>
                    <p className="font-semibold text-slate-800 truncate block w-full max-w-full" title={std.parent_name || 'Belum Ditautkan'}>
                      {std.parent_name || 'Belum Ditautkan'}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDiagnosaTargetStudent(std);
                        }}
                        className="text-xs justify-center py-1 font-bold border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 transition cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5 mr-1 text-amber-600" /> Diagnosa
                      </Button>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push(`/students/${std.id}`);
                        }}
                        className="text-xs justify-center py-1 font-bold"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" /> Detail Hasil
                      </Button>
                    </div>

                    <div className="flex items-center gap-1">
                      {std.is_deleted ? (
                        can('update', 'students') && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await restoreSiswaMutation.mutateAsync(std.id);
                            }}
                            disabled={restoreSiswaMutation.isPending}
                            className="text-xs text-emerald-700 hover:bg-emerald-50 border-emerald-300 font-bold"
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Pulihkan
                          </Button>
                        )
                      ) : (
                        <>
                          {can('update', 'students') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingStudent(std);
                              }}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}

                          {can('delete', 'students') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTargetStudent(std);
                              }}
                              disabled={deleteSiswaMutation.isPending}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </Card>
              ))
            ) : (
              <Card className="p-8 text-center text-slate-400">
                Tidak ada data siswa yang cocok.
              </Card>
            )}

            {/* TanStack Query Infinite Scroll Action Trigger */}
            {hasNextPage && (
              <div className="pt-2 text-center">
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                  className="w-full text-xs font-bold py-2.5 bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50 shadow-xs justify-center"
                >
                  <ArrowDown className="w-4 h-4 mr-1 text-emerald-600 animate-bounce" />
                  {isFetchingNextPage ? 'Memuat Data Berikutnya...' : '👇 Muat Lebih Banyak Siswa'}
                </Button>
              </div>
            )}
          </div>
      ))}

      {isBulkDeleteModalOpen && (
        <ConfirmationModal title="Konfirmasi Nonaktifkan Banyak Siswa" icon={AlertTriangle} maxWidth="md"
          variant="danger" confirmLabel={`Ya, Nonaktifkan ${selectedIds.length} Siswa`} pendingLabel="Menonaktifkan…"
          onClose={() => setIsBulkDeleteModalOpen(false)}
          onConfirm={async () => {
            await bulkDeleteSiswaMutation.mutateAsync(selectedIds);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
            setSelectedIds([]);
            setIsBulkDeleteModalOpen(false);
          }}>
          <p>Nonaktifkan <strong>{selectedIds.length} data siswa</strong> terpilih?</p>
          <p className="mt-2 text-xs text-slate-500">Jadwal disembunyikan dan riwayat belajar tetap tersimpan. Data siswa bisa dipulihkan dari tab Sampah.</p>
        </ConfirmationModal>
      )}
    </div>
  );
}
