'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@/components/atoms/Button';
import { DatePicker } from '@/components/atoms/DatePicker';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { RadioGroup } from '@/components/atoms/RadioGroup';
import { Select } from '@/components/atoms/Select';
import { TimePicker } from '@/components/atoms/TimePicker';
import { AddGroupMeetingGuest, canRecordGroupAttendance, GroupCheckInParticipants } from '@/components/organisms/GroupMeetingAttendance';
import { useGuruOptionsQuery } from '@/hooks/queries/useGuruQueries';
import { useJadwalQuery } from '@/hooks/queries/useJadwalQueries';
import { useCheckInMutation, useDeletePresensiMutation, usePrepareGroupMeetingsQuery, useRecordGroupAttendanceMutation } from '@/hooks/queries/usePresensiQueries';
import { useStudentOptionsQuery } from '@/hooks/queries/useSiswaQueries';
import { useAbility } from '@/hooks/useAbility';
import { useAuthStore } from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';
import { CheckInDesktop } from './CheckInDesktop';
import { CheckInMobile } from './CheckInMobile';

export type CheckInLayoutProps = {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  date: ReactNode;
  selection: ReactNode;
  details: ReactNode;
  time: ReactNode;
  actions: ReactNode;
};

function getTodayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

function getCurrentTimeWib() {
  return new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
}

