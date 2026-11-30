import GasExactShell from '@/components/GasExactShell';

export const dynamic = 'force-dynamic';

export default async function OrdersTabPage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  const t = (type || '').toLowerCase();
  const initialTab = t === 'offline' ? 'orderOffline' : t === 'makloon' ? 'orderMakloon' : 'orderOnline';
  return <GasExactShell initialTab={initialTab} />;
}