import { useEffect } from 'react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useRoleStore } from '@/stores/useRoleStore';
import { useLoginMutation, useLogoutMutation, useSessionProfileQuery } from '@/hooks/queries/useAuthQueries';

export const useAuth = () => {
  const { user, activeRole, setRole, setAuthUser, setUserPermissions } = useAuthStore();
  const { updateRolePermissions } = useRoleStore();
  const loginMutation = useLoginMutation();
  const logoutMutation = useLogoutMutation();

  const { data: session } = useSessionProfileQuery(user?.id);

  useEffect(() => {
    if (session === null) {
      setAuthUser(null);
      return;
    }
    if (!session || session.user.id !== user?.id) return;

    setAuthUser(session.user);
    setUserPermissions(session.permissions);
    if (session.user.role_id) {
      updateRolePermissions(session.user.role_id, session.permissions);
    }
  }, [session, setAuthUser, setUserPermissions, updateRolePermissions, user?.id]);

  const signInWithEmail = async (email: string, password?: string) => {
    return loginMutation.mutateAsync({ email, password });
  };

  const signOut = async () => {
    return logoutMutation.mutateAsync();
  };

  return {
    user,
    activeRole,
    setRole,
    signInWithEmail,
    loginMutation,
    logoutMutation,
    signOut
  };
};
