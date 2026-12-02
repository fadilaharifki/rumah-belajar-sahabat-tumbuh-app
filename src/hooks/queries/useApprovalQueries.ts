import type { ApiResponse } from '@/lib/api-response';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';

export interface ApprovalItem {
  kind: 'journal';
  id: string; // attendance_record_id
  date: string;
  group_meeting_id?: string | null;
  honor_amount?: number | null;
  check_in: string;
  check_out?: string;
  duration_minutes?: number;
  status: 'PendingApproval' | 'Valid' | 'Invalid' | 'CheckIn' | 'ManualVerified' | 'NeedRevision';
  approved_by?: string | null;
  approver_name?: string | null;
  approved_at?: string | null;
  approval_notes?: string | null;
  created_at?: string;
  updated_at?: string;

  teacher: {
    id: string;
    name: string;
    photo_url?: string;
    phone?: string;
    session_rate: number;
    supervisor_id?: string | null;
    supervisor_name?: string;
  };

  student: {
    id: string;
    name: string;
    grade: string;
    avatar_url?: string;
  };

  session_log: {
    id: string;
    session_number: number;
    activities: string;
    notes: string;
    photo_url?: string;
    approval_status?: string;
    rejection_reason?: string;
    created_at?: string;
    updated_at?: string;
  } | null;
}

export interface GroupApprovalItem {
  kind: 'group_meeting';
  id: string;
  date: string;
  check_in: string;
  title: string;
  honor_amount: number | null;
  approved_at: string | null;
  status: 'PendingApproval' | 'Valid' | 'NeedRevision' | 'Invalid';
  paid: boolean;
  students: { id: string; name: string; attendance_id: string | null }[];
  evaluations: ApprovalItem[];
  teacher: { id: string; name: string; photo_url?: string };
}

export interface ApprovalCounts {
  pending: number;
  revision: number;
  valid: number;
  invalid: number;
  total: number;
}

type ApprovalMeta = {
  counts: ApprovalCounts;
  supervisees?: string[];
  message?: string;
};

export type ApprovalResponse = { data: (ApprovalItem | GroupApprovalItem)[] } & ApprovalMeta;

// Hook to query approval items scoped to current user's supervisees
export function useApprovalListQuery(params?: {
  status?: string;
  month?: string;
  teacherId?: string;
  supervisorId?: string;
}) {
  const { user } = useAuthStore();

  return useQuery<ApprovalResponse>({
    queryKey: ['approval-list', user?.id, user?.role, params?.status, params?.month, params?.teacherId, params?.supervisorId],
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (params?.status) sp.append('status', params.status);
      if (params?.month) sp.append('month', params.month);
      if (params?.teacherId && params.teacherId !== 'all') sp.append('teacher_id', params.teacherId);
      if (params?.supervisorId && params.supervisorId !== 'all') sp.append('supervisor_id', params.supervisorId);
      const res = await fetch(`/api/approval?${sp.toString()}`);
      const result: ApiResponse<ApprovalResponse['data'], ApprovalMeta> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok || !result.meta) throw new Error('Gagal memuat data persetujuan evaluasi.');
      return {
        data: result.data,
        ...result.meta,
        message: result.meta.message ? 'Belum ada sesi yang dapat ditinjau untuk periode ini.' : undefined,
      };
    },
    enabled: Boolean(user?.id),
    staleTime: 1000 * 30, // 30 seconds
    refetchOnWindowFocus: true
  });
}

export type GroupReviewStatus = 'Valid' | 'NeedRevision' | 'Invalid';

export function useGroupApprovalMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, attendanceIds, status, notes }: {
      id: string; attendanceIds: string[]; status: GroupReviewStatus; notes?: string;
    }) => {
      const res = await fetch('/api/attendance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'group', id, review: { attendanceIds, status, notes } })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Gagal memperbarui evaluasi kelompok.');
      }
    },
    onSuccess: async () => {
      await Promise.all(['approval-list', 'group-meetings', 'presensi', 'presensi-infinite', 'payroll', 'guru-detail'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })
      ));
      toast.success('Status evaluasi peserta berhasil diperbarui.');
    },
    onError: (error: Error) => toast.error(error.message)
  });
}

// Hook to execute Approve or Reject or Request Revision on a session
export function useExecuteApprovalMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      attendanceId,
      action,
      notes
    }: {
      attendanceId: string;
      action: 'Valid' | 'NeedRevision' | 'Invalid';
      notes?: string;
    }) => {
      const res = await fetch(`/api/attendance/${attendanceId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: action,
          approval_notes: notes || (action === 'Valid' ? 'Disetujui oleh atasan' : action === 'NeedRevision' ? 'Perlu perbaikan laporan' : 'Ditolak, tidak valid')
        })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Gagal memproses aksi persetujuan');
      }
      return json;
    },
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['presensi'] });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });

      if (variables.action === 'Valid') {
        toast.success('Laporan evaluasi berhasil disetujui.');
      } else if (variables.action === 'NeedRevision') {
        toast.info('Laporan evaluasi dikembalikan ke guru untuk direvisi (Perlu Revisi).');
      } else {
        toast.warning('Laporan evaluasi ditolak permanen (Tidak Valid).');
      }
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memproses persetujuan laporan!');
    }
  });
}

