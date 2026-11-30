import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

// Helper to get Indonesian day name and current time in Asia/Jakarta (WIB)
function getJakartaDateTime() {
  const now = new Date();
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const parts = dtf.formatToParts(now);
  const m: Record<string, string> = {};
  for (const p of parts) {
    m[p.type] = p.value;
  }
  const dateStr = `${m.year}-${m.month}-${m.day}`;
  const timeStr = `${m.hour}:${m.minute}`;

  // Get day of week in Indonesia
  const dateObj = new Date(`${dateStr}T12:00:00Z`);
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const dayName = dayNames[dateObj.getUTCDay()];

  return { dateStr, timeStr, dayName };
}

// GET /api/session-logs - List session logs
export async function GET() {
  if (!isSupabaseConfigured) {
    return NextResponse.json({ data: [] });
  }

  try {
    const { data, error } = await supabase
      .from('learning_sessions')
      .select('*, teachers!fk_session_logs_teacher(id, name, supervisor_id), students!fk_session_logs_student(id, name, grade), attendance_records!fk_session_logs_attendance(*)')
      .eq('kind', 'journal')
      .order('session_date', { ascending: false });

    if (error) throw error;
    return NextResponse.json({ data });
  } catch (err: any) {
    return NextResponse.json({ data: [], error: err.message }, { status: 500 });
  }
}

