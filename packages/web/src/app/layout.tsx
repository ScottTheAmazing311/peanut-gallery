import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Peanut Gallery',
  description: 'MST3K meets Pop Up Video — overlay commentary on streaming video',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-gray-950 text-white antialiased">{children}</body>
    </html>
  );
}
