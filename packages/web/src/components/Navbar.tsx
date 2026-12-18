'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getLocalProfile, type LocalUserProfile } from '@/lib/store';

const NAV_LINKS = [
  { href: '/party', label: 'Watch Party' },
  { href: '/browse', label: 'Tracks' },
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

  function isLinkActive(href: string) {
    if (href === '/party') return pathname.startsWith('/party');
    if (href === '/browse') {
      return (
        pathname.startsWith('/browse') ||
        pathname.startsWith('/watch') ||
        pathname.startsWith('/movie') ||
        pathname.startsWith('/track')
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 h-16 border-b border-[#252330] bg-[#0d0c11]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-7">
            <Link
              href="/"
              className="group flex items-center gap-2.5 text-[#f7f3ea]"
            >
              <img
                src="/logo.png"
                alt="Peanut Gallery"
                width={34}
                height={34}
                className="h-8.5 w-8.5 rounded-lg object-cover ring-1 ring-[#e8a838]/30 transition-transform group-hover:-rotate-3"
              />
              <span className="font-display text-[17px] font-bold tracking-tight">
                Peanut <span className="text-[#e8a838]">Gallery</span>
              </span>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {NAV_LINKS.map((item) => {
                const active = isLinkActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#201e29] text-[#f7f3ea]'
                        : 'text-[#9e9a92] hover:bg-[#16151c] hover:text-[#f7f3ea]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/install"
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  pathname.startsWith('/install')
                    ? 'bg-[#201e29] text-[#f7f3ea]'
                    : 'text-[#9e9a92] hover:bg-[#16151c] hover:text-[#f7f3ea]'
                }`}
              >
                Get the extension
              </Link>
            </nav>
          </div>

          <Link
            href="/auth"
            className="inline-flex items-center gap-2 rounded-full border border-[#292734] bg-[#16151c] px-3 py-1.5 text-xs font-medium text-[#d6d1c7] transition-colors hover:border-[#3e3b4f] hover:text-[#f7f3ea]"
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
      </header>

      {/* Compact 3-Tab Mobile Bottom Bar (sibling of header so backdrop-blur never traps fixed positioning) */}
      <nav className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 border-t border-[#252330] bg-[#0d0c11]/95 backdrop-blur-md sm:hidden">
        {NAV_LINKS.map((item) => {
          const active = isLinkActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`py-3.5 text-center text-xs font-semibold transition-colors ${
                active ? 'text-[#e8a838]' : 'text-[#9e9a92]'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
