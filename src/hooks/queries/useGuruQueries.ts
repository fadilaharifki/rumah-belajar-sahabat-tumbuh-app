import { accountStatusToUi, toApiStatus, toStoredCategory } from '@/lib/account-api-values';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useAuthStore } from '@/stores/useAuthStore';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/useToastStore';

export interface TeacherItem {
  id: string;
  user_id?: string | null;
  name: string;
  email: string;
  phone: string;
  session_rate: number;
  photo_url?: string;
  avatar_url?: string;
  subjects: string[];
  role_id: string | null;
  supervisor_id?: string | null;
  supervisor_name?: string | null;
  status: string;
}

export const GURU_QUERY_KEY = ['guru'];

const guruOptionsKey = ['dropdown', 'guru'];
const supervisorOptionsKey = ['dropdown', 'supervisor'];

async function readGuruResponse<T, Meta extends Record<string, unknown> = Record<string, unknown>>(response: Response, fallback: string) {
  const result: ApiResponse<T, Meta> = await response.json();
  if (!result.success) throw new Error(result.error?.message || fallback);
  if (!response.ok) throw new Error(fallback);
  return result;
}

type GuruOption = { id: string; name: string; subjects?: string[]; status?: string };

export function useGuruOptionsQuery(enabled: boolean) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: [...guruOptionsKey, user?.id, user?.role_id],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const res = await fetch('/api/dropdown/teachers');
      const { data } = await readGuruResponse<GuruOption[]>(res, 'Gagal mengambil pilihan guru.');
      return data.map((teacher) => ({ ...teacher, status: accountStatusToUi(teacher.status) }));
    },
  });
}

export function useSupervisorOptionsQuery(enabled: boolean) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: [...supervisorOptionsKey, user?.id, user?.role_id],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const res = await fetch('/api/dropdown/supervisor');
      const { data } = await readGuruResponse<{ id: string; name: string; category: string }[]>(res, 'Gagal mengambil pilihan supervisor.');
      return data.map((option) => ({ ...option, category: toStoredCategory(option.category) ?? option.category }));
    },
  });
}

// Hook for fetching all Teachers with BE sorting support
export function useGuruQuery(sortBy?: string, sortOrder?: 'asc' | 'desc', enabled = true) {
  const { user } = useAuthStore();
  return useQuery<TeacherItem[]>({
    queryKey: ['guru', user?.id, user?.role_id, sortBy || '', sortOrder || ''],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (sortBy) params.append('sort_by', sortBy);
      if (sortOrder) params.append('sort_order', sortOrder);
      const queryStr = params.toString() ? `?${params.toString()}` : '';

      const res = await fetch(`/api/teachers${queryStr}`);
      const { data } = await readGuruResponse<TeacherItem[]>(res, 'Gagal mengambil data guru.');
      return data.map((teacher) => ({ ...teacher, status: accountStatusToUi(teacher.status) }));
    },
    staleTime: 0,
    refetchOnMount: true
  });
}

export function useGuruListQuery({ page, pageSize, search, sortBy, sortOrder, enabled }: {
  page: number;
  pageSize: number;
  search: string;
  enabled: boolean;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}) {
  const { user } = useAuthStore();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search) params.set('search', search);
  if (sortBy) params.set('sort_by', sortBy);
  if (sortOrder) params.set('sort_order', sortOrder);

  return useQuery({
    queryKey: [...GURU_QUERY_KEY, 'list', user?.id, user?.role_id, params.toString()],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const response = await fetch(`/api/teachers?${params}`);
      const result = await readGuruResponse<TeacherItem[], { pagination: Pagination }>(response, 'Gagal mengambil data guru.');
      if (!result.meta?.pagination) throw new Error('Metadata daftar guru tidak tersedia.');
      return {
        teachers: result.data.map((teacher) => ({ ...teacher, status: accountStatusToUi(teacher.status) })),
        pagination: result.meta.pagination,
      };
    },
  });
}

export type TeacherHonorEntry = {
  id: string;
  date: string;
  status: string;
  kind: 'private' | 'group';
  student_name: string;
  check_in: string;
  check_out?: string;
  duration_minutes?: number;
  honor_amount?: number | null;
};

type GuruDetail = {
  teacher: Pick<TeacherItem, 'id' | 'name' | 'email' | 'phone' | 'session_rate' | 'photo_url' | 'avatar_url' | 'subjects' | 'status'>;
  attendance: { id: string; date: string; status: string }[];
  schedules: { id: string; day_of_week: number; status: string }[];
  students: {
    id: string;
    name: string;
    grade: string;
    parent_name: string;
    parent_phone: string;
    notes: string;
    avatar_url: string;
  }[];
  honor_entries: TeacherHonorEntry[];
  payroll: {
    status: string;
    total_sessions: number;
    total_amount: number;
    missing_rate_sessions: number;
    rate_per_session: number;
    paid_at: string | null;
  } | null;
};

// Hook for fetching full detail of a specific teacher (Attendance, Murid Bimbingan, Payroll)
export function useGuruDetailQuery(id: string, month: string) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: ['guru-detail', user?.id, user?.role_id, id, month],
    queryFn: async () => {
      const res = await fetch(`/api/teachers/${id}/detail?month=${month}`);
      const { data } = await readGuruResponse<GuruDetail>(res, 'Gagal mengambil detail guru.');
      return {
        ...data,
        teacher: { ...data.teacher, status: accountStatusToUi(data.teacher.status) },
        schedules: data.schedules.map((schedule) => ({ ...schedule, status: accountStatusToUi(schedule.status) })),
        payroll: data.payroll && { ...data.payroll, status: data.payroll.status === 'paid' ? 'Lunas' : data.payroll.status },
      };
    },
    enabled: Boolean(id),
    staleTime: 0,
    refetchOnMount: true
  });
}

