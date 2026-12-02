import { accountStatusToUi } from '@/lib/account-api-values';
import type { ApiResponse } from '@/lib/api-response';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Teacher, Student } from '@/hooks/useMasterData';
import { toast } from '@/stores/useToastStore';

export interface ParentItem {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  studentCount?: number;
}

// --- TEACHERS QUERY & MUTATION ---
export const useTeachersQuery = () => {
  return useQuery<Teacher[]>({
    queryKey: ['teachers'],
    queryFn: async () => {
      const res = await fetch('/api/teachers');
      const result: ApiResponse<Teacher[]> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal mengambil data guru');
      return result.data;
    },
    staleTime: 1000 * 60 * 5 // 5 minutes cache
  });
};

export const useCreateTeacherMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newTeacher: Partial<Teacher>) => {
      const res = await fetch('/api/teachers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTeacher)
      });
      const result: ApiResponse<Teacher> = await res.json();
      if (!result.success) throw new Error(result.error.message);
      if (!res.ok) throw new Error('Gagal menyimpan data guru baru');
      return result;
    },
    onSuccess: (resData) => {
      queryClient.invalidateQueries({ queryKey: ['teachers'] });
      queryClient.invalidateQueries({ queryKey: ['guru'] });
      queryClient.invalidateQueries({ queryKey: ['dropdown', 'guru'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(`Data guru "${resData?.data?.name || 'baru'}" berhasil disimpan!`);
    },
    onError: (err) => {
      toast.error(`Gagal menyimpan guru: ${err.message}`);
    }
  });
};

// --- STUDENTS QUERY & MUTATION ---
export const useStudentsQuery = () => {
  return useQuery<Student[]>({
    queryKey: ['students'],
    queryFn: async () => {
      const res = await fetch('/api/students');
      if (!res.ok) throw new Error('Gagal mengambil data siswa');
      const json = await res.json();
      return (json.data as Student[]).map((student) => ({
        ...student,
        status: student.status === 'active' ? 'Aktif' : 'Nonaktif',
      }));
    },
    staleTime: 1000 * 60 * 5
  });
};

export const useCreateStudentMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newStudent: Partial<Student>) => {
      const res = await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newStudent,
          status: newStudent.status === 'Aktif' ? 'active'
            : newStudent.status === 'Nonaktif' ? 'inactive' : newStudent.status,
        })
      });
      if (!res.ok) throw new Error('Gagal menyimpan data siswa baru');
      return res.json();
    },
    onSuccess: (resData) => {
      queryClient.invalidateQueries({ queryKey: ['students'] });
      toast.success(`Data siswa "${resData?.data?.name || 'baru'}" berhasil disimpan!`);
    },
    onError: (err: any) => {
      toast.error(`Gagal menyimpan siswa: ${err.message}`);
    }
  });
};

// --- PARENTS QUERY & MUTATION ---
export const useParentsQuery = () => {
  return useQuery<ParentItem[]>({
    queryKey: ['parents'],
    queryFn: async () => {
      const res = await fetch('/api/parents');
      if (!res.ok) throw new Error('Gagal mengambil data wali siswa');
      const json = await res.json();
      return ((json.data ?? []) as (ParentItem & { children_count: number })[]).map((guardian) => ({ ...guardian, studentCount: guardian.children_count }));
    },
    staleTime: 1000 * 60 * 5
  });
};

export const useCreateParentMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (newParent: Partial<ParentItem>) => {
      const res = await fetch('/api/parents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newParent)
      });
      if (!res.ok) throw new Error('Gagal menyimpan data wali baru');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parents'] });
      queryClient.invalidateQueries({ queryKey: ['wali'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Data wali siswa berhasil disimpan!');
    },
    onError: (err: any) => {
      toast.error(`Gagal menyimpan wali: ${err.message}`);
    }
  });
};
