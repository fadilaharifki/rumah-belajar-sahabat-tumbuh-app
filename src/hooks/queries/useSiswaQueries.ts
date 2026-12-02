import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useAuthStore } from '@/stores/useAuthStore';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/useToastStore';

export interface StudentItem {
  id: string;
  name: string;
  nickname: string;
  grade: string;
  parent_id: string;
  parent_name: string;
  parent_phone: string;
  parent_email: string;
  status: 'Aktif' | 'Nonaktif';
  is_deleted?: boolean;
  deleted_at?: string | null;
  notes: string;
  avatar_url?: string;
}

type ApiStudent = Omit<StudentItem, 'status'> & { status: 'active' | 'inactive' };

const statusToApi = {
  Semua: 'all',
  Aktif: 'active',
  Nonaktif: 'inactive',
  Terhapus: 'archived',
} as const;

function localizeStudent(student: ApiStudent): StudentItem {
  return {
    ...student,
    status: student.status === 'active' ? 'Aktif' : 'Nonaktif',
    parent_name: student.parent_name === 'No guardian assigned' ? 'Belum Dihubungkan' : student.parent_name,
  };
}

export const SISWA_QUERY_KEY = ['siswa'];

async function readSiswaResponse<T, Meta extends Record<string, unknown> = Record<string, unknown>>(response: Response) {
  const result: ApiResponse<T, Meta> = await response.json();
  if (!result.success) throw new Error(result.error?.message || 'Permintaan data siswa gagal.');
  if (!response.ok) throw new Error('Permintaan data siswa gagal.');
  return result;
}

type ListFilters = {
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  status?: keyof typeof statusToApi;
  search?: string;
};
type StudentCounts = Record<'Semua' | 'Aktif' | 'Nonaktif' | 'Terhapus', number>;
type ListMeta = { pagination: Pagination; counts: Record<(typeof statusToApi)[keyof typeof statusToApi], number> };

function siswaParams({ sortBy, sortOrder, status, search }: ListFilters) {
  const params = new URLSearchParams();
  if (sortBy) params.set('sort_by', sortBy);
  if (sortOrder) params.set('sort_order', sortOrder);
  if (status) params.set('status', statusToApi[status]);
  if (search) params.set('search', search);
  return params;
}

export function useSiswaQuery(sortBy?: string, sortOrder?: 'asc' | 'desc', status?: ListFilters['status'], enabled = true) {
  const { user } = useAuthStore();
  const params = siswaParams({ sortBy, sortOrder, status });
  return useQuery({
    queryKey: [...SISWA_QUERY_KEY, 'all', user?.id, user?.role_id, params.toString()],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const res = await fetch(`/api/students?${params}`);
      return (await readSiswaResponse<ApiStudent[]>(res)).data.map(localizeStudent);
    },
    staleTime: 0,
  });
}

export function useStudentOptionsQuery(enabled: boolean) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: [...SISWA_QUERY_KEY, 'dropdown', user?.id, user?.role_id],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const response = await fetch('/api/dropdown/students');
      const result = await readSiswaResponse<Pick<StudentItem, 'id' | 'name' | 'grade'>[]>(response);
      return result.data;
    },
  });
}

async function fetchStudentPage(filters: ListFilters, page: number, pageSize: number) {
  const params = siswaParams(filters);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  const res = await fetch(`/api/students?${params}`);
  const result = await readSiswaResponse<ApiStudent[], ListMeta>(res);
  if (!result.meta?.pagination || !result.meta.counts) throw new Error('Metadata daftar siswa tidak tersedia.');
  const { pagination, counts } = result.meta;
  const localizedCounts: StudentCounts = {
    Semua: counts.all, Aktif: counts.active, Nonaktif: counts.inactive, Terhapus: counts.archived,
  };
  return { items: result.data.map(localizeStudent), pagination, counts: localizedCounts };
}

export function useSiswaListQuery(filters: ListFilters, page: number, pageSize: number, enabled: boolean) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: [...SISWA_QUERY_KEY, 'list', user?.id, user?.role_id, siswaParams(filters).toString(), page, pageSize],
    enabled: enabled && Boolean(user?.id),
    queryFn: () => fetchStudentPage(filters, page, pageSize),
  });
}

