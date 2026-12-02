'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import type { ApiResponse } from '@/lib/api-response';
import { useAuthStore } from '@/stores/useAuthStore';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { CurrencyInput } from '@/components/atoms/CurrencyInput';
import { DatePicker } from '@/components/atoms/DatePicker';
import { Label } from '@/components/atoms/Label';
import { Select } from '@/components/atoms/Select';
import { useLogoutMutation } from '@/hooks/queries/useAuthQueries';
import { useGuruOptionsQuery } from '@/hooks/queries/useGuruQueries';
import { formatRupiah } from '@/utils/formatters';

interface StudentSessionRate {
  id: string;
  teacher_id: string | null;
  effective_from: string;
  honor_amount: number;
}

class RateRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function StudentSessionRates({ studentId }: { studentId: string }) {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { data: teachers = [] } = useGuruOptionsQuery(true);
  const logout = useLogoutMutation();
  const queryKey = ['student-session-rates', studentId, user?.id, user?.role_id];
  const endpoint = `/api/students/${studentId}/rates`;
  const [teacher, setTeacher] = useState('default');
  const [effectiveDate, setEffectiveDate] = useState(
    () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  );
  const [honor, setHonor] = useState('');
  const isDefault = teacher === 'default';

  const rates = useQuery<StudentSessionRate[]>({
    queryKey,
    queryFn: async () => {
      const response = await fetch(endpoint);
      const result: ApiResponse<StudentSessionRate[]> = await response.json();
      if (!result.success) throw new RateRequestError(result.error.message, response.status);
      if (!response.ok) throw new RateRequestError('Permintaan tarif siswa gagal.', response.status);
      return result.data;
    },
    retry: false
  });

  const save = useMutation({
    mutationFn: async () => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacher_id: isDefault ? null : teacher,
          effective_from: effectiveDate,
          honor_amount: Number(honor)
        })
      });
      const result: ApiResponse<{ id: string }> = await response.json();
      if (!result.success) throw new RateRequestError(result.error.message, response.status);
      if (!response.ok) throw new RateRequestError('Permintaan tarif siswa gagal.', response.status);
    },
    onSuccess: () => {
      setHonor('');
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
      void queryClient.invalidateQueries({ queryKey: ['guru-detail'] });
    }
  });

  const needsSession = [rates.error, save.error].some((error) => error instanceof RateRequestError && error.status === 401);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!needsSession) save.mutate();
  }

  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Tarif privat per pertemuan</h2>
        <p className="mt-1 text-xs text-slate-600">
          Tarif khusus dipakai untuk guru yang dipilih. Honor yang sudah tercatat pada sesi tetap memakai nominalnya.
        </p>
      </div>
      {rates.isPending && <p className="text-xs text-slate-600">Memuat tarif…</p>}
      {rates.error && !needsSession && <p role="alert" className="text-sm text-rose-700">{rates.error.message}</p>}
      {needsSession && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <p role="alert" className="text-sm text-slate-700">Sesi masuk sudah berakhir. Masuk lagi untuk melanjutkan.</p>
          <Button size="sm" type="button" disabled={logout.isPending} onClick={() => logout.mutate()}>
            {logout.isPending ? 'Membuka halaman login…' : 'Masuk Lagi'}
          </Button>
          {logout.isError && <p role="alert" className="text-xs text-rose-700">Halaman login gagal dibuka. Coba lagi.</p>}
        </div>
      )}
      {rates.data && (
        <>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
            <div>
              <Label>Tarif berlaku untuk</Label>
              <Select
                value={teacher}
                options={[
                  { value: 'default', label: 'Semua guru (tarif default)' },
                  ...teachers.map((item) => ({ value: item.id, label: item.name }))
                ]}
                onChange={setTeacher}
                isClearable={false}
              />
            </div>
            <div>
              <Label htmlFor="rate-start" required>Tanggal mulai berlaku</Label>
              <DatePicker id="rate-start" mode="date" value={effectiveDate}
                onChange={(day) => setEffectiveDate(format(day, 'yyyy-MM-dd'))} />
            </div>
            <div>
              <Label htmlFor="session-honor">Honor guru (Rp)</Label>
              <CurrencyInput id="session-honor" value={honor} onValueChange={setHonor} required />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={save.isPending || needsSession}>{save.isPending ? 'Menyimpan…' : 'Simpan Tarif'}</Button>
              {save.isSuccess && <p role="status" className="mt-2 text-xs text-emerald-700">Tarif berhasil disimpan.</p>}
              {save.error && !needsSession && <p role="alert" className="mt-2 text-xs text-rose-700">{save.error.message}</p>}
            </div>
          </form>
          {rates.data.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-600">
                  <tr><th className="p-2">Berlaku mulai</th><th className="p-2">Guru</th><th className="p-2">Honor</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rates.data.map((rate) => (
                    <tr key={rate.id}>
                      <td className="p-2 whitespace-nowrap">{rate.effective_from}</td>
                      <td className="p-2">{rate.teacher_id ? teachers.find((item) => item.id === rate.teacher_id)?.name ?? 'Guru' : 'Semua guru'}</td>
                      <td className="p-2 whitespace-nowrap">{formatRupiah(rate.honor_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-xs text-slate-600">Belum ada tarif untuk siswa ini.</p>}
        </>
      )}
    </Card>
  );
}
