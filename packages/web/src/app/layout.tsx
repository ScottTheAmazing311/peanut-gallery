import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'Peanut Gallery — Synced Movie Commentary',
  description:
    'Overlay synced audio and pop-up commentary on streaming movies, or watch together in a synced room.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Peanut Gallery',
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0b0d',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0b0b0d] text-[#f5f2eb] antialiased selection:bg-[#e8a838]/25 selection:text-[#f5f2eb]">
        <Navbar />
        <div className="pt-14 pb-16 sm:pb-0">{children}</div>
      </body>
    </html>
  );
}