// POST /api/session-logs - Create or update a paired session log (Smart Upsert + Auto-Pairing with Strict Schedule & 23:59 Cutoff Validation)
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { 
      attendance_id, 
      teacher_id, 
      student_id, 
      session_number, 
      activities, 
      results_recommendations, 
      session_date
    } = body;

    if (!teacher_id || !student_id || !activities || !results_recommendations) {
      return NextResponse.json(
        { success: false, error: 'Guru, Siswa, Ringkasan Materi, dan Catatan Anak wajib diisi!' },
        { status: 400 }
      );
    }

    const { dateStr: todayWIB, timeStr: nowTimeWIB, dayName: currentDayName } = getJakartaDateTime();
    const sDate = session_date || todayWIB;
    let targetAttId = attendance_id;

    if (isSupabaseConfigured) {
      const sessionClient = await getSessionClient();
      const { data: auth } = await sessionClient?.auth.getUser() ?? {};
      if (!sessionClient || !auth?.user) {
        return NextResponse.json({ success: false, error: 'Silakan masuk kembali untuk mengisi jurnal.' }, { status: 401 });
      }

      const { data: profile, error: profileError } = await sessionClient.from('users')
        .select('role_id, category, status')
        .eq('auth_user_id', auth.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile || profile.status !== 'Aktif') {
        return NextResponse.json({ success: false, error: 'Akun aktif diperlukan untuk mengisi jurnal.' }, { status: 403 });
      }

      if (sDate > todayWIB) {
        return NextResponse.json({
          success: false,
          error: `Sesi belajar belum berlangsung! Anda tidak dapat mengisi evaluasi untuk tanggal di masa depan (${sDate}).`
        }, { status: 400 });
      }

      let attendanceQuery = sessionClient.from('attendance_records')
        .select('id, status, approval_notes, group_meeting_id')
        .eq('teacher_id', teacher_id)
        .eq('student_id', student_id)
        .eq('date', sDate);

      attendanceQuery = targetAttId ? attendanceQuery.eq('id', targetAttId) : attendanceQuery.limit(2);
      const { data: matches, error: attendanceError } = await attendanceQuery;
      if (attendanceError) throw attendanceError;
      if (matches.length > 1) {
        return NextResponse.json({ success: false, error: 'Ada beberapa pertemuan pada tanggal ini. Buka halaman Presensi dan pilih sesi untuk mengisi jurnal.' }, { status: 409 });
      }
      const [currentAtt] = matches;
      if (targetAttId && !currentAtt) {
        return NextResponse.json({ success: false, error: 'Presensi ini tidak sesuai dengan guru, siswa, dan tanggal jurnal.' }, { status: 400 });
      }

      targetAttId = currentAtt?.id;
      const isRevisionSession = currentAtt?.status === 'NeedRevision' ||
        (currentAtt?.status === 'Invalid' && Boolean(currentAtt.approval_notes));
      const canBypassSchedule = profile.category === 'Pemilik' || Boolean(
        profile.role_id && await checkServerPermission(profile.role_id, 'presensi:bypass_schedule', sessionClient)
      );

      if (!canBypassSchedule && !isRevisionSession) {
        // B. Cek batas jam 12 malam (lewat hari sDate < todayWIB)
        if (sDate < todayWIB) {
          return NextResponse.json(
            { 
              success: false, 
              error: `Batas waktu pengisian evaluasi untuk sesi tanggal ${sDate} telah berakhir (maksimal pukul 23:59 WIB pada hari jadwal belajar). Form terkunci.` 
            },
            { status: 400 }
          );
        }

        // Group attendance is linked to a meeting that has already started.
        if (!currentAtt?.group_meeting_id) {
          // C. Cek apakah hari ini siswa memang ada jadwal belajar aktif
          const { data: activeSchedules, error: scheduleError } = await sessionClient
            .from('schedules')
            .select('id, day_of_week, start_time, end_time, status')
            .eq('category', 'private')
            .eq('student_id', student_id)
            .eq('status', 'Aktif');
          if (scheduleError) throw scheduleError;

          const todaySchedule = (activeSchedules || []).find(
            (sc: any) => sc.day_of_week === currentDayName
          );

          if (!todaySchedule && (activeSchedules || []).length > 0) {
            const availableDays = activeSchedules?.map((sc: any) => sc.day_of_week).join(', ');
            return NextResponse.json(
              {
                success: false,
                error: `Siswa ini tidak memiliki jadwal belajar pada hari ini (${currentDayName}). Jadwal siswa: ${availableDays}. Laporan evaluasi hanya bisa disubmit pada hari jadwal siswa.`
              },
              { status: 400 }
            );
          }

          // D. Cek jam masuk (jangan submit sebelum jam sesi dimulai)
          if (todaySchedule?.start_time && nowTimeWIB < todaySchedule.start_time.substring(0, 5)) {
            return NextResponse.json(
              {
                success: false,
                error: `Sesi belajar belum dimulai (Jadwal hari ${currentDayName}: ${todaySchedule.start_time.substring(0, 5)} - ${todaySchedule.end_time?.substring(0, 5) || ''} WIB). Laporan evaluasi baru bisa disubmit saat jam belajar dimulai.`
              },
              { status: 400 }
            );
          }
        }
      }

      // 2. Ambil data atasan/supervisor guru yang bersangkutan
      const { data: teacherData } = await sessionClient
        .from('teachers')
        .select('supervisor_id')
        .eq('id', teacher_id)
        .maybeSingle();

      const approverId = teacherData?.supervisor_id || null;

      // 4. Cek apakah session log sudah ada sebelumnya (untuk di-update)
      let existingLog: any = null;

      if (targetAttId) {
        const { data: logByAtt } = await sessionClient
          .from('learning_sessions')
          .select('id')
          .eq('kind', 'journal')
          .eq('attendance_id', targetAttId)
          .maybeSingle();
        existingLog = logByAtt;
      }

      if (!existingLog && !currentAtt?.group_meeting_id) {
        const { data: logByTeacherStudentDate } = await sessionClient
          .from('learning_sessions')
          .select('id')
          .eq('kind', 'journal')
          .eq('teacher_id', teacher_id)
          .eq('student_id', student_id)
          .eq('session_date', sDate)
          .is('attendance_id', null)
          .maybeSingle();
        existingLog = logByTeacherStudentDate;
      }

      const payload = {
        kind: 'journal',
        attendance_id: targetAttId || null,
        teacher_id,
        student_id,
        session_number: session_number ? Number(session_number) : 1,
        activities,
        results_recommendations,
        session_date: sDate,
        approval_status: 'PendingApproval',
        approver_id: approverId,
        verified: false
      };

      let logData: any = null;

      if (existingLog) {
        const { data: updated, error: updateErr } = await sessionClient
          .from('learning_sessions')
          .update(payload)
          .eq('kind', 'journal')
          .eq('id', existingLog.id)
          .select()
          .single();

        if (updateErr) throw updateErr;
        logData = updated;
      } else {
        const { data: inserted, error: insertErr } = await sessionClient
          .from('learning_sessions')
          .insert([payload])
          .select()
          .single();

        if (insertErr) throw insertErr;
        logData = inserted;
      }

      // 5. Update status attendance_records ke 'PendingApproval'
      if (targetAttId) {
        await sessionClient
          .from('attendance_records')
          .update({ 
            status: 'PendingApproval',
            approved_by: approverId
          })
          .eq('id', targetAttId);
      }

      return NextResponse.json({
        success: true,
        data: logData,
        message: 'Laporan evaluasi belajar siswa berhasil disimpan! Status sesi kini Menunggu Approval dari Atasan.'
      });
    }

    return NextResponse.json({ success: true, message: 'Laporan disubmit (mock mode)' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
