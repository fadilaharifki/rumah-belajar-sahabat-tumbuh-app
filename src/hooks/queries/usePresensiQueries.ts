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

export function useGroupMeetingsQuery(month: string, enabled = true) {
  const user = useAuthStore((state) => state.user);
  return useQuery<GroupMeeting[]>({
    queryKey: ['group-meetings', user?.id, month],
    enabled: enabled && Boolean(user?.id && user.role !== 'parent'),
    queryFn: async () => {
      const response = await fetch('/api/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'group', month })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Gagal memuat pertemuan kelompok.');
      return body.data;
    },
    retry: false
  });
}

export function useGroupParticipantAttendanceQuery(meeting: GroupMeeting) {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery<PresensiItem[]>({
    queryKey: [...PRESENSI_QUERY_KEY, 'group-participants', userId, meeting.id],
    enabled: Boolean(userId && meeting.can_record),
    queryFn: async () => {
      const params = new URLSearchParams({ group_meeting_id: meeting.id, month: meeting.meeting_date.slice(0, 7) });
      const response = await fetch(`/api/presensi?${params}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Gagal memuat presensi peserta.');
      return body.data;
    },
    retry: false
  });
}

export function useRecordGroupAttendanceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, presentStudents, check_in }: { id: string; presentStudents: string[]; check_in: string }) => {
      const response = await fetch('/api/presensi', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'group', id, presentStudents, check_in })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Gagal mencatat kehadiran kelompok.');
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
  return useQuery<PresensiItem[]>({
    queryKey: teacherId ? [...PRESENSI_QUERY_KEY, teacherId] : PRESENSI_QUERY_KEY,
    queryFn: async () => {
      const url = teacherId ? `/api/presensi?teacher_id=${teacherId}` : '/api/presensi';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Gagal mengambil data presensi');
      const json = await res.json();
      return json.data || [];
    },
    staleTime: 0,
    refetchOnMount: true
  });
}

// Hook for Infinite Scroll loading of Presensi via TanStack Query
export function useInfinitePresensiQuery(teacherId?: string, pageSize = 6) {
  return useInfiniteQuery({
    queryKey: teacherId ? ['presensi-infinite', teacherId, pageSize] : ['presensi-infinite', pageSize],
    queryFn: async ({ pageParam = 1 }) => {
      const baseUrl = teacherId ? `/api/presensi?teacher_id=${teacherId}` : '/api/presensi';
      const sep = baseUrl.includes('?') ? '&' : '?';
      const url = `${baseUrl}${sep}page=${pageParam}&limit=${pageSize}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Gagal mengambil data presensi');
      const json = await res.json();
      const items: PresensiItem[] = json.data || [];
      return {
        items,
        page: pageParam as number,
        hasMore: items.length >= pageSize
      };
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => {
      return lastPage.hasMore ? allPages.length + 1 : undefined;
    },
    staleTime: 0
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
      const res = await fetch('/api/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal melakukan Check-In');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      toast.success(data?.message || 'Check-In 1-Klik Berhasil!');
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
        throw new Error(err.error || 'Gagal mengirim laporan belajar siswa');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.success(data?.message || 'Laporan belajar berhasil disimpan dan menunggu persetujuan.');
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
      const res = await fetch(`/api/presensi/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal memvalidasi sesi secara manual');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.info(data?.message || 'Sesi berhasil divalidasi manual oleh Admin!');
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
      approved_by,
      approval_notes
    }: {
      id: string;
      status: 'Valid' | 'Invalid' | 'PendingApproval';
      approved_by?: string;
      approval_notes?: string;
    }) => {
      const res = await fetch(`/api/presensi/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, approved_by, approval_notes })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal memproses approval laporan');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: PRESENSI_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['presensi-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['approval-list'] });
      queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.success(data?.message || 'Status laporan evaluasi berhasil diperbarui!');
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
      const res = await fetch(`/api/presensi/${encodeURIComponent(id)}${suffix}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal menghapus rekod presensi');
      }
      return res.json();
    },
    onSuccess: async (data) => {
      await Promise.all(['presensi', 'presensi-infinite', 'group-meetings', 'approval-list', 'guru-detail', 'payroll']
        .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast.success(data?.message || 'Rekod presensi berhasil dihapus.');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menghapus rekod presensi!');
    }
  });
}
