import { prisma } from '@/lib/prisma';
import {
  GasUser,
  requireGasUser,
  isOwnerRole,
  isOwnerOrAdminRole,
  formatWibDateOnly,
  formatWibTimeOnly,
  formatWibCompactDate,
  makeRand3,
  logGasActivity,
} from './context';

async function ensureKaryawanSeeded() {
  const count = await prisma.karyawan.count();
  if (count > 0) return;
  const users = await prisma.user.findMany({ where: { status: 'Aktif' } });
  if (users.length === 0) return;
  await prisma.karyawan.createMany({
    data: users.map((u) => ({
      id: u.id,
      userIdRef: u.id,
      nama: u.namaLengkap || u.username,
      departemen: u.departemen || '-',
      jabatan: u.departemen || '-',
      jenisKelamin: 'Laki-laki',
      jenis: 'Tetap',
      noHp: u.nomorHp || '-',
      periodeGaji: 'Bulanan',
      gajiPokok: 0,
      uangMakan: 0,
      status: 'Aktif',
      isDeleted: false,
    })),
  });
}

export async function handleAbsenMasuk(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const todayStr = formatWibDateOnly();
  const timeStr = formatWibTimeOnly();
  const existing = await prisma.absensi.findFirst({ where: { karyawanId: user.userId, tanggal: todayStr } });
  if (existing) throw new Error(`Anda sudah melakukan Absen Masuk hari ini pada pukul ${existing.jamMasuk}`);

  const [hh, mm] = timeStr.split(':').map(Number);
  const totalMin = hh * 60 + mm;
  let status = 'Hadir';
  let menitTelat = 0;
  if (totalMin > 8 * 60 + 15) {
    status = 'Terlambat';
    menitTelat = totalMin - 8 * 60;
  }

  const absId = `ABS-${formatWibCompactDate()}-${Math.floor(Math.random() * 10000)}`;
  await prisma.absensi.create({
    data: {
      id: absId,
      karyawanId: user.userId,
      tanggal: todayStr,
      jamMasuk: timeStr,
      jamPulang: '-',
      status,
      menitTelat,
      keterangan: `Absen mandiri karyawan (${user.namaLengkap})`,
      dikoreksiOleh: '-',
      alasanKoreksi: '-',
    },
  });
  await logGasActivity(user.userId, user.username, 'Absen Masuk', 'HRD', absId, '-', `${status} (${timeStr})`, 'Presensi mandiri');
  return {
    success: true,
    message: `Absen Masuk berhasil dicatat pukul ${timeStr} (${status}${menitTelat > 0 ? `, Terlambat ${menitTelat} menit` : ''})`,
    status,
    jamMasuk: timeStr,
  };
}

export async function handleAbsenPulang(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const todayStr = formatWibDateOnly();
  const timeStr = formatWibTimeOnly();
  const existing = await prisma.absensi.findFirst({ where: { karyawanId: user.userId, tanggal: todayStr } });
  if (!existing) throw new Error('Anda belum melakukan Absen Masuk hari ini. Silakan Absen Masuk terlebih dahulu.');
  await prisma.absensi.update({ where: { id: existing.id }, data: { jamPulang: timeStr } });
  await logGasActivity(user.userId, user.username, 'Absen Pulang', 'HRD', user.userId, '-', timeStr, 'Presensi pulang');
  return { success: true, message: `Absen Pulang berhasil dicatat pukul ${timeStr}. Terima kasih atas kerja keras Anda hari ini!`, jamPulang: timeStr };
}

export async function handleGetAbsensiHistory(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const isPrivileged = isOwnerOrAdminRole(user.role) || user.role === 'HRD';
  const rows = await prisma.absensi.findMany({
    where: isPrivileged ? undefined : { karyawanId: user.userId },
    orderBy: { id: 'desc' },
  });
  return rows.map((r) => ({
    absensiId: r.id,
    karyawanId: r.karyawanId,
    tanggal: r.tanggal,
    jamMasuk: r.jamMasuk || '-',
    jamPulang: r.jamPulang || '-',
    status: r.status,
    menitTelat: r.menitTelat,
    keterangan: r.keterangan || '-',
  }));
}

export async function handleRecordLembur(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Lembur harus berdasarkan perintah Owner.');
  const todayStr = formatWibDateOnly();
  const lemburId = `LMB-${formatWibCompactDate()}-${Math.floor(Math.random() * 10000)}`;
  const jmlJam = parseFloat(payload.jumlahJam) || 0;
  const tarif = parseFloat(payload.tarifPerJam) || 13000;
  const total = Math.round(jmlJam * tarif);

  await prisma.lembur.create({
    data: {
      id: lemburId,
      karyawanId: payload.karyawanId,
      tanggal: payload.tanggal || todayStr,
      jmlJam,
      tarifSnap: tarif,
      totalNominal: total,
      instruksi: payload.instruksiOwner || 'Lembur arahan Owner untuk percepatan order',
      statusBayar: 'Belum Dibayar',
    },
  });
  await logGasActivity(user.userId, user.username, 'Input Lembur', 'HRD', lemburId, '-', `${jmlJam} Jam (Rp ${total})`, 'Lembur karyawan');
  return { success: true, message: `Catatan lembur ${jmlJam} jam (Rp ${total.toLocaleString('id-ID')}) berhasil disimpan!` };
}

