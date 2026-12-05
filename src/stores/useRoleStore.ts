import { create } from 'zustand';

export interface PermissionItem {
  key: string;
  label: string;
  group: string;
}

export type RolePermission = PermissionItem;

export interface RoleItem {
  id: string;
  name: string;
  description: string;
  permissions: string[]; // List of permission keys
}

export const ALL_CRUD_PERMISSIONS: PermissionItem[] = [
  // Dashboard
  { key: 'dashboard:read', label: 'Read (Melihat Dashboard Utama)', group: 'Dashboard Utama' },

  // Presensi & Check-In
  { key: 'attendance:read', label: 'Read (Melihat Lembar Presensi)', group: 'Presensi & Check-In' },
  { key: 'attendance:create', label: 'Create (Check-In Presensi & Isi Evaluasi)', group: 'Presensi & Check-In' },
  { key: 'attendance:update', label: 'Update (Mengedit Status Presensi)', group: 'Presensi & Check-In' },
  { key: 'attendance:approve', label: 'Approve (Menyetujui & Memvalidasi Laporan Evaluasi)', group: 'Presensi & Check-In' },
  { key: 'attendance:delete', label: 'Delete (Menghapus Data Presensi)', group: 'Presensi & Check-In' },
  { key: 'attendance:bypass_schedule', label: 'Bypass (Bypass Jadwal & Bebas Waktu Check-In)', group: 'Presensi & Check-In' },

  // Jadwal Ngajar
  { key: 'schedules:read', label: 'Read (Melihat Jadwal Ngajar)', group: 'Jadwal Ngajar & Sesi' },
  { key: 'schedules:create', label: 'Create (Menambah Sesi Jadwal Baru)', group: 'Jadwal Ngajar & Sesi' },
  { key: 'schedules:update', label: 'Update (Mengedit Jam & Pengajar)', group: 'Jadwal Ngajar & Sesi' },
  { key: 'schedules:delete', label: 'Delete (Menghapus Sesi Jadwal)', group: 'Jadwal Ngajar & Sesi' },

  // Kelompok
  { key: 'groups:read', label: 'Melihat Daftar dan Detail Kelompok', group: 'Kelompok' },
  { key: 'groups:create', label: 'Menambah Kelompok', group: 'Kelompok' },
  { key: 'groups:update', label: 'Mengelola Anggota Kelompok', group: 'Kelompok' },
  { key: 'groups:soft_delete', label: 'Arsipkan Kelompok (Soft Delete)', group: 'Kelompok' },

  // Guru
  { key: 'teachers:list', label: 'Melihat daftar guru', group: 'Data Guru / Pengajar' },
  { key: 'teachers:read', label: 'Melihat detail guru', group: 'Data Guru / Pengajar' },
  { key: 'teachers:read_own', label: 'Melihat profil guru sendiri', group: 'Data Guru / Pengajar' },
  { key: 'teachers:create', label: 'Create (Menambah Guru Baru)', group: 'Data Guru / Pengajar' },
  { key: 'teachers:update', label: 'Update (Mengedit Data Guru)', group: 'Data Guru / Pengajar' },
  { key: 'teachers:delete', label: 'Delete (Menghapus Data Guru)', group: 'Data Guru / Pengajar' },

  // Siswa
  { key: 'students:read', label: 'Read (Melihat Data Siswa)', group: 'Data Siswa' },
  { key: 'students:create', label: 'Create (Menambah Siswa Baru)', group: 'Data Siswa' },
  { key: 'students:update', label: 'Update (Mengedit Data & Catatan Progress)', group: 'Data Siswa' },
  { key: 'students:delete', label: 'Delete (Menghapus Data Siswa)', group: 'Data Siswa' },

  // Wali
  { key: 'parents:read', label: 'Read (Melihat Data Wali)', group: 'Data Wali Siswa' },
  { key: 'parents:create', label: 'Create (Menambah Wali Baru)', group: 'Data Wali Siswa' },
  { key: 'parents:update', label: 'Update (Mengedit Data Wali)', group: 'Data Wali Siswa' },
  { key: 'parents:delete', label: 'Delete (Menghapus Data Wali)', group: 'Data Wali Siswa' },

  // Staff
  { key: 'staff:read', label: 'Read (Melihat Data Staff)', group: 'Data Staff Management' },
  { key: 'staff:create', label: 'Create (Menambah Staff Baru)', group: 'Data Staff Management' },
  { key: 'staff:update', label: 'Update (Mengedit Data Staff)', group: 'Data Staff Management' },
  { key: 'staff:delete', label: 'Delete (Menghapus Data Staff)', group: 'Data Staff Management' },

  // Payroll
  { key: 'payroll:read', label: 'Read (Melihat Rekap Payroll)', group: 'Penggajian & Keuangan' },
  { key: 'payroll:export', label: 'Export (Export Laporan PDF)', group: 'Penggajian & Keuangan' },

  { key: 'settings:manage_ai_credentials', label: 'Ganti API Key AI', group: 'Pengaturan Aplikasi' },
  { key: 'settings:manage', label: 'Kelola Pengaturan Aplikasi', group: 'Pengaturan Aplikasi' },
  { key: 'report_deliveries:read', label: 'Lihat antrean dan riwayat pengiriman', group: 'Pengiriman Laporan' },
  { key: 'report_deliveries:manage', label: 'Kelola draf laporan WhatsApp', group: 'Pengiriman Laporan' },
  { key: 'report_deliveries:send', label: 'Kirim laporan ke WhatsApp', group: 'Pengiriman Laporan' },
  { key: 'whatsapp:manage', label: 'Kelola WhatsApp', group: 'WhatsApp' },

  // Roles & RBAC Management
  { key: 'roles:manage', label: 'Manage (Atur Role & Ability)', group: 'Manajemen Peran (RBAC)' }
];

