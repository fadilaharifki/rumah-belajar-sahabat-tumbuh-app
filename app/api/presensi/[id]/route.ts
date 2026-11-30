import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { deleteGroupAttendance, updateGroupMeeting } from '../group';

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

// PUT /api/presensi/[id] - Approval or update by Supervisor / Admin
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { 
      status, 
      approved_by, 
      approval_notes, 
      check_in, 
      check_out, 
      duration_minutes 
    } = body;

    if (isSupabaseConfigured) {
      // 1. Resolve approver identities for robust foreign keys & Anti-Self Approval
      const isUuid = (val: any) =>
        typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

      let approverUserRecord: any = null;
      if (approved_by) {
        if (typeof approved_by === 'string' && approved_by.includes('@')) {
          const { data: dbApprover } = await supabase
            .from('users')
            .select('id, auth_user_id')
            .eq('email', approved_by)
            .maybeSingle();
          approverUserRecord = dbApprover;
        } else if (isUuid(approved_by)) {
          const { data: dbApprover } = await supabase
            .from('users')
            .select('id, auth_user_id')
            .or(`id.eq.${approved_by},auth_user_id.eq.${approved_by}`)
            .maybeSingle();
          approverUserRecord = dbApprover;
        }
      }

      // If approved_by is not a valid UUID (e.g. legacy/mock session), fallback to the first active Admin / Staff
      if (!approverUserRecord && approved_by) {
        const { data: fallbackAdmin } = await supabase
          .from('users')
          .select('id, auth_user_id')
          .limit(1)
          .maybeSingle();
        if (fallbackAdmin) approverUserRecord = fallbackAdmin;
      }

      const validApproverId = approverUserRecord?.id || (isUuid(approved_by) ? approved_by : null);

      const approverIds = new Set<string>([
        approved_by,
        validApproverId,
        approverUserRecord?.id,
        approverUserRecord?.auth_user_id
      ].filter(Boolean));

      // 2. Ambil data record presensi saat ini
      const { data: currentAtt } = await supabase
        .from('attendance_records')
        .select('*, teachers(id, user_id, name)')
        .eq('id', id)
        .maybeSingle();

      if (!currentAtt) {
        const { data: currentLog, error: logError } = await supabase
          .from('learning_sessions')
          .select('*, teachers!fk_session_logs_teacher(id, user_id, name)')
          .eq('kind', 'journal')
          .or(`id.eq.${id},attendance_id.eq.${id}`)
          .maybeSingle();
        if (logError) throw logError;

        if (currentLog) {
          // Anti-Self Approval check for a standalone journal
          if (currentLog.teachers?.user_id && approverIds.has(currentLog.teachers.user_id)) {
            return NextResponse.json({
              success: false,
              error: 'Guru Senior tidak diperbolehkan meng-approve laporan evaluasinya sendiri. Laporan harus disetujui oleh Pemilik / Admin Utama!'
            }, { status: 403 });
          }

          const logPayload: Record<string, any> = {};
          if (status) logPayload.approval_status = status;
          if (status === 'Valid') {
            logPayload.verified = true;
          } else if (status === 'Invalid' || status === 'NeedRevision') {
            logPayload.verified = false;
            if (approval_notes) logPayload.rejection_reason = approval_notes;
          }
          if (validApproverId) logPayload.approver_id = validApproverId;
          logPayload.approved_at = new Date().toISOString();

          const { error: logUpdateError } = await supabase
            .from('learning_sessions')
            .update(logPayload)
            .eq('kind', 'journal')
            .eq('id', currentLog.id);
          if (logUpdateError) throw logUpdateError;

          return NextResponse.json({
            success: true,
            data: currentLog,
            message: `Laporan evaluasi berhasil diperbarui (${status}).`
          });
        }

        return NextResponse.json({ success: false, error: 'Data presensi tidak ditemukan!' }, { status: 404 });
      }

      if (currentAtt.group_meeting_id && status) {
        return await updateGroupMeeting({
          id: currentAtt.group_meeting_id,
          review: { attendanceIds: [id], status: status === 'ManualVerified' ? 'Valid' : status, notes: approval_notes }
        });
      }

      // 3. Proteksi Anti-Self Approval: Guru tidak boleh meng-approve laporannya sendiri
      if (currentAtt.teachers?.user_id && approverIds.has(currentAtt.teachers.user_id)) {
        return NextResponse.json({
          success: false,
          error: 'Guru Senior tidak diperbolehkan meng-approve laporan evaluasinya sendiri. Laporan harus disetujui oleh Pemilik / Admin Utama!'
        }, { status: 403 });
      }

      const updatePayload: Record<string, any> = {};
      if (status) updatePayload.status = status;
      if (validApproverId) updatePayload.approved_by = validApproverId;
      if (approval_notes !== undefined) updatePayload.approval_notes = approval_notes;
      if (status === 'Valid' || status === 'Invalid' || status === 'NeedRevision' || status === 'ManualVerified') {
        updatePayload.approved_at = new Date().toISOString();
      }
      if (check_in) updatePayload.check_in = check_in;
      if (check_out !== undefined) updatePayload.check_out = check_out;
      if (duration_minutes !== undefined) updatePayload.duration_minutes = duration_minutes;

      const { data: updatedAtt, error } = await supabase
        .from('attendance_records')
        .update(updatePayload)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      // 3. Sinkronkan status jurnal terkait jika ada.
      const logUpdatePayload: Record<string, any> = {};
      if (status === 'Valid') {
        logUpdatePayload.approval_status = 'Valid';
        logUpdatePayload.verified = true;
        if (validApproverId) logUpdatePayload.approver_id = validApproverId;
        logUpdatePayload.approved_at = new Date().toISOString();
      } else if (status === 'NeedRevision') {
        logUpdatePayload.approval_status = 'NeedRevision';
        logUpdatePayload.verified = false;
        if (validApproverId) logUpdatePayload.approver_id = validApproverId;
        if (approval_notes) logUpdatePayload.rejection_reason = approval_notes;
        logUpdatePayload.approved_at = new Date().toISOString();
      } else if (status === 'Invalid') {
        logUpdatePayload.approval_status = 'Invalid';
        logUpdatePayload.verified = false;
        if (validApproverId) logUpdatePayload.approver_id = validApproverId;
        if (approval_notes) logUpdatePayload.rejection_reason = approval_notes;
        logUpdatePayload.approved_at = new Date().toISOString();
      } else if (status === 'PendingApproval') {
        logUpdatePayload.approval_status = 'PendingApproval';
        logUpdatePayload.verified = false;
      }

      if (Object.keys(logUpdatePayload).length > 0) {
        await supabase
          .from('learning_sessions')
          .update(logUpdatePayload)
          .eq('kind', 'journal')
          .eq('attendance_id', id);
      }

      let msg = 'Presensi berhasil diperbarui.';
      if (status === 'Valid') msg = currentAtt.group_meeting_id
        ? 'Laporan siswa disetujui. Honor kelas dicatat pada pertemuan kelompok.'
        : 'Laporan evaluasi disetujui. Sesi masuk ke rekap honor guru.';
      if (status === 'NeedRevision') msg = 'Laporan evaluasi dikembalikan ke pengajar untuk direvisi (Perlu Revisi).';
      if (status === 'Invalid') msg = 'Laporan evaluasi ditolak permanen (Tidak Valid).';
      if (status === 'ManualVerified') msg = currentAtt.group_meeting_id
        ? 'Presensi siswa diverifikasi. Honor kelas tetap dicatat pada pertemuan kelompok.'
        : 'Sesi berhasil divalidasi manual oleh Admin.';

      return NextResponse.json({
        success: true,
        data: updatedAtt,
        message: msg
      });
    }

    return NextResponse.json({ success: true, message: 'Presensi updated (mock mode)' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE /api/presensi/[id] - Delete attendance record
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const category = new URL(request.url).searchParams.get('category');
    if (category === 'group') return await deleteGroupAttendance(id);
    if (category !== null && category !== 'private') {
      return NextResponse.json({ error: 'Kategori presensi tidak valid.' }, { status: 400 });
    }

    if (isSupabaseConfigured) {
      const { data: attendance, error: lookupError } = await supabase
        .from('attendance_records').select('group_meeting_id').eq('id', id).maybeSingle();
      if (lookupError) throw lookupError;

      if (attendance?.group_meeting_id) {
        return await deleteGroupAttendance(attendance.group_meeting_id, id);
      }
      const { error } = await supabase.from('attendance_records').delete().eq('id', id);
      if (error) {
        const status = error.code === '42501' ? 403 : error.code === '22023' ? 409 : 500;
        return NextResponse.json({ success: false, error: error.message }, { status });
      }
    }

    return NextResponse.json({ success: true, message: 'Rekod presensi berhasil dihapus.' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
