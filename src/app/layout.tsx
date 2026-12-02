import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'ARTEES BUSINESS MANAGEMENT SYSTEM',
  description: 'ARTEES Business Management System — PostgreSQL VPS Edition',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ARTEES',
  },
  icons: {
    icon: '/gas/logo.svg',
    apple: '/gas/logo.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#4f46e5',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
