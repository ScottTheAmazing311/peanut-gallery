import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Navbar } from '@/components/Navbar';

const displayFont = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
});

const bodyFont = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
});

const monoFont = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Peanut Gallery — Talk Over the Movie',
  description:
    'Grab the balcony seats. Sync Netflix, Plex, or YouTube with friends and pop live commentary bubbles right over the movie.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Peanut Gallery',
  },
};

export const viewport: Viewport = {
  themeColor: '#0d0c11',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <body className="min-h-screen bg-[#0d0c11] text-[#f7f3ea] antialiased selection:bg-[#e8a838]/30 selection:text-[#f7f3ea]">
        <Navbar />
        <div className="pt-16 pb-20 sm:pb-0">{children}</div>
      </body>
    </html>
  );
}
