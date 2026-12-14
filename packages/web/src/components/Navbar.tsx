'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getLocalProfile, type LocalUserProfile } from '@/lib/store';

const NAV_LINKS = [
  { href: '/browse', label: 'Browse' },
  { href: '/watch/track-2001-kubrick', label: 'Watch' },
  { href: '/party', label: 'Party' },
  { href: '/studio', label: 'Studio' },
];

export function Navbar() {
  const pathname = usePathname();
  const [profile, setProfile] = useState<LocalUserProfile | null>(null);

  useEffect(() => {
    setProfile(getLocalProfile());
    const onStorage = () => setProfile(getLocalProfile());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [pathname]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 h-14 border-b border-[#1f1f24] bg-[#0b0b0d]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#f5f2eb]">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="2" y="3.5" width="16" height="11" rx="2.5" stroke="#e8a838" strokeWidth="1.6" />
              <path d="M6.5 17.5 10 14.5h3.5" stroke="#e8a838" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Peanut Gallery</span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            {NAV_LINKS.map((item) => {
              const active =
                pathname === item.href ||
                (item.href.startsWith('/watch') && pathname.startsWith('/watch')) ||
                (item.href === '/party' && pathname.startsWith('/party'));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                    active
                      ? 'text-[#f5f2eb] font-medium'
                      : 'text-[#8e8c87] hover:text-[#f5f2eb]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <Link
          href="/auth"
          className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-[#a6a39d] transition-colors hover:text-[#f5f2eb]"
        >
          {profile ? (
            <>
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: profile.accent_color }}
              />
              <span>{profile.display_name}</span>
            </>
          ) : (
            <span>Sign in</span>
          )}
        </Link>
      </div>

      {/* Compact Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-4 border-t border-[#1f1f24] bg-[#0b0b0d]/95 backdrop-blur-md sm:hidden">
        {NAV_LINKS.map((item) => {
          const active =
            pathname === item.href ||
            (item.href.startsWith('/watch') && pathname.startsWith('/watch')) ||
            (item.href === '/party' && pathname.startsWith('/party'));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`py-3 text-center text-xs font-medium ${
                active ? 'text-[#e8a838]' : 'text-[#8e8c87]'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