export function CheckInDialog({ mobile, onClose, onSaved }: {
  mobile: boolean;
  onClose: () => void;
  onSaved: (date: Date) => void;
}) {
  const { user } = useAuthStore();
  const { can } = useAbility();
  const { data: teachers = [] } = useGuruOptionsQuery(can('read', 'attendance'));
  const { data: allSchedules = [], isPending: isSchedulePending } = useJadwalQuery();

  // Resolved teacher record for current logged-in user
  const loggedInTeacher = useMemo(() => {
    if (!user) return null;
    return teachers.find((teacher) => teacher.id === user.teacher_id) || null;
  }, [teachers, user]);

  // Form State for 1-Click Check-In
  const [checkInCategory, setCheckInCategory] = useState<'private' | 'group'>('private');
  const {
    data: checkInStudents = [],
    isLoading: isStudentOptionsLoading,
    error: studentOptionsError,
    refetch: refetchStudentOptions,
  } = useStudentOptionsQuery(Boolean(user && user.role !== 'parent'));
  const studentOptionsFeedback = studentOptionsError && (
    <p role="alert" className="mt-1 text-xs text-rose-700">
      Pilihan siswa gagal dimuat.{' '}
      <button type="button" className="underline" onClick={() => void refetchStudentOptions()}>
        Coba lagi
      </button>
    </p>
  );
  const isGroupCheckIn = checkInCategory === 'group';
  const [ciTeacherId, setCiTeacherId] = useState('');
  const [ciStudentId, setCiStudentId] = useState('');
  const [ciGroupId, setCiGroupId] = useState('');
  const [ciGroupStudents, setCiGroupStudents] = useState<string[]>([]);
  const [ciSessionDate, setCiSessionDate] = useState(getTodayWib);
  const [ciCheckInTime, setCiCheckInTime] = useState(getCurrentTimeWib);

  const canBypassSchedule = can('bypass_schedule', 'attendance');

  const effectiveTeacherId = useMemo(() => {
    if (user?.role === 'teacher') {
      return loggedInTeacher?.id || user.teacher_id || '';
    }
    return ciTeacherId || loggedInTeacher?.id || '';
  }, [user, loggedInTeacher, ciTeacherId]);

  const groupTeacherId = user?.role === 'teacher' ? effectiveTeacherId : ciTeacherId;
  const checkInGroupQuery = usePrepareGroupMeetingsQuery(ciSessionDate.slice(0, 7),
    isGroupCheckIn && Boolean(groupTeacherId));
  const checkInGroups = groupTeacherId ? (checkInGroupQuery.data ?? []).filter((meeting) =>
    meeting.teacher_id === groupTeacherId && meeting.meeting_date === ciSessionDate && canRecordGroupAttendance(meeting)
  ) : [];
  const checkInGroup = checkInGroups.find((meeting) => meeting.id === ciGroupId);
  const groupStudentsToRecord = checkInGroup?.students
    .filter((student) => !student.attendance_id && ciGroupStudents.includes(student.id))
    .map((student) => student.id) ?? [];

  const changeCheckInGroup = (id: string) => {
    setCiGroupId(id);
    setCiGroupStudents([]);
  };
  const changeCheckInDate = (date: string) => {
    setCiSessionDate(date);
    changeCheckInGroup('');
  };

  // Indonesian Day of Week & Date in WIB
  const DAYS_OF_WEEK_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
  const sessionDateObj = useMemo(() => {
    if (!ciSessionDate) return new Date();
    const [y, m, d] = ciSessionDate.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [ciSessionDate]);
  const currentDayName = DAYS_OF_WEEK_ID[sessionDateObj.getDay()];

  // Set of student IDs scheduled on selected date with effective teacher
  const studentsWithTodaySchedule = useMemo(() => {
    if (!effectiveTeacherId) return new Set<string>();
    const set = new Set<string>();
    allSchedules.forEach((sch) => {
      if (sch.teacher_id === effectiveTeacherId && sch.day_of_week === currentDayName && sch.status !== 'Nonaktif') {
        set.add(sch.student_id);
      }
    });
    return set;
  }, [allSchedules, effectiveTeacherId, currentDayName]);

  const teacherOptions = useMemo(() => {
    return teachers.map((t) => ({
      value: t.id,
      label: t.name
    }));
  }, [teachers]);

  const studentOptions = useMemo(() => {
    return checkInStudents
      .map((st) => {
        const hasTodaySch = studentsWithTodaySchedule.has(st.id);
        const todaySch = allSchedules.find(
          (s) => s.student_id === st.id && s.teacher_id === effectiveTeacherId && s.day_of_week === currentDayName && s.status !== 'Nonaktif'
        );

        return {
          value: st.id,
          label: hasTodaySch
            ? `${st.name} ⭐ (${currentDayName}: ${todaySch?.start_time || '14:00'} - ${todaySch?.end_time || '15:00'})`
            : st.name,
          subLabel: hasTodaySch
            ? `Kelas: ${st.grade} • Terjadwal ${currentDayName} (${todaySch?.room || 'Ruang Kelas'})`
            : `Kelas: ${st.grade} • Tidak ada jadwal ${currentDayName}`,
          hasTodaySch
        };
      })
      .sort((a, b) => {
        if (a.hasTodaySch && !b.hasTodaySch) return -1;
        if (!a.hasTodaySch && b.hasTodaySch) return 1;
        return a.label.localeCompare(b.label);
      });
  }, [checkInStudents, studentsWithTodaySchedule, allSchedules, effectiveTeacherId, currentDayName]);

  // Selected Student Schedule Validation
  const selectedStudentScheduleToday = useMemo(() => {
    if (!ciStudentId || !effectiveTeacherId) return null;
    return allSchedules.find(
      (s) => s.student_id === ciStudentId && s.teacher_id === effectiveTeacherId && s.day_of_week === currentDayName && s.status !== 'Nonaktif'
    ) || null;
  }, [ciStudentId, effectiveTeacherId, allSchedules, currentDayName]);

  const selectedStudentOtherSchedules = useMemo(() => {
    if (!ciStudentId) return [];
    return allSchedules.filter((s) => s.student_id === ciStudentId && s.status !== 'Nonaktif');
  }, [ciStudentId, allSchedules]);

  const checkInMutation = useCheckInMutation();
  const groupCheckInMutation = useRecordGroupAttendanceMutation();
  const deletePresensiMutation = useDeletePresensiMutation();
  const canDeletePresensi = can('delete', 'attendance');
  const isCheckInSaving = checkInMutation.isPending || groupCheckInMutation.isPending ||
    (isGroupCheckIn && deletePresensiMutation.isPending);
  const canConfirmCheckIn = isGroupCheckIn
    ? Boolean(checkInGroup && groupStudentsToRecord.length)
    : Boolean(!isSchedulePending && effectiveTeacherId && ciStudentId && (selectedStudentScheduleToday || canBypassSchedule));
  const privateOutsideSchedule = !isGroupCheckIn && !selectedStudentScheduleToday;


  const closeCheckIn = () => {
    if (!isCheckInSaving) onClose();
  };

  const handleCheckIn = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isCheckInSaving || (!isGroupCheckIn && isSchedulePending)) return;
    const checkInTime = ciCheckInTime || getCurrentTimeWib();
    if (isGroupCheckIn) {
      if (!checkInGroup || !groupStudentsToRecord.length) return;
      groupCheckInMutation.mutate({ id: checkInGroup.id, presentStudents: groupStudentsToRecord, check_in: checkInTime },
        { onSuccess: () => onSaved(sessionDateObj) });
      return;
    }
    const tId = effectiveTeacherId;
    const sId = ciStudentId;

    if (!tId || !sId) {
      toast.warning('Pilih guru dan siswa terlebih dahulu!');
      return;
    }

    if (!selectedStudentScheduleToday && !canBypassSchedule) {
      toast.error('Check-In ditolak! Sesi ini tidak sesuai dengan jadwal belajar siswa.');
      return;
    }

    const sessionDateWib = ciSessionDate || getTodayWib();
    checkInMutation.mutate({
      teacher_id: tId,
      student_id: sId,
      schedule_id: selectedStudentScheduleToday?.id || null,
      date: sessionDateWib,
      check_in: checkInTime,
      bypass_schedule: Boolean(canBypassSchedule && !selectedStudentScheduleToday)
    }, { onSuccess: () => onSaved(sessionDateObj) });
  };

  const category = (
    <>
      <RadioGroup
        legend="Kategori sesi"
        name="check-in-category"
        value={checkInCategory}
        options={[{ value: 'private', label: 'Privat' }, { value: 'group', label: 'Kelompok' }]}
        onChange={(category) => {
          setCheckInCategory(category);
          changeCheckInGroup('');
        }}
        disabled={isCheckInSaving}
      />
    </>
  );

  const date = (
    <>
      <div className="bg-slate-50/90 border border-slate-200/80 p-3.5 rounded-2xl space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <Label required className="text-xs font-extrabold text-slate-800">
              Hari & Tanggal Sesi (WIB):
            </Label>
          </div>

          {canBypassSchedule && (
            <Button variant="plain"
              type="button"
              disabled={isCheckInSaving}
              onClick={() => changeCheckInDate(getTodayWib())}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-[11px] shadow-2xs transition cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-amber-300" /> Hari Ini
            </Button>
          )}
        </div>

        {canBypassSchedule && !isCheckInSaving ? (
          <DatePicker
            mode="date"
            value={ciSessionDate}
            onChange={(d) => changeCheckInDate(format(d, 'yyyy-MM-dd'))}
            placeholder="Pilih Tanggal Sesi"
            align="left"
            className="w-full"
          />
        ) : (
          <div className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-emerald-900 font-mono shadow-2xs">
            {currentDayName}, {format(sessionDateObj, 'dd MMMM yyyy')} (WIB)
          </div>
        )}
      </div>
    </>
  );

  const selection = (
    <>
      {user?.role !== 'teacher' && (
        <div>
          <Label required className="text-xs font-bold text-slate-700 mb-1">Pilih Guru Pengajar:</Label>
          <Select
            options={teacherOptions}
            value={ciTeacherId}
            onChange={(val) => {
              setCiTeacherId(val);
              changeCheckInGroup('');
            }}
            disabled={isCheckInSaving}
            placeholder="-- Cari Guru Pengajar --"
            isSearchable
            isClearable
          />
        </div>
      )}

      {isGroupCheckIn ? (
        <div>
          <Label id="check-in-group-label" required>Pilih Kelompok</Label>
          <Select
            aria-labelledby="check-in-group-label"
            options={checkInGroups.map((meeting) => ({
              value: meeting.id,
              label: meeting.title,
              subLabel: `${meeting.start_time.slice(0, 5)} WIB`
            }))}
            value={checkInGroup?.id ?? ''}
            onChange={changeCheckInGroup}
            placeholder={groupTeacherId ? 'Pilih kelompok' : 'Pilih guru terlebih dahulu'}
            disabled={isCheckInSaving || !checkInGroups.length}
          />
          {groupTeacherId && checkInGroupQuery.isLoading && (
            <p role="status" className="mt-1 text-xs text-slate-500">Memuat kelompok…</p>
          )}
          {groupTeacherId && checkInGroupQuery.error && (
            <p role="alert" className="mt-1 text-xs text-rose-700">
              {checkInGroupQuery.error.message}{' '}
              <button type="button" className="underline" onClick={() => void checkInGroupQuery.refetch()}>Coba lagi</button>
            </p>
          )}
          {groupTeacherId && checkInGroupQuery.isSuccess && !checkInGroups.length && (
            <p className="mt-1 text-xs text-slate-500">Belum ada kelompok yang bisa dicatat untuk guru dan tanggal ini.</p>
          )}
        </div>
      ) : (
        <div>
          <Label required className="text-xs font-bold text-slate-700 mb-1">Pilih Siswa Bimbingan:</Label>
          <Select
            options={studentOptions}
            value={ciStudentId}
            onChange={setCiStudentId}
            disabled={isCheckInSaving || isStudentOptionsLoading || Boolean(studentOptionsError)}
            placeholder={isStudentOptionsLoading ? 'Memuat siswa…' : 'Cari siswa bimbingan'}
            isSearchable
            isClearable
          />
          {studentOptionsFeedback}
        </div>
      )}
    </>
  );

  const details = (
    <>
      {isGroupCheckIn && checkInGroup && (
        <>
          <GroupCheckInParticipants
            meeting={checkInGroup}
            selected={ciGroupStudents}
            pending={isCheckInSaving}
            onToggle={(id, checked) => setCiGroupStudents((ids) => checked ? [...ids, id] : ids.filter((value) => value !== id))}
            onRemove={canDeletePresensi && !checkInGroup.paid ? (id) => deletePresensiMutation.mutate(id) : undefined}
          />
          {can('update', 'groups') && !checkInGroup.paid && (
            <>
              <AddGroupMeetingGuest
                key={checkInGroup.id}
                meeting={checkInGroup}
                disabled={isCheckInSaving || isStudentOptionsLoading || Boolean(studentOptionsError)}
                students={checkInStudents.map((student) => ({ value: student.id, label: student.name, subLabel: student.grade }))}
              />
              {studentOptionsFeedback}
            </>
          )}
        </>
      )}


      {!isGroupCheckIn && ciStudentId && isSchedulePending && (
        <p role="status" className="text-xs text-slate-500">Memeriksa jadwal siswa…</p>
      )}
      {!isGroupCheckIn && ciStudentId && !isSchedulePending && (
        <div>
          {selectedStudentScheduleToday ? (
            <div className="bg-emerald-50/90 border border-emerald-300 p-3 rounded-2xl text-xs text-emerald-900 space-y-1 shadow-2xs">
              <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Jadwal Sesuai & Terverifikasi:</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Siswa terdaftar pada hari <strong>{currentDayName}</strong> pukul{' '}
                <strong className="font-mono text-emerald-950">
                  {selectedStudentScheduleToday.start_time} - {selectedStudentScheduleToday.end_time} WIB
                </strong>{' '}
                di <strong>{selectedStudentScheduleToday.room || 'Ruang Kelas'}</strong>.
              </p>
            </div>
          ) : canBypassSchedule ? (
            <div className="bg-amber-50 border border-amber-300 p-3 rounded-2xl text-xs text-amber-900 space-y-1.5 shadow-2xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-800">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Di Luar Jadwal Rutin Siswa (Mode Khusus / Bypass)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-900">
                Siswa tidak terdaftar di jadwal rutin hari <strong>{currentDayName}</strong> bersama guru ini.{' '}
                {selectedStudentOtherSchedules.length > 0 ? (
                  <>
                    Jadwal terdaftar siswa: <strong>{selectedStudentOtherSchedules.map((s) => `${s.day_of_week} (${s.start_time}-${s.end_time})`).join(', ')}</strong>.
                  </>
                ) : (
                  'Siswa belum memiliki jadwal rutin.'
                )}
              </p>
              <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1">
                ✓ Izin RBAC aktif: Anda dapat mengonfirmasi sesi ini sebagai Sesi Tambahan / Pengganti.
              </p>
            </div>
          ) : (
            <div className="bg-rose-50 border border-rose-300 p-3 rounded-2xl text-xs text-rose-900 space-y-1.5 shadow-2xs">
              <div className="flex items-center gap-1.5 font-bold text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Tidak Sesuai Jadwal Siswa!</span>
              </div>
              <p className="text-[11px] leading-relaxed text-rose-800">
                {selectedStudentOtherSchedules.length === 0 ? (
                  'Siswa ini belum memiliki jadwal bimbingan belajar aktif di sistem. Silakan daftarkan jadwal di menu Jadwal Ngajar terlebih dahulu.'
                ) : selectedStudentOtherSchedules.some((s) => s.day_of_week === currentDayName) ? (
                  <>
                    Pada hari <strong>{currentDayName}</strong>, siswa ini dijadwalkan belajar bersama{' '}
                    <strong>
                      {selectedStudentOtherSchedules.find((s) => s.day_of_week === currentDayName)?.teacher_name || 'guru lain'}
                    </strong>{' '}
                    (pukul {selectedStudentOtherSchedules.find((s) => s.day_of_week === currentDayName)?.start_time} -{' '}
                    {selectedStudentOtherSchedules.find((s) => s.day_of_week === currentDayName)?.end_time} WIB).
                  </>
                ) : (
                  <>
                    Siswa tidak memiliki jadwal bimbingan pada hari <strong>{currentDayName}</strong>. Jadwal belajar siswa terdaftar:{' '}
                    <strong>
                      {selectedStudentOtherSchedules
                        .map((s) => `${s.day_of_week} (${s.start_time}-${s.end_time})`)
                        .join(', ')}
                    </strong>
                    .
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );

  const time = (
    <>
      <div className="bg-slate-50/90 border border-slate-200/80 p-3.5 rounded-2xl space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </div>
            <Label required className="text-xs font-extrabold text-slate-800">
              Jam Check-In (WIB):
            </Label>
          </div>

          <Button variant="plain"
            type="button"
            disabled={isCheckInSaving}
            onClick={() => setCiCheckInTime(getCurrentTimeWib())}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-[11px] shadow-2xs transition cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-amber-300" /> Atur Jam Sekarang
          </Button>
        </div>

        <TimePicker value={ciCheckInTime} onChange={setCiCheckInTime} disabled={isCheckInSaving} />
        <p className="text-[10px] text-slate-500 font-medium leading-normal">Jam awal mengikuti waktu sekarang.</p>
      </div>
    </>
  );

  const actions = (
    <>
      <Button variant="outline" size="sm" type="button" disabled={isCheckInSaving} onClick={closeCheckIn} className="h-9 px-4 text-xs font-bold rounded-xl">
        Batal
      </Button>
      <Button
        variant={privateOutsideSchedule && !canBypassSchedule ? 'outline' : 'primary'}
        size="sm"
        type="submit"
        disabled={isCheckInSaving || !canConfirmCheckIn}
        className={`h-9 px-5 text-xs font-bold rounded-xl shadow-md ${privateOutsideSchedule && !canBypassSchedule
          ? 'opacity-60 cursor-not-allowed bg-rose-50 text-rose-700 border-rose-200'
          : privateOutsideSchedule && canBypassSchedule
            ? 'bg-amber-600 hover:bg-amber-700 text-white'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          }`}
      >
        {isCheckInSaving
          ? 'Menyimpan...'
          : isGroupCheckIn
            ? 'Konfirmasi Check-In'
            : !ciStudentId
              ? 'Pilih Siswa Terlebih Dahulu'
              : privateOutsideSchedule
                ? canBypassSchedule ? 'Konfirmasi Check-In (Sesi Khusus)' : 'Jadwal Siswa Tidak Sesuai'
                : 'Konfirmasi Check-In'}
      </Button>
    </>
  );

  const Layout = mobile ? CheckInMobile : CheckInDesktop;
  return (
    <Modal isOpen onClose={closeCheckIn} title="Check-In Sesi Mengajar" icon={CheckCircle2} maxWidth={mobile ? 'lg' : '2xl'}>
      {category}
      <Layout onSubmit={handleCheckIn} date={date} selection={selection} details={details} time={time} actions={actions} />
    </Modal>
  );
}