const payrollStatusToUi = { draft: 'Draft', pending: 'Pending', calculated: 'Calculated', paid: 'Lunas' } as const;
const payrollStatusToApi = { Draft: 'draft', Pending: 'pending', Lunas: 'paid' } as const;

type PayrollRow = {
  teacher_id: string;
  total_sessions: number;
  total_amount: number;
  missing_rate_sessions: number;
  status: keyof typeof payrollStatusToUi;
};

export function usePayrollQuery(month: string, enabled: boolean) {
  const userId = useAuthStore((state) => state.user?.id);
  return useQuery({
    queryKey: ['payroll', userId, month],
    enabled: enabled && Boolean(userId),
    queryFn: async () => {
      const params = new URLSearchParams({ month });
      const res = await fetch(`/api/payroll?${params}`);
      const { data } = await readGuruResponse<PayrollRow[]>(res, 'Gagal mengambil rekap honor.');
      return data.map((row) => ({ ...row, status: payrollStatusToUi[row.status] }));
    }
  });
}

type TeacherPayrollRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  photo_url: string;
  total_sessions: number;
  total_pay: number;
  missing_rate_sessions: number;
  status: keyof typeof payrollStatusToUi;
};

export type TeacherPayrollItem = Omit<TeacherPayrollRow, 'status'> & {
  status: (typeof payrollStatusToUi)[keyof typeof payrollStatusToUi];
};

type TeacherPayrollMeta = {
  pagination: Pagination;
  totals: { sessions: number; amount: number; missingRates: number };
};

export function useTeacherPayrollListQuery(month: string, page: number, pageSize: number, enabled: boolean) {
  const user = useAuthStore((state) => state.user);
  const scope = ['payroll', 'teachers', user?.id, user?.role_id, month] as const;
  return useQuery({
    queryKey: [...scope, page, pageSize],
    placeholderData: (previous, query) =>
      scope.every((value, index) => value === query?.queryKey[index]) ? previous : undefined,
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const params = new URLSearchParams({ view: 'teachers', month, page: String(page), pageSize: String(pageSize) });
      const response = await fetch(`/api/payroll?${params}`);
      const { data, meta } = await readGuruResponse<TeacherPayrollRow[], TeacherPayrollMeta>(response, 'Gagal memuat rekap honor.');
      return { items: data.map((row) => ({ ...row, status: payrollStatusToUi[row.status] })), meta };
    },
  });
}

export function useUpdatePayrollMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      teacher_id: string;
      period_month: string;
      status: keyof typeof payrollStatusToApi;
    }) => {
      const res = await fetch('/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, status: payrollStatusToApi[payload.status] })
      });
      return readGuruResponse(res, 'Gagal memperbarui status honor.');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      toast.success('Status honor berhasil diperbarui.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memperbarui status honor.');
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
      const res = await fetch('/api/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newGuru)
      });
      return readGuruResponse<TeacherItem & { generated_password?: string; new_password?: string }>(res, 'Gagal membuat data guru baru.');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: guruOptionsKey });
      queryClient.invalidateQueries({ queryKey: supervisorOptionsKey });
      queryClient.invalidateQueries({ queryKey: ['teachers'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Data guru baru & akun pengguna berhasil dibuat!');
    },
    onError: (err) => {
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
      const res = await fetch(`/api/teachers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, status: payload.status === undefined ? undefined : toApiStatus(payload.status) })
      });
      return readGuruResponse<TeacherItem & { generated_password?: string; new_password?: string }>(res, 'Gagal memperbarui data guru.');
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: guruOptionsKey });
      queryClient.invalidateQueries({ queryKey: supervisorOptionsKey });
      queryClient.invalidateQueries({ queryKey: ['teachers'] });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      if (variables.reset_password) {
        toast.warning('Password guru berhasil di-reset!');
      } else if (variables.status) {
        toast.info(`Status akun guru diubah menjadi ${variables.status}`);
      } else {
        toast.success('Data guru berhasil diperbarui!');
      }
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memperbarui data guru!');
    }
  });
}

// Hook for deleting Teacher with Toast Notifications
export function useDeleteGuruMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/teachers/${id}`, { method: 'DELETE' });
      return readGuruResponse<TeacherItem & { generated_password?: string; new_password?: string }>(res, 'Gagal menghapus data guru.');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: guruOptionsKey });
      queryClient.invalidateQueries({ queryKey: supervisorOptionsKey });
      queryClient.invalidateQueries({ queryKey: ['teachers'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Data guru & akun pengguna berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus data guru!');
    }
  });
}

// Hook for bulk deleting Guru by array of IDs
export function useBulkDeleteGuruMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch('/api/teachers', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      return readGuruResponse<{ ids: string[] }>(res, 'Gagal menghapus data guru terpilih.');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: GURU_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: guruOptionsKey });
      queryClient.invalidateQueries({ queryKey: supervisorOptionsKey });
      queryClient.invalidateQueries({ queryKey: ['teachers'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Data guru terpilih berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus data guru terpilih!');
    }
  });
}
