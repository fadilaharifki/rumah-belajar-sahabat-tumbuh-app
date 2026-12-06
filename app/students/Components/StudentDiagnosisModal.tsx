import { ClipboardList, Edit3, Phone } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { Modal } from '@/components/atoms/Modal';
import type { StudentItem } from '@/hooks/queries/useSiswaQueries';
import { formatWaUrl } from '@/utils/formatters';

function formatRichContent(text?: string): string {
  if (!text) return '-';
  const hasHtml = /<[a-z][\s\S]*>/i.test(text);
  if (hasHtml) return text;
  return text.replace(/\n/g, '<br />');
}

export function StudentDiagnosisModal({ diagnosaTargetStudent, onEdit, onClose }: {
  diagnosaTargetStudent: StudentItem;
  onEdit?: (student: StudentItem) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Diagnosa Awal & Catatan Kebutuhan Siswa"
      icon={ClipboardList}
      maxWidth="md"
    >
        <div className="space-y-4">
          <div className="bg-amber-50/90 p-3.5 rounded-2xl border border-amber-200/90 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-amber-950 font-bold text-xs sm:text-sm truncate" title={diagnosaTargetStudent.name}>
                {diagnosaTargetStudent.name}
              </p>
              <p className="text-amber-800 text-[11px] font-medium truncate" title={`Wali: ${diagnosaTargetStudent.parent_name || 'Belum Ditautkan'}`}>
                {diagnosaTargetStudent.grade} • Wali: {diagnosaTargetStudent.parent_name || 'Belum Ditautkan'}
              </p>
            </div>
            {diagnosaTargetStudent.parent_phone && diagnosaTargetStudent.parent_phone !== '-' && (
              <a
                href={formatWaUrl(diagnosaTargetStudent.parent_phone)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 font-mono text-[11px] font-bold flex items-center gap-1 hover:underline shrink-0"
              >
                <Phone className="w-3 h-3 text-emerald-600" />
                <span>{diagnosaTargetStudent.parent_phone}</span>
              </a>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/70 via-orange-50/50 to-amber-100/40 border border-amber-200 space-y-2">
            <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-xs text-amber-950 border-b border-amber-200/80 pb-2">
              <ClipboardList className="w-4 h-4 text-amber-600" />
              <span>Hasil Diagnosa / Catatan Kebutuhan Belajar:</span>
            </div>
            {diagnosaTargetStudent.notes ? (
              <div
                className="rich-text-content text-slate-800 font-normal text-xs sm:text-sm leading-relaxed"
                dangerouslySetInnerHTML={{ __html: formatRichContent(diagnosaTargetStudent.notes) }}
              />
            ) : (
              <p className="text-xs text-slate-400 italic py-3 text-center">
                Belum ada catatan hasil diagnosa awal khusus untuk siswa ini.
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            {onEdit && (
              <button
                onClick={() => onEdit(diagnosaTargetStudent)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition cursor-pointer flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-600" /> Edit Diagnosa
              </button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-9 text-xs font-bold px-4 rounded-xl ml-auto"
            >
              Tutup
            </Button>
          </div>
        </div>
    </Modal>
  );
}
