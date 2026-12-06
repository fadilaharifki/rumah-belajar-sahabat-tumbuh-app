import type { ApiResponse, Pagination } from '@/lib/api-response';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type PermissionItem, type RoleItem, useRoleStore } from '@/stores/useRoleStore';
import { toast } from '@/stores/useToastStore';

export interface CreateRolePayload {
  name: string;
  description?: string;
  permissions: string[];
}

export function useRolesQuery({ page, pageSize, search, sortOrder }: {
  page: number;
  pageSize: number;
  search: string;
  sortOrder?: 'asc' | 'desc';
}) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search) params.set('search', search);
  if (sortOrder) {
    params.set('sort_by', 'name');
    params.set('sort_order', sortOrder);
  }

  return useQuery({
    queryKey: ['roles', params.toString()],
    queryFn: async () => {
      const res = await fetch(`/api/roles?${params}`);
      const result: ApiResponse<RoleItem[], { pagination: Pagination; permissions: PermissionItem[] }> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok || !result.meta?.pagination || !Array.isArray(result.meta.permissions)) throw new Error('Gagal mengambil daftar peran.');
      return { roles: result.data, pagination: result.meta.pagination, permissions: result.meta.permissions };
    },
  });
}

const roleOptionsQueryKey = ['dropdown', 'roles'];

export const useRoleOptionsQuery = () => {
  return useQuery<Pick<RoleItem, 'id' | 'name'>[]>({
    queryKey: roleOptionsQueryKey,
    queryFn: async () => {
      const res = await fetch('/api/dropdown/roles');
      const result: ApiResponse<Pick<RoleItem, 'id' | 'name'>[]> = await res.json();
      if (!result.success) throw new Error(result.error?.message || 'Gagal mengambil pilihan peran.');
      if (!res.ok) throw new Error('Gagal mengambil pilihan peran.');
      return result.data;
    },
    staleTime: 1000 * 60 * 5
  });
};

// Custom Hook Mutation for Creating New Role
export const useCreateRoleMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: CreateRolePayload) => {
      const res = await fetch('/api/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result: ApiResponse<RoleItem> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal membuat peran kustom baru!');
      return result.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      queryClient.invalidateQueries({ queryKey: roleOptionsQueryKey });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(`Role kustom "${data?.name || 'baru'}" berhasil dibuat!`);
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menyimpan peran kustom!');
    }
  });
};

export interface UpdateRolePayload {
  roleId: string;
  name?: string;
  description?: string;
  permissions?: string[];
}

// Custom Hook Mutation for Updating Role Details & Permissions
export const useUpdateRoleMutation = () => {
  const queryClient = useQueryClient();
  const { updateRole } = useRoleStore();

  return useMutation({
    mutationFn: async ({ roleId, name, description, permissions }: UpdateRolePayload) => {
      const res = await fetch(`/api/roles/${roleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, permissions })
      });
      const result: ApiResponse<{ id: string }> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal memperbarui data peran!');
      return { roleId, name, description, permissions };
    },
    onSuccess: ({ roleId, name, description, permissions }) => {
      updateRole(roleId, { name, description, permissions });
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      queryClient.invalidateQueries({ queryKey: roleOptionsQueryKey });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.success('Data peran & ability berhasil diperbarui!');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal mengubah data peran!');
    }
  });
};

export const useUpdateRolePermissionsMutation = useUpdateRoleMutation;

// Custom Hook Mutation for Deleting Custom Role
export const useDeleteRoleMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (roleId: string) => {
      const res = await fetch(`/api/roles/${roleId}`, {
        method: 'DELETE'
      });
      const result: ApiResponse<{ id: string }> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal menghapus peran!');
      return roleId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      queryClient.invalidateQueries({ queryKey: roleOptionsQueryKey });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.info('Role kustom berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err.message || 'Gagal menghapus peran!');
    }
  });
};
