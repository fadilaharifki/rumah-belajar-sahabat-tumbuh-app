import type { NextConfig } from "next";

const legacyPageRoutes = [
  ["/data-guru", "/teachers"],
  ["/data-siswa", "/students"],
  ["/data-staff", "/staff"],
  ["/data-wali", "/parents"],
  ["/data-pengguna", "/users"],
  ["/jadwal", "/schedules"],
  ["/kelompok", "/groups"],
  ["/penggajian", "/payroll"],
  ["/presensi", "/attendance"],
  ["/pengaturan", "/settings"],
  ["/manajemen-peran", "/roles"],
] as const;

const nextConfig: NextConfig = {
  redirects() {
    return legacyPageRoutes.map(([source, destination]) => ({
      source: `${source}/:path*`,
      destination: `${destination}/:path*`,
      permanent: true,
    }));
  },
};

export default nextConfig;
