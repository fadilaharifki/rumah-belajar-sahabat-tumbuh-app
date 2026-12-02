import { useEffect, useRef } from 'react';
import { CheckCircle2, Clock, ShieldCheck, AlertTriangle, X, Check, Edit3, Trash2, Calendar, Hash, Sparkles, ArrowDown, Eye, BookOpen } from 'lucide-react';
import { Avatar } from '@/components/atoms/Avatar';
import { Badge } from '@/components/atoms/Badge';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { GroupMeetingStatus } from '@/components/organisms/GroupMeetingAttendance';
import { useAbility } from '@/hooks/useAbility';
import { useAuthStore } from '@/stores/useAuthStore';
import { GroupAttendanceActions } from './GroupAttendanceActions';
import { getPlainTextSnippet, type AttendanceListProps } from './attendance-list-utils';

type Props = AttendanceListProps & {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: (options: { cancelRefetch: boolean }) => Promise<unknown>;
};

export function AttendanceMobile({
  rows, activeTab, monthLabel, groupRevisionCounts, approvalPending, onOpenGroup, onDeleteGroup,
  onViewLog, onEditLog, onApprove, onReject, onManualVerify, onDelete,
  hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage,
}: Props) {
  const { can } = useAbility();
  const user = useAuthStore((state) => state.user);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage || isFetchingNextPage || isFetchNextPageError ||
        typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false });
    }, { rootMargin: '200px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  return (
    <div className="space-y-3" >
      {
        rows.length > 0 ? (
          <div className="grid grid-cols-1 gap-3">
            {rows.map((row) => {
              if (row.kind === 'group') {
                const { meeting } = row;
                const present = meeting.students.filter((student) => student.attendance_id).length;
                return (
                  <Card key={`group-${meeting.id}`} className="space-y-2.5 border border-emerald-200 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">{meeting.meeting_date} · {meeting.start_time.slice(0, 5)} WIB</span>
                      <GroupMeetingStatus meeting={meeting} revisionCount={groupRevisionCounts?.[meeting.id] ?? 0} />
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">{meeting.title}</p>
                      <Badge size="sm" variant="blue">Kelompok</Badge>
                    </div>
                    <p className="text-xs text-slate-600">{meeting.teacher_name} · {present} dari {meeting.students.length} hadir</p>
                    <GroupAttendanceActions meeting={meeting} onOpen={onOpenGroup}
                      onDelete={onDeleteGroup} />
                  </Card>
                );
              }
              const { item } = row;
              const isValid = item.status === 'Valid' || item.status === 'ManualVerified';

              return (
                <Card
                  key={item.id}
                  className="p-3.5 space-y-2.5 bg-white border border-slate-200 shadow-2xs hover:shadow-xs hover:border-emerald-300 transition relative flex flex-col justify-between rounded-2xl"
                >
                  <div className="space-y-2.5">
                    {/* Compact Header: Date & Status Badge */}
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 gap-1.5">
                      <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-slate-900">
                        <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{item.date}</span>
                        <span className="text-[10px] text-slate-400 font-normal">• {item.check_in} WIB</span>
                      </div>

                      <div>
                        {item.status === 'Valid' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Valid</span>
                          </span>
                        ) : item.status === 'ManualVerified' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-300">
                            <ShieldCheck className="w-3 h-3 text-blue-600" />
                            <span>Manual</span>
                          </span>
                        ) : item.status === 'PendingApproval' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            <Clock className="w-3 h-3 text-amber-700" />
                            <span>Menunggu Approval</span>
                          </span>
                        ) : item.status === 'Invalid' ? (
                          <div className="flex flex-col items-end gap-1">
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-300">
                              <AlertTriangle className="w-3 h-3 text-rose-600" />
                              <span>Tidak Valid</span>
                            </span>
                            {item.approval_notes && (
                              <span className="text-[10px] text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded max-w-[170px] truncate" title={item.approval_notes}>
                                Revisi: {item.approval_notes}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                            <Clock className="w-3 h-3 text-slate-500" />
                            <span>Check-In</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Compact Profiles: Guru & Siswa */}
                    <div className="grid grid-cols-2 gap-2 p-2 rounded-xl bg-slate-50 border border-slate-100 text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar src={item.teacher_photo} name={item.teacher_name} size="sm" className="shrink-0" />
                        <div className="truncate">
                          <span className="text-[9px] font-bold uppercase text-slate-400 block leading-tight">Guru:</span>
                          <h4 className="font-bold text-slate-900 truncate leading-tight">{item.teacher_name}</h4>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar src={item.student_avatar} name={item.student_name} size="sm" className="shrink-0" />
                        <div className="truncate">
                          <span className="text-[9px] font-bold uppercase text-slate-400 block leading-tight">Siswa:</span>
                          <h4 className="font-bold text-slate-900 truncate leading-tight">{item.student_name}</h4>
                          {item.group_meeting_id && <span className="text-[10px] text-slate-500">Kelas kelompok</span>}
                        </div>
                      </div>
                    </div>

                    {/* Session Log Progress Details */}
                    {item.session_log ? (
                      <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/90 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg font-extrabold text-[10px] bg-emerald-200 text-emerald-950">
                            <Hash className="w-3 h-3 text-emerald-800" /> Sesi ke-{item.session_log.session_number || 1}
                          </span>
                          <span className="text-[10px] font-extrabold text-emerald-800 uppercase tracking-wider">Jurnal</span>
                        </div>

                        <div className="space-y-1.5 text-xs pt-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <BookOpen className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <p className="text-slate-800 font-medium line-clamp-1 truncate text-xs">
                              {getPlainTextSnippet(item.session_log.activities) || 'Belum ada materi'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                            <p className="text-emerald-950 font-medium italic line-clamp-1 truncate text-xs">
                              {getPlainTextSnippet(item.session_log.results_recommendations) || 'Belum ada evaluasi'}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => onViewLog(item)}
                          className="w-full py-1.5 px-3 rounded-xl text-xs font-bold bg-white hover:bg-emerald-100 text-emerald-950 transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs border border-emerald-300/80 mt-1"
                        >
                          <Eye className="w-3.5 h-3.5 text-emerald-700" /> Lihat Detail Laporan
                        </button>
                      </div>
                    ) : (
                      <div className={`p-2.5 rounded-xl border text-[11px] text-center space-y-1.5 ${item.status === 'Invalid' ? 'bg-rose-50/80 border-rose-200' : 'bg-amber-50/80 border-amber-200'
                        }`}>
                        <p className={`font-semibold text-[10px] ${item.status === 'Invalid' ? 'text-rose-900 font-bold' : 'text-amber-900'}`}>
                          {item.status === 'Invalid' ? '⚠️ Laporan Ditolak / Butuh Revisi' : '⚠️ Laporan belum diisi'}
                        </p>
                        {item.approval_notes && (
                          <p className="text-[10px] text-rose-800 bg-white/80 p-1.5 rounded-lg border border-rose-200 text-left leading-snug">
                            <strong>Catatan Atasan:</strong> {item.approval_notes}
                          </p>
                        )}
                        <button
                          onClick={() => onEditLog(item)}
                          className={`w-full py-1 px-2 rounded-lg text-[10px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${item.status === 'Invalid'
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                            }`}
                        >
                          <Edit3 className="w-3 h-3" /> {item.status === 'Invalid' ? '✏️ Revisi Laporan Belajar' : '+ Isi Laporan Belajar'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Card Actions Footer */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <div className="flex items-center gap-1">
                      {can('approve', 'attendance') && (
                        <>
                          {user?.teacher_id && user.teacher_id === item.teacher_id ? (
                            <span className="text-[9px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                              Perlu ACC Pemilik
                            </span>
                          ) : (
                            <>
                              {item.status !== 'Valid' && item.session_log && (
                                <button
                                  onClick={() => onApprove(item)}
                                  disabled={approvalPending}
                                  className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition flex items-center gap-0.5 cursor-pointer shadow-xs"
                                >
                                  <Check className="w-3 h-3" /> ACC
                                </button>
                              )}
                              {item.status !== 'Invalid' && item.session_log && (
                                <button
                                  onClick={() => onReject(item)}
                                  className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition flex items-center gap-0.5 cursor-pointer"
                                >
                                  <X className="w-3 h-3" /> Tolak
                                </button>
                              )}
                            </>
                          )}
                        </>
                      )}
                      {!isValid && can('update', 'attendance') && !can('approve', 'attendance') && (
                        <button
                          onClick={() => onManualVerify(item)}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-bold border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 transition cursor-pointer flex items-center gap-1"
                          title="Validasi Manual Admin"
                        >
                          <ShieldCheck className="w-3 h-3 text-blue-600" /> Manual
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onEditLog(item)}
                        className="p-1 px-2 text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer flex items-center gap-1 font-semibold text-[10px]"
                        title="Edit Laporan Sesi"
                      >
                        <Edit3 className="w-3 h-3 text-slate-500" /> Edit
                      </button>

                      {can('delete', 'attendance') && (
                        <button
                          onClick={() => onDelete(item)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          title="Hapus Presensi"
                        >
                          <Trash2 className="w-3 h-3 text-rose-500" />
                        </button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="p-8 text-center text-slate-400 space-y-1.5">
            <Calendar className="w-7 h-7 mx-auto text-slate-300" />
            <p className="font-semibold text-xs text-slate-600">
              {activeTab === 'pending_approval'
                ? `Tidak ada sesi yang menunggu approval di periode ${monthLabel}. 🎉`
                : activeTab === 'need_report'
                  ? `Tidak ada sesi yang menunggu laporan di periode ${monthLabel}. 🎉`
                  : activeTab === 'valid'
                    ? `Belum ada sesi valid di periode ${monthLabel}.`
                    : activeTab === 'invalid'
                      ? `Tidak ada laporan yang ditolak di periode ${monthLabel}.`
                      : `Belum ada rekaman presensi pada periode ${monthLabel}.`}
            </p>
            <p className="text-[11px] text-slate-400">Gunakan filter Bulan & Tahun untuk melihat periode lainnya.</p>
          </Card>
        )
      }

      {/* Mobile TanStack Query Infinite Scroll Trigger */}
      {
        hasNextPage && (
          <div ref={loadMoreRef} className="pt-2 text-center">
            <Button
              variant="outline"
              size="md"
              onClick={() => void fetchNextPage({ cancelRefetch: false })}
              disabled={isFetchingNextPage}
              className="w-full text-xs font-bold py-2.5 bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50 shadow-xs justify-center"
            >
              <ArrowDown className="w-4 h-4 mr-1 text-emerald-600 animate-bounce" />
              {isFetchingNextPage ? 'Memuat Presensi Berikutnya...' : 'Muat Lebih Banyak Presensi'}
            </Button>
          </div>
        )
      }
    </div>
  );
}
