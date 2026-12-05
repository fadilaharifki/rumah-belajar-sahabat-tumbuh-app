import Image from 'next/image';
import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarDays,
  Calculator,
  Users,
  UsersRound,
  GraduationCap,
  ShieldCheck,
  UserCheck,
  HeartHandshake,
  Settings,
  MessageCircle,
  UserCog,
  Camera,
  ClipboardCheck,
  ChevronDown,
  ChevronLeft,
  X,
  type LucideIcon
} from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAbility } from '@/hooks/useAbility';

type NavigationSection = {
  label: string | null;
  items: {
    name: string;
    href: string;
    icon: LucideIcon;
    isVisible: boolean;
    exact?: boolean;
  }[];
};

export const Sidebar: React.FC = () => {
  const pathname = usePathname();
  const { isSidebarOpen, isSidebarCollapsed, toggleSidebar, closeSidebar, toggleSidebarCollapse } = useUIStore();
  const { can } = useAbility();
  const { user } = useAuthStore();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  const canApprove = can('approve', 'attendance');

  const isRouteActive = (currentPath: string, { href, exact }: NavigationSection['items'][number]) => {
    if (exact || href === '/') return currentPath === href;
    return currentPath === href || currentPath.startsWith(href + '/');
  };

  const navigation: NavigationSection[] = [
    {
      label: null,
      items: [
        { name: 'Dashboard', href: '/', icon: LayoutDashboard, isVisible: can('read', 'dashboard') },
      ],
    },
    {
      label: 'Kegiatan Belajar',
      items: [
        { name: 'Jadwal Ngajar', href: '/schedules', icon: CalendarDays, isVisible: can('read', 'schedules') },
        { name: 'Presensi Check-In', href: '/attendance', icon: Camera, isVisible: can('read', 'attendance') },
        { name: 'Approval Evaluasi', href: '/approval', icon: ClipboardCheck, isVisible: canApprove },
        { name: 'Pengiriman Laporan', href: '/report-deliveries', icon: MessageCircle, isVisible: can('read', 'report_deliveries') },
      ],
    },
    {
      label: 'Data Master',
      items: [
        { name: 'Siswa', href: '/students', icon: GraduationCap, isVisible: can('read', 'students') },
        { name: 'Wali Siswa', href: '/parents', icon: HeartHandshake, isVisible: can('read', 'parents') },
        { name: 'Guru', href: '/teachers', icon: UserCheck, isVisible: can('list', 'teachers') || Boolean(user?.teacher_id && can('read_own', 'teachers')) },
        { name: 'Staf', href: '/staff', icon: Users, isVisible: can('read', 'staff') },
        { name: 'Kelompok', href: '/groups', icon: UsersRound, isVisible: can('read', 'groups') },
      ],
    },
    {
      label: 'Keuangan',
      items: [
        { name: 'Rekap Penggajian', href: '/payroll', icon: Calculator, isVisible: can('read', 'payroll') },
      ],
    },
    {
      label: 'Administrasi',
      items: [
        { name: 'Data Pengguna', href: '/users', icon: UserCog, isVisible: can('manage', 'roles') },
        { name: 'Manajemen Peran', href: '/roles', icon: ShieldCheck, isVisible: can('manage', 'roles') },
      ],
    },
    {
      label: 'Setting',
      items: [
        { name: 'Pengaturan Profil', href: '/settings', icon: Settings, isVisible: true, exact: true },
        { name: 'Pengaturan Aplikasi', href: '/settings/app', icon: Settings, isVisible: can('manage', 'settings') },
        { name: 'WhatsApp', href: '/settings/whatsapp', icon: MessageCircle, isVisible: can('manage', 'whatsapp') },
      ],
    },
  ];

  const visibleSections = navigation
    .map((section) => ({ ...section, items: section.items.filter((item) => item.isVisible) }))
    .filter((section) => section.items.length > 0);

  return (
    <>
      {/* Backdrop overlay for mobile screen */}
      {isSidebarOpen && (
        <div
          onClick={toggleSidebar}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 bg-white border-r border-slate-200/80 p-3 transition-[width,translate] duration-300 ease-in-out motion-reduce:transition-none lg:translate-x-0 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
          } ${isSidebarCollapsed ? 'w-20' : 'w-64'} flex flex-col justify-between`}
      >
        <div className="min-h-0 overflow-x-hidden overflow-y-auto">
          {/* Header Brand & Collapse Button */}
          <div className="mb-4 flex h-16 items-center justify-between p-2">
            <div
              aria-hidden={isSidebarCollapsed}
              className={`overflow-hidden transition-[width,opacity,translate] duration-300 ease-in-out motion-reduce:transition-none ${isSidebarCollapsed
                ? 'w-0 -translate-x-2 opacity-0'
                : 'w-28 translate-x-0 opacity-100'}`}
            >
              <Image src="/logo-with-name.png" alt="Sahabat Tumbuh" width={1600} height={702}
                sizes="110px" className="h-12 w-28 max-w-none object-contain" />
            </div>

            {/* Desktop Collapse Toggle Button */}
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              aria-expanded={!isSidebarCollapsed}
              aria-label={isSidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
              className="mx-auto hidden shrink-0 cursor-pointer rounded-xl bg-slate-100 p-1.5 text-slate-600 transition-colors hover:bg-emerald-50 hover:text-emerald-700 lg:flex"
              title={isSidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
            >
              <ChevronLeft aria-hidden="true" className={`h-4 w-4 transition-transform duration-300 motion-reduce:transition-none ${isSidebarCollapsed ? 'rotate-180' : ''}`} />
            </button>

            {/* Mobile Close Button */}
            <button onClick={toggleSidebar} className="p-1.5 rounded-lg hover:bg-slate-100 lg:hidden cursor-pointer">
              <X className="w-5 h-5 text-slate-500" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav aria-label="Navigasi utama" className="space-y-3">
            {visibleSections.map(({ label, items }, index) => {
              const isOpen = !label || isSidebarCollapsed || Boolean(openSections[label]);
              const hasActiveRoute = items.some((item) => isRouteActive(pathname, item));
              const sectionId = `sidebar-section-${items[0].href.slice(1)}`;
              return (
                <div
                  key={label ?? 'dashboard'}
                  role={label ? 'group' : undefined}
                  aria-label={label ?? undefined}
                  className={`transition-[padding,border-color] duration-300 ease-in-out motion-reduce:transition-none ${index > 0
                    ? isSidebarCollapsed ? 'border-t border-slate-200 pt-3' : 'border-t border-transparent'
                    : ''}`}
                >
                  {label && (
                    <div inert={isSidebarCollapsed} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${isSidebarCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}>
                      <div className="min-h-0 overflow-hidden">
                        <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-controls={sectionId}
                            onClick={() => setOpenSections((current) => ({
                              ...current,
                              [label]: !current[label],
                            }))}
                            className={`flex w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-slate-100 ${hasActiveRoute ? 'text-emerald-700' : 'text-slate-500'}`}
                          >
                            {label}
                            <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${isOpen ? '' : '-rotate-90'}`} />
                        </button>
                      </div>
                    </div>
                  )}
                  <div id={sectionId} inert={!isOpen}
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="min-h-0 space-y-1 overflow-hidden">

                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive = isRouteActive(pathname, item);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={() => closeSidebar()}
                            aria-label={item.name}
                            title={isSidebarCollapsed ? item.name : undefined}
                            className={`flex items-center gap-3 overflow-hidden rounded-xl py-3 text-xs font-semibold transition-[padding,background-color,color,box-shadow] duration-300 ease-in-out motion-reduce:transition-none ${isActive
                              ? 'bg-emerald-600 text-amber-300 shadow-md shadow-emerald-200 font-semibold'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                              } ${isSidebarCollapsed ? 'px-4.5' : 'px-3'}`}
                          >
                            <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-amber-300' : 'text-slate-400'}`} />
                            <span aria-hidden="true" className={`whitespace-nowrap transition-[opacity,translate] duration-300 ease-in-out motion-reduce:transition-none ${isSidebarCollapsed ? '-translate-x-2 opacity-0' : 'translate-x-0 opacity-100'}`}>
                              {item.name}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer Info */}
        <div className={`shrink-0 rounded-2xl border border-emerald-100 bg-emerald-50/80 text-center transition-[padding] duration-300 ease-in-out motion-reduce:transition-none ${isSidebarCollapsed ? 'p-2' : 'p-3.5'}`}>
          <HeartHandshake className="mx-auto h-5 w-5 text-emerald-600" />
          <div aria-hidden={isSidebarCollapsed}
            className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none ${isSidebarCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}>
            <div className="min-h-0 overflow-hidden whitespace-nowrap">
              <p className="mt-1 text-xs font-semibold text-emerald-900">Sahabat Tumbuh</p>
              <p className="text-[10px] font-medium text-emerald-700">Bulan Pendampingan / 2026</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
