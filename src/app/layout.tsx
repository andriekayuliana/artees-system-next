import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ARTEES BUSINESS MANAGEMENT SYSTEM',
  description: 'ARTEES Business Management System — Neon PostgreSQL Edition',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
