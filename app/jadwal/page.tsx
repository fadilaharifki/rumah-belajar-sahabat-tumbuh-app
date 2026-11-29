'use client';

import React, { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays, Plus, Edit3, Trash2, Clock, UserCheck, GraduationCap, X, AlertTriangle
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  useJadwalQuery,
  useCreateJadwalMutation,
  useUpdateJadwalMutation,
  useDeleteJadwalMutation,
  ScheduleItem
} from '@/hooks/queries/useJadwalQueries';
import { useGuruQuery } from '@/hooks/queries/useGuruQueries';
import { useSiswaQuery } from '@/hooks/queries/useSiswaQueries';
import { useAbility } from '@/hooks/useAbility';
import { Card } from '@/components/atoms/Card';
import { Button } from '@/components/atoms/Button';
import { Badge } from '@/components/atoms/Badge';
import { Avatar } from '@/components/atoms/Avatar';
import { CurrencyInput } from '@/components/atoms/CurrencyInput';
import { Input } from '@/components/atoms/Input';
import { Label } from '@/components/atoms/Label';
import { Select } from '@/components/atoms/Select';
import { TimePicker } from '@/components/atoms/TimePicker';
import { Modal } from '@/components/atoms/Modal';
import { RadioGroup } from '@/components/atoms/RadioGroup';
import { Skeleton } from '@/components/atoms/Skeleton';
import { toast } from '@/stores/useToastStore';
import { formatRupiah } from '@/utils/formatters';

const daysList = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const dayOptions = daysList.map((day) => ({ label: day, value: day }));

interface GroupSchedule {
  id: string;
  teacher_id: string;
  teacher_name: string;
  title: string;
  weekday: number;
  start_time: string;
  honor_amount: number | null;
  students: { id: string; name: string }[];
}

function ScheduleDaySelect({ labelId, value, onChange }: {
  labelId: string;
  value: string;
  onChange: (day: string) => void;
}) {
  return (
    <Select
      aria-labelledby={labelId}
      options={dayOptions}
      value={value}
      onChange={onChange}
      isSearchable={false}
      isClearable={false}
    />
  );
}