export interface RoleStoreState {
  roles: RoleItem[];
  addRole: (role: Omit<RoleItem, 'id'>) => void;
  deleteRole: (roleId: string) => void;
  updateRole: (roleId: string, data: { name?: string; description?: string; permissions?: string[] }) => void;
  updateRolePermissions: (roleId: string, permissions: string[]) => void;
  togglePermission: (roleId: string, permissionKey: string) => void;
}

export const useRoleStore = create<RoleStoreState>((set) => ({
  roles: [
    {
      id: '11111111-1111-1111-1111-000000000001',
      name: 'Pemilik / Admin Utama',
      description: 'Akses penuh tanpa batas ke seluruh modul & manajemen peran',
      permissions: ALL_CRUD_PERMISSIONS.map((p) => p.key)
    },
    {
      id: '22222222-2222-2222-2222-000000000002',
      name: 'Pengajar / Guru Pendamping',
      description: 'Bisa melihat dashboard, presensi, jadwal, data guru & siswa, serta menginput jurnal catatan sesi',
      permissions: ['dashboard:read', 'attendance:read', 'attendance:create', 'schedules:read', 'schedules:create', 'teachers:read_own', 'students:read', 'students:create', 'students:update', 'parents:read']
    },
    {
      id: '55555555-5555-5555-5555-000000000005',
      name: 'Guru Senior / Koordinator',
      description: 'Pengajar senior yang bertugas mengajar sekaligus memverifikasi & approval laporan evaluasi guru junior',
      permissions: ['dashboard:read', 'attendance:read', 'attendance:create', 'attendance:approve', 'schedules:read', 'schedules:create', 'teachers:list', 'teachers:read', 'students:read', 'students:create', 'students:update', 'parents:read']
    },
    {
      id: '33333333-3333-3333-3333-000000000003',
      name: 'Wali Siswa / Orang Tua',
      description: 'Akses terbatas untuk melihat dashboard, jadwal & catatan hasil belajar anak',
      permissions: ['dashboard:read', 'attendance:read', 'schedules:read', 'students:read']
    },
    {
      id: '44444444-4444-4444-4444-000000000004',
      name: 'Staff Administrasi & Keuangan',
      description: 'Dapat mengelola rekap penggajian guru & data staff',
      permissions: ['dashboard:read', 'teachers:list', 'teachers:read', 'staff:read', 'payroll:read', 'payroll:export']
    }
  ],

  addRole: (newRole) => {
    const roleId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `role-${Date.now()}`;
    set((state) => ({
      roles: [...state.roles, { ...newRole, id: roleId }]
    }));
  },

  deleteRole: (roleId) => {
    set((state) => ({
      roles: state.roles.filter((r) => r.id !== roleId)
    }));
  },

  updateRole: (roleId, data) => {
    set((state) => ({
      roles: state.roles.map((r) =>
        r.id === roleId
          ? {
              ...r,
              name: data.name ?? r.name,
              description: data.description ?? r.description,
              permissions: data.permissions ?? r.permissions
            }
          : r
      )
    }));
  },

  updateRolePermissions: (roleId, permissions) => {
    set((state) => ({
      roles: state.roles.map((r) =>
        r.id === roleId || (r.id === '11111111-1111-1111-1111-000000000001' && roleId === 'role-admin')
          ? { ...r, permissions }
          : r
      )
    }));
  },

  togglePermission: (roleId, permissionKey) => {
    set((state) => ({
      roles: state.roles.map((r) => {
        if (r.id !== roleId) return r;
        const exists = r.permissions.includes(permissionKey);
        const newPerms = exists
          ? r.permissions.filter((p) => p !== permissionKey)
          : [...r.permissions, permissionKey];
        return { ...r, permissions: newPerms };
      })
    }));
  }
}));
