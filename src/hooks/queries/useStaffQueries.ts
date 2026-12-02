import { accountStatusToUi, toApiStatus } from '@/lib/account-api-values';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useAuthStore } from '@/stores/useAuthStore';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/useToastStore';

export interface ManagementStaffItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar_url?: string;
  role_title?: string;
  role_name: string;
  role_id: string | null;
  status: string;
}

export const STAFF_QUERY_KEY = ['staff'];

async function readStaffResponse<T, Meta extends Record<string, unknown> = Record<string, unknown>>(response: Response) {
  const result: ApiResponse<T, Meta> = await response.json();
  if (!result.success) throw new Error(result.error?.message || 'Permintaan data staf gagal.');
  if (!response.ok) throw new Error('Permintaan data staf gagal.');
  return result;
}

export function useStaffQuery({ page, pageSize, search, sortBy, sortOrder }: {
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
    queryKey: [...STAFF_QUERY_KEY, user?.id, user?.role_id, params.toString()],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const res = await fetch(`/api/staff?${params}`);
      const result = await readStaffResponse<ManagementStaffItem[], { pagination: Pagination }>(res);
      if (!result.meta?.pagination) throw new Error('Metadata daftar staf tidak tersedia.');
      return {
        staff: result.data.map((member) => ({ ...member, status: accountStatusToUi(member.status) })),
        pagination: result.meta.pagination,
      };
    },
  });
}

// Hook for creating a new Staff member with Toast Notifications
export function useCreateStaffMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newStaff: {
      name: string;
      email: string;
      phone: string;
      avatar_url?: string;
      role_title?: string;
    }) => {
      const res = await fetch('/api/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newStaff)
      });
      return readStaffResponse<ManagementStaffItem & { generated_password: string }>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STAFF_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['dropdown', 'supervisor'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });
      toast.success('Staff baru & akun pengguna berhasil dibuat!');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menambahkan staff baru!');
    }
  });
}

// Hook for updating Staff details / status / resetting password with Toast Notifications
export function useUpdateStaffMutation() {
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
      avatar_url?: string;
      role_title?: string;
      status?: string;
      reset_password?: boolean;
    }) => {
      const res = await fetch(`/api/staff/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, status: payload.status === undefined ? undefined : toApiStatus(payload.status) })
      });
      return readStaffResponse<ManagementStaffItem & { new_password?: string }>(res);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: STAFF_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['dropdown', 'supervisor'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });
      if (variables.reset_password) {
        toast.warning('Password staff berhasil di-reset!');
      } else if (variables.status) {
        toast.info(`Status akun staf diubah menjadi ${variables.status}`);
      } else {
        toast.success('Data staff berhasil diperbarui!');
      }
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memperbarui data staff!');
    }
  });
}

// Hook for deleting Staff member with Toast Notifications
export function useDeleteStaffMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/staff/${id}`, { method: 'DELETE' });
      return readStaffResponse<{ id: string }>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STAFF_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['dropdown', 'supervisor'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });
      toast.success('Data staff & akun pengguna berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus data staff!');
    }
  });
}

// Hook for bulk deleting Staff members by array of IDs
export function useBulkDeleteStaffMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch('/api/staff', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      return readStaffResponse<{ ids: string[] }>(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STAFF_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['dropdown', 'supervisor'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });
      toast.success('Data staff terpilih berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus data staff terpilih!');
    }
  });
}
