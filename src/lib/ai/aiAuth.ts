import { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { verifyGasToken } from '@/lib/gas-rpc/context';

export type AiSessionUser = {
  userId: string;
  username: string;
  namaLengkap: string;
  departemen: string;
  role: string;
};

export async function resolveAiSessionUser(req: NextRequest): Promise<AiSessionUser | null> {
  const cookieUser = await getCurrentUser();
  if (cookieUser && cookieUser.userId) {
    return cookieUser;
  }

  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const altHeader = req.headers.get('x-artees-token') || '';
  const token = bearer || altHeader;
  if (!token) return null;

  const verified = await verifyGasToken(token);
  if (!verified || !verified.userId) return null;
  return {
    userId: verified.userId,
    username: verified.username,
    namaLengkap: verified.namaLengkap,
    departemen: verified.departemen,
    role: verified.role,
  };
}
