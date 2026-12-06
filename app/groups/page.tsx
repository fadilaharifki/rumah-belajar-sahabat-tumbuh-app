'use client';

import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { ConfirmationModal } from '@/components/molecules/ConfirmationModal';
import { GroupFormModal } from './Components/GroupFormModal';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { GroupSchedules, type LearningGroup } from '@/components/organisms/GroupSchedules';
import { useStudentOptionsQuery } from '@/hooks/queries/useSiswaQueries';
import { useAbility } from '@/hooks/useAbility';
import { useAuthStore } from '@/stores/useAuthStore';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { toast } from '@/stores/useToastStore';

export default function KelompokPage() {
  const { user } = useAuthStore();
  const { can } = useAbility();
  const queryClient = useQueryClient();
  const canCreate = can('create', 'groups');
  const canManage = can('update', 'groups');
  const canArchive = can('soft_delete', 'groups');
  const [formOpen, setFormOpen] = useState(false);
  const { data: students = [] } = useStudentOptionsQuery(canManage || (formOpen && canCreate));
  const [archiveTarget, setArchiveTarget] = useState<LearningGroup | null>(null);

  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const groupsQuery = useQuery({
    queryKey: ['learning-groups', user?.id, pageIndex, pageSize],
    enabled: Boolean(user?.id) && can('read', 'groups'),
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(pageIndex + 1), pageSize: String(pageSize) });
      const response = await fetch(`/api/groups?${params}`);
      const body: ApiResponse<LearningGroup[], { pagination: Pagination }> = await response.json();
      if (!body.success) throw new Error(body.error.message);
      if (!body.meta?.pagination) throw new Error('Informasi halaman kelompok tidak tersedia.');
      return { groups: body.data, pagination: body.meta.pagination };
    }
  });
  const studentOptions = students
    .map((student) => ({ value: student.id, label: `${student.name} - ${student.grade}` }));
  const groups = groupsQuery.data?.groups ?? [];

  const archiveMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/groups/${id}`, { method: 'DELETE' });
      const body: ApiResponse<{ id: string }> = await response.json();
      if (!body.success) throw new Error(body.error.message);
    },
    onSuccess: () => {
      setArchiveTarget(null);
      if (groups.length === 1 && pageIndex > 0) setPageIndex(pageIndex - 1);
      for (const key of ['learning-groups', 'group-schedule-options', 'weekly-group-schedules', 'group-meetings']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast.success('Kelompok berhasil diarsipkan.');
    }
  });

  const resetArchive = archiveMutation.reset;
  const openArchive = useCallback((group: LearningGroup) => {
    resetArchive();
    setArchiveTarget(group);
  }, [resetArchive]);


  return (
    <div className="space-y-3.5">
      <ListToolbar title="Kelompok" icon={Users} addAction={canCreate ? {
        label: 'Tambah Kelompok',
        onClick: () => {
          setFormOpen(true);
        },
      } : undefined} />

      <GroupSchedules groups={groups} students={studentOptions} canManage={canManage}
        loading={groupsQuery.isLoading}
        error={groupsQuery.error ? { message: groupsQuery.error.message, onRetry: () => void groupsQuery.refetch() } : undefined}
        pagination={{ pageIndex, pageSize }} totalGroups={groupsQuery.data?.pagination.total ?? 0}
        onPaginationChange={(next) => {
          setPageIndex(next.pageSize === pageSize ? next.pageIndex : 0);
          setPageSize(next.pageSize);
        }}
        onArchiveGroup={canArchive ? openArchive : undefined} />

      {formOpen && canCreate && <GroupFormModal studentOptions={studentOptions} onClose={() => setFormOpen(false)} />}

      {archiveTarget && canArchive && (
        <ConfirmationModal title="Arsipkan Kelompok" icon={Users} variant="danger"
          confirmLabel="Arsipkan" pendingLabel="Mengarsipkan…"
          onClose={() => setArchiveTarget(null)} onConfirm={() => archiveMutation.mutateAsync(archiveTarget.id)}>
          <strong>{archiveTarget.title}</strong> akan hilang dari daftar aktif. Semua jadwal mingguannya berhenti mulai besok.
          Riwayat presensi, evaluasi, dan honor tetap tersimpan.
        </ConfirmationModal>
      )}
    </div>
  );
}
