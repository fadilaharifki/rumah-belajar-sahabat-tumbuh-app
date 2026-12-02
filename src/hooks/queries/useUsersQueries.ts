import { accountStatusToUi, toApiCategory, toApiStatus, toStoredCategory } from '@/lib/account-api-values';
import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/useToastStore';

export interface UserAccountItem {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  avatar_url?: string;
  category: 'Pemilik' | 'Guru' | 'Staff' | 'Wali' | 'Pengguna';
  role_id: string;
  role_name?: string;
  status: string;
}

type ApiUser = Omit<UserAccountItem, 'category'> & { category: string };

function localizeUser(user: ApiUser): UserAccountItem {
  return { ...user, category: toStoredCategory(user.category) ?? 'Pengguna', status: accountStatusToUi(user.status) };
}

export interface CreateUserPayload {
  email: string;
  password?: string;
  full_name: string;
  phone?: string;
  category: 'Pemilik' | 'Guru' | 'Staff' | 'Wali';
  role_id: string;
}

export interface UpdateUserPayload {
  userId: string;
  role_id?: string;
  status?: string;
}

// Custom Hook for Fetching User Accounts with optional BE filters & sorting
export const useUsersQuery = (category?: string, roleId?: string, sortBy?: string, sortOrder?: 'asc' | 'desc', enabled = true) => {
  return useQuery<UserAccountItem[]>({
    enabled,
    queryKey: ['users', category || 'all', roleId || 'all', sortBy || '', sortOrder || ''],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (category && category !== 'all') params.append('category', toApiCategory(category));
      if (roleId && roleId !== 'all') params.append('role_id', roleId);
      if (sortBy) params.append('sort_by', sortBy);
      if (sortOrder) params.append('sort_order', sortOrder);

      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/users${queryString}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengambil daftar pengguna.');
      return ((json.data ?? []) as ApiUser[]).map(localizeUser);
    },
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true
  });
};

export function useUserListQuery({ category, search, page, pageSize, sortBy, sortOrder }: {
  category: string;
  search: string;
  page: number;
  pageSize: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (category !== 'all') params.set('category', toApiCategory(category));
  if (search) params.set('search', search);
  if (sortBy) params.set('sort_by', sortBy);
  if (sortOrder) params.set('sort_order', sortOrder);

  return useQuery({
    queryKey: ['users', 'list', params.toString()],
    queryFn: async () => {
      const response = await fetch(`/api/users/list?${params}`);
      const result: ApiResponse<ApiUser[], { pagination: Pagination }> = await response.json();
      if (!result.success) throw new Error(result.error.message);
      if (!response.ok || !result.meta?.pagination) throw new Error('Gagal mengambil daftar pengguna.');
      return { data: result.data.map(localizeUser), pagination: result.meta.pagination };
    },
  });
}

// Custom Hook Mutation for Creating New User in Supabase Auth & DB
export const useCreateUserMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateUserPayload) => {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, category: toApiCategory(payload.category) })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menambahkan akun pengguna!');
      }

      return json.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(`Akun Supabase Auth "${data?.full_name || 'pengguna'}" berhasil dibuat!`);
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal mendaftarkan akun pengguna!');
    }
  });
};

// Custom Hook Mutation for Updating User Role or Active/Inactive Status
export const useUpdateUserMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, role_id, status }: UpdateUserPayload) => {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_id, status: status === undefined ? undefined : toApiStatus(status) })
      });

      const result: ApiResponse<UserAccountItem> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal memperbarui akun pengguna.');

      return { userId, role_id, status };
    },
    onSuccess: ({ status }) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      if (status) {
        toast.info(`Status akun diperbarui menjadi "${status}"`);
      } else {
        toast.success('Peran pengguna berhasil diperbarui!');
      }
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal memperbarui pengguna!');
    }
  });
};
