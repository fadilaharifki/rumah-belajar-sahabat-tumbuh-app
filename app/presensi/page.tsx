'use client';

import React, { Suspense, useState, useEffect, useSyncExternalStore } from 'react';
import { CheckCircle2, Clock, ShieldCheck, FileText, AlertTriangle, X, Check, AlertCircle, Edit3, Calendar, Hash, Sparkles, Filter, Camera, BookOpen } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  usePaginatedPresensiQuery,
  useInfinitePresensiQuery,
  useSubmitSessionLogMutation,
  useManualVerifyMutation,
  useApprovalPresensiMutation,
  useDeletePresensiMutation,
  type GroupMeeting,
  type PresensiItem
} from '@/hooks/queries/usePresensiQueries';
import { toast } from '@/stores/useToastStore';
import { useAbility } from '@/hooks/useAbility';
import { GroupMeetingDetails } from '@/components/organisms/GroupMeetingAttendance';
import { Textarea } from '@/components/atoms/Textarea';
import { Button } from '@/components/atoms/Button';
import { Label } from '@/components/atoms/Label';
import { Input } from '@/components/atoms/Input';
import { DatePicker } from '@/components/atoms/DatePicker';
import { Modal } from '@/components/atoms/Modal';
import { Skeleton, SkeletonTable } from '@/components/atoms/Skeleton';
import { RichTextEditor } from '@/components/molecules/RichTextEditor';
import { format } from 'date-fns';
import { AttendanceDesktop } from './attendance-list/AttendanceDesktop';
import { AttendanceMobile } from './attendance-list/AttendanceMobile';
import { mergeAttendanceRows, type AttendanceListProps } from './attendance-list/attendance-list-utils';
import { CheckInDialog } from './check-in/CheckInDialog';
import type { AttendanceFilter } from '@/lib/attendance-filters';

function formatRichContent(text?: string): string {
  if (!text) return '-';
  const hasHtml = /<[a-z][\s\S]*>/i.test(text);
  if (hasHtml) return text;
  return text.replace(/\n/g, '<br />');
}

const mobileBreakpoint = '(width < 48rem)';

