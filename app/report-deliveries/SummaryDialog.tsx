'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Files } from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import { Checkbox } from '@/components/atoms/Checkbox';
import { DatePicker } from '@/components/atoms/DatePicker';
import { Label } from '@/components/atoms/Label';
import { Modal } from '@/components/atoms/Modal';
import { Select } from '@/components/atoms/Select';
import { PaginationControls } from '@/components/molecules/TablePagination';
import type { ApiResponse, Pagination } from '@/lib/api-response';

type Student = { id: string; name: string };
type Journal = { id: string; session_number: number; session_date: string; teacher_name: string; reported: boolean };
const endpoint = '/api/report-deliveries/summaries';

async function readResponse<T>(response: Response) {
  const body: ApiResponse<T, { pagination?: Pagination }> = await response.json();
  if (!body.success) throw new Error(body.error.message);
  return body;
}

export function SummaryDialog({ initialStudent, onClose, onCreated }: {
  initialStudent: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [studentId, setStudentId] = useState(initialStudent);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const invalidRange = Boolean(from && to && from > to);
  const canLoadJournals = Boolean(studentId && from && to && !invalidRange);
  const students = useQuery({
    queryKey: ['summary-students'],
    queryFn: async () => (await readResponse<Student[]>(await fetch(endpoint, { cache: 'no-store' }))).data,
  });
  const journals = useQuery({
    queryKey: ['summary-journals', studentId, from, to, page, pageSize],
    enabled: canLoadJournals,
    queryFn: async () => readResponse<Journal[]>(await fetch(endpoint + '?' +
      new URLSearchParams({ studentId, from, to, page: String(page), pageSize: String(pageSize) }), { cache: 'no-store' })),
  });
  const create = useMutation({
    mutationFn: async () => (await readResponse<{ id: string }>(await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, from, to, journalIds: selected }),
    }))).data,
    onSuccess: ({ id }) => onCreated(id),
  });
  const pagination = journals.data?.meta?.pagination;
  const error = students.error ?? journals.error ?? create.error;
  function resetJournalSelection() {
    setSelected([]);
    setPage(1);
    create.reset();
  }

  return (
    <Modal isOpen onClose={() => { if (!create.isPending) onClose(); }} title="Buat Rangkuman Pertemuan" icon={Files}>
      <div className="space-y-4 text-sm">
        <Select aria-label="Siswa" placeholder="Pilih siswa" value={studentId}
          options={(students.data ?? []).map((student) => ({ value: student.id, label: student.name }))}
          isSearchable disabled={students.isPending || create.isPending}
          onChange={(id) => {
            setStudentId(id);
            setFrom('');
            setTo('');
            resetJournalSelection();
          }} />
        {students.isPending && <p role="status">Memuat siswa…</p>}
        {!students.isPending && students.data?.length === 0 && <p>Belum ada siswa dengan jurnal valid yang bisa kamu rangkum.</p>}
        {studentId && (
          <fieldset disabled={create.isPending} className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">Rentang Tanggal Pertemuan</legend>
            <div>
              <Label htmlFor="summary-date-from">Tanggal mulai</Label>
              <DatePicker id="summary-date-from" mode="date" value={from} placeholder="Pilih tanggal mulai"
                onChange={(date) => {
                  setFrom(format(date, 'yyyy-MM-dd'));
                  resetJournalSelection();
                }} />
            </div>
            <div>
              <Label htmlFor="summary-date-to">Tanggal akhir</Label>
              <DatePicker id="summary-date-to" mode="date" value={to} placeholder="Pilih tanggal akhir"
                onChange={(date) => {
                  setTo(format(date, 'yyyy-MM-dd'));
                  resetJournalSelection();
                }} />
            </div>
          </fieldset>
        )}
        {invalidRange && <p role="alert" className="text-rose-700">Tanggal akhir harus sama dengan atau setelah tanggal mulai.</p>}
        {canLoadJournals && journals.isPending && <p role="status">Memuat pertemuan…</p>}
        {journalList(journals.data?.data ?? [], selected, create.isPending, setSelected)}
        {canLoadJournals && journals.data?.data.length === 0 && <p>Belum ada pertemuan Valid dalam rentang ini.</p>}
        {pagination && pagination.total > 0 && <PaginationControls
          pageIndex={pagination.page - 1} pageSize={pagination.pageSize}
          totalPages={pagination.totalPages} totalRows={pagination.total}
          canGoBack={pagination.hasPreviousPage} canGoForward={pagination.hasNextPage}
          onPageChange={(index) => setPage(index + 1)}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />}
        {error && <p role="alert" className="text-rose-700">{error.message}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <p className="text-slate-600">{selected.length} dipilih · Pilih 2–10 pertemuan</p>
          <Button disabled={create.isPending || !canLoadJournals || selected.length < 2} onClick={() => create.mutate()}>
            {create.isPending ? 'Membuat draf…' : 'Buat Draf AI'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function journalList(
  journals: Journal[],
  selected: string[],
  busy: boolean,
  setSelected: (update: (current: string[]) => string[]) => void,
) {
  if (!journals.length) return null;
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {journals.map((journal) => {
        const checked = selected.includes(journal.id);
        return (
          <li key={journal.id}>
            <label className="flex cursor-pointer flex-wrap items-center gap-2 p-3">
              <Checkbox checked={checked} disabled={busy || (!checked && selected.length >= 10)}
                onChange={() => setSelected((current) => current.includes(journal.id)
                  ? current.filter((id) => id !== journal.id) : [...current, journal.id])} />
              <span className="font-semibold">Pertemuan ke-{journal.session_number}</span>
              <span className="text-slate-600">{journal.session_date} · {journal.teacher_name}</span>
              {journal.reported && <Badge variant="emerald" size="sm">Sudah dilaporkan</Badge>}
            </label>
          </li>
        );
      })}
    </ul>
  );
}