export async function handleUpdateLembur(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') {
    throw new Error('Akses ditolak: Hanya Admin/Owner/HRD yang dapat mengedit data lembur.');
  }
  const lemburId = String(payload?.lemburId || '').trim();
  if (!lemburId) throw new Error('ID data lembur tidak valid.');
  const existing = await prisma.lembur.findUnique({ where: { id: lemburId } });
  if (!existing) throw new Error('Data lembur tidak ditemukan.');

  const parsedJam = parseFloat(payload.jumlahJam);
  const parsedTarif = parseFloat(payload.tarifPerJam);
  if (isNaN(parsedJam) || parsedJam < 0) throw new Error('Durasi lembur tidak valid.');
  if (isNaN(parsedTarif) || parsedTarif < 0) throw new Error('Tarif per jam tidak valid.');

  const jmlJam = Math.round(parsedJam * 100) / 100;
  const tarif = Math.round(parsedTarif);
  const total = Math.round(jmlJam * tarif);
  const instruksi =
    payload.instruksi !== undefined && String(payload.instruksi).trim() !== ''
      ? String(payload.instruksi).trim()
      : existing.instruksi;

  await prisma.lembur.update({
    where: { id: lemburId },
    data: {
      jmlJam,
      tarifSnap: tarif,
      totalNominal: total,
      instruksi,
    },
  });

  await logGasActivity(
    user.userId,
    user.username,
    'Edit Lembur',
    'HRD',
    lemburId,
    `${existing.jmlJam} Jam @ Rp ${existing.tarifSnap} (Rp ${Math.round(existing.totalNominal)})`,
    `${jmlJam} Jam @ Rp ${tarif} (Rp ${total})`,
    `Koreksi lembur (${existing.tanggal})`
  );
  return {
    success: true,
    message: `Data lembur berhasil diperbarui: ${jmlJam} jam × Rp ${tarif.toLocaleString('id-ID')} = Rp ${total.toLocaleString('id-ID')}`,
  };
}

export async function handleAjukanKasbon(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const todayStr = formatWibDateOnly();
  const kasbonId = `KSB-${formatWibCompactDate()}-${Math.floor(Math.random() * 10000)}`;
  const nominal = parseFloat(payload.nominal) || 0;

  await prisma.kasbon.create({
    data: {
      id: kasbonId,
      karyawanId: payload.karyawanId || user.userId,
      tanggal: todayStr,
      nominal,
      alasan: payload.alasan || '-',
      persetujuan: 'Menunggu Persetujuan',
      statusLunas: 'Belum Lunas',
      sisa: nominal,
    },
  });
  await logGasActivity(user.userId, user.username, 'Ajukan Kasbon', 'HRD', kasbonId, '-', `Rp ${nominal}`, payload.alasan || '');
  return { success: true, message: `Pengajuan kasbon Rp ${nominal.toLocaleString('id-ID')} telah dicatat dan menunggu persetujuan Owner.` };
}

export async function handleProsesKasbon(kasbonId: string, statusSetuju: boolean, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) throw new Error('Akses ditolak: Hanya Owner yang berhak menyetujui pengajuan kasbon.');
  const k = await prisma.kasbon.findUnique({ where: { id: kasbonId } });
  if (!k) throw new Error('Kasbon tidak ditemukan.');
  const statusText = statusSetuju ? 'Disetujui' : 'Ditolak';
  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();

  await prisma.$transaction([
    prisma.kasbon.update({ where: { id: kasbonId }, data: { persetujuan: statusText } }),
    ...(statusSetuju
      ? [
        prisma.financeBiaya.create({
          data: {
            id: `BIAYA-${compact}-${Math.floor(Math.random() * 10000)}`,
            noTransaksi: kasbonId,
            tanggal: todayStr,
            jenisArus: 'Pengeluaran',
            kategori: 'Kasbon Karyawan',
            nominal: k.nominal,
            refId: kasbonId,
            keterangan: 'Pencairan kasbon karyawan disetujui Owner',
            createdBy: user.namaLengkap,
          },
        }),
      ]
      : []),
  ]);
  await logGasActivity(user.userId, user.username, 'Persetujuan Kasbon', 'HRD', kasbonId, 'Menunggu', statusText, 'Owner memproses kasbon');
  return { success: true, message: `Pengajuan kasbon telah berhasil ${statusText}!` };
}

export async function handleLunasiKasbon(kasbonId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  await prisma.kasbon.update({ where: { id: kasbonId }, data: { statusLunas: 'Lunas', sisa: 0 } });
  await logGasActivity(user.userId, user.username, 'Lunasi Kasbon', 'HRD', kasbonId, 'Belum Lunas', 'Lunas', 'Pelunasan kasbon karyawan');
  return { success: true, message: 'Kasbon berhasil ditandai LUNAS!' };
}

