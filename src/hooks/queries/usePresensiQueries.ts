import type { AttendanceFilter } from '@/lib/attendance-filters';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/useToastStore';
import { useAuthStore } from '@/stores/useAuthStore';

export interface PresensiItem {
  id: string;
  schedule_id?: string;
  group_meeting_id?: string | null;
  teacher_id: string;
  teacher_name: string;
  teacher_photo?: string;
  student_id: string;
  student_name: string;
  student_grade: string;
  student_avatar?: string;
  date: string;
  check_in: string;
  check_out?: string;
  duration_minutes?: number;
  status: 'CheckIn' | 'PendingApproval' | 'Valid' | 'Invalid' | 'ManualVerified' | 'NeedRevision';
  approved_by?: string | null;
  approval_notes?: string | null;
  approved_at?: string | null;
  created_at?: string;
  updated_at?: string;
  next_session_number?: number;
  session_log?: {
    id: string;
    session_number: number;
    activities: string;
    results_recommendations: string;
    approval_status?: 'PendingApproval' | 'Valid' | 'Invalid' | 'NeedRevision';
    approver_id?: string | null;
    rejection_reason?: string | null;
    created_at?: string;
    updated_at?: string;
  } | null;
}

export const PRESENSI_QUERY_KEY = ['presensi'];

export interface GroupMeeting {
  id: string;
  teacher_id: string;
  teacher_name: string;
  title: string;
  meeting_date: string;
  start_time: string;
  approved_at: string | null;
  paid: boolean;
  can_record: boolean;
  students: { id: string; name: string; attendance_id: string | null }[];
}

export function usePrepareGroupMeetingsQuery(month: string, enabled: boolean) {
  const user = useAuthStore((state) => state.user);
  return useQuery<GroupMeeting[]>({
    queryKey: ['group-meetings', user?.id, month],
    enabled: enabled && Boolean(user?.id && user.role !== 'parent'),
    queryFn: async () => {
      const response = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'group', month }),
      });
      const body: ApiResponse<GroupMeeting[]> = await response.json();
      if (!body.success) throw new Error(body.error.message);
      return body.data;
    },
    retry: false,
  });
}

