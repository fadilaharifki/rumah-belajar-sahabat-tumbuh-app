import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ApiResponse } from '@/lib/api-response';
import { scheduleWeekdays, toApiWeekday, type ScheduleWeekday } from '@/lib/schedule-values';
import { toast } from '@/stores/useToastStore';

export interface ScheduleItem {
  id: string;
  teacher_id: string;
  teacher_name: string;
  teacher_photo?: string;
  teacher_phone?: string;
  student_id: string;
  student_name: string;
  student_grade: string;
  student_avatar?: string;
  day_of_week: 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu';
  start_time: string;
  end_time: string;
  room: string;
  status: string;
}

type ApiSchedule = Omit<ScheduleItem, 'day_of_week' | 'status'> & {
  day_of_week: ScheduleWeekday;
  status: 'active' | 'inactive';
};

function toApiPayload<T extends { day_of_week?: string; status?: string }>(payload: T) {
  return {
    ...payload,
    day_of_week: payload.day_of_week ? toApiWeekday(payload.day_of_week) ?? payload.day_of_week : undefined,
    status: payload.status === 'Aktif' ? 'active' : payload.status === 'Nonaktif' ? 'inactive' : payload.status,
  };
}

export const JADWAL_QUERY_KEY = ['jadwal'];

// Hook for fetching all Schedules with staleTime: 0
export function useJadwalQuery() {
  return useQuery<ScheduleItem[]>({
    queryKey: JADWAL_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch('/api/schedules');
      if (!res.ok) throw new Error('Gagal mengambil data jadwal ngajar');
      const json: ApiResponse<ApiSchedule[]> = await res.json();
      if (!json.success) throw new Error(json.error.message);
      return json.data.map((schedule) => ({
        ...schedule,
        day_of_week: scheduleWeekdays[schedule.day_of_week],
        status: schedule.status === 'inactive' ? 'Nonaktif' : 'Aktif',
      }));
    },
    staleTime: 0,
    refetchOnMount: true
  });
}

// Hook for adding a new Schedule with Toast Notifications
export function useCreateJadwalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (newJadwal: {
      teacher_id: string;
      student_id: string;
      day_of_week: string;
      start_time: string;
      end_time: string;
      room?: string;
      status?: string;
    }) => {
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toApiPayload(newJadwal))
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal menambahkan jadwal ngajar baru');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: JADWAL_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      toast.success('Jadwal ngajar baru berhasil ditambahkan!');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menambahkan jadwal ngajar baru!');
    }
  });
}

// Hook for updating Schedule with Toast Notifications
export function useUpdateJadwalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      teacher_id?: string;
      student_id?: string;
      day_of_week?: string;
      start_time?: string;
      end_time?: string;
      room?: string;
      status?: string;
    }) => {
      const res = await fetch(`/api/schedules/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toApiPayload(payload))
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal memperbarui jadwal ngajar');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: JADWAL_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      toast.success('Jadwal ngajar berhasil diperbarui!');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal memperbarui jadwal ngajar!');
    }
  });
}

// Hook for deleting Schedule with Toast Notifications
export function useDeleteJadwalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/schedules/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || 'Gagal menghapus jadwal ngajar');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: JADWAL_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
      toast.success('Jadwal ngajar berhasil dihapus.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal menghapus jadwal ngajar!');
    }
  });
}
