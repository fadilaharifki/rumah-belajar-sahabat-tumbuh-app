import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { ApiResponse } from '@/lib/api-response';
import { useAuthStore, type UserProfile } from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';

type SessionProfile = { user: UserProfile; permissions: string[] };
const sessionProfileKey = (userId?: string) => ['auth', 'me', userId] as const;

export function useSessionProfileQuery(userId?: string) {
  return useQuery({
    queryKey: sessionProfileKey(userId),
    enabled: Boolean(userId),
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: 'always',
    queryFn: async () => {
      const response = await fetch('/api/auth/me');
      if (response.status === 401 || response.status === 403) return null;
      const result: ApiResponse<SessionProfile> = await response.json();
      if (!result.success) throw new Error(result.error.message);
      return result.data;
    },
  });
}

export interface LoginPayload {
  email: string;
  password?: string;
}

// Custom TanStack Query Hook for Login Mutation
export const useLoginMutation = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setAuthUser, setUserPermissions } = useAuthStore();

  return useMutation({
    mutationFn: async ({ email, password }: LoginPayload) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      let data: ApiResponse<SessionProfile>;
      try {
        data = await res.json();
      } catch {
        throw new Error(
          res.ok
            ? 'Respon server tidak valid (bukan JSON).'
            : `Server gagal merespon (${res.status}). Pastikan backend/dev server sudah siap.`
        );
      }

      if (!data.success) throw new Error(data.error.message);
      if (!res.ok) throw new Error('Gagal masuk ke aplikasi!');

      return data.data;
    },
    onSuccess: ({ user, permissions }) => {
      queryClient.setQueryData(sessionProfileKey(user.id), { user, permissions });
      setAuthUser(user);
      setUserPermissions(permissions);
      toast.success(`Selamat datang kembali, ${user.full_name}!`);
      router.push('/');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Email atau kata sandi tidak valid!');
    }
  });
};

// Custom TanStack Query Hook for Logout Mutation
export const useLogoutMutation = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setAuthUser } = useAuthStore();

  return useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const result: ApiResponse<null> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal keluar dari aplikasi.');
      return result.data;
    },
    onSuccess: () => {
      const userId = useAuthStore.getState().user?.id;
      setAuthUser(null);
      if (userId) queryClient.removeQueries({ queryKey: sessionProfileKey(userId), exact: true });
      toast.info('Anda telah keluar dari aplikasi.');
      router.push('/login');
    },
    onError: (error: Error) => toast.error(error.message)
  });
};
