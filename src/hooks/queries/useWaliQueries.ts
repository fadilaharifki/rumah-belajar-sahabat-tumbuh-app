import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { accountStatusToUi, toApiStatus } from '@/lib/account-api-values';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useAuthStore } from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';

export interface WaliItem {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string;
  avatar_url?: string;
  children_count: number;
  children_names: string[];
  role_id: string | null;
  status: string;
}

export const WALI_QUERY_KEY = ['wali'];

async function readGuardianResponse<T, Meta extends Record<string, unknown> = Record<string, unknown>>(response: Response) {
  const result: ApiResponse<T, Meta> = await response.json();
  if (!result.success) throw new Error(result.error.message);
  if (!response.ok) throw new Error('Permintaan data wali gagal.');
  return result;
}

export function useWaliQuery({ page, pageSize, search, sortBy, sortOrder }: {
  page: number;
  pageSize: number;
  search: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}) {
  const { user } = useAuthStore();
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search) params.set('search', search);
  if (sortBy) params.set('sort_by', sortBy);
  if (sortOrder) params.set('sort_order', sortOrder);

  return useQuery({
    queryKey: [...WALI_QUERY_KEY, 'list', user?.id, user?.role_id, params.toString()],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const response = await fetch(`/api/parents?${params}`);
      const result = await readGuardianResponse<WaliItem[], { pagination: Pagination }>(response);
      if (!result.meta?.pagination) throw new Error('Metadata daftar wali tidak tersedia.');
      return {
        guardians: result.data.map((guardian) => ({ ...guardian, status: accountStatusToUi(guardian.status) })),
        pagination: result.meta.pagination,
      };
    },
  });
}

export function useParentOptionsQuery(enabled: boolean) {
  const { user } = useAuthStore();
  return useQuery({
    queryKey: [...WALI_QUERY_KEY, 'dropdown', user?.id, user?.role_id],
    enabled: enabled && Boolean(user?.id),
    queryFn: async () => {
      const res = await fetch('/api/dropdown/parents');
      return (await readGuardianResponse<Pick<WaliItem, 'id' | 'name'>[]>(res)).data;
    },
  });
}

function useInvalidateGuardianQueries() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [WALI_QUERY_KEY, ['parents'], ['users'], ['siswa'], ['siswa-detail'], ['siswa-infinite']]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
}

export function useCreateWaliMutation() {
  const invalidate = useInvalidateGuardianQueries();
  return useMutation({
    mutationFn: async (guardian: { name: string; phone: string; email?: string; address?: string; avatar_url?: string }) => {
      const res = await fetch('/api/parents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(guardian),
      });
      return readGuardianResponse<{ name: string; email: string; generated_password: string }>(res);
    },
    onSuccess: () => {
      invalidate();
      toast.success('Data wali siswa baru berhasil ditambahkan!');
    },
    onError: (error) => toast.error(error.message),
  });
}

export function useUpdateWaliMutation() {
  const invalidate = useInvalidateGuardianQueries();
  return useMutation({
    mutationFn: async ({ id, ...payload }: {
      id: string; name?: string; phone?: string; email?: string; address?: string;
      avatar_url?: string; status?: string; reset_password?: boolean;
    }) => {
      const res = await fetch(`/api/parents/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, status: payload.status === undefined ? undefined : toApiStatus(payload.status) }),
      });
      return readGuardianResponse<{ new_password?: string; email?: string }>(res);
    },
    onSuccess: (_, variables) => {
      invalidate();
      if (variables.reset_password) toast.warning('Password wali siswa berhasil di-reset!');
      else if (variables.status) toast.info(`Status akun wali berhasil diubah menjadi ${variables.status}`);
      else toast.success('Data wali siswa berhasil diperbarui!');
    },
    onError: (error) => toast.error(error.message),
  });
}

export function useDeleteWaliMutation() {
  const invalidate = useInvalidateGuardianQueries();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/parents/${id}`, { method: 'DELETE' });
      return readGuardianResponse<{ id: string }>(res);
    },
    onSuccess: () => {
      invalidate();
      toast.success('Data wali siswa berhasil dihapus.');
    },
    onError: (error) => toast.error(error.message),
  });
}

export function useBulkDeleteWaliMutation() {
  const invalidate = useInvalidateGuardianQueries();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch('/api/parents', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      return readGuardianResponse<{ ids: string[] }>(res);
    },
    onSuccess: () => {
      invalidate();
      toast.success('Data wali terpilih berhasil dihapus.');
    },
    onError: (error) => toast.error(error.message),
  });
}
