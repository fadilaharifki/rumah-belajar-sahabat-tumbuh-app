import { NextResponse } from 'next/server';
import { getSessionClient } from '@/lib/serverAuth';

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

const DEFAULT_ADMIN_ROLE_UUID = '11111111-1111-1111-1111-000000000001';
const DEFAULT_TEACHER_ROLE_UUID = '22222222-2222-2222-2222-000000000002';
const DEFAULT_PARENT_ROLE_UUID = '33333333-3333-3333-3333-000000000003';
const DEFAULT_STAFF_ROLE_UUID = '44444444-4444-4444-4444-000000000004';

// GET /api/auth/me - Fetch user profile & permissions per browser session (Zero cross-browser leaks!)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const paramEmail = searchParams.get('email')?.toLowerCase().trim();

    if (!isSupabaseConfigured) {
      return NextResponse.json({
        success: true,
        user: {
          id: 'admin-1',
          full_name: 'Ibu Nurul (Pemilik / Admin)',
          email: paramEmail || 'admin@sahabattumbuh.com',
          role: paramEmail?.includes('wali') ? 'parent' : paramEmail?.includes('guru') ? 'teacher' : 'admin',
          role_id: DEFAULT_ADMIN_ROLE_UUID,
          avatar_url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80'
        },
        permissions: ['ALL_ACCESS']
      });
    }

    const client = await getSessionClient();
    const { data: auth } = await client?.auth.getUser() ?? {};
    if (!client || !auth?.user) {
      return NextResponse.json({ success: false, error: 'Sesi login tidak valid.' }, { status: 401 });
    }

    const { data: dbUser, error: userError } = await client.from('users')
      .select('id, role_id, full_name, avatar_url, category, status, roles(name)')
      .eq('auth_user_id', auth.user.id).maybeSingle();
    if (userError) throw userError;
    if (!dbUser || dbUser.status !== 'Aktif') {
      return NextResponse.json({ success: false, error: 'Akun aktif diperlukan.' }, { status: 403 });
    }

    const { role_id: roleId, category } = dbUser;
    const supaEmail = auth.user.email;
    const fullName = dbUser.full_name || supaEmail || 'Pengguna Sahabat Tumbuh';
    const avatarUrl = dbUser.avatar_url || '';
    const [{ data: teacherData }, { data: parentData }] = await Promise.all([
      client.from('teachers').select('id').eq('user_id', dbUser.id).order('id').limit(1).maybeSingle(),
      client.from('parents').select('id').eq('user_id', dbUser.id).order('id').limit(1).maybeSingle(),
    ]);

    // Determine user role string
    let roleStr: 'admin' | 'staff' | 'teacher' | 'parent' = 'admin';
    if (roleId === DEFAULT_ADMIN_ROLE_UUID || category === 'Pemilik') roleStr = 'admin';
    else if (roleId === DEFAULT_STAFF_ROLE_UUID || category === 'Staff') roleStr = 'staff';
    else if (roleId === DEFAULT_PARENT_ROLE_UUID || category === 'Wali') roleStr = 'parent';
    else if (roleId === DEFAULT_TEACHER_ROLE_UUID || category === 'Guru') roleStr = 'teacher';

    // Fetch role name
    const role = Array.isArray(dbUser.roles) ? dbUser.roles[0] : dbUser.roles;
    let roleName = role?.name;
    if (!roleName && roleId) {
      if (roleId === '55555555-5555-5555-5555-000000000005') roleName = 'Guru Senior / Koordinator';
      else if (roleId === DEFAULT_ADMIN_ROLE_UUID) roleName = 'Pemilik / Admin Utama';
      else if (roleId === DEFAULT_TEACHER_ROLE_UUID) roleName = 'Pengajar / Guru';
      else if (roleId === DEFAULT_PARENT_ROLE_UUID) roleName = 'Wali Siswa / Orang Tua';
      else if (roleId === DEFAULT_STAFF_ROLE_UUID) roleName = 'Staff Administrasi';
    }

    // Fetch active permissions for this role
    const { data: rolePerms, error: permissionsError } = roleId
      ? await client.from('role_permissions').select('permission_key').eq('role_id', roleId)
      : { data: [], error: null };
    if (permissionsError) throw permissionsError;
    const permissions = (rolePerms ?? []).map((permission) => permission.permission_key);

    return NextResponse.json({
      success: true,
      user: {
        id: auth.user.id,
        full_name: fullName,
        email: supaEmail ?? '',
        role: roleStr,
        role_id: roleId,
        role_name: roleName,
        teacher_id: teacherData?.id,
        parent_id: parentData?.id,
        avatar_url: avatarUrl
      },
      permissions
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Gagal memuat profil pengguna.' }, { status: 500 });
  }
}