export default function JadwalPage() {
  const { user } = useAuthStore();
  const { can } = useAbility();
  const queryClient = useQueryClient();
  const canCreatePrivate = can('create', 'jadwal');
  const canCreateGroup = user?.role === 'admin' || user?.role === 'staff';

  // TanStack Queries
  const { data: schedules = [], isLoading: isJadwalLoading } = useJadwalQuery();
  const { data: teachers = [], isLoading: isGuruLoading } = useGuruQuery();
  const { data: students = [], isLoading: isSiswaLoading } = useSiswaQuery();
  const { data: groupSchedules, error: groupSchedulesError } = useQuery<GroupSchedule[]>({
    queryKey: ['weekly-group-schedules', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const response = await fetch('/api/jadwal?category=group');
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      return body.data;
    },
    retry: false
  });

  const createJadwalMutation = useCreateJadwalMutation();
  const updateJadwalMutation = useUpdateJadwalMutation();
  const deleteJadwalMutation = useDeleteJadwalMutation();

  // Resolve current logged-in teacher by teacher_id, email, user_id, or name
  const currentTeacher = useMemo(() => {
    if (!user) return null;
    return teachers.find(
      (t) =>
        (user.teacher_id && t.id === user.teacher_id) ||
        (user.email && t.email?.toLowerCase().trim() === user.email.toLowerCase().trim()) ||
        (user.id && t.user_id === user.id) ||
        (user.full_name && t.name?.toLowerCase().trim() === user.full_name.toLowerCase().trim())
    );
  }, [teachers, user]);

  const currentTeacherId = user?.teacher_id || currentTeacher?.id;

  // Resolve parent's student IDs if logged in as parent
  const myStudentIds = useMemo(() => {
    if (user?.role !== 'parent') return null;
    return new Set(
      students.filter((st: any) => st.parent_id === user?.parent_id).map((st) => st.id)
    );
  }, [students, user]);

  // Optional teacher filter for Admin / Staff
  const [adminTeacherFilter, setAdminTeacherFilter] = useState<string>('all');

  const [activeDayFilter, setActiveDayFilter] = useState<string>('Semua');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [category, setCategory] = useState<'private' | 'group'>('private');
  const [groupTeacherId, setGroupTeacherId] = useState('');
  const [groupRoster, setGroupRoster] = useState<string[]>([]);
  const [groupHonor, setGroupHonor] = useState('');
  const [groupDay, setGroupDay] = useState(daysList[0]);
  const [groupTime, setGroupTime] = useState('');
  const isGroup = category === 'group';
  const [editingJadwal, setEditingJadwal] = useState<ScheduleItem | null>(null);
  const [deleteTargetJadwal, setDeleteTargetJadwal] = useState<ScheduleItem | null>(null);
  const [endTargetGroup, setEndTargetGroup] = useState<GroupSchedule | null>(null);

  // Form State for Adding New Schedule
  const [jTeacherId, setJTeacherId] = useState('');
  const [jStudentId, setJStudentId] = useState('');
  const [jDay, setJDay] = useState('Senin');
  const [jStartTime, setJStartTime] = useState('14:00');
  const [jEndTime, setJEndTime] = useState('15:00');
  const [jRoom, setJRoom] = useState('Ruang Utama');

  // Edit Form State
  const [editTeacherId, setEditTeacherId] = useState('');
  const [editStudentId, setEditStudentId] = useState('');
  const [editDay, setEditDay] = useState('Senin');
  const [editStartTime, setEditStartTime] = useState('14:00');
  const [editEndTime, setEditEndTime] = useState('15:00');
  const [editRoom, setEditRoom] = useState('Ruang Utama');

  const teacherOptions = useMemo(
    () => teachers.map((t) => ({ label: `${t.name} (${t.subjects?.join(', ') || 'Umum'})`, value: t.id })),
    [teachers]
  );
  const groupTeacherOptions = useMemo(
    () => teachers.filter((teacher) => teacher.status === 'Aktif')
      .map((teacher) => ({ label: teacher.name, value: teacher.id })),
    [teachers]
  );

  const studentOptions = useMemo(
    () => students
      .filter((s) => s.status !== 'Nonaktif' && !s.is_deleted)
      .map((s) => ({ label: `${s.name} - ${s.grade}`, value: s.id })),
    [students]
  );

  // Scoped Schedules based on user role (Guru -> miliknya sendiri, Wali -> anaknya, Admin -> semua)
  const roleFilteredSchedules = useMemo(() => {
    return schedules.filter((sch) => {
      if (sch.status === 'Nonaktif') return false;

      // Role Guru / Pengajar: HANYA tampilkan jadwal milik guru yang sedang login
      if (user?.role === 'teacher') {
        if (!currentTeacherId) return false;
        return sch.teacher_id === currentTeacherId;
      }

      // Role Wali Siswa: hanya tampilkan jadwal siswa bimbingannya
      if (user?.role === 'parent' && myStudentIds) {
        return myStudentIds.has(sch.student_id);
      }

      // Role Admin / Staff: dukung filter per guru jika dipilih
      if (adminTeacherFilter !== 'all') {
        return sch.teacher_id === adminTeacherFilter;
      }

      return true;
    });
  }, [schedules, user, currentTeacherId, myStudentIds, adminTeacherFilter]);

  // Group Schedules by Day (Hanya jadwal aktif sesuai hak akses peran)
  const scheduleByDay = useMemo(() => {
    const grouped: Record<string, ScheduleItem[]> = {
      Senin: [], Selasa: [], Rabu: [], Kamis: [], Jumat: [], Sabtu: [], Minggu: []
    };
    roleFilteredSchedules.forEach((sch) => {
      if (grouped[sch.day_of_week]) {
        grouped[sch.day_of_week].push(sch);
      }
    });

    // Chronologically sort entries inside each day by start_time ASC
    Object.keys(grouped).forEach((d) => {
      grouped[d].sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
    });

    return grouped;
  }, [roleFilteredSchedules]);

  const visibleGroupSchedules = (groupSchedules ?? []).filter((schedule) =>
    (user?.role !== 'teacher' || schedule.teacher_id === currentTeacherId) &&
    (adminTeacherFilter === 'all' || schedule.teacher_id === adminTeacherFilter)
  );
  const groupSchedulesByDay: Record<string, GroupSchedule[]> = {};
  for (const schedule of visibleGroupSchedules) {
    const day = daysList[schedule.weekday - 1];
    (groupSchedulesByDay[day] ??= []).push(schedule);
  }

  const createGroupMutation = useMutation({
    mutationFn: async (form: FormData) => {
      const response = await fetch('/api/jadwal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'group',
          teacherId: groupTeacherId,
          title: form.get('title'),
          weekday: daysList.indexOf(groupDay) + 1,
          time: groupTime,
          honor: Number(form.get('honor')),
          students: groupRoster
        })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
    },
    onSuccess: () => {
      setIsFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['weekly-group-schedules'] });
      void queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.success('Jadwal kelompok berhasil disimpan.');
    }
  });
  const endGroupMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/jadwal/${encodeURIComponent(id)}?category=group`, { method: 'DELETE' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
    },
    onSuccess: () => {
      setEndTargetGroup(null);
      void queryClient.invalidateQueries({ queryKey: ['weekly-group-schedules'] });
      void queryClient.invalidateQueries({ queryKey: ['group-meetings'] });
      toast.success('Jadwal kelompok dihentikan.');
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const isSavingSchedule = createJadwalMutation.isPending || createGroupMutation.isPending;
  const canSaveGroup = groupTeacherOptions.some((teacher) => teacher.value === groupTeacherId)
    && Boolean(groupTime) && groupRoster.length >= 2;

  const handleGroupSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canCreateGroup && canSaveGroup && !isSavingSchedule) {
      createGroupMutation.mutate(new FormData(event.currentTarget));
    }
  };

  const handleJadwalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreatePrivate) return;
    if (!jTeacherId || !jStudentId) {
      toast.error('Pilih Guru Pengajar dan Siswa Bimbingan terlebih dahulu!');
      return;
    }

    createJadwalMutation.mutate({
      teacher_id: jTeacherId,
      student_id: jStudentId,
      day_of_week: jDay,
      start_time: jStartTime,
      end_time: jEndTime,
      room: jRoom
    }, {
      onSuccess: () => {
        setJTeacherId('');
        setJStudentId('');
        setIsFormOpen(false);
      }
    });
  };

  const handleStartEdit = (sch: ScheduleItem) => {
    setEditingJadwal(sch);
    setEditTeacherId(sch.teacher_id);
    setEditStudentId(sch.student_id);
    setEditDay(sch.day_of_week);
    setEditStartTime(sch.start_time);
    setEditEndTime(sch.end_time);
    setEditRoom(sch.room);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJadwal) return;

    await updateJadwalMutation.mutateAsync({
      id: editingJadwal.id,
      teacher_id: editTeacherId,
      student_id: editStudentId,
      day_of_week: editDay,
      start_time: editStartTime,
      end_time: editEndTime,
      room: editRoom
    });

    setEditingJadwal(null);
  };

  const confirmDeleteJadwal = async () => {
    if (!deleteTargetJadwal) return;
    await deleteJadwalMutation.mutateAsync(deleteTargetJadwal.id);
    setDeleteTargetJadwal(null);
  };

  if (isJadwalLoading || isGuruLoading || isSiswaLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
        </div>
      </div>
    );
  }

  const filteredDays = activeDayFilter === 'Semua' ? daysList : [activeDayFilter];

  return (
    <div className="space-y-3">
      {/* Integrated Ultra-Efficient Header & Filter Toolbar */}
      <div className="bg-white p-3 sm:p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5">
        {/* Top Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
              <CalendarDays className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                {user?.role === 'teacher' ? `Jadwal Mengajar — ${currentTeacher?.name || user?.full_name}` : 'Jadwal Belajar Siswa & Guru'}
              </h1>
              <p className="text-xs text-slate-500 font-medium hidden sm:block">
                {user?.role === 'teacher'
                  ? 'Alokasi waktu bimbingan belajar Anda per hari, siswa bimbingan, dan ruangan kelas.'
                  : user?.role === 'parent'
                    ? 'Jadwal sesi belajar putra/putri Anda bersama guru pendamping.'
                    : 'Atur alokasi waktu bimbingan per hari, guru pendamping, dan ruangan kelas.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {/* Filter by Teacher for Admin/Staff */}
            {(user?.role === 'admin' || user?.role === 'staff') && (
              <div className="w-44 sm:w-52">
                <Select
                  options={[
                    { label: 'Semua Guru Pengajar', value: 'all' },
                    ...teachers.map((t) => ({ label: t.name, value: t.id }))
                  ]}
                  value={adminTeacherFilter}
                  onChange={(val) => setAdminTeacherFilter(val || 'all')}
                  isSearchable
                  isClearable={false}
                />
              </div>
            )}

            {user?.role === 'teacher' && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold border border-emerald-200">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate max-w-[150px]">{currentTeacher?.name || user?.full_name}</span>
              </div>
            )}

            {(canCreatePrivate || canCreateGroup) && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (user?.role === 'teacher' && currentTeacherId) {
                    setJTeacherId(currentTeacherId);
                  }
                  setCategory(canCreatePrivate ? 'private' : 'group');
                  setGroupTeacherId('');
                  setGroupRoster([]);
                  setGroupHonor('');
                  setGroupDay(daysList[0]);
                  setGroupTime('');
                  createGroupMutation.reset();
                  setIsFormOpen(true);
                }}
                className="shadow-xs text-xs font-bold h-9 px-4 rounded-xl"
              >
                <Plus className="w-3.5 h-3.5 mr-1 text-amber-300" /> Tambah Jadwal
              </Button>
            )}
          </div>
        </div>

        {/* Day Filter Pills Integrated Row */}
        <div className="overflow-x-auto scrollbar-none flex items-center gap-1.5 w-full">
          <button
            onClick={() => setActiveDayFilter('Semua')}
            className={`px-3 py-1 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${activeDayFilter === 'Semua'
                ? 'bg-emerald-600 text-amber-300 shadow-2xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
              }`}
          >
            Semua Hari ({roleFilteredSchedules.length + visibleGroupSchedules.length})
          </button>
          {daysList.map((day) => {
            const count = (scheduleByDay[day]?.length ?? 0) + (groupSchedulesByDay[day]?.length ?? 0);
            const isActive = activeDayFilter === day;
            return (
              <button
                key={day}
                onClick={() => setActiveDayFilter(day)}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${isActive
                    ? 'bg-emerald-600 text-amber-300 shadow-2xs'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
                  }`}
              >
                {day} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <Modal
        isOpen={isFormOpen && (canCreatePrivate || canCreateGroup)}
        onClose={() => !isSavingSchedule && setIsFormOpen(false)}
        title="Tambah Jadwal"
        icon={CalendarDays}
        maxWidth="lg"
      >
        <form onSubmit={isGroup ? handleGroupSubmit : handleJadwalSubmit} className="space-y-3.5">
          <RadioGroup<'private' | 'group'>
            legend="Kategori jadwal"
            name="category"
            value={category}
            options={[
              ...(canCreatePrivate ? [{ value: 'private', label: 'Privat' }] as const : []),
              ...(canCreateGroup ? [{ value: 'group', label: 'Kelompok' }] as const : [])
            ]}
            onChange={(next) => {
              if (next === 'private') {
                setGroupTeacherId('');
                setGroupRoster([]);
                setGroupHonor('');
                setGroupDay(daysList[0]);
                setGroupTime('');
                createGroupMutation.reset();
              }
              setCategory(next);
            }}
            disabled={isSavingSchedule}
          />

          {isGroup ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="group-title" required>Nama kelas</Label>
                <Input id="group-title" placeholder='Masukkan nama kelas' name="title" maxLength={100} required />
              </div>
              <div>
                <Label id="group-teacher-label" required>Guru</Label>
                <Select
                  aria-labelledby="group-teacher-label"
                  options={groupTeacherOptions}
                  value={groupTeacherId}
                  onChange={setGroupTeacherId}
                  placeholder="Pilih guru"
                  disabled={isSavingSchedule}
                />
              </div>
              <div>
                <Label id="group-day-label" required>Hari setiap minggu</Label>
                <ScheduleDaySelect labelId="group-day-label" value={groupDay} onChange={setGroupDay} />
              </div>
              <div>
                <Label htmlFor="group-time" required>Jam mulai (WIB)</Label>
                <TimePicker id="group-time" value={groupTime} onChange={setGroupTime} title="Jam mulai pertemuan" />
              </div>
              <div>
                <Label htmlFor="group-honor" required>Honor per pertemuan (Rp)</Label>
                <CurrencyInput id="group-honor" name="honor" value={groupHonor} onValueChange={setGroupHonor} required />
              </div>
              <div className="sm:col-span-2">
                <Label id="group-roster-label" required>Peserta kelas</Label>
                <Select
                  aria-labelledby="group-roster-label"
                  isMulti
                  value={groupRoster}
                  onChange={setGroupRoster}
                  options={studentOptions}
                  placeholder="Pilih minimal dua siswa"
                  disabled={isSavingSchedule}
                />
              </div>
              {createGroupMutation.error && (
                <p role="alert" className="text-sm text-rose-700 sm:col-span-2">{createGroupMutation.error.message}</p>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Pilih Guru Pengajar:</Label>
                  <Select
                    options={teacherOptions}
                    value={jTeacherId}
                    onChange={(val) => setJTeacherId(val)}
                    placeholder="-- Cari Guru Pengajar --"
                    isSearchable
                    isClearable
                  />
                </div>

                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Pilih Siswa Bimbingan:</Label>
                  <Select
                    options={studentOptions}
                    value={jStudentId}
                    onChange={(val) => setJStudentId(val)}
                    placeholder="-- Cari Siswa Bimbingan --"
                    isSearchable
                    isClearable
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label id="schedule-day-label" required className="text-xs font-bold text-slate-700 mb-1">Pilih Hari:</Label>
                  <ScheduleDaySelect labelId="schedule-day-label" value={jDay} onChange={setJDay} />
                </div>

                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Jam Mulai Sesi:</Label>
                  <TimePicker
                    value={jStartTime}
                    onChange={(val) => setJStartTime(val)}
                    title="Jam Mulai Sesi"
                  />
                </div>

                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Jam Selesai Sesi:</Label>
                  <TimePicker
                    value={jEndTime}
                    onChange={(val) => setJEndTime(val)}
                    minTime={jStartTime}
                    title="Jam Selesai Sesi"
                  />
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" size="sm" type="button" disabled={isSavingSchedule} onClick={() => setIsFormOpen(false)}>
              Batal
            </Button>
            <Button size="sm" type="submit" disabled={isSavingSchedule || (isGroup && !canSaveGroup)}>
              {isSavingSchedule ? 'Menyimpan…' : 'Simpan Jadwal'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 2. REUSABLE MODAL: EDIT SESI JADWAL BELAJAR */}
      <Modal
        isOpen={!!editingJadwal}
        onClose={() => setEditingJadwal(null)}
        title="Edit Sesi Jadwal Belajar"
        icon={Edit3}
        maxWidth="lg"
      >
        <form onSubmit={handleEditSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label required className="text-xs font-bold text-slate-700 mb-1">Guru Pengajar:</Label>
              <Select
                options={teacherOptions}
                value={editTeacherId}
                onChange={(val) => setEditTeacherId(val)}
                placeholder="-- Cari Guru Pengajar --"
                isSearchable
                isClearable
              />
            </div>

            <div>
              <Label required className="text-xs font-bold text-slate-700 mb-1">Siswa Bimbingan:</Label>
              <Select
                options={studentOptions}
                value={editStudentId}
                onChange={(val) => setEditStudentId(val)}
                placeholder="-- Cari Siswa Bimbingan --"
                isSearchable
                isClearable
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label id="edit-schedule-day-label" required className="text-xs font-bold text-slate-700 mb-1">Hari:</Label>
              <ScheduleDaySelect labelId="edit-schedule-day-label" value={editDay} onChange={setEditDay} />
            </div>

            <div>
              <Label required className="text-xs font-bold text-slate-700 mb-1">Jam Mulai:</Label>
              <TimePicker
                value={editStartTime}
                onChange={(val) => setEditStartTime(val)}
                title="Jam Mulai"
              />
            </div>

            <div>
              <Label required className="text-xs font-bold text-slate-700 mb-1">Jam Selesai:</Label>
              <TimePicker
                value={editEndTime}
                onChange={(val) => setEditEndTime(val)}
                minTime={editStartTime}
                title="Jam Selesai"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" size="sm" type="button" onClick={() => setEditingJadwal(null)} className="h-9 px-4 text-xs font-bold rounded-xl">
              Batal
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={updateJadwalMutation.isPending} className="h-9 px-5 text-xs font-bold rounded-xl shadow-md">
              {updateJadwalMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 3. REUSABLE MODAL: KONFIRMASI HAPUS JADWAL */}
      <Modal
        isOpen={!!deleteTargetJadwal}
        onClose={() => setDeleteTargetJadwal(null)}
        title="Konfirmasi Hapus Jadwal"
        icon={AlertTriangle}
        maxWidth="sm"
      >
        {deleteTargetJadwal && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Apakah Anda yakin ingin menghapus jadwal sesi <strong>{deleteTargetJadwal.teacher_name}</strong> dengan siswa <strong>{deleteTargetJadwal.student_name}</strong> pada hari {deleteTargetJadwal.day_of_week}?
            </p>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" size="sm" onClick={() => setDeleteTargetJadwal(null)} className="h-9 px-4 text-xs font-bold rounded-xl">
                Batal
              </Button>
              <Button variant="danger" size="sm" onClick={confirmDeleteJadwal} className="h-9 px-4 text-xs font-bold rounded-xl shadow-md">
                Ya, Hapus Jadwal
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(endTargetGroup)}
        onClose={() => !endGroupMutation.isPending && setEndTargetGroup(null)}
        title="Hentikan Jadwal Kelompok"
        icon={AlertTriangle}
      >
        {endTargetGroup && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Jadwal mingguan <strong>{endTargetGroup.title}</strong> akan dihentikan mulai besok.
              Riwayat pertemuan dan honor tetap tersimpan.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" type="button" disabled={endGroupMutation.isPending}
                onClick={() => setEndTargetGroup(null)}>Batal</Button>
              <Button variant="danger" type="button" disabled={endGroupMutation.isPending}
                onClick={() => endGroupMutation.mutate(endTargetGroup.id)}>Hentikan Jadwal</Button>
            </div>
          </div>
        )}
      </Modal>

      {groupSchedulesError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          Jadwal kelompok gagal dimuat. {groupSchedulesError.message}
        </p>
      )}

      {/* COMPACT RESPONSIVE SCHEDULE DAY GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {filteredDays.map((day) => {
          const daySchedules = [
            ...(scheduleByDay[day] ?? []).map((schedule) => ({ kind: 'private' as const, schedule })),
            ...(groupSchedulesByDay[day] ?? []).map((schedule) => ({ kind: 'group' as const, schedule }))
          ].sort((left, right) => left.schedule.start_time.localeCompare(right.schedule.start_time));

          return (
            <Card key={day} className="p-3 bg-white border border-slate-200 shadow-2xs space-y-2.5 rounded-2xl flex flex-col justify-between">
              {/* Day Header Bar */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-emerald-600" />
                  <h3 className="font-extrabold text-slate-900 text-xs">{day}</h3>
                </div>
                <Badge variant={daySchedules.length > 0 ? 'emerald' : 'slate'} size="sm" className="text-[10px] py-0 px-2">
                  {daySchedules.length} Sesi
                </Badge>
              </div>

              {/* Day Schedule Items */}
              {daySchedules.length > 0 ? (
                <div className="space-y-2">
                  {daySchedules.map(({ kind, schedule: sch }) => kind === 'group' ? (
                    <div key={`group-${sch.id}`} className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                            <Clock className="h-3 w-3" />{sch.start_time.slice(0, 5)}
                          </span>
                          <Badge variant="blue" size="sm">Kelompok</Badge>
                        </div>
                        {canCreateGroup && (
                          <Button variant="plain" type="button" className="p-1 text-slate-500 hover:text-rose-700"
                            title="Hentikan jadwal kelompok" aria-label={`Hentikan jadwal ${sch.title}`}
                            onClick={() => setEndTargetGroup(sch)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                      <p className="text-xs font-bold text-slate-900">{sch.title}</p>
                      <p className="text-xs text-slate-600">{sch.teacher_name}</p>
                      <p className="text-xs text-slate-600">{sch.students.map((student) => student.name).join(', ')}</p>
                      {sch.honor_amount !== null && canCreateGroup && (
                        <p className="text-xs font-semibold text-emerald-700">{formatRupiah(sch.honor_amount)} per pertemuan</p>
                      )}
                    </div>
                  ) : (
                    <div
                      key={sch.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 hover:border-emerald-300 hover:bg-emerald-50/20 transition space-y-1.5 group relative"
                    >
                      {/* Time Slot Badge & Actions */}
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold">
                          <Clock className="w-3 h-3 text-emerald-600" />
                          <span>{sch.start_time} - {sch.end_time}</span>
                        </span>

                        {can('manage', 'jadwal') && (
                          <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition">
                            <button
                              onClick={() => handleStartEdit(sch)}
                              className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-100 rounded-md transition cursor-pointer"
                              title="Edit Jadwal Sesi"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => setDeleteTargetJadwal(sch)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-100 rounded-md transition cursor-pointer"
                              title="Hapus Jadwal Sesi"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Teacher Info (Mini Avatar xs) */}
                      <div className="flex items-center gap-2 pt-0.5">
                        <Avatar src={sch.teacher_photo} name={sch.teacher_name} size="xs" className="w-6 h-6 shrink-0" />
                        <div className="truncate">
                          <span className="text-[10px] text-slate-500 font-medium block leading-none">Guru:</span>
                          <span className="text-xs font-bold text-slate-900 truncate block">{sch.teacher_name}</span>
                        </div>
                      </div>

                      {/* Student Info (Mini Avatar xs) */}
                      <div className="flex items-center gap-2 pt-0.5 border-t border-slate-200/50">
                        <Avatar name={sch.student_name} size="xs" className="w-6 h-6 shrink-0 ring-1 ring-amber-400" />
                        <div className="truncate">
                          <span className="text-[10px] text-slate-500 font-medium block leading-none">Siswa:</span>
                          <span className="text-xs font-bold text-slate-900 truncate block">{sch.student_name}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-slate-400">
                  <p className="text-[11px] font-medium italic">Tidak ada jadwal.</p>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