function subscribeToMobile(onChange: () => void) {
  const media = window.matchMedia(mobileBreakpoint);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function isMobileViewport() {
  return window.matchMedia(mobileBreakpoint).matches;
}

function PresensiContent({ initialTab }: { initialTab: AttendanceFilter }) {
  const { user } = useAuthStore();
  const { can } = useAbility();
  const canBypassSchedule = can('bypass_schedule', 'attendance');

  const [activeTab, setTab] = useState<AttendanceFilter>(initialTab);
  const [page, setPage] = useState(1);
  const [desktopPageSize, setDesktopPageSize] = useState(50);
  const isMobile = useSyncExternalStore<boolean | null>(subscribeToMobile, isMobileViewport, () => null);
  const setActiveTab = (tab: AttendanceFilter) => {
    setTab(tab);
    setPage(1);
  };

  // Date Filter State (Month & Year)
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [selectedGroupMeetingId, setSelectedGroupMeetingId] = useState<string | null>(null);
  const selectedMonth = format(selectedDate, 'yyyy-MM');
  const monthLabel = format(selectedDate, 'MMMM yyyy');
  const handleMonthChange = (date: Date) => {
    setSelectedGroupMeetingId(null);
    setSelectedDate(date);
    setPage(1);
  };

  const filters = { month: selectedMonth, status: activeTab };
  const desktop = usePaginatedPresensiQuery(filters, page, desktopPageSize, isMobile === false);
  const mobile = useInfinitePresensiQuery(filters, 6, isMobile === true);
  const { fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } = mobile;
  const currentQuery = isMobile ? mobile : desktop;
  const isLoading = isMobile === null || currentQuery.isLoading;
  const pagination = desktop.data?.meta?.pagination;

  useEffect(() => {
    if (isMobile === false && pagination && page > Math.max(1, pagination.totalPages)) {
      setPage(Math.max(1, pagination.totalPages));
    }
  }, [isMobile, page, pagination]);

  const [isCheckInOpen, setIsCheckInOpen] = useState(false);
  const submitSessionLogMutation = useSubmitSessionLogMutation();
  const manualVerifyMutation = useManualVerifyMutation();
  const approvalMutation = useApprovalPresensiMutation();
  const deletePresensiMutation = useDeletePresensiMutation();
  const deleteGroupMutation = useDeletePresensiMutation('group');
  const canDeletePresensi = can('delete', 'attendance');
  // Modal State for Session Log Submission
  const [logTargetPresensi, setLogTargetPresensi] = useState<PresensiItem | null>(null);
  const [logSessionNumber, setLogSessionNumber] = useState<number>(1);
  const [logActivities, setLogActivities] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [viewDetailLogItem, setViewDetailLogItem] = useState<PresensiItem | null>(null);

  // Modal State for Admin Manual Verification & Approval Rejection
  const [manualVerifyTarget, setManualVerifyTarget] = useState<PresensiItem | null>(null);
  const [rejectModalTarget, setRejectModalTarget] = useState<PresensiItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PresensiItem | null>(null);
  const [deleteGroupTarget, setDeleteGroupTarget] = useState<GroupMeeting | null>(null);
  const deleteGroupBlocked = deleteGroupTarget?.paid
    ? 'Rekap honor periode ini sudah lunas.'
    : null;

  const mobilePages = mobile.data?.pages ?? [];
  const meta = isMobile ? mobilePages[0]?.meta : desktop.data?.meta;
  const counts = meta?.counts;
  const mobileMeetings = mobilePages.flatMap((entry) => entry.meta?.groupMeetings ?? []);
  const desktopMeetings = desktop.data?.meta?.groupMeetings ?? [];
  const selectedGroupMeeting = (isMobile ? mobileMeetings : desktopMeetings)
    .find((meeting) => meeting.id === selectedGroupMeetingId);
  const groupRevisionCounts = isMobile
    ? Object.assign({}, ...mobilePages.map((entry) => entry.meta?.groupRevisionCounts))
    : desktop.data?.meta?.groupRevisionCounts;
  const desktopRows = mergeAttendanceRows(desktop.data?.items ?? [], desktopMeetings);
  const mobileRows = mergeAttendanceRows(mobilePages.flatMap((entry) => entry.items), mobileMeetings);

  const handleOpenLogModal = (item: PresensiItem) => {
    setLogTargetPresensi(item);
    setLogActivities(item.session_log?.activities || '');
    setLogNotes(item.session_log?.results_recommendations || '');

    setLogSessionNumber(item.session_log?.session_number || item.next_session_number || 1);
  };

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logTargetPresensi) return;

    await submitSessionLogMutation.mutateAsync({
      attendance_id: logTargetPresensi.id,
      teacher_id: logTargetPresensi.teacher_id,
      student_id: logTargetPresensi.student_id,
      session_number: Number(logSessionNumber) || 1,
      activities: logActivities,
      results_recommendations: logNotes,
      session_date: logTargetPresensi.date
    });

    setLogTargetPresensi(null);
  };

  const handleApprove = async (item: PresensiItem) => {
    await approvalMutation.mutateAsync({
      id: item.id,
      status: 'Valid'
    });
  };

  const handleConfirmReject = async () => {
    if (!rejectModalTarget) return;
    await approvalMutation.mutateAsync({
      id: rejectModalTarget.id,
      status: 'Invalid',
      approval_notes: rejectionReason
    });
    setRejectModalTarget(null);
    setRejectionReason('');
  };

  const confirmManualVerify = async () => {
    if (!manualVerifyTarget) return;
    const id = manualVerifyTarget.id;
    setManualVerifyTarget(null);
    await manualVerifyMutation.mutateAsync({ id, status: 'ManualVerified' });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await deletePresensiMutation.mutateAsync(id);
  };

  const listProps: Omit<AttendanceListProps, 'rows'> = {
    activeTab,
    monthLabel,
    groupRevisionCounts,
    approvalPending: approvalMutation.isPending,
    onOpenGroup: setSelectedGroupMeetingId,
    onDeleteGroup: canDeletePresensi ? setDeleteGroupTarget : undefined,
    onViewLog: setViewDetailLogItem,
    onEditLog: handleOpenLogModal,
    onApprove: handleApprove,
    onReject: (item) => {
      setRejectModalTarget(item);
      setRejectionReason(item.approval_notes || '');
    },
    onManualVerify: setManualVerifyTarget,
    onDelete: setDeleteTarget,
  };

  return (
    <div className="space-y-3.5 max-w-6xl mx-auto px-1 sm:px-0">
      {/* Integrated Ultra-Efficient Presensi Toolbar */}
      <div className="bg-white p-3 sm:p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-2.5">
        {/* Row 1: Title & Primary Check-In Action Button */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="p-1.5 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
              <Camera className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-slate-900 leading-tight truncate">
                {user?.role === 'teacher' ? 'Presensi Sesi Saya' : user?.role === 'parent' ? 'Riwayat Presensi Anak Saya' : 'Presensi Sesi Mengajar'}
              </h1>
              <p className="text-xs text-slate-500 font-medium hidden sm:block truncate">
                {user?.role === 'teacher'
                  ? `Riwayat presensi & laporan belajar (${user?.full_name || ''}).`
                  : user?.role === 'parent'
                    ? `Bukti kehadiran guru & jurnal belajar putra/putri.`
                    : 'Check-In 1-Klik terpasang dengan Laporan Belajar Siswa.'}
              </p>
            </div>
          </div>

          {user?.role !== 'parent' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsCheckInOpen(true)}
              className="shadow-xs text-xs font-bold h-8.5 sm:h-9 px-3 sm:px-4 rounded-xl shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-amber-300" /> Check-In
            </Button>
          )}
        </div>

        {/* Row 2: Filter Tabs (Kiri) + Month Filter (Kanan) - Icon Only di Mobile, Full Text di Desktop */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {/* Tabs Filter (Kiri) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none min-w-0">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-2.5 py-1 sm:px-3 rounded-xl font-bold text-[11px] sm:text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${activeTab === 'all'
                ? 'bg-emerald-600 text-amber-300 shadow-2xs font-extrabold'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
                }`}
            >
              Semua{counts && activeTab === 'all' ? ` (${counts.all})` : ''}
            </button>

            <button
              onClick={() => setActiveTab('pending_approval')}
              className={`flex items-center gap-1 px-2.5 py-1 sm:px-3 rounded-xl font-bold text-[11px] sm:text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${activeTab === 'pending_approval'
                ? 'bg-amber-500 text-slate-950 shadow-2xs font-extrabold'
                : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200/60'
                }`}
            >
              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-700 shrink-0" />
              <span>Menunggu Approval ({counts?.pending_approval ?? 0})</span>
            </button>

            <button
              onClick={() => setActiveTab('revision')}
              className={`flex items-center gap-1 px-2.5 py-1 sm:px-3 rounded-xl font-bold text-[11px] sm:text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${activeTab === 'revision'
                ? 'bg-orange-600 text-white shadow-2xs font-extrabold'
                : 'bg-orange-50 text-orange-800 hover:bg-orange-100 border border-orange-200/60'
                }`}
            >
              <AlertCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-orange-600 shrink-0" />
              <span>Perlu Revisi ({counts?.revision ?? 0})</span>
            </button>

            <button
              onClick={() => setActiveTab('valid')}
              className={`flex items-center gap-1 px-2.5 py-1 sm:px-3 rounded-xl font-bold text-[11px] sm:text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${activeTab === 'valid'
                ? 'bg-emerald-600 text-white shadow-2xs font-extrabold'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/60'
                }`}
            >
              <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
              <span>Valid ({counts?.valid ?? 0})</span>
            </button>

            <button
              onClick={() => setActiveTab('invalid')}
              className={`flex items-center gap-1 px-2.5 py-1 sm:px-3 rounded-xl font-bold text-[11px] sm:text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${activeTab === 'invalid'
                ? 'bg-rose-600 text-white shadow-2xs font-extrabold'
                : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200/60'
                }`}
            >
              <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-600 shrink-0" />
              <span>Tidak Valid ({counts?.invalid ?? 0})</span>
            </button>

            <button
              onClick={() => setActiveTab('need_report')}
              className={`flex items-center gap-1 px-2.5 py-1 sm:px-3 rounded-xl font-bold text-[11px] sm:text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${activeTab === 'need_report'
                ? 'bg-slate-700 text-white shadow-2xs font-extrabold'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                }`}
            >
              <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-500 shrink-0" />
              <span>Belum Laporan ({counts?.need_report ?? 0})</span>
            </button>

            <div className="hidden lg:flex text-[11px] font-bold text-slate-500 items-center gap-1 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/60 whitespace-nowrap shrink-0">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              <span>Periode: <strong className="text-slate-900 font-mono">{monthLabel}</strong></span>
            </div>
          </div>

          {/* Month Picker DatePicker (Kanan) - Icon Only di Mobile, Full Text di Desktop */}
          <div className="shrink-0 ml-auto">
            <DatePicker
              mode="month"
              value={selectedDate}
              onChange={handleMonthChange}
              placeholder="Pilih Bulan"
              align="right"
              iconOnly
              className="sm:hidden"
            />
            <DatePicker
              mode="month"
              value={selectedDate}
              onChange={handleMonthChange}
              placeholder="Pilih Bulan"
              align="right"
              className="hidden sm:block w-40"
            />
          </div>
        </div>
      </div>

      {selectedGroupMeeting && !logTargetPresensi && (
        <GroupMeetingDetails key={selectedGroupMeeting.id} meeting={selectedGroupMeeting}
          onClose={() => setSelectedGroupMeetingId(null)} onOpenEvaluation={handleOpenLogModal}
          onRemove={canDeletePresensi ? (id) => deletePresensiMutation.mutate(id) : undefined}
          removing={deletePresensiMutation.isPending} />
      )}

      {isCheckInOpen && isMobile !== null && user?.role !== 'parent' && (
        <CheckInDialog
          mobile={isMobile}
          onClose={() => setIsCheckInOpen(false)}
          onSaved={(date) => {
            handleMonthChange(date);
            setActiveTab('all');
            setIsCheckInOpen(false);
          }}
        />
      )}

      {/* 2. REUSABLE MODAL / BOTTOM SHEET: ISI LAPORAN BELAJAR */}
      < Modal
        isOpen={!!logTargetPresensi
        }
        onClose={() => setLogTargetPresensi(null)}
        title={logTargetPresensi?.status === 'NeedRevision' || (logTargetPresensi?.status === 'Invalid' && logTargetPresensi?.approval_notes) ? "✏️ Revisi Laporan Belajar Siswa" : "Isi Laporan Belajar Siswa"}
        icon={FileText}
        maxWidth="md"
      >
        {logTargetPresensi && (() => {
          const todayJakarta = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
          const isPastCutoff = logTargetPresensi.date < todayJakarta;
          const isRevision = logTargetPresensi.status === 'NeedRevision' || (logTargetPresensi.status === 'Invalid' && Boolean(logTargetPresensi.approval_notes));
          const isLocked = isPastCutoff && !canBypassSchedule && !isRevision;

          return (
            <div className="space-y-3.5">
              <div className="bg-emerald-50 p-3 rounded-xl text-xs space-y-0.5 border border-emerald-200">
                <p className="text-emerald-900">
                  <strong>Guru:</strong> {logTargetPresensi.teacher_name}
                </p>
                <p className="text-emerald-900">
                  <strong>Siswa:</strong> {logTargetPresensi.student_name} ({logTargetPresensi.student_grade})
                </p>
                <p className="text-emerald-700 font-mono text-[11px]">Tanggal Sesi: {logTargetPresensi.date}</p>
              </div>

              {isRevision && logTargetPresensi.approval_notes && (
                <div className="bg-orange-50 border-2 border-orange-300 p-3.5 rounded-xl text-xs text-orange-950 space-y-1.5 shadow-2xs animate-in fade-in">
                  <div className="flex items-center gap-1.5 font-bold text-orange-900">
                    <AlertCircle className="w-4 h-4 text-orange-600 shrink-0" />
                    <span>Catatan / Arahan Revisi dari Atasan:</span>
                  </div>
                  <div className="bg-white/95 p-2.5 rounded-lg border border-orange-200 text-xs font-semibold text-orange-950 leading-relaxed break-words">
                    {logTargetPresensi.approval_notes}
                  </div>
                  <p className="text-[11px] text-orange-800 italic">
                    Silakan perbaiki atau lengkapi isi jurnal pembelajaran di bawah ini sesuai arahan atasan, kemudian klik simpan untuk diajukan kembali ke atasan.
                  </p>
                </div>
              )}

              {isLocked && (
                <div className="bg-rose-50 border border-rose-300 p-3 rounded-xl text-xs text-rose-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Batas Waktu Pengisian Laporan Telah Berakhir</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-rose-800">
                    Batas pengisian untuk sesi tanggal {logTargetPresensi.date} adalah pukul 23:59 WIB pada hari sesi.
                  </p>
                </div>
              )}

              <div className="bg-amber-50/80 border border-amber-200/90 p-2.5 rounded-xl text-[11px] text-amber-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Status setelah disimpan: <strong>Menunggu Approval Atasan</strong>.</span>
              </div>

              <form onSubmit={handleLogSubmit} className="space-y-3">
                {logTargetPresensi?.group_meeting_id && (
                  <p className="text-xs text-slate-600">Jurnal siswa kelas kelompok. Honor disetujui pada pertemuan kelompok.</p>
                )}
                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Pertemuan Ke-:</Label>
                  <div className="relative">
                    <Input
                      required
                      type="number"
                      min={1}
                      disabled={isLocked}
                      value={logSessionNumber}
                      onChange={(e) => setLogSessionNumber(Number(e.target.value))}
                      placeholder="1"
                      className="font-bold text-emerald-800 text-xs pl-8 h-9"
                    />
                    <Hash className="w-3.5 h-3.5 text-emerald-600 absolute left-2.5 top-2.5" />
                  </div>
                </div>

                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Materi / Aktivitas Belajar:</Label>
                  <RichTextEditor
                    value={logActivities}
                    onChange={setLogActivities}
                    placeholder="Contoh: Belajar Perkalian & Pembagian 1-10..."
                    minHeight="90px"
                  />
                </div>

                <div>
                  <Label required className="text-xs font-bold text-slate-700 mb-1">Evaluasi / Hasil Belajar:</Label>
                  <RichTextEditor
                    value={logNotes}
                    onChange={setLogNotes}
                    placeholder="Contoh: Ananda lancar perkalian 5, bimbingan lanjutan di rumah..."
                    minHeight="90px"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <Button variant="outline" size="sm" type="button" onClick={() => setLogTargetPresensi(null)} className="h-9 px-4 text-xs font-bold rounded-xl">
                    Batal
                  </Button>
                  <Button variant="primary" size="sm" type="submit" disabled={isLocked || submitSessionLogMutation.isPending} className="h-9 px-5 text-xs font-bold rounded-xl shadow-md">
                    {submitSessionLogMutation.isPending ? 'Menyimpan...' : 'Simpan Laporan'}
                  </Button>
                </div>
              </form>
            </div>
          );
        })()}
      </Modal >

      {/* 3. REUSABLE MODAL / BOTTOM SHEET: VALIDASI MANUAL ADMIN */}
      < Modal
        isOpen={!!manualVerifyTarget}
        onClose={() => setManualVerifyTarget(null)}
        title="Validasi Manual Admin"
        icon={ShieldCheck}
        maxWidth="sm"
      >
        {manualVerifyTarget && (
          <div className="space-y-3.5">
            <p className="text-xs text-slate-600 leading-relaxed">
              Validasi manual sesi mengajar <strong>{manualVerifyTarget.teacher_name}</strong> dengan siswa <strong>{manualVerifyTarget.student_name}</strong> ({manualVerifyTarget.date})?{' '}
              {manualVerifyTarget.group_meeting_id
                ? 'Honor kelas tetap disetujui pada pertemuan kelompok.'
                : 'Sesi privat yang punya tarif akan masuk ke rekap honor.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" size="sm" onClick={() => setManualVerifyTarget(null)} className="h-9 px-4 text-xs font-bold rounded-xl">
                Batal
              </Button>
              <Button variant="primary" size="sm" onClick={confirmManualVerify} className="h-9 px-4 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md">
                Ya, Validasi
              </Button>
            </div>
          </div>
        )}
      </Modal >

      {/* 4. REUSABLE MODAL / BOTTOM SHEET: KONFIRMASI HAPUS */}
      < Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Hapus"
        icon={AlertTriangle}
        maxWidth="sm"
      >
        <div className="space-y-3.5">
          <p className="text-xs text-slate-600">Apakah Anda yakin ingin menghapus rekod presensi ini?</p>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)} className="h-9 px-4 text-xs font-bold rounded-xl">
              Batal
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDelete} className="h-9 px-4 text-xs font-bold rounded-xl shadow-md">
              Ya, Hapus
            </Button>
          </div>
        </div>
      </Modal >

      {deleteGroupTarget && (
        <Modal isOpen title="Hapus Presensi Kelompok" icon={AlertTriangle} maxWidth="sm"
          onClose={() => { if (!deleteGroupMutation.isPending) setDeleteGroupTarget(null); }}>
          <div className="space-y-3">
            <p className="text-sm font-semibold text-slate-900">{deleteGroupTarget.title} · {deleteGroupTarget.meeting_date}</p>
            <p className="text-xs text-slate-600">
              {deleteGroupBlocked || 'Presensi dan evaluasi seluruh peserta pada pertemuan ini akan dihapus. Kamu bisa melakukan check-in ulang.'}
            </p>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <Button type="button" size="sm" variant="outline" disabled={deleteGroupMutation.isPending}
                onClick={() => setDeleteGroupTarget(null)}>{deleteGroupBlocked ? 'Tutup' : 'Batal'}</Button>
              {!deleteGroupBlocked && (
                <Button type="button" size="sm" variant="danger" disabled={deleteGroupMutation.isPending}
                  onClick={() => deleteGroupMutation.mutate(deleteGroupTarget.id, { onSuccess: () => setDeleteGroupTarget(null) })}>
                  {deleteGroupMutation.isPending ? 'Menghapus…' : 'Ya, Hapus'}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* 5. MODAL DETAIL LAPORAN SESI BELAJAR */}
      < Modal
        isOpen={Boolean(viewDetailLogItem)}
        onClose={() => setViewDetailLogItem(null)}
        title="Detail Laporan Sesi Pembelajaran"
        icon={FileText}
        maxWidth="lg"
      >
        {viewDetailLogItem && viewDetailLogItem.session_log && (() => {
          const isSelfReport = Boolean(user?.teacher_id && user.teacher_id === viewDetailLogItem.teacher_id);
          const currentStatus = viewDetailLogItem.status;

          return (
            <div className="space-y-4">
              {/* Header Metadata Box */}
              <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 text-xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-emerald-200/80 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold bg-emerald-200 text-emerald-950 px-2 py-0.5 rounded-md font-mono text-[11px]">
                      Pertemuan ke-{viewDetailLogItem.session_log.session_number || 1}
                    </span>
                    <span className="text-slate-600 font-mono text-[11px]">{viewDetailLogItem.date} • {viewDetailLogItem.check_in} WIB ({viewDetailLogItem.duration_minutes || 60}m)</span>
                  </div>

                  <div>
                    {currentStatus === 'Valid' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Valid (Disetujui)</span>
                      </span>
                    ) : currentStatus === 'ManualVerified' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-300">
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                        <span>Manual Verified</span>
                      </span>
                    ) : currentStatus === 'Invalid' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-300">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                        <span>Tidak Valid (Ditolak)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                        <Clock className="w-3.5 h-3.5 text-amber-700" />
                        <span>Menunggu Approval</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-800">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Guru Pengajar</span>
                    <p className="font-bold text-slate-900 truncate" title={viewDetailLogItem.teacher_name}>
                      {viewDetailLogItem.teacher_name}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Siswa Bimbingan</span>
                    <p className="font-bold text-slate-900 truncate" title={viewDetailLogItem.student_name}>
                      {viewDetailLogItem.student_name} <span className="text-amber-800 text-[11px] font-bold">({viewDetailLogItem.student_grade})</span>
                    </p>
                  </div>
                </div>

                {/* Audit Timestamps */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/80 font-mono text-[10px] text-slate-600">
                  <span>Disubmit: <strong className="text-slate-800">{viewDetailLogItem.session_log.created_at ? new Date(viewDetailLogItem.session_log.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : viewDetailLogItem.date}</strong></span>
                  {viewDetailLogItem.session_log.updated_at && (
                    <span>Diperbarui: <strong className="text-slate-800">{new Date(viewDetailLogItem.session_log.updated_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) + ' WIB'}</strong></span>
                  )}
                </div>
              </div>

              {/* Catatan Penolakan jika ada */}
              {(viewDetailLogItem.session_log.rejection_reason || viewDetailLogItem.approval_notes) && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Catatan / Alasan Penolakan dari Atasan:</span>
                  </div>
                  <p className="text-rose-950 font-medium leading-relaxed pl-5.5">
                    {viewDetailLogItem.session_log.rejection_reason || viewDetailLogItem.approval_notes}
                  </p>
                </div>
              )}

              {/* Content Boxes */}
              <div className="space-y-3.5">
                {/* Materi & Aktivitas Belajar */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs text-slate-700 border-b border-slate-200/80 pb-2">
                    <BookOpen className="w-4 h-4 text-emerald-600" />
                    <span>Materi & Aktivitas Belajar:</span>
                  </div>
                  <div
                    className="rich-text-content text-slate-800 font-normal text-xs sm:text-sm leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: formatRichContent(viewDetailLogItem.session_log.activities) }}
                  />
                </div>

                {/* Evaluasi & Hasil Belajar */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50/90 to-amber-50/70 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs text-emerald-900 border-b border-emerald-200/80 pb-2">
                    <Sparkles className="w-4 h-4 text-amber-500 fill-amber-400" />
                    <span>Evaluasi & Hasil Belajar:</span>
                  </div>
                  <div
                    className="rich-text-content text-emerald-950 font-normal text-xs sm:text-sm leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: formatRichContent(viewDetailLogItem.session_log.results_recommendations) }}
                  />
                </div>
              </div>

              {/* Approval Actions Box for Approver / Pemilik */}
              {can('approve', 'attendance') && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="text-xs">
                    <span className="font-bold text-slate-800 block">Tindakan Approval Atasan:</span>
                    <span className="text-[11px] text-slate-500">
                      {isSelfReport
                        ? '⚠️ Laporan sendiri: persetujuan harus dilakukan oleh Pemilik Utama.'
                        : viewDetailLogItem.group_meeting_id
                          ? 'Tinjau jurnal siswa. Honor disetujui pada pertemuan kelompok.'
                          : 'Verifikasi kesesuaian materi dan evaluasi sebelum dihitung ke honor.'}
                    </span>
                  </div>

                  {!isSelfReport ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={approvalMutation.isPending}
                        onClick={() => {
                          const target = viewDetailLogItem;
                          setViewDetailLogItem(null);
                          setRejectModalTarget(target);
                          setRejectionReason(target.approval_notes || '');
                        }}
                        className="h-8.5 px-3 text-xs font-bold rounded-xl"
                      >
                        <X className="w-3.5 h-3.5 mr-1" /> Tolak
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={approvalMutation.isPending}
                        onClick={async () => {
                          const target = viewDetailLogItem;
                          await handleApprove(target);
                          setViewDetailLogItem(null);
                        }}
                        className="h-8.5 px-3.5 text-xs font-bold rounded-xl shadow-xs"
                      >
                        <Check className="w-3.5 h-3.5 mr-1" /> Setujui (Valid)
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl">
                      Anti-Self Approval Active
                    </span>
                  )}
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  onClick={() => {
                    const target = viewDetailLogItem;
                    setViewDetailLogItem(null);
                    handleOpenLogModal(target);
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5 text-slate-600" /> Edit Laporan Ini
                </button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setViewDetailLogItem(null)}
                  className="h-9 text-xs font-bold px-4 rounded-xl"
                >
                  Tutup
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal >

      {/* 6. MODAL TOLAK LAPORAN EVALUASI */}
      < Modal
        isOpen={Boolean(rejectModalTarget)}
        onClose={() => setRejectModalTarget(null)}
        title="Tolak Laporan Evaluasi (Tidak Valid)"
        icon={AlertTriangle}
        maxWidth="sm"
      >
        <div className="space-y-3.5">
          <p className="text-xs text-slate-600 leading-relaxed font-medium">
            Berikan catatan revisi atau alasan penolakan agar guru yang bersangkutan dapat memperbaiki laporan evaluasinya.
          </p>
          <div>
            <Label htmlFor="attendance-rejection-notes" required className="font-bold">Alasan Penolakan / Catatan Revisi</Label>
            <Textarea
              id="attendance-rejection-notes"
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Contoh: Materi belum lengkap, mohon lengkapi catatan pengerjaan soal siswa..."
              className="p-2.5 focus:border-rose-500 focus:ring-rose-500/20"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" size="sm" onClick={() => setRejectModalTarget(null)} className="h-9 px-4 text-xs font-bold rounded-xl">
              Batal
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={!rejectionReason.trim() || approvalMutation.isPending}
              onClick={handleConfirmReject}
              className="h-9 px-4 text-xs font-bold rounded-xl shadow-md"
            >
              {approvalMutation.isPending ? 'Menyimpan...' : 'Tolak Laporan'}
            </Button>
          </div>
        </div>
      </Modal >



      {
        currentQuery.isError && !currentQuery.data ? (
          <div role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
            Gagal memuat presensi. <Button variant="outline" size="sm" onClick={() => void currentQuery.refetch()}>Coba lagi</Button>
          </div>
        ) : isLoading ? (
          <SkeletonTable rows={4} />
        ) : (
          <>
            {isMobile ? (
              <AttendanceMobile
                {...listProps}
                rows={mobileRows}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                isFetchNextPageError={isFetchNextPageError}
                fetchNextPage={fetchNextPage}
              />
            ) : (
              <AttendanceDesktop
                {...listProps}
                rows={desktopRows}
                pagination={pagination}
                page={page}
                pageSize={desktopPageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setDesktopPageSize(size);
                  setPage(1);
                }}
              />
            )}
          </>
        )}
    </div >
  );
}

function PresensiFromUrl() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'pending' ? 'pending_approval' : 'all';
  return <PresensiContent key={initialTab} initialTab={initialTab} />;
}

export default function PresensiPage() {
  return (
    <Suspense fallback={<SkeletonTable rows={4} />}>
      <PresensiFromUrl />
    </Suspense>
  );
}
