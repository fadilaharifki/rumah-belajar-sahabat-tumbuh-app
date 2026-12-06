'use client';

import React, { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calculator, CheckCircle2, AlertTriangle, AlertCircle, BookOpenCheck
} from 'lucide-react';
import { useAbility } from '@/hooks/useAbility';
import { useAuthStore } from '@/stores/useAuthStore';
import { useGuruDetailQuery, useTeacherPayrollListQuery, type TeacherPayrollItem } from '@/hooks/queries/useGuruQueries';
import { DataTable } from '@/components/molecules/DataTable';
import { ListToolbar } from '@/components/molecules/ListToolbar';
import { honorEntryApproved, useHonorEntryColumns, usePayrollColumns } from './usePayrollColumns';
import { Card } from '@/components/atoms/Card';
import { Button } from '@/components/atoms/Button';
import { Avatar } from '@/components/atoms/Avatar';
import { formatRupiah } from '@/utils/formatters';
import { format } from 'date-fns';

export default function PenggajianPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { can } = useAbility();
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const selectedMonth = format(selectedDate, 'yyyy-MM');
  const monthLabel = format(selectedDate, 'MMMM yyyy');

  const isTeacher = user?.role === 'teacher';

  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const handleMonthChange = (date: Date) => {
    setSelectedDate(date);
    setPageIndex(0);
  };
  const { data: payroll, isLoading, isPlaceholderData, error: payrollError, refetch: refetchPayroll } =
    useTeacherPayrollListQuery(selectedMonth, pageIndex + 1, pageSize, !isTeacher && can('read', 'payroll'));

  const { data: teacherDetail, isLoading: isLoadingTeacherDetail, error: teacherError, refetch: refetchTeacher } = useGuruDetailQuery(
    isTeacher ? user?.teacher_id ?? '' : '',
    selectedMonth
  );
  const loggedInTeacher = teacherDetail?.teacher;

  const teacherPayroll = teacherDetail?.payroll;
  const teacherAttendance = teacherDetail?.honor_entries || [];
  const teacherTotalSessions = teacherPayroll?.total_sessions ?? 0;
  const teacherTotalPayroll = Number(teacherPayroll?.total_amount ?? 0);
  const teacherMissingRates = teacherPayroll?.missing_rate_sessions ?? 0;
  const teacherPayrollStatus = teacherPayroll?.status || 'Draft';

  const payrollData = payroll?.items ?? [];
  const pagination = payroll?.meta?.pagination;
  const missingRates = payroll?.meta?.totals.missingRates ?? 0;
  const totalBudget = payroll?.meta?.totals.amount ?? 0;
  const totalSessionsAll = payroll?.meta?.totals.sessions ?? 0;

  const openTeacher = useCallback((item: TeacherPayrollItem) => router.push(`/teachers/${item.id}`), [router]);
  const payrollColumns = usePayrollColumns(monthLabel, openTeacher);
  const honorColumns = useHonorEntryColumns(teacherPayrollStatus === 'Lunas');
  const monthFilter = { value: selectedDate, onChange: handleMonthChange, placeholder: 'Pilih Bulan Rekap' };

  if (user?.role === 'parent') {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Akses Tidak Diizinkan</h2>
        <p className="text-xs text-slate-500">
          Menu Penggajian hanya dapat diakses oleh Manajemen, Staff, dan Guru Pengajar.
        </p>
        <Button variant="outline" onClick={() => router.push('/schedules')}>
          Kembali ke Jadwal Belajar
        </Button>
      </div>
    );
  }

  // ==========================================
  // VIEW 1: SCREEN KHUSUS GURU PENGAJAR
  // ==========================================
  if (isTeacher) {
    return (
      <div className="space-y-3.5 pb-24 sm:pb-8">
        <ListToolbar title={`Rekap Honor Saya — ${monthLabel}`} icon={Calculator}
          description={`Honorarium sesi mengajar (${user?.full_name || loggedInTeacher?.name || 'Guru'}).`}
          monthFilter={monthFilter} />

        {/* Card Status Pelunasan Transfer DB */}
        <Card className="p-4 sm:p-5 bg-white border border-amber-200 shadow-xs space-y-3 rounded-3xl">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Avatar src={loggedInTeacher?.photo_url} name={user?.full_name || 'Guru'} size="lg" className="ring-2 ring-emerald-500 shadow-xs shrink-0" />
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">{user?.full_name || loggedInTeacher?.name}</h3>
                <p className="text-xs text-slate-500 font-mono truncate">{user?.email}</p>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-100">
              <span className="text-xs font-semibold text-slate-500">Status Pencairan DB:</span>
              <span className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full font-extrabold text-xs border ${teacherPayrollStatus === 'Lunas'
                  ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                  : teacherPayrollStatus === 'Pending'
                    ? 'bg-amber-100 text-amber-950 border-amber-300'
                    : 'bg-slate-100 text-slate-800 border-slate-300'
                }`}>
                {teacherPayrollStatus === 'Lunas' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>{teacherPayrollStatus.toUpperCase()}</span>
              </span>
            </div>
          </div>
        </Card>

        {/* 3 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <Card variant="emerald" className="p-4 sm:p-5 space-y-1">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-800">
              Sesi Masuk Rekap ({monthLabel})
            </span>
            <div className="text-xl sm:text-2xl font-bold text-emerald-950 font-mono">
              {teacherTotalSessions} Sesi
            </div>
          </Card>

          <Card variant="default" className="p-4 sm:p-5 space-y-1 bg-white border border-slate-200">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500">
              Sesi Valid Tanpa Tarif
            </span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono">
              {teacherMissingRates}
            </div>
          </Card>

          <Card variant="amber" className="p-4 sm:p-5 space-y-1">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-900">
              Total Honor Saya ({monthLabel})
            </span>
            <div className="text-xl sm:text-2xl font-bold text-amber-950 font-mono">
              {formatRupiah(teacherTotalPayroll)}
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden border border-slate-200 bg-white p-0 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 p-3.5 text-xs font-bold text-slate-700">
            <span className="flex items-center gap-1.5"><BookOpenCheck className="size-4 text-emerald-600" /> Rincian Presensi Sesi Mengajar Saya</span>
            <span className="text-emerald-700">{teacherTotalSessions} sesi masuk rekap</span>
          </div>
          <DataTable
            options={{ data: teacherAttendance, columns: honorColumns, getRowId: (entry) => `${entry.kind}:${entry.id}` }}
            loading={isLoadingTeacherDetail}
            error={teacherError ? { message: teacherError.message, onRetry: () => void refetchTeacher() } : undefined}
            emptyMessage={`Belum ada rincian presensi mengajar pada bulan ${monthLabel}.`}
            getRowClassName={(entry) => honorEntryApproved(entry.status) ? 'hover:bg-amber-50/20' : 'bg-slate-50/40 text-slate-400'}
            columnClasses={{
              date: { cell: 'font-mono whitespace-nowrap' },
              duration_minutes: { header: 'text-center', cell: 'text-center' },
              honor_amount: { header: 'text-right', cell: 'text-right font-semibold' },
            }}
            showRowNumbers
          />
        </Card>
      </div>
    );
  }

  // ==========================================
  // VIEW 2: SCREEN KHUSUS ADMIN / PEMILIK / STAFF
  // ==========================================
  return (
    <div className="space-y-3.5 pb-24 sm:pb-8">
      <ListToolbar title={`Penggajian Seluruh Guru — ${monthLabel}`} icon={Calculator} iconTone="amber"
        description="Rekap honor dari sesi mengajar terverifikasi." monthFilter={monthFilter} />

      {/* Summary Stat Cards Admin */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card variant="emerald" className="p-4 sm:p-5 space-y-1">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-800">
            Total Anggaran Honor Guru ({monthLabel})
          </span>
          <div className="text-xl sm:text-2xl font-bold text-emerald-950 font-mono">
            {formatRupiah(totalBudget)}
          </div>
        </Card>

        <Card variant="amber" className="p-4 sm:p-5 space-y-1">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-900">
            Sesi Masuk Rekap
          </span>
          <div className="text-xl sm:text-2xl font-bold text-amber-950 font-mono">
            {totalSessionsAll} Sesi Mengajar
          </div>
        </Card>

        <Card variant="default" className="p-4 sm:p-5 space-y-1 bg-white border border-slate-200">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500">
            Sesi Valid Tanpa Tarif
          </span>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono">
            {missingRates}
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden border border-slate-200 bg-white p-0 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 p-4 text-xs font-bold text-slate-700">
          <span>Rincian Honorarium Seluruh Pengajar</span>
          <span className="text-emerald-700">{monthLabel}</span>
        </div>
        <DataTable
          options={{
            data: payrollData,
            columns: payrollColumns,
            getRowId: (item) => item.id,
            manualPagination: true,
            rowCount: pagination?.total ?? 0,
            state: { pagination: { pageIndex: pagination ? pagination.page - 1 : pageIndex, pageSize } },
            onPaginationChange: (updater) => {
              const current = { pageIndex: pagination ? pagination.page - 1 : pageIndex, pageSize };
              const next = typeof updater === 'function' ? updater(current) : updater;
              setPageSize(next.pageSize);
              setPageIndex(next.pageSize === current.pageSize ? next.pageIndex : 0);
            },
          }}
          loading={isLoading || isPlaceholderData}
          error={payrollError ? { message: payrollError.message, onRetry: () => void refetchPayroll() } : undefined}
          emptyMessage="Belum ada data pengajar."
          onRowClick={openTeacher}
          getRowClassName={() => 'group cursor-pointer transition hover:bg-amber-50/20'}
          columnClasses={{
            total_sessions: { header: 'text-center', cell: 'text-center' },
            total_pay: { cell: 'font-mono font-bold text-emerald-800' },
            actions: { header: 'text-right', cell: 'text-right' },
          }}
          pagination
          showRowNumbers
        />
      </Card>
    </div>
  );
}