export function useGroupParticipantAttendanceQuery(meeting: GroupMeeting) {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery<PresensiItem[]>({
    queryKey: [...PRESENSI_QUERY_KEY, 'group-participants', userId, meeting.id],
    enabled: Boolean(userId && meeting.can_record),
    queryFn: async () => {
      const params = new URLSearchParams({ group_meeting_id: meeting.id, month: meeting.meeting_date.slice(0, 7) });
      const response = await fetch(`/api/attendance?${params}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || 'Gagal memuat presensi peserta.');
      return body.data;
    },
    retry: false
  });
}

export function useRecordGroupAttendanceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, presentStudents, check_in }: { id: string; presentStudents: string[]; check_in: string }) => {
      const response = await fetch('/api/attendance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'group', id, presentStudents, check_in })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message || 'Gagal mencatat kehadiran kelompok.');
    },
    onSuccess: async () => {
      await Promise.all(['group-meetings', 'presensi', 'presensi-infinite', 'guru-detail', 'approval-list', 'payroll']
        .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast.success('Kehadiran kelompok berhasil disimpan.');
    },
    onError: (error: Error) => toast.error(error.message)
  });
}

// Fetch all attendance records with staleTime: 0
export function usePresensiQuery(teacherId?: string) {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery<PresensiItem[]>({
    queryKey: [...PRESENSI_QUERY_KEY, userId, teacherId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const url = teacherId ? `/api/attendance?teacher_id=${teacherId}` : '/api/attendance';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Gagal mengambil data presensi');
      const json = await res.json();
      return json.data || [];
    },
    staleTime: 0,
    refetchOnMount: true
  });
}

type AttendanceListFilters = { month: string; status: AttendanceFilter };
type AttendanceListMeta = {
  pagination: Pagination;
  counts: Record<AttendanceFilter, number>;
  groupRevisionCounts: Record<string, number>;
  groupMeetings: GroupMeeting[];
};

async function fetchAttendancePage(filters: AttendanceListFilters, page: number, pageSize: number) {
  const params = new URLSearchParams({ ...filters, page: String(page), pageSize: String(pageSize) });
  const response = await fetch(`/api/attendance?${params}`);
  const body: ApiResponse<PresensiItem[], AttendanceListMeta> = await response.json();
  if (!body.success) throw new Error(body.error.message);
  return { items: body.data, meta: body.meta };
}

export function usePaginatedPresensiQuery(filters: AttendanceListFilters, page: number, pageSize: number, enabled: boolean) {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery({
    queryKey: [...PRESENSI_QUERY_KEY, 'page', userId, filters, page, pageSize],
    enabled: enabled && Boolean(userId),
    queryFn: () => fetchAttendancePage(filters, page, pageSize),
  });
}

export function useInfinitePresensiQuery(filters: AttendanceListFilters, pageSize: number, enabled: boolean) {
  const userId = useAuthStore((state) => state.user?.id);
  return useInfiniteQuery({
    queryKey: ['presensi-infinite', userId, filters, pageSize],
    enabled: enabled && Boolean(userId),
    queryFn: ({ pageParam }) => fetchAttendancePage(filters, pageParam, pageSize),
    initialPageParam: 1,
    getNextPageParam: ({ meta }) => meta?.pagination.hasNextPage ? meta.pagination.page + 1 : undefined,
  });
}

// 1-Click Check-In Mutation (No camera photo required!)
export function useCheckInMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      teacher_id: string;
      student_id: string;
      schedule_id?: string | null;
      date?: string;
      check_in?: string;
      bypass_schedule?: boolean;
    }) => {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal melakukan Check-In');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      toast.success(data.meta?.alreadyCheckedIn ? 'Guru sudah check-in untuk sesi ini.' : 'Check-in berhasil!');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal melakukan Check-In!');
    }
  });
}

// Submit Paired Session Log Mutation
export function useSubmitSessionLogMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      attendance_id?: string;
      teacher_id: string;
      student_id: string;
      session_number?: number;
      activities: string;
      results_recommendations: string;
      session_date?: string;
    }) => {
      const res = await fetch('/api/session-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal mengirim laporan belajar siswa');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.success('Laporan belajar berhasil disimpan dan menunggu persetujuan.');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal mengirim laporan belajar!');
    }
  });
}

// Admin Manual Verification Override Mutation (Istri Pemilik)
export function useManualVerifyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'ManualVerified' | 'Valid' }) => {
      const res = await fetch(`/api/attendance/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal memvalidasi sesi secara manual');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.info('Sesi berhasil divalidasi manual oleh Admin!');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal memvalidasi sesi!');
    }
  });
}

// Approval Mutation by Supervisor / Pemilik
export function useApprovalPresensiMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      status,
      approval_notes
    }: {
      id: string;
      status: 'Valid' | 'Invalid' | 'PendingApproval';
      approval_notes?: string;
    }) => {
      const res = await fetch(`/api/attendance/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, approval_notes })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal memproses approval laporan');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.success('Status laporan evaluasi berhasil diperbarui!');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal memproses approval!');
    }
  });
}

// Delete Attendance Record Mutation
export function useDeletePresensiMutation(category: 'private' | 'group' = 'private') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const suffix = category === 'group' ? '?category=group' : '';
      const res = await fetch(`/api/attendance/${encodeURIComponent(id)}${suffix}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal menghapus rekod presensi');
      }
      return res.json();
    },
    onSuccess: async () => {
      await Promise.all(['presensi', 'presensi-infinite', 'group-meetings', 'approval-list', 'guru-detail', 'payroll']
        .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast.success('Rekod presensi berhasil dihapus.');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menghapus rekod presensi!');
    }
  });
}
