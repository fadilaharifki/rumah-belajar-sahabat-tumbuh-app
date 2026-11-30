import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/useToastStore';

export interface TeacherItem {
  id: string;
  user_id?: string;
  name: string;
  email: string;
  phone: string;
  session_rate: number;
  photo_url?: string;
  avatar_url?: string;
  subjects: string[];
  role_id: string;
  supervisor_id?: string | null;
  status: string;
}

export const GURU_QUERY_KEY = ['guru'];

// Hook for fetching all Teachers with BE sorting support
export function useGuruQuery(sortBy?: string, sortOrder?: 'asc' | 'desc') {
  return useQuery<TeacherItem[]>({
    queryKey: ['guru', sortBy || '', sortOrder || ''],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (sortBy) params.append('sort_by', sortBy);
      if (sortOrder) params.append('sort_order', sortOrder);
      const queryStr = params.toString() ? `?${params.toString()}` : '';

      const res = await fetch(`/api/guru${queryStr}`);
      if (!res.ok) throw new Error('Gagal mengambil data guru');
      const json = await res.json();
      return json.data || [];
    },
    staleTime: 0,
    refetchOnMount: true
  });
}

// Hook for fetching full detail of a specific teacher (Attendance, Murid Bimbingan, Payroll)
export function useGuruDetailQuery(id: string, month: string) {
  return useQuery({
    queryKey: ['guru-detail', id, month],
    queryFn: async () => {
      const res = await fetch(`/api/guru/${id}/detail?month=${month}`);
      if (!res.ok) throw new Error('Gagal mengambil detail guru');
      return res.json();
    },
    enabled: Boolean(id),
    staleTime: 0,
    refetchOnMount: true
  });
}

export function usePayrollQuery(month: string, enabled: boolean) {
  return useQuery<{
    teacher_id: string;
    total_sessions: number;
    total_amount: number;
    missing_rate_sessions: number;
    status: string;
  }[]>({
    queryKey: ['payroll', month],
    enabled,
    queryFn: async () => {
      const res = await fetch(`/api/payroll?month=${month}`);
      if (!res.ok) throw new Error('Gagal mengambil rekap honor');
      return (await res.json()).data;
    }
  });
}

// Update the payment status of a teacher’s monthly rekap.
export function useUpdatePayrollMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      teacher_id: string;
      period_month: string;
      status: 'Lunas' | 'Pending' | 'Draft';
    }) => {
      const res = await fetch('/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal memperbarui status payroll');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      toast.success(data?.message || 'Status Payroll berhasil diperbarui!');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal memperbarui status payroll!');
    }
  });
}

// Hook for adding a new Teacher with Toast Notifications
export function useCreateGuruMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newGuru: {
      name: string;
      email: string;
      phone: string;
      session_rate?: number;
      photo_url?: string;
      avatar_url?: string;
      subjects?: string[];
      supervisor_id?: string | null;
    }) => {
      const res = await fetch('/api/guru', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newGuru)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal membuat data guru baru');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(data?.message || 'Data guru baru & akun pengguna berhasil dibuat!');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menambahkan data guru baru!');
    }
  });
}

// Hook for updating Teacher details / status / resetting password with Toast Notifications
export function useUpdateGuruMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      name?: string;
      email?: string;
      phone?: string;
      session_rate?: number;
      photo_url?: string;
      avatar_url?: string;
      subjects?: string[];
      supervisor_id?: string | null;
      status?: string;
      reset_password?: boolean;
    }) => {
      const res = await fetch(`/api/guru/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal memperbarui data guru');
      }
      return res.json();
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      if (variables.reset_password) {
        toast.warning(data?.message || 'Password guru berhasil di-reset!');
      } else if (variables.status) {
        toast.info(data?.message || `Status akun guru diubah menjadi ${variables.status}`);
      } else {
        toast.success(data?.message || 'Data guru berhasil diperbarui!');
      }
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal memperbarui data guru!');
    }
  });
}

// Hook for deleting Teacher with Toast Notifications
export function useDeleteGuruMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/guru/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Gagal menghapus data guru');
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.error(data?.message || 'Data guru & akun pengguna berhasil dihapus.');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menghapus data guru!');
    }
  });
}

// Hook for bulk deleting Guru by array of IDs
export function useBulkDeleteGuruMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch('/api/guru', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menghapus data guru terpilih.');
      }
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.error(data?.message || 'Data guru terpilih berhasil dihapus.');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Gagal menghapus data guru terpilih!');
    }
  });
}
