import Image from 'next/image';
import React from 'react';
import Link from 'next/link';
import { Menu } from 'lucide-react';
import { useUIStore } from '@/stores/useUIStore';
import { CheckInTimerClock } from '../molecules/CheckInTimerClock';
import { UserProfileDropdown } from '../molecules/UserProfileDropdown';

export const Navbar: React.FC = () => {
  const { toggleSidebar } = useUIStore();

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-8 py-3.5 sm:py-4 transition-all shadow-2xs">
      <div className="flex items-center justify-between gap-3 sm:gap-6">
        {/* Brand & Sidebar Toggle */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            onClick={toggleSidebar}
            className="p-2.5 rounded-2xl text-slate-700 hover:bg-slate-100 transition lg:hidden cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            <Menu className="w-6 h-6" />
          </button>

          <Link href="/" aria-label="Sahabat Tumbuh — Beranda" className="shrink-0">
            <Image src="/logo.png" alt="" width={642} height={548} sizes="40px" className="h-10 w-auto min-[380px]:hidden" />
            <Image src="/logo-with-name.png" alt="" width={1600} height={702} sizes="(min-width: 640px) 128px, 101px" className="hidden h-11 w-auto min-[380px]:block sm:h-14" />
          </Link>
        </div>

        {/* Center: Real-time Active Timer (Desktop & Tablet) */}
        <div className="hidden lg:block">
          <CheckInTimerClock />
        </div>

        {/* Right: User Profile Dropdown (Clean, no extra login button) */}
        <div className="flex items-center gap-3 sm:gap-4">
          <UserProfileDropdown />
        </div>
      </div>
    </header>
  );
};
