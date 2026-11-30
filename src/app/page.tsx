import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const r = user.role.toUpperCase();
  if (r === 'SUBLIM' || r === 'QC' || r === 'PACKING') {
    redirect('/worksheet');
  }
  if (r === 'CUTTING') {
    redirect('/cutting');
  }
  redirect('/dashboard');
}