export async function handleGetHRDashboard(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const isPrivileged = isOwnerOrAdminRole(user.role) || user.role === 'HRD';
  await ensureKaryawanSeeded();

  const periode = filters?.periode ? String(filters.periode) : '30d';
  const todayStr = formatWibDateOnly();
  const shiftDays = (d: number) => formatWibDateOnly(new Date(Date.now() + d * 86400000));
  let minDateStr = '';
  if (periode === 'today') minDateStr = todayStr;
  else if (periode === '7d') minDateStr = shiftDays(-6);
  else if (periode === '30d') minDateStr = shiftDays(-29);

  const [kryRows, users, absRows, lemRows, kasRows, slipRows, cicRows] = await Promise.all([
    prisma.karyawan.findMany({ where: { isDeleted: false }, orderBy: { id: 'asc' } }),
    prisma.user.findMany(),
    prisma.absensi.findMany({ orderBy: { id: 'desc' } }),
    prisma.lembur.findMany({ orderBy: { id: 'desc' } }),
    prisma.kasbon.findMany({ orderBy: { id: 'desc' } }),
    isPrivileged ? prisma.slipGaji.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }) : Promise.resolve([]),
    isPrivileged ? prisma.cicilanKaryawan.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }) : Promise.resolve([]),
  ]);

  const employees: any[] = [];
  const allKaryawan: any[] = [];
  const empMap: Record<string, any> = {};
  const recapMap: Record<string, any> = {};

  for (const kr of kryRows) {
    const kObj = {
      karyawanId: kr.id,
      userId: kr.id,
      namaLengkap: kr.nama,
      departemen: kr.departemen || '-',
      bagian: kr.departemen || '-',
      jenisKelamin: kr.jenisKelamin || 'Laki-laki',
      statusKaryawan: kr.jenis || 'Tetap',
      noHp: kr.noHp || '-',
      siklusGaji: kr.periodeGaji || 'Bulanan',
      gajiPokok: kr.gajiPokok || 0,
      uangMakan: kr.uangMakan || 0,
      statusAktif: kr.status || 'Aktif',
    };
    if (isPrivileged) allKaryawan.push(kObj);
    if (kObj.statusAktif !== 'Aktif') continue;
    if (!isPrivileged && kr.id !== user.userId) continue;

    employees.push(kObj);
    empMap[kr.id] = kObj;
    recapMap[kr.id] = {
      karyawanId: kr.id,
      namaLengkap: kObj.namaLengkap,
      departemen: kObj.departemen,
      hadirCount: 0,
      terlambatCount: 0,
      totalMenitTelat: 0,
      izinSakitCount: 0,
      alphaCount: 0,
      totalJamLembur: 0,
      totalUpahLembur: 0,
      totalKasbon: 0,
    };
  }
  for (const u of users) {
    if (!empMap[u.id]) empMap[u.id] = { karyawanId: u.id, userId: u.id, namaLengkap: u.namaLengkap || u.username, departemen: u.departemen };
  }

  let hadirHariIni = 0,
    telatHariIni = 0,
    izinHariIni = 0,
    totalHadirAll = 0,
    totalTepatWaktu = 0;
  const dailyMap: Record<string, { tepat: number; telatOrAbsen: number }> = {};
  const absensiList: any[] = [];

  for (const ar of absRows) {
    if (!isPrivileged && ar.karyawanId !== user.userId) continue;
    const tgl = (ar.tanggal || '').slice(0, 10);
    const st = ar.status || 'Hadir';
    if (tgl === todayStr) {
      if (st === 'Hadir' || st === 'Terlambat') hadirHariIni++;
      if (st === 'Terlambat') telatHariIni++;
      if (st === 'Izin' || st === 'Sakit') izinHariIni++;
    }
    if (minDateStr && tgl && tgl < minDateStr) continue;
    if (st === 'Hadir') {
      totalHadirAll++;
      totalTepatWaktu++;
    } else if (st === 'Terlambat') {
      totalHadirAll++;
    }
    if (tgl) {
      if (!dailyMap[tgl]) dailyMap[tgl] = { tepat: 0, telatOrAbsen: 0 };
      if (st === 'Hadir') dailyMap[tgl].tepat++;
      else dailyMap[tgl].telatOrAbsen++;
    }
    if (recapMap[ar.karyawanId]) {
      if (st === 'Hadir') recapMap[ar.karyawanId].hadirCount++;
      else if (st === 'Terlambat') {
        recapMap[ar.karyawanId].hadirCount++;
        recapMap[ar.karyawanId].terlambatCount++;
        recapMap[ar.karyawanId].totalMenitTelat += ar.menitTelat;
      } else if (st === 'Izin' || st === 'Sakit') recapMap[ar.karyawanId].izinSakitCount++;
      else if (st === 'Alpha') recapMap[ar.karyawanId].alphaCount++;
    }
    if (absensiList.length < 150) {
      const empInfo = empMap[ar.karyawanId] || { namaLengkap: ar.karyawanId, departemen: '-' };
      absensiList.push({
        absensiId: ar.id,
        karyawanId: ar.karyawanId,
        namaKaryawan: empInfo.namaLengkap,
        departemen: empInfo.departemen,
        tanggal: tgl || '-',
        jamMasuk: ar.jamMasuk || '-',
        jamPulang: ar.jamPulang || '-',
        status: st,
        menitTelat: ar.menitTelat,
        keterangan: ar.keterangan || '-',
      });
    }
  }

  let totalJamLembur = 0,
    totalNominalLembur = 0;
  const lemburList: any[] = [];
  for (const lr of lemRows) {
    if (!isPrivileged && lr.karyawanId !== user.userId) continue;
    const ltgl = (lr.tanggal || '').slice(0, 10);
    if (minDateStr && ltgl && ltgl < minDateStr) continue;
    totalJamLembur += lr.jmlJam;
    totalNominalLembur += lr.totalNominal;
    if (recapMap[lr.karyawanId]) {
      recapMap[lr.karyawanId].totalJamLembur += lr.jmlJam;
      recapMap[lr.karyawanId].totalUpahLembur += lr.totalNominal;
    }
    const lEmp = empMap[lr.karyawanId] || { namaLengkap: lr.karyawanId };
    lemburList.push({
      lemburId: lr.id,
      karyawanId: lr.karyawanId,
      namaKaryawan: lEmp.namaLengkap,
      tanggal: ltgl || '-',
      jumlahJam: lr.jmlJam,
      tarif: lr.tarifSnap,
      totalNominal: Math.round(lr.totalNominal),
      instruksi: lr.instruksi || '-',
      statusBayar: lr.statusBayar,
    });
  }

  let kasbonAktifNominal = 0,
    kasbonPendingCount = 0;
  const kasbonList: any[] = [];
  for (const kr of kasRows) {
    if (!isPrivileged && kr.karyawanId !== user.userId) continue;
    if (kr.persetujuan === 'Menunggu' || kr.persetujuan === 'Menunggu Persetujuan') kasbonPendingCount++;
    const sisaKas = kr.sisa > 0 ? kr.sisa : kr.nominal;
    if (kr.persetujuan === 'Disetujui' && kr.statusLunas !== 'Lunas') {
      kasbonAktifNominal += sisaKas;
      if (recapMap[kr.karyawanId]) recapMap[kr.karyawanId].totalKasbon += sisaKas;
    }
    const kEmp = empMap[kr.karyawanId] || { namaLengkap: kr.karyawanId };
    kasbonList.push({
      kasbonId: kr.id,
      karyawanId: kr.karyawanId,
      namaKaryawan: kEmp.namaLengkap,
      tanggal: (kr.tanggal || '-').slice(0, 10),
      nominal: Math.round(kr.nominal),
      sisa: Math.round(kr.statusLunas === 'Lunas' ? 0 : sisaKas),
      alasan: kr.alasan || '-',
      persetujuan: kr.persetujuan || 'Menunggu',
      statusLunas: kr.statusLunas,
    });
  }

  return {
    isPrivileged,
    todayStr,
    kpi: {
      totalKaryawan: employees.length,
      hadirHariIni,
      telatHariIni,
      izinHariIni,
      disiplinPct: totalHadirAll > 0 ? Math.round((totalTepatWaktu / totalHadirAll) * 100) : 100,
      totalJamLembur: Math.round(totalJamLembur * 100) / 100,
      totalNominalLembur: Math.round(totalNominalLembur),
      kasbonAktifNominal: Math.round(kasbonAktifNominal),
      kasbonPendingCount,
    },
    employees,
    allKaryawan,
    absensiList,
    lemburList,
    kasbonList,
    slipGajiList: slipRows.map((s) => ({
      slipId: s.id,
      noSlip: s.noSlip,
      karyawanId: s.karyawanId,
      namaKaryawan: s.namaKaryawan,
      bagian: s.bagian || '-',
      jenisKelamin: s.jenisKelamin || 'L',
      statusKaryawan: s.statusKaryawan || 'Tetap',
      siklusGaji: s.siklusGaji || 'Mingguan',
      tglMulai: s.tglMulai,
      tglSelesai: s.tglSelesai,
      hariKerja: s.hariKerja,
      gajiPokok: Math.round(s.gajiPokok),
      jamLembur: s.jamLembur,
      nominalLembur: Math.round(s.nominalLembur),
      bonus: Math.round(s.bonus),
      hariIzin: s.hariIzin,
      potIzin: Math.round(s.potIzin),
      potKasbon: Math.round(s.potKasbon),
      potCicilan: Math.round(s.potCicilan),
      potLain: Math.round(s.potLain),
      totalDiterima: Math.round(s.totalDiterima),
      uangMakan: Math.round(s.uangMakan),
      totalPendapatan: Math.round(s.totalPendapatan),
      statusBayar: s.statusBayar,
      catatan: s.catatan || '-',
      createdBy: s.createdBy || '-',
    })),
    cicilanList: cicRows.map((c) => ({
      cicilanId: c.id,
      tanggal: c.tanggal,
      karyawanId: c.karyawanId,
      namaKaryawan: c.namaKaryawan,
      namaBarang: c.namaBarang,
      hargaTotal: Math.round(c.hargaTotal),
      dpAwal: Math.round(c.dpAwal),
      tenor: c.tenor,
      cicilanPerGajian: Math.round(c.cicilanPerGajian),
      terbayarKali: c.terbayarKali,
      sisaHutang: Math.round(c.sisaHutang),
      status: c.status,
      catatan: c.catatan || '-',
    })),
    dailyTrend: Object.keys(dailyMap)
      .sort()
      .map((d) => {
        const p = d.split('-');
        return { date: d, label: p.length === 3 ? `${p[2]}/${p[1]}` : d, tepat: dailyMap[d].tepat, telatOrAbsen: dailyMap[d].telatOrAbsen };
      }),
    employeeRecap: Object.values(recapMap),
  };
}

