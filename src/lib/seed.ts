import { prisma } from './prisma';
import { hashGasPassword, ROLES } from './auth';

export async function ensureSeedUsers() {
  const count = await prisma.user.count();
  if (count > 0) return;

  const defaultPass = 'artees123';
  const defaultHash = hashGasPassword(defaultPass);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  await prisma.user.createMany({
    data: [
      { id: 'USR-0001', username: 'owner', passwordHash: defaultHash, loginPwdRef: defaultPass, namaLengkap: 'Owner Artees', nomorHp: '081234567890', departemen: 'Owner', role: ROLES.OWNER, status: 'Aktif', createdAt: now, lastLogin: '-' },
      { id: 'USR-0002', username: 'admin', passwordHash: defaultHash, loginPwdRef: defaultPass, namaLengkap: 'Admin Operasional', nomorHp: '081234567891', departemen: 'Admin', role: ROLES.ADMIN, status: 'Aktif', createdAt: now, lastLogin: '-' },
      { id: 'USR-0003', username: 'sublim', passwordHash: defaultHash, loginPwdRef: defaultPass, namaLengkap: 'Operator Printing', nomorHp: '081234567892', departemen: 'Printing Sublim', role: ROLES.SUBLIM, status: 'Aktif', createdAt: now, lastLogin: '-' },
      { id: 'USR-0004', username: 'cutting', passwordHash: defaultHash, loginPwdRef: defaultPass, namaLengkap: 'Operator Cutting', nomorHp: '081234567893', departemen: 'Cutting Bahan', role: ROLES.CUTTING, status: 'Aktif', createdAt: now, lastLogin: '-' },
      { id: 'USR-0005', username: 'qc', passwordHash: defaultHash, loginPwdRef: defaultPass, namaLengkap: 'Petugas QC Press', nomorHp: '081234567894', departemen: 'QC', role: ROLES.QC, status: 'Aktif', createdAt: now, lastLogin: '-' },
      { id: 'USR-0006', username: 'packing', passwordHash: defaultHash, loginPwdRef: defaultPass, namaLengkap: 'Petugas Packing', nomorHp: '081234567895', departemen: 'Pengiriman', role: ROLES.PACKING, status: 'Aktif', createdAt: now, lastLogin: '-' },
    ],
    skipDuplicates: true,
  });
}