export function useInfiniteSiswaQuery(pageSize: number, filters: ListFilters, enabled: boolean) {
  const { user } = useAuthStore();
  return useInfiniteQuery({
    queryKey: ['siswa-infinite', user?.id, user?.role_id, siswaParams(filters).toString(), pageSize],
    enabled: enabled && Boolean(user?.id),
    queryFn: ({ pageParam }) => fetchStudentPage(filters, pageParam, pageSize),
    initialPageParam: 1,
    getNextPageParam: ({ pagination }) => pagination.hasNextPage ? pagination.page + 1 : undefined,
  });
}

type StudentDetail = {
  student: StudentItem;
  logs: { id: string; session_date: string }[];
  attendance: { id: string; date: string }[];
  schedules: { id: string; day_of_week: string }[];
};

export function useSiswaDetailQuery(id: string) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: ['siswa-detail', user?.id, user?.role_id, id],
    queryFn: async () => {
      const res = await fetch(`/api/students/${id}/detail`);
      const result = await readSiswaResponse<Omit<StudentDetail, 'student'> & { student: ApiStudent }>(res);
      return { ...result.data, student: localizeStudent(result.data.student) };
    },
    enabled: Boolean(id && user?.id),
    staleTime: 0,
  });
}

// Hook for adding a new Siswa (Supports existing parent_id OR creating new_parent on the fly)
export function useCreateSiswaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newSiswa: {
      name: string;
      nickname?: string;
      grade: string;
      parent_id?: string;
      new_parent_name?: string;
      new_parent_phone?: string;
      status?: 'Aktif' | 'Nonaktif';
      notes?: string;
      avatar_url?: string;
    }) => {
      const res = await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newSiswa, status: newSiswa.status && statusToApi[newSiswa.status] })
      });
      return readSiswaResponse<ApiStudent & { generated_password: string | null; parent_account_email: string | null }>(res);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: SISWA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['siswa-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-detail'] });
      queryClient.invalidateQueries({ queryKey: ['wali'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(data.data.generated_password
        ? `Siswa dan akun wali baru berhasil dibuat. Email: ${data.data.parent_account_email}. Password: ${data.data.generated_password}`
        : 'Data siswa baru berhasil ditambahkan!');

    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menambahkan data siswa baru!');
    }
  });
}

// Hook for updating Siswa details with Toast Notifications
export function useUpdateSiswaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      name?: string;
      nickname?: string;
      grade?: string;
      parent_id?: string;
      status?: 'Aktif' | 'Nonaktif';
      notes?: string;
      avatar_url?: string;
      restore?: boolean;
      is_deleted?: boolean;
    }) => {
      const res = await fetch(`/api/students/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, status: payload.status && statusToApi[payload.status] })
      });
      return readSiswaResponse<ApiStudent>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SISWA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['siswa-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-detail'] });
      queryClient.invalidateQueries({ queryKey: ['wali'] });
      queryClient.invalidateQueries({ queryKey: ['jadwal'] });
      toast.success('Data siswa berhasil diperbarui!');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memperbarui data siswa!');
    }
  });
}

// Hook for restoring soft-deleted Siswa
export function useRestoreSiswaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/students/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restore: true })
      });
      return readSiswaResponse<ApiStudent>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SISWA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['siswa-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-detail'] });
      queryClient.invalidateQueries({ queryKey: ['jadwal'] });
      toast.success('Data siswa berhasil dipulihkan!');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memulihkan data siswa!');
    }
  });
}

// Hook for deleting Siswa with Toast Notifications
export function useDeleteSiswaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/students/${id}`, { method: 'DELETE' });
      return readSiswaResponse<{ id: string }>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SISWA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['siswa-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['jadwal'] });
      queryClient.invalidateQueries({ queryKey: ['siswa-detail'] });
      toast.success('Data siswa berhasil diarsipkan.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus data siswa!');
    }
  });
}

// Hook for bulk deleting Siswa by array of IDs
export function useBulkDeleteSiswaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch('/api/students', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      return readSiswaResponse<{ ids: string[] }>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SISWA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['siswa-infinite'] });
      queryClient.invalidateQueries({ queryKey: ['jadwal'] });
      toast.success('Data siswa terpilih berhasil diarsipkan.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus data siswa terpilih!');
    }
  });
}