function parseTimeMinutes_(rawTime?: string | null): number | null {
  const m = String(rawTime || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (isNaN(hh) || isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Calculates overtime hours ONLY when total workshop duration exceeds
 * 8 effective work hours + 1 hour break (540 minutes total span, e.g. 08:00-17:00 = 0).
 * Clock-ins earlier than 08:00 are clamped to 08:00 (early arrival does not inflate overtime).
 */
function calcOvertimeHoursFromAttendance(
  jamMasuk: string,
  jamPulang: string,
  ruleMode: string = 'decimal'
): number {
  const inMin = parseTimeMinutes_(jamMasuk);
  const outMin = parseTimeMinutes_(jamPulang);
  if (inMin === null || outMin === null) return 0;
  const WORK_START_MIN = 8 * 60; // 08:00 WIB
  const effectiveInMin = Math.max(inMin, WORK_START_MIN);
  if (outMin <= effectiveInMin) return 0;
  const EFFECTIVE_SHIFT_SPAN_MIN = 9 * 60; // 8 jam kerja efektif + 1 jam istirahat (540 menit)
  const extraMin = Math.max(0, outMin - effectiveInMin - EFFECTIVE_SHIFT_SPAN_MIN);
  if (extraMin <= 0) return 0;

  if (ruleMode === 'plus30_1h') {
    if (extraMin < 30) return 0;
    return 0.5 + Math.floor(extraMin / 30) * 0.5;
  }
  if (ruleMode === 'half_floor') {
    if (extraMin < 30) return 0;
    return Math.floor(extraMin / 30) * 0.5;
  }
  return Math.round((extraMin / 60) * 100) / 100;
}

export async function handleSaveAdminAbsensiBatch(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') throw new Error('Akses ditolak: Hanya Admin/Owner yang dapat menginput absensi karyawan.');
  const tanggal = String(payload.tanggal || formatWibDateOnly()).slice(0, 10);
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  if (entries.length === 0) throw new Error('Tidak ada data absensi karyawan yang dikirim.');

  const autoLembur = payload.autoLembur !== false;
  const lemburRule = String(payload.lemburRule || 'decimal');
  const defaultLemburTarif = Math.max(0, parseFloat(payload.defaultLemburTarif) || 13000);

  const calcLate = (jamIn: string) => {
    const tot = parseTimeMinutes_(jamIn);
    if (tot === null) return 0;
    return tot > 8 * 60 + 15 ? tot - (8 * 60 + 15) : 0;
  };

  let savedCount = 0;
  let lemburAutoCount = 0;
  let lemburAutoHours = 0;
  const tglCompact = tanggal.replace(/-/g, '');

  for (const en of entries) {
    if (!en.karyawanId || !en.status) continue;
    let status = String(en.status);
    const isPresent = status === 'Hadir' || status === 'Terlambat';
    const jamMasuk = isPresent ? en.jamMasuk || '08:00' : '-';
    const jamPulang = isPresent ? en.jamPulang || '17:00' : '-';
    const telat = isPresent ? calcLate(jamMasuk) : 0;
    if (status === 'Hadir' && telat > 0) status = 'Terlambat';
    const ket = en.keterangan || `Diinput Admin (${user.namaLengkap})`;

    const existing = await prisma.absensi.findFirst({ where: { karyawanId: en.karyawanId, tanggal } });
    if (existing) {
      await prisma.absensi.update({
        where: { id: existing.id },
        data: { jamMasuk, jamPulang, status, menitTelat: telat, keterangan: ket, dikoreksiOleh: user.namaLengkap },
      });
    } else {
      await prisma.absensi.create({
        data: {
          id: `ABS-${tglCompact}-${Math.floor(Math.random() * 10000)}`,
          karyawanId: en.karyawanId,
          tanggal,
          jamMasuk,
          jamPulang,
          status,
          menitTelat: telat,
          keterangan: ket,
          dikoreksiOleh: user.namaLengkap,
          alasanKoreksi: 'Input Admin',
        },
      });
    }

    if (autoLembur) {
      const safeEmpKey = String(en.karyawanId).replace(/[^a-zA-Z0-9_-]/g, '');
      const autoLmbId = `LMB-AUTO-${tglCompact}-${safeEmpKey}`;
      const hasExplicitJam = en.lemburJam !== undefined && en.lemburJam !== null && String(en.lemburJam).trim() !== '';
      const rawJam = isPresent
        ? hasExplicitJam
          ? Math.max(0, Math.round((parseFloat(en.lemburJam) || 0) * 100) / 100)
          : calcOvertimeHoursFromAttendance(jamMasuk, jamPulang, lemburRule)
        : 0;
      const rowTarif = Math.max(0, parseFloat(en.lemburTarif) || defaultLemburTarif);

      if (isPresent && rawJam > 0 && rowTarif > 0) {
        const nom = Math.round(rawJam * rowTarif);
        await prisma.lembur.upsert({
          where: { id: autoLmbId },
          update: {
            karyawanId: en.karyawanId,
            tanggal,
            jmlJam: rawJam,
            tarifSnap: rowTarif,
            totalNominal: nom,
            instruksi: `Auto Lembur Absensi (${jamMasuk}–${jamPulang})`,
          },
          create: {
            id: autoLmbId,
            karyawanId: en.karyawanId,
            tanggal,
            jmlJam: rawJam,
            tarifSnap: rowTarif,
            totalNominal: nom,
            instruksi: `Auto Lembur Absensi (${jamMasuk}–${jamPulang})`,
            statusBayar: 'Belum Dibayar',
          },
        });
        lemburAutoCount++;
        lemburAutoHours = Math.round((lemburAutoHours + rawJam) * 100) / 100;
      } else {
        await prisma.lembur.deleteMany({ where: { id: autoLmbId } });
      }
    }
    savedCount++;
  }

  await logGasActivity(
    user.userId,
    user.username,
    'Input Absensi Admin',
    'HRD',
    tanggal,
    '-',
    `${savedCount} Karyawan${lemburAutoCount > 0 ? ` • ${lemburAutoCount} Lembur (${lemburAutoHours} jam)` : ''}`,
    `Input absensi harian tanggal ${tanggal}`
  );
  const extraMsg = lemburAutoCount > 0 ? ` + Auto Lembur ${lemburAutoCount} karyawan (${lemburAutoHours} jam) tercatat!` : '';
  return { success: true, message: `Absensi ${savedCount} karyawan tanggal ${tanggal} berhasil disimpan!${extraMsg}` };
}

export async function handleDeleteAbsensi(absensiId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') throw new Error('Akses ditolak.');
  const target = await prisma.absensi.findUnique({ where: { id: absensiId } });
  await prisma.absensi.delete({ where: { id: absensiId } });
  if (target) {
    const tglCompact = String(target.tanggal || '').slice(0, 10).replace(/-/g, '');
    const safeEmpKey = String(target.karyawanId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (tglCompact && safeEmpKey) {
      await prisma.lembur.deleteMany({ where: { id: `LMB-AUTO-${tglCompact}-${safeEmpKey}` } });
    }
  }
  await logGasActivity(user.userId, user.username, 'Hapus Absensi', 'HRD', absensiId, 'Ada', 'Dihapus', 'Koreksi data absensi');
  return { success: true, message: 'Catatan absensi berhasil dihapus.' };
}

export async function handleSaveKaryawan(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') throw new Error('Akses ditolak.');
  const nama = String(payload.namaLengkap || '').trim();
  const bagian = String(payload.bagian || '').trim();
  if (!nama || !bagian) throw new Error('Nama lengkap dan bagian wajib diisi.');

  const data = {
    nama,
    departemen: bagian,
    jabatan: bagian,
    jenisKelamin: String(payload.jenisKelamin || 'Laki-laki'),
    jenis: String(payload.statusKaryawan || 'Tetap'),
    noHp: String(payload.noHp || '-'),
    periodeGaji: String(payload.siklusGaji || 'Bulanan'),
    gajiPokok: Math.round(parseFloat(payload.gajiPokok) || 0),
    uangMakan: Math.round(parseFloat(payload.uangMakan) || 0),
    status: String(payload.statusAktif || 'Aktif'),
  };

  if (payload.karyawanId) {
    await prisma.karyawan.update({ where: { id: payload.karyawanId }, data });
    await logGasActivity(user.userId, user.username, 'Edit Karyawan', 'HRD', payload.karyawanId, '-', nama, 'Update profil & gaji karyawan');
    return { success: true, message: `Data karyawan "${nama}" berhasil diperbarui!` };
  }
  const newId = `KRY-${formatWibCompactDate()}-${makeRand3()}`;
  await prisma.karyawan.create({ data: { id: newId, ...data, isDeleted: false } });
  await logGasActivity(user.userId, user.username, 'Tambah Karyawan', 'HRD', newId, '-', nama, `${bagian} (${data.periodeGaji})`);
  return { success: true, message: `Karyawan "${nama}" berhasil ditambahkan!` };
}

export async function handleDeleteKaryawan(karyawanId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') throw new Error('Akses ditolak.');
  const k = await prisma.karyawan.findUnique({ where: { id: karyawanId } });
  if (!k) throw new Error('Karyawan tidak ditemukan.');
  await prisma.karyawan.update({ where: { id: karyawanId }, data: { isDeleted: true } });
  await logGasActivity(user.userId, user.username, 'Hapus Karyawan', 'HRD', karyawanId, k.nama, 'Dihapus', 'Hapus data karyawan');
  return { success: true, message: `Karyawan "${k.nama}" berhasil dihapus.` };
}

export async function handleGetSlipGajiPrefill(argsOrPayload: any, cookieUser?: GasUser | null) {
  let karyawanId = '';
  let tglMulai = '';
  let tglSelesai = '';
  let token: string | null = null;
  if (Array.isArray(argsOrPayload)) {
    karyawanId = String(argsOrPayload[0] || '').trim();
    const rawM = String(argsOrPayload[1] || '').trim();
    const rawS = String(argsOrPayload[2] || '').trim();
    tglMulai = /^\d{4}-\d{2}-\d{2}$/.test(rawM) ? rawM : '';
    tglSelesai = /^\d{4}-\d{2}-\d{2}$/.test(rawS) ? rawS : '';
    token = typeof argsOrPayload[3] === 'string' ? argsOrPayload[3] : (!tglMulai && rawM.length > 20 ? rawM : null);
  } else if (argsOrPayload && typeof argsOrPayload === 'object') {
    karyawanId = String(argsOrPayload.karyawanId || '').trim();
    const rawM = String(argsOrPayload.tglMulai || '').trim();
    const rawS = String(argsOrPayload.tglSelesai || '').trim();
    tglMulai = /^\d{4}-\d{2}-\d{2}$/.test(rawM) ? rawM : '';
    tglSelesai = /^\d{4}-\d{2}-\d{2}$/.test(rawS) ? rawS : '';
    token = typeof argsOrPayload.token === 'string' ? argsOrPayload.token : null;
  }
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') throw new Error('Akses ditolak.');

  const [absRows, lemRows, kasRows, cicRows] = await Promise.all([
    prisma.absensi.findMany({ where: { karyawanId } }),
    prisma.lembur.findMany({ where: { karyawanId } }),
    prisma.kasbon.findMany({ where: { karyawanId } }),
    prisma.cicilanKaryawan.findMany({ where: { karyawanId, isDeleted: false, status: 'Berjalan' } }),
  ]);

  let hariKerja = 0;
  let hariIzin = 0;
  for (const ar of absRows) {
    const t = (ar.tanggal || '').slice(0, 10);
    if (tglMulai && t < tglMulai) continue;
    if (tglSelesai && t > tglSelesai) continue;
    if (ar.status === 'Hadir' || ar.status === 'Terlambat') hariKerja++;
    else if (ar.status === 'Izin' || ar.status === 'Alpha') hariIzin++;
  }

  let jamLembur = 0;
  let nominalLembur = 0;
  for (const lr of lemRows) {
    if (lr.statusBayar === 'Dibayar') continue;
    const lt = (lr.tanggal || '').slice(0, 10);
    if (tglMulai && lt < tglMulai) continue;
    if (tglSelesai && lt > tglSelesai) continue;
    jamLembur += lr.jmlJam;
    nominalLembur += lr.totalNominal;
  }

  let kasbonAktif = 0;
  for (const kr of kasRows) {
    if (kr.persetujuan === 'Disetujui' && kr.statusLunas !== 'Lunas') {
      kasbonAktif += Math.max(0, kr.sisa > 0 ? kr.sisa : kr.nominal);
    }
  }

  let cicilanAktif = 0;
  const cicilanNotes: string[] = [];
  for (const cr of cicRows) {
    if (cr.sisaHutang <= 0) continue;
    cicilanAktif += Math.min(cr.cicilanPerGajian, cr.sisaHutang);
    cicilanNotes.push(`${cr.namaBarang} (ke-${cr.terbayarKali + 1}/${cr.tenor})`);
  }

  const roundedJam = Math.round(jamLembur * 100) / 100;
  const roundedNom = Math.round(nominalLembur);
  const lemburTarifAvg = roundedJam > 0 ? Math.round(roundedNom / roundedJam) : 13000;

  return {
    hariKerja,
    hariIzin,
    jamLembur: roundedJam,
    nominalLembur: roundedNom,
    lemburTarifAvg,
    kasbonAktif: Math.round(kasbonAktif),
    cicilanAktif: Math.round(cicilanAktif),
    cicilanInfo: cicilanNotes.join(', '),
  };
}

async function applyCicilanPaymentForEmployee(karyawanId: string, potCicilan: number) {
  let rem = Math.round(potCicilan || 0);
  if (rem <= 0) return;
  const rows = await prisma.cicilanKaryawan.findMany({
    where: { karyawanId, isDeleted: false, status: 'Berjalan' },
  });
  for (const r of rows) {
    if (rem <= 0 || r.sisaHutang <= 0) continue;
    const payHere = Math.min(r.sisaHutang, rem);
    const newSisa = Math.max(0, r.sisaHutang - payHere);
    await prisma.cicilanKaryawan.update({
      where: { id: r.id },
      data: { terbayarKali: r.terbayarKali + 1, sisaHutang: newSisa, status: newSisa <= 0 ? 'Lunas' : 'Berjalan' },
    });
    rem -= payHere;
  }
}

async function applyKasbonPaymentForEmployee(karyawanId: string, potKasbon: number) {
  let rem = Math.round(potKasbon || 0);
  if (rem <= 0) return;
  const rows = await prisma.kasbon.findMany({
    where: { karyawanId, persetujuan: 'Disetujui', statusLunas: { not: 'Lunas' } },
    orderBy: { id: 'asc' },
  });
  for (const r of rows) {
    if (rem <= 0) continue;
    const curSisa = r.sisa > 0 ? r.sisa : r.nominal;
    if (curSisa <= 0) continue;
    const payHere = Math.min(curSisa, rem);
    const newSisa = Math.max(0, curSisa - payHere);
    await prisma.kasbon.update({
      where: { id: r.id },
      data: { sisa: newSisa, statusLunas: newSisa <= 0 ? 'Lunas' : 'Belum Lunas' },
    });
    rem -= payHere;
  }
}

async function markLemburPaidForPeriod(karyawanId: string, tglMulai?: string | null, tglSelesai?: string | null) {
  const lemRows = await prisma.lembur.findMany({
    where: { karyawanId, statusBayar: { not: 'Dibayar' } },
  });
  const start = String(tglMulai || '').slice(0, 10);
  const end = String(tglSelesai || '').slice(0, 10);
  const targetIds = lemRows
    .filter((lr) => {
      const lt = (lr.tanggal || '').slice(0, 10);
      if (start && lt < start) return false;
      if (end && lt > end) return false;
      return true;
    })
    .map((lr) => lr.id);
  if (targetIds.length > 0) {
    await prisma.lembur.updateMany({
      where: { id: { in: targetIds } },
      data: { statusBayar: 'Dibayar' },
    });
  }
}

async function settleSlipGajiRelations(
  karyawanId: string,
  tglMulai: string,
  tglSelesai: string,
  potCicilan: number,
  potKasbon: number
) {
  if (potCicilan > 0) {
    await applyCicilanPaymentForEmployee(karyawanId, potCicilan);
  }
  if (potKasbon > 0) {
    await applyKasbonPaymentForEmployee(karyawanId, potKasbon);
  }
  await markLemburPaidForPeriod(karyawanId, tglMulai, tglSelesai);
}

async function recordSlipGajiFinanceExpense(
  noSlip: string,
  slipId: string,
  namaKaryawan: string,
  siklusGaji: string,
  nominal: number,
  createdBy: string
) {
  if (nominal <= 0) return;
  const existing = await prisma.financeBiaya.findFirst({
    where: { refId: slipId, kategori: 'Gaji & Tunjangan Karyawan' },
  });
  if (existing) return;
  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();
  await prisma.financeBiaya.create({
    data: {
      id: `BIAYA-${compact}-${Math.floor(Math.random() * 10000)}`,
      noTransaksi: noSlip,
      tanggal: todayStr,
      jenisArus: 'Pengeluaran',
      kategori: 'Gaji & Tunjangan Karyawan',
      nominal,
      refId: slipId,
      keterangan: `Pembayaran Gaji ${namaKaryawan} (${siklusGaji})`,
      createdBy,
    },
  });
}

export async function handleSaveSlipGaji(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'HRD') throw new Error('Akses ditolak.');

  const gajiPokok = Math.round(parseFloat(payload.gajiPokok) || 0);
  const nominalLembur = Math.round(parseFloat(payload.nominalLembur) || 0);
  const bonus = Math.round(parseFloat(payload.bonus) || 0);
  const potIzin = Math.round(parseFloat(payload.potIzin) || 0);
  const potKasbon = Math.round(parseFloat(payload.potKasbon) || 0);
  const potCicilan = Math.round(parseFloat(payload.potCicilan) || 0);
  const potLain = Math.round(parseFloat(payload.potLain) || 0);
  const uangMakan = Math.round(parseFloat(payload.uangMakan) || 0);
  const totalPendapatan = gajiPokok + nominalLembur + bonus + uangMakan;
  const totalDiterima = totalPendapatan - (potIzin + potKasbon + potCicilan + potLain);
  const statusBayar = payload.statusBayar === 'Lunas' ? 'Lunas' : 'Draft';
  const compact = formatWibCompactDate();

  if (payload.slipId) {
    const ex = await prisma.slipGaji.findUnique({ where: { id: payload.slipId } });
    if (!ex) throw new Error('Slip gaji tidak ditemukan.');
    await prisma.slipGaji.update({
      where: { id: ex.id },
      data: {
        karyawanId: payload.karyawanId,
        namaKaryawan: payload.namaKaryawan,
        bagian: payload.bagian || '-',
        jenisKelamin: payload.jenisKelamin || '-',
        statusKaryawan: payload.statusKaryawan || '-',
        siklusGaji: payload.siklusGaji || 'Bulanan',
        tglMulai: payload.tglMulai,
        tglSelesai: payload.tglSelesai,
        hariKerja: parseFloat(payload.hariKerja) || 0,
        gajiPokok,
        jamLembur: parseFloat(payload.jamLembur) || 0,
        nominalLembur,
        bonus,
        hariIzin: parseFloat(payload.hariIzin) || 0,
        potIzin,
        potKasbon,
        potCicilan,
        potLain,
        totalDiterima,
        uangMakan,
        totalPendapatan,
        statusBayar,
        catatan: payload.catatan || '-',
      },
    });
    if (ex.statusBayar !== 'Lunas' && statusBayar === 'Lunas') {
      await settleSlipGajiRelations(payload.karyawanId, payload.tglMulai, payload.tglSelesai, potCicilan, potKasbon);
      if (payload.catatKas && totalDiterima > 0) {
        await recordSlipGajiFinanceExpense(
          ex.noSlip,
          ex.id,
          payload.namaKaryawan,
          payload.siklusGaji || 'Bulanan',
          totalDiterima,
          user.namaLengkap
        );
      }
    }
    await logGasActivity(user.userId, user.username, 'Edit Slip Gaji', 'HRD', ex.id, '-', `${ex.noSlip} (Rp ${totalPendapatan})`, payload.namaKaryawan);
    return { success: true, message: `Slip Gaji ${ex.noSlip} berhasil diperbarui!` };
  }

  const slipId = `SLP-${compact}-${makeRand3()}`;
  const count = await prisma.slipGaji.count();
  const noSlip = `SLIP-${compact.slice(0, 6)}-${String(count + 1).padStart(4, '0')}`;
  await prisma.slipGaji.create({
    data: {
      id: slipId,
      noSlip,
      karyawanId: payload.karyawanId,
      namaKaryawan: payload.namaKaryawan,
      bagian: payload.bagian || '-',
      jenisKelamin: payload.jenisKelamin || '-',
      statusKaryawan: payload.statusKaryawan || '-',
      siklusGaji: payload.siklusGaji || 'Bulanan',
      tglMulai: payload.tglMulai,
      tglSelesai: payload.tglSelesai,
      hariKerja: parseFloat(payload.hariKerja) || 0,
      gajiPokok,
      jamLembur: parseFloat(payload.jamLembur) || 0,
      nominalLembur,
      bonus,
      hariIzin: parseFloat(payload.hariIzin) || 0,
      potIzin,
      potKasbon,
      potCicilan,
      potLain,
      totalDiterima,
      uangMakan,
      totalPendapatan,
      statusBayar,
      catatan: payload.catatan || '-',
      createdBy: user.namaLengkap,
      isDeleted: false,
    },
  });
  if (statusBayar === 'Lunas') {
    await settleSlipGajiRelations(payload.karyawanId, payload.tglMulai, payload.tglSelesai, potCicilan, potKasbon);
  }
  if (payload.catatKas && statusBayar === 'Lunas' && totalDiterima > 0) {
    await recordSlipGajiFinanceExpense(
      noSlip,
      slipId,
      payload.namaKaryawan,
      payload.siklusGaji || 'Bulanan',
      totalDiterima,
      user.namaLengkap
    );
  }
  await logGasActivity(user.userId, user.username, 'Buat Slip Gaji', 'HRD', slipId, '-', `${noSlip} (Rp ${totalPendapatan})`, payload.namaKaryawan);
  return { success: true, message: `Slip Gaji ${noSlip} (${payload.namaKaryawan}) berhasil dibuat!` };
}

export async function handleMarkSlipGajiLunas(slipId: string, catatKas: boolean, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const slip = await prisma.slipGaji.findUnique({ where: { id: slipId } });
  if (!slip) throw new Error('Slip gaji tidak ditemukan.');

  await prisma.slipGaji.update({ where: { id: slipId }, data: { statusBayar: 'Lunas' } });
  if (slip.statusBayar !== 'Lunas') {
    await settleSlipGajiRelations(slip.karyawanId, slip.tglMulai, slip.tglSelesai, slip.potCicilan, slip.potKasbon);
  }
  if (catatKas && slip.totalDiterima > 0) {
    await recordSlipGajiFinanceExpense(
      slip.noSlip,
      slip.id,
      slip.namaKaryawan,
      slip.siklusGaji || 'Bulanan',
      slip.totalDiterima,
      user.namaLengkap
    );
  }
  await logGasActivity(user.userId, user.username, 'Lunasi Slip Gaji', 'HRD', slip.id, 'Draft', 'Lunas', `${slip.noSlip} - ${slip.namaKaryawan}`);
  return { success: true, message: `Slip Gaji ${slip.noSlip} ditandai LUNAS!` };
}

export async function handleDeleteSlipGaji(slipId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const slip = await prisma.slipGaji.findUnique({ where: { id: slipId } });
  if (!slip) throw new Error('Slip gaji tidak ditemukan.');
  await prisma.slipGaji.update({ where: { id: slipId }, data: { isDeleted: true } });
  await logGasActivity(user.userId, user.username, 'Hapus Slip Gaji', 'HRD', slipId, slip.noSlip, 'Dihapus', 'Hapus slip gaji');
  return { success: true, message: `Slip Gaji ${slip.noSlip} berhasil dihapus.` };
}

export async function handleSaveCicilan(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const namaBarang = String(payload.namaBarang || '').trim();
  const hargaTotal = Math.round(parseFloat(payload.hargaTotal) || 0);
  const dpAwal = Math.round(parseFloat(payload.dpAwal) || 0);
  const tenor = Math.max(1, parseInt(payload.tenor, 10) || 1);
  if (!namaBarang || hargaTotal <= 0) throw new Error('Nama barang dan harga total wajib diisi.');
  const sisaAwal = Math.max(0, hargaTotal - dpAwal);
  const cicilanPerGajian = Math.round(parseFloat(payload.cicilanPerGajian) || sisaAwal / tenor);
  const status = sisaAwal <= 0 ? 'Lunas' : 'Berjalan';

  if (payload.cicilanId) {
    await prisma.cicilanKaryawan.update({
      where: { id: payload.cicilanId },
      data: {
        karyawanId: payload.karyawanId,
        namaKaryawan: payload.namaKaryawan,
        namaBarang,
        hargaTotal,
        dpAwal,
        tenor,
        cicilanPerGajian,
        catatan: payload.catatan || '-',
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Cicilan Barang', 'HRD', payload.cicilanId, '-', namaBarang, payload.namaKaryawan);
    return { success: true, message: `Data cicilan "${namaBarang}" berhasil diperbarui!` };
  }

  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();
  const cid = `CIC-${compact}-${makeRand3()}`;
  await prisma.cicilanKaryawan.create({
    data: {
      id: cid,
      tanggal: payload.tanggal || todayStr,
      karyawanId: payload.karyawanId,
      namaKaryawan: payload.namaKaryawan,
      namaBarang,
      hargaTotal,
      dpAwal,
      tenor,
      cicilanPerGajian,
      terbayarKali: 0,
      sisaHutang: sisaAwal,
      status,
      catatan: payload.catatan || '-',
      isDeleted: false,
    },
  });
  await logGasActivity(user.userId, user.username, 'Tambah Cicilan Barang', 'HRD', cid, '-', `${namaBarang} (Rp ${hargaTotal})`, payload.namaKaryawan);
  return { success: true, message: `Cicilan "${namaBarang}" untuk ${payload.namaKaryawan} berhasil dicatat!` };
}

export async function handleBayarCicilan(cicilanId: string, nominal: number, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const c = await prisma.cicilanKaryawan.findUnique({ where: { id: cicilanId } });
  if (!c) throw new Error('Data cicilan tidak ditemukan.');
  const nom = Math.round(parseFloat(String(nominal)) || 0);
  if (nom <= 0) throw new Error('Nominal bayar harus > 0.');
  const newSisa = Math.max(0, c.sisaHutang - nom);
  await prisma.cicilanKaryawan.update({
    where: { id: cicilanId },
    data: { terbayarKali: c.terbayarKali + 1, sisaHutang: newSisa, status: newSisa <= 0 ? 'Lunas' : 'Berjalan' },
  });
  await logGasActivity(user.userId, user.username, 'Bayar Cicilan Barang', 'HRD', cicilanId, `Sisa Rp ${c.sisaHutang}`, `Sisa Rp ${newSisa}`, 'Pembayaran cicilan manual');
  return { success: true, message: `Pembayaran cicilan Rp ${nom.toLocaleString('id-ID')} berhasil dicatat!` };
}

export async function handleDeleteCicilan(cicilanId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  await prisma.cicilanKaryawan.update({ where: { id: cicilanId }, data: { isDeleted: true } });
  return { success: true, message: 'Data cicilan barang berhasil dihapus.' };
}
