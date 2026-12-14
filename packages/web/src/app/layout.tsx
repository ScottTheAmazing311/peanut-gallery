import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Navbar } from '@/components/Navbar';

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
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#0d0c11] text-[#f7f3ea] antialiased selection:bg-[#e8a838]/30 selection:text-[#f7f3ea]">
        <Navbar />
        <div className="pt-16 pb-20 sm:pb-0">{children}</div>
      </body>
    </html>
  );
}
