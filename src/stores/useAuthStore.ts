import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Teacher } from '@/hooks/useMasterData';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'teacher' | 'parent' | 'staff';
  role_id?: string;
  role_name?: string;
  teacher_id?: string;
  parent_id?: string;
  avatar_url?: string;
  phone?: string;
}

export interface AuthState {
  user: UserProfile | null;
  activeRole: 'admin' | 'teacher' | 'parent' | 'staff' | null;
  activeTeacher: Teacher | null;
  userPermissions: string[];
  setRole: (role: 'admin' | 'teacher' | 'parent' | 'staff') => void;
  setActiveTeacher: (teacher: Teacher | null) => void;
  setAuthUser: (user: UserProfile | null) => void;
  setUserPermissions: (permissions: string[]) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      activeRole: null,
      activeTeacher: null,
      userPermissions: [],

      setRole: (role) => set({ activeRole: role }),
      setActiveTeacher: (teacher) => set({ activeTeacher: teacher }),
      setAuthUser: (user) => {
        if (!user || user.id === 'guest') {
          set({ user: null, activeRole: null, activeTeacher: null, userPermissions: [] });
        } else {
          set((current) => ({
            user,
            activeRole: user.role,
            userPermissions: current.user?.id === user.id && current.user?.role_id === user.role_id
              ? current.userPermissions : [],
          }));
        }
      },
      setUserPermissions: (permissions) => set({ userPermissions: permissions }),
      logout: () => set({ user: null, activeRole: null, activeTeacher: null, userPermissions: [] })
    }),
    {
      name: 'sahabat_tumbuh_auth_session',
      storage: createJSONStorage(() => localStorage)
    }
  )
);
