import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser, SESSION_COOKIE_NAME, getSessionCookieOptions, signSessionToken } from '@/lib/auth';
import { extractTrustedClientIp } from '@/lib/rateLimit';
import { GAS_ASSET_VERSION } from '@/lib/assetVersion';
import { extractTokenAndParam, GasUser, bumpSyncDomains, SyncDomainKey } from '@/lib/gas-rpc/context';
import { publishRealtimeEvent, ArteesRealtimeChannel } from '@/lib/realtime/ablyServer';
import {
  handleAuthLogin,
  handleVerifySession,
  handleLogout,
  handleChangePassword,
  handleGetUsers,
  handleSaveUser,
  handleResetUserPassword,
  handleDeleteUser,
  handleGetTeamChatContacts,
  handleGetAppBranding,
  handleSaveAppLogo,
  handleSaveUserAvatar,
  handleSaveSignatureLogo,
  handleSaveBusinessProfile,
  handleGetActivityLogs,
  handleGetDriveStatus,
  handleBackupDatabase,
} from '@/lib/gas-rpc/authRpc';
import {
  handleGetOrders,
  handleGetOrderDetails,
  handleSaveOrder,
  handleSavePayment,
  handleSaveCustomerBulkPayment,
  handleUpdateOrderPayment,
  handleDeleteOrderPayment,
  handleSoftDeleteOrder,
  handleUploadOrderPhoto,
  handleReturOrder,
  handleGetReturStock,
  handleJualUlangRetur,
  handleMarkReturRusak,
  handleUploadReturPhoto,
  handleGetCustomers,
  handleSaveCustomer,
  handleDeleteCustomer,
} from '@/lib/gas-rpc/ordersRpc';
import {
  handleGetWorksheetSyncStatus,
  handleToggleDesainSent,
  handleToggleCuttingFlag,
  handleToggleMakloonPartFlag,
  handleGetProductionWorksheet,
  handleToggleSublim,
  handleSaveQC,
  handleCancelQC,
  handleCancelShipping,
  handleToggleItemProgress,
  handleKirimKonveksi,
  handleTerimaKonveksi,
  handlePackingPengiriman,
  handleGetProductionWorksheetOffline,
  handleTogglePlayerStep,
  handleGetMasterModels,
  handleSaveMasterModel,
  handleDeleteMasterModel,
  handleSaveMasterKonveksi,
  handleGetPricelist,
  handleSavePricelistRule,
  handleDeletePricelistRule,
  handleGetSuratJalanData,
  handleGenerateSuratJalanImagesPDF,
  handleCreateSuratJalanBatch,
  handleUpdateSuratJalanBatch,
  handleDeleteSuratJalanBatch,
  handleTerimaSuratJalan,
  handleDeleteKonveksiReturnBatch,
  handleBayarInvoiceJahit,
  handleGetMakloonSuratJalan,
  handleCreateMakloonSuratJalan,
  handleDeleteMakloonSuratJalan,
  handleGetRejectDashboard,
  handleSaveRejectReport,
  handleDeleteRejectReport,
  handleGetProductionDashboard,
  handleGetDailyChecklistDashboard,
  handleSaveDailyChecklist,
  handleSaveDailyChecklistTemplates,
} from '@/lib/gas-rpc/productionRpc';
import {
  handleGetFinanceSummary,
  handleGetHPP,
  handleSaveHPP,
  handleDeleteHPP,
  handleRecordBiaya,
  handleDeleteBiaya,
  handleGetMakloonInvoices,
  handleSaveMakloonInvoice,
  handlePayMakloonInvoice,
  handleDeleteMakloonInvoice,
  handleGetDashboardAnalytics,
  handleSaveOpeningReceivable,
  handleDeleteOpeningReceivable,
} from '@/lib/gas-rpc/financeRpc';
import {
  handlePreviewMarketplaceReconcile,
  handleApplyMarketplaceReconcile,
} from '@/lib/gas-rpc/marketplaceRpc';
import {
  handleGetInventory,
  handleGetCuttingDashboard,
  handleGetInventoryDashboard,
  handleAdjustInventoryStock,
  handleUpdateInventoryMutasi,
  handleDeleteInventoryMutasi,
  handleCuttingKain,
  handleSaveMakloonKainUsage,
  handleSaveInventoryItem,
  handleDeleteInventoryItem,
  handleGetReadyJerseyStock,
  handleSaveReadyJerseyItem,
  handleSaveReadyJerseyBatch,
  handleAnalyzeReadyJerseyPhoto,
  handleAdjustReadyJerseyStock,
  handleDeleteReadyJerseyItem,
  handleGetPurchasing,
  handleSavePurchasingPO,
  handleTerimaPO,
  handleUpdatePurchasingPO,
  handleDeletePurchasingPO,
  handleGetPurchasingDashboard,
  handleSavePurchasingFinancePrice,
  handleLunasiPO,
  handleSaveSupplier,
} from '@/lib/gas-rpc/inventoryRpc';
import {
  handleAbsenMasuk,
  handleAbsenPulang,
  handleGetAbsensiHistory,
  handleRecordLembur,
  handleUpdateLembur,
  handleAjukanKasbon,
  handleProsesKasbon,
  handleLunasiKasbon,
  handleGetHRDashboard,
  handleSaveAdminAbsensiBatch,
  handleDeleteAbsensi,
  handleSaveKaryawan,
  handleDeleteKaryawan,
  handleGetSlipGajiPrefill,
  handleSaveSlipGaji,
  handleMarkSlipGajiLunas,
  handleDeleteSlipGaji,
  handleSaveCicilan,
  handleBayarCicilan,
  handleDeleteCicilan,
} from '@/lib/gas-rpc/hrRpc';
import { ensureSeedUsers } from '@/lib/seed';

const MUTATION_DOMAIN_MAP: Record<string, SyncDomainKey[]> = {
  apiSaveUser: ['master'],
  apiResetUserPassword: ['master'],
  apiSaveUserAvatar: ['master'],
  apiDeleteUser: ['master'],
  apiChangePassword: ['master'],
  apiSaveAppLogo: ['master'],
  apiSaveSignatureLogo: ['master'],
  apiSaveBusinessProfile: ['master'],
  apiSaveOrder: ['order', 'stage', 'finance', 'dashboard', 'customers'],
  apiSavePayment: ['order', 'finance', 'dashboard'],
  apiSaveCustomerBulkPayment: ['order', 'finance', 'dashboard'],
  apiUpdateOrderPayment: ['order', 'finance', 'dashboard'],
  apiDeleteOrderPayment: ['order', 'finance', 'dashboard'],
  apiSoftDeleteOrder: ['order', 'stage', 'finance', 'dashboard', 'customers'],
  apiUploadOrderPhoto: ['order', 'stage'],
  apiReturOrder: ['order', 'inventory', 'finance', 'dashboard'],
  apiJualUlangRetur: ['order', 'inventory', 'finance', 'dashboard'],
  apiMarkReturRusak: ['inventory', 'finance', 'dashboard'],
  apiUploadReturPhoto: ['inventory'],
  apiSaveCustomer: ['customers'],
  apiDeleteCustomer: ['customers'],
  apiToggleDesainSent: ['stage', 'dashboard'],
  apiToggleCuttingFlag: ['stage', 'dashboard'],
  apiToggleMakloonPartFlag: ['stage', 'dashboard'],
  apiToggleSublim: ['stage', 'dashboard'],
  apiSaveQC: ['stage', 'dashboard'],
  apiCancelQC: ['stage', 'dashboard'],
  apiCancelShipping: ['stage', 'order', 'dashboard'],
  apiToggleItemProgress: ['stage', 'order', 'dashboard'],
  apiKirimKonveksi: ['stage', 'dashboard'],
  apiTerimaKonveksi: ['stage', 'dashboard'],
  apiPackingPengiriman: ['stage', 'order', 'dashboard'],
  apiTogglePlayerStep: ['stage', 'dashboard'],
  apiSaveMasterModel: ['master'],
  apiDeleteMasterModel: ['master'],
  apiSaveMasterKonveksi: ['master', 'stage', 'finance'],
  apiSavePricelistRule: ['master'],
  apiDeletePricelistRule: ['master'],
  apiCreateSuratJalanBatch: ['stage', 'finance', 'dashboard'],
  apiUpdateSuratJalanBatch: ['stage', 'finance', 'dashboard'],
  apiDeleteSuratJalanBatch: ['stage', 'finance', 'dashboard'],
  apiTerimaSuratJalan: ['stage', 'finance', 'dashboard'],
  apiDeleteKonveksiReturnBatch: ['stage', 'finance', 'dashboard'],
  apiBayarInvoiceJahit: ['stage', 'finance', 'dashboard'],
  apiCreateMakloonSuratJalan: ['stage', 'order', 'dashboard'],
  apiDeleteMakloonSuratJalan: ['stage', 'order', 'dashboard'],
  apiSaveRejectReport: ['stage', 'dashboard'],
  apiDeleteRejectReport: ['stage', 'dashboard'],
  apiSaveHPP: ['finance', 'dashboard'],
  apiDeleteHPP: ['finance', 'dashboard'],
  apiRecordBiaya: ['finance', 'dashboard'],
  apiDeleteBiaya: ['finance', 'dashboard'],
  apiSaveMakloonInvoice: ['finance', 'dashboard'],
  apiPayMakloonInvoice: ['finance', 'dashboard'],
  apiDeleteMakloonInvoice: ['finance', 'dashboard'],
  apiSaveOpeningReceivable: ['finance', 'dashboard', 'customers'],
  apiDeleteOpeningReceivable: ['finance', 'dashboard', 'customers'],
  apiPreviewMarketplaceReconcile: ['finance'],
  apiApplyMarketplaceReconcile: ['finance', 'order', 'dashboard', 'customers'],
  apiAdjustInventoryStock: ['inventory', 'dashboard'],
  apiUpdateInventoryMutasi: ['inventory', 'dashboard'],
  apiDeleteInventoryMutasi: ['inventory', 'dashboard'],
  apiCuttingKain: ['inventory', 'stage', 'dashboard'],
  apiSaveMakloonKainUsage: ['inventory', 'stage', 'order', 'finance', 'dashboard'],
  apiSaveInventoryItem: ['inventory', 'dashboard'],
  apiDeleteInventoryItem: ['inventory', 'dashboard'],
  apiSaveReadyJerseyItem: ['inventory', 'order'],
  apiSaveReadyJerseyBatch: ['inventory', 'order'],
  apiAdjustReadyJerseyStock: ['inventory', 'order'],
  apiDeleteReadyJerseyItem: ['inventory', 'order'],
  apiSavePurchasingPO: ['inventory', 'finance', 'dashboard'],
  apiTerimaPO: ['inventory', 'finance', 'dashboard'],
  apiUpdatePurchasingPO: ['inventory', 'finance', 'dashboard'],
  apiSavePurchasingFinancePrice: ['inventory', 'finance', 'dashboard'],
  apiDeletePurchasingPO: ['inventory', 'dashboard'],
  apiLunasiPO: ['inventory', 'finance', 'dashboard'],
  apiSaveSupplier: ['inventory'],
  apiSaveDailyChecklist: ['stage', 'dashboard'],
  apiSaveDailyChecklistTemplates: ['master', 'stage'],
  apiAbsenMasuk: ['hrd'],
  apiAbsenPulang: ['hrd'],
  apiRecordLembur: ['hrd'],
  apiUpdateLembur: ['hrd'],
  apiAjukanKasbon: ['hrd', 'finance'],
  apiProsesKasbon: ['hrd', 'finance'],
  apiLunasiKasbon: ['hrd', 'finance'],
  apiSaveAdminAbsensiBatch: ['hrd'],
  apiDeleteAbsensi: ['hrd'],
  apiSaveKaryawan: ['hrd'],
  apiDeleteKaryawan: ['hrd'],
  apiSaveSlipGaji: ['hrd', 'finance'],
  apiMarkSlipGajiLunas: ['hrd', 'finance'],
  apiDeleteSlipGaji: ['hrd', 'finance'],
  apiSaveCicilan: ['hrd', 'finance'],
  apiBayarCicilan: ['hrd', 'finance'],
  apiDeleteCicilan: ['hrd', 'finance'],
};

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ fn: string }> }) {
  try {
    const { fn } = await params;
    const body = await req.json().catch(() => ({}));
    const args: unknown[] = Array.isArray(body?.args) ? body.args : [];
    const { param, token } = extractTokenAndParam(args);
    const sessionCookie = await getCurrentUser();
    const cookieUser: GasUser | null = sessionCookie ? { ...sessionCookie } : null;

    if (fn === 'apiLogin') {
      const clientIp = extractTrustedClientIp(req);
      const res = await handleAuthLogin(String(args[0] || ''), String(args[1] || ''), clientIp);
      const jsonResp = NextResponse.json({ result: res });
      if (res.success && res.user) {
        const cookieJwt = await signSessionToken(res.user);
        jsonResp.cookies.set(SESSION_COOKIE_NAME, cookieJwt, getSessionCookieOptions());
      }
      return jsonResp;
    }

    if (fn === 'apiLogout') {
      const res = await handleLogout(token, cookieUser);
      const jsonResp = NextResponse.json({ result: res });
      jsonResp.cookies.delete(SESSION_COOKIE_NAME);
      return jsonResp;
    }

    if (fn === 'apiVerifySession') {
      const verifyTok = typeof args[0] === 'string' && args[0].trim() ? args[0].trim() : token;
      const verifiedUser = await handleVerifySession(verifyTok, cookieUser);
      const jsonResp = NextResponse.json(
        { result: verifiedUser },
        { headers: { 'X-App-Asset-Version': GAS_ASSET_VERSION } }
      );
      if (verifiedUser && !cookieUser) {
        const refreshedCookie = await signSessionToken({
          userId: verifiedUser.userId,
          username: verifiedUser.username,
          namaLengkap: verifiedUser.namaLengkap,
          departemen: verifiedUser.departemen,
          role: verifiedUser.role,
        });
        jsonResp.cookies.set(SESSION_COOKIE_NAME, refreshedCookie, getSessionCookieOptions());
      } else if (!verifiedUser && req.cookies.get(SESSION_COOKIE_NAME)?.value) {
        jsonResp.cookies.delete(SESSION_COOKIE_NAME);
      }
      return jsonResp;
    }

    let result: unknown;

    switch (fn) {
      // Auth, Branding, Logs & Setup
      case 'apiChangePassword':
        result = await handleChangePassword(String(args[0] || ''), String(args[1] || ''), String(args[2] || ''), typeof args[3] === 'string' ? args[3] : token, cookieUser);
        break;
      case 'apiGetUsers':
        result = await handleGetUsers(token, cookieUser);
        break;
      case 'apiGetTeamChatContacts':
        result = await handleGetTeamChatContacts(token, cookieUser);
        break;
      case 'apiSaveUser':
        result = await handleSaveUser(param, token, cookieUser);
        break;
      case 'apiResetUserPassword': {
        const targetId = typeof param === 'object' && param !== null ? String((param as { userId?: string }).userId || '') : String(param || args[0] || '');
        result = await handleResetUserPassword(targetId, token, cookieUser);
        break;
      }
      case 'apiSaveUserAvatar':
        result = await handleSaveUserAvatar(param, token, cookieUser);
        break;
      case 'apiDeleteUser':
        result = await handleDeleteUser(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetAppBranding':
        result = await handleGetAppBranding(token, cookieUser);
        break;
      case 'apiSaveAppLogo':
        result = await handleSaveAppLogo(param, token, cookieUser);
        break;
      case 'apiSaveSignatureLogo':
        result = await handleSaveSignatureLogo(param, token, cookieUser);
        break;
      case 'apiSaveBusinessProfile':
        result = await handleSaveBusinessProfile(param, token, cookieUser);
        break;
      case 'apiGetActivityLogs':
        result = await handleGetActivityLogs(param, token, cookieUser);
        break;
      case 'apiGetDriveStatus':
        result = await handleGetDriveStatus(token, cookieUser);
        break;
      case 'apiBackupDatabase':
        result = await handleBackupDatabase(token, cookieUser);
        break;
      case 'apiInitDriveStorage':
        result = { success: true, connected: true, rootUrl: '/migration' };
        break;
      case 'apiSetupDatabase':
        await ensureSeedUsers();
        result = { success: true, message: 'Database Neon PostgreSQL siap digunakan.' };
        break;

      // Orders, Customers & Retur
      case 'apiGetOrders':
        result = await handleGetOrders(param, token, cookieUser);
        break;
      case 'apiGetOrderDetails':
        result = await handleGetOrderDetails(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiSaveOrder':
        result = await handleSaveOrder(param, token, cookieUser);
        break;
      case 'apiSavePayment':
        result = await handleSavePayment(param, token, cookieUser);
        break;
      case 'apiSaveCustomerBulkPayment':
        result = await handleSaveCustomerBulkPayment(param, token, cookieUser);
        break;
      case 'apiUpdateOrderPayment':
        result = await handleUpdateOrderPayment(param, token, cookieUser);
        break;
      case 'apiDeleteOrderPayment':
        result = await handleDeleteOrderPayment(param || args[0], token, cookieUser);
        break;
      case 'apiSoftDeleteOrder': {
        if (typeof param === 'object' && param !== null) {
          result = await handleSoftDeleteOrder(String(param.orderId || ''), String(param.alasan || ''), token, cookieUser);
        } else {
          const ordId = String(args[0] || '');
          const alasan = args.length >= 3 ? String(args[1] || '') : '';
          const tok = args.length >= 3 && typeof args[2] === 'string' ? args[2] : typeof args[1] === 'string' ? args[1] : token;
          result = await handleSoftDeleteOrder(ordId, alasan, tok, cookieUser);
        }
        break;
      }
      case 'apiUploadOrderPhoto':
        result = await handleUploadOrderPhoto(args, cookieUser);
        break;
      case 'apiReturOrder':
        result = await handleReturOrder(param, token, cookieUser);
        break;
      case 'apiGetReturStock':
        result = await handleGetReturStock(token, cookieUser);
        break;
      case 'apiJualUlangRetur':
        result = await handleJualUlangRetur(param, token, cookieUser);
        break;
      case 'apiMarkReturRusak':
        result = await handleMarkReturRusak(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiUploadReturPhoto':
        result = await handleUploadReturPhoto(param, token, cookieUser);
        break;
      case 'apiGetCustomers': {
        const q = args.length >= 2 && typeof args[0] === 'string' ? args[0] : typeof param === 'string' ? param : '';
        result = await handleGetCustomers(q, token, cookieUser);
        break;
      }
      case 'apiSaveCustomer':
        result = await handleSaveCustomer(param, token, cookieUser);
        break;
      case 'apiDeleteCustomer':
        result = await handleDeleteCustomer(String(param || args[0] || ''), token, cookieUser);
        break;

      // Production, Worksheet, Surat Jalan, Master Models, Pricelist, Reject
      case 'apiGetWorksheetSyncStatus':
        result = await handleGetWorksheetSyncStatus(token, cookieUser);
        break;
      case 'apiToggleDesainSent':
        result = await handleToggleDesainSent(param, token, cookieUser);
        break;
      case 'apiToggleCuttingFlag':
        result = await handleToggleCuttingFlag(param, token, cookieUser);
        break;
      case 'apiToggleMakloonPartFlag':
        result = await handleToggleMakloonPartFlag(param, token, cookieUser);
        break;
      case 'apiGetProductionWorksheet':
        result = await handleGetProductionWorksheet(token, cookieUser);
        break;
      case 'apiToggleSublim':
        result = await handleToggleSublim(param, token, cookieUser);
        break;
      case 'apiSaveQC':
        result = await handleSaveQC(param, token, cookieUser);
        break;
      case 'apiCancelQC':
        result = await handleCancelQC(param, token, cookieUser);
        break;
      case 'apiCancelShipping':
        result = await handleCancelShipping(param, token, cookieUser);
        break;
      case 'apiToggleItemProgress':
        result = await handleToggleItemProgress(param, token, cookieUser);
        break;
      case 'apiKirimKonveksi':
        result = await handleKirimKonveksi(param, token, cookieUser);
        break;
      case 'apiTerimaKonveksi':
        result = await handleTerimaKonveksi(param, token, cookieUser);
        break;
      case 'apiPackingPengiriman':
        result = await handlePackingPengiriman(param, token, cookieUser);
        break;
      case 'apiGetProductionWorksheetOffline':
        result = await handleGetProductionWorksheetOffline(args.length >= 2 ? args[0] : param, token, cookieUser);
        break;
      case 'apiTogglePlayerStep':
        result = await handleTogglePlayerStep(param, token, cookieUser);
        break;
      case 'apiGetMasterModels':
        result = await handleGetMasterModels(token, cookieUser);
        break;
      case 'apiSaveMasterModel':
        result = await handleSaveMasterModel(param, token, cookieUser);
        break;
      case 'apiDeleteMasterModel':
        result = await handleDeleteMasterModel(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiSaveMasterKonveksi':
        result = await handleSaveMasterKonveksi(param, token, cookieUser);
        break;
      case 'apiGetPricelist':
        result = await handleGetPricelist(token, cookieUser);
        break;
      case 'apiSavePricelistRule':
        result = await handleSavePricelistRule(param, token, cookieUser);
        break;
      case 'apiDeletePricelistRule':
        result = await handleDeletePricelistRule(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetSuratJalanData':
        result = await handleGetSuratJalanData(token, cookieUser, param);
        break;
      case 'apiGenerateSuratJalanImagesPDF':
        result = await handleGenerateSuratJalanImagesPDF(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiCreateSuratJalanBatch':
        result = await handleCreateSuratJalanBatch(param, token, cookieUser);
        break;
      case 'apiUpdateSuratJalanBatch':
        result = await handleUpdateSuratJalanBatch(param, token, cookieUser);
        break;
      case 'apiDeleteSuratJalanBatch':
        result = await handleDeleteSuratJalanBatch(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiTerimaSuratJalan':
        result = await handleTerimaSuratJalan(param, token, cookieUser);
        break;
      case 'apiDeleteKonveksiReturnBatch':
        result = await handleDeleteKonveksiReturnBatch(param, token, cookieUser);
        break;
      case 'apiBayarInvoiceJahit':
        result = await handleBayarInvoiceJahit(param, token, cookieUser);
        break;
      case 'apiGetMakloonSuratJalan':
        result = await handleGetMakloonSuratJalan(token, cookieUser);
        break;
      case 'apiCreateMakloonSuratJalan':
        result = await handleCreateMakloonSuratJalan(param, token, cookieUser);
        break;
      case 'apiDeleteMakloonSuratJalan':
        result = await handleDeleteMakloonSuratJalan(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetRejectDashboard':
        result = await handleGetRejectDashboard(param, token, cookieUser);
        break;
      case 'apiSaveRejectReport':
        result = await handleSaveRejectReport(param, token, cookieUser);
        break;
      case 'apiDeleteRejectReport':
        result = await handleDeleteRejectReport(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetProductionDashboard':
        result = await handleGetProductionDashboard(param, token, cookieUser);
        break;
      case 'apiGetDailyChecklistDashboard':
        result = await handleGetDailyChecklistDashboard(param, token, cookieUser);
        break;
      case 'apiSaveDailyChecklist':
        result = await handleSaveDailyChecklist(param, token, cookieUser);
        break;
      case 'apiSaveDailyChecklistTemplates':
        result = await handleSaveDailyChecklistTemplates(param, token, cookieUser);
        break;

      // Finance, HPP, Dashboard Analytics & Makloon Invoices
      case 'apiGetFinanceSummary':
        result = await handleGetFinanceSummary(param, token, cookieUser);
        break;
      case 'apiGetHPP':
        result = await handleGetHPP(token, cookieUser);
        break;
      case 'apiSaveHPP':
        result = await handleSaveHPP(param, token, cookieUser);
        break;
      case 'apiDeleteHPP':
        result = await handleDeleteHPP(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiRecordBiaya':
        result = await handleRecordBiaya(param, token, cookieUser);
        break;
      case 'apiDeleteBiaya':
        result = await handleDeleteBiaya(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetMakloonInvoices':
        result = await handleGetMakloonInvoices(token, cookieUser);
        break;
      case 'apiSaveMakloonInvoice':
        result = await handleSaveMakloonInvoice(param, token, cookieUser);
        break;
      case 'apiPayMakloonInvoice':
        result = await handlePayMakloonInvoice(param, token, cookieUser);
        break;
      case 'apiDeleteMakloonInvoice':
        result = await handleDeleteMakloonInvoice(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetDashboardAnalytics':
        result = await handleGetDashboardAnalytics(param, token, cookieUser);
        break;
      case 'apiSaveOpeningReceivable':
        result = await handleSaveOpeningReceivable(param, token, cookieUser);
        break;
      case 'apiDeleteOpeningReceivable':
        result = await handleDeleteOpeningReceivable(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiPreviewMarketplaceReconcile':
        result = await handlePreviewMarketplaceReconcile(param, token, cookieUser);
        break;
      case 'apiApplyMarketplaceReconcile':
        result = await handleApplyMarketplaceReconcile(param, token, cookieUser);
        break;

      // Inventory, Cutting & Purchasing
      case 'apiGetInventory':
        result = await handleGetInventory(param, token, cookieUser);
        break;
      case 'apiGetCuttingDashboard':
        result = await handleGetCuttingDashboard(param, token, cookieUser);
        break;
      case 'apiGetInventoryDashboard':
        result = await handleGetInventoryDashboard(param, token, cookieUser);
        break;
      case 'apiAdjustInventoryStock':
        result = await handleAdjustInventoryStock(param, token, cookieUser);
        break;
      case 'apiUpdateInventoryMutasi':
        result = await handleUpdateInventoryMutasi(param, token, cookieUser);
        break;
      case 'apiDeleteInventoryMutasi':
        result = await handleDeleteInventoryMutasi(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiCuttingKain':
        result = await handleCuttingKain(param, token, cookieUser);
        break;
      case 'apiSaveMakloonKainUsage':
        result = await handleSaveMakloonKainUsage(param, token, cookieUser);
        break;
      case 'apiSaveInventoryItem':
        result = await handleSaveInventoryItem(param, token, cookieUser);
        break;
      case 'apiDeleteInventoryItem':
        result = await handleDeleteInventoryItem(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetReadyJerseyStock':
        result = await handleGetReadyJerseyStock(param, token, cookieUser);
        break;
      case 'apiSaveReadyJerseyItem':
        result = await handleSaveReadyJerseyItem(param, token, cookieUser);
        break;
      case 'apiSaveReadyJerseyBatch':
        result = await handleSaveReadyJerseyBatch(param, token, cookieUser);
        break;
      case 'apiAnalyzeReadyJerseyPhoto':
        result = await handleAnalyzeReadyJerseyPhoto(param, token, cookieUser);
        break;
      case 'apiAdjustReadyJerseyStock':
        result = await handleAdjustReadyJerseyStock(param, token, cookieUser);
        break;
      case 'apiDeleteReadyJerseyItem':
        result = await handleDeleteReadyJerseyItem(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetPurchasing':
        result = await handleGetPurchasing(param, token, cookieUser);
        break;
      case 'apiSavePurchasingPO':
        result = await handleSavePurchasingPO(param, token, cookieUser);
        break;
      case 'apiTerimaPO':
        result = await handleTerimaPO(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiUpdatePurchasingPO':
        result = await handleUpdatePurchasingPO(param, token, cookieUser);
        break;
      case 'apiDeletePurchasingPO':
        result = await handleDeletePurchasingPO(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetPurchasingDashboard':
        result = await handleGetPurchasingDashboard(param, token, cookieUser);
        break;
      case 'apiSavePurchasingFinancePrice':
        result = await handleSavePurchasingFinancePrice(param, token, cookieUser);
        break;
      case 'apiLunasiPO':
        result = await handleLunasiPO(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiSaveSupplier':
        result = await handleSaveSupplier(param, token, cookieUser);
        break;

      // HRD, Absensi, Lembur, Kasbon, Slip Gaji & Cicilan
      case 'apiAbsenMasuk':
        result = await handleAbsenMasuk(token, cookieUser);
        break;
      case 'apiAbsenPulang':
        result = await handleAbsenPulang(token, cookieUser);
        break;
      case 'apiGetAbsensiHistory':
        result = await handleGetAbsensiHistory(token, cookieUser);
        break;
      case 'apiRecordLembur':
        result = await handleRecordLembur(param, token, cookieUser);
        break;
      case 'apiUpdateLembur':
        result = await handleUpdateLembur(param, token, cookieUser);
        break;
      case 'apiAjukanKasbon':
        result = await handleAjukanKasbon(param, token, cookieUser);
        break;
      case 'apiProsesKasbon': {
        const kasId = typeof param === 'object' && param !== null ? String((param as any).kasbonId || '') : String(args[0] || '');
        const kasApprove = typeof param === 'object' && param !== null ? Boolean((param as any).statusSetuju) : Boolean(args[1]);
        result = await handleProsesKasbon(kasId, kasApprove, typeof args[2] === 'string' ? args[2] : token, cookieUser);
        break;
      }
      case 'apiLunasiKasbon':
        result = await handleLunasiKasbon(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetHRDashboard':
        result = await handleGetHRDashboard(param, token, cookieUser);
        break;
      case 'apiSaveAdminAbsensiBatch':
        result = await handleSaveAdminAbsensiBatch(param, token, cookieUser);
        break;
      case 'apiDeleteAbsensi':
        result = await handleDeleteAbsensi(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiSaveKaryawan':
        result = await handleSaveKaryawan(param, token, cookieUser);
        break;
      case 'apiDeleteKaryawan':
        result = await handleDeleteKaryawan(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiGetSlipGajiPrefill':
        result = await handleGetSlipGajiPrefill(
          param && typeof param === 'object' && !Array.isArray(param) ? { ...(param as Record<string, unknown>), token } : args,
          cookieUser
        );
        break;
      case 'apiSaveSlipGaji':
        result = await handleSaveSlipGaji(param, token, cookieUser);
        break;
      case 'apiMarkSlipGajiLunas': {
        const slipId = typeof param === 'object' && param !== null ? String((param as any).slipId || '') : String(args[0] || '');
        const catatKas = typeof param === 'object' && param !== null ? Boolean((param as any).catatKas) : Boolean(args[1]);
        result = await handleMarkSlipGajiLunas(slipId, catatKas, typeof args[2] === 'string' ? args[2] : token, cookieUser);
        break;
      }
      case 'apiDeleteSlipGaji':
        result = await handleDeleteSlipGaji(String(param || args[0] || ''), token, cookieUser);
        break;
      case 'apiSaveCicilan':
        result = await handleSaveCicilan(param, token, cookieUser);
        break;
      case 'apiBayarCicilan': {
        const cicId = typeof param === 'object' && param !== null ? String((param as any).cicilanId || '') : String(args[0] || '');
        const cicNom = typeof param === 'object' && param !== null ? Number((param as any).nominal) || 0 : Number(args[1]) || 0;
        result = await handleBayarCicilan(cicId, cicNom, typeof args[2] === 'string' ? args[2] : token, cookieUser);
        break;
      }
      case 'apiDeleteCicilan':
        result = await handleDeleteCicilan(String(param || args[0] || ''), token, cookieUser);
        break;

      default:
        return NextResponse.json({ __rpcError: true, error: `Fungsi API tidak dikenal: ${fn}` }, { status: 404 });
    }

    const syncDomains = MUTATION_DOMAIN_MAP[fn];
    if (syncDomains) {
      await bumpSyncDomains(syncDomains);

      // Publish scoped domain event via Ably so other tabs update without polling DB
      const chTargets = new Set<ArteesRealtimeChannel>();
      if (syncDomains.includes('finance')) chTargets.add('artees:domain:finance');
      if (syncDomains.includes('stage') || syncDomains.includes('order')) chTargets.add('artees:domain:stage');
      if (syncDomains.includes('inventory') || syncDomains.includes('customers') || syncDomains.includes('master') || syncDomains.includes('hrd')) {
        chTargets.add('artees:domain:ops');
      }
      if (chTargets.size > 0) {
        await Promise.all(
          Array.from(chTargets).map((channel) =>
            publishRealtimeEvent({
              channel,
              type: 'DOMAIN_CHANGED',
              actorUserId: cookieUser?.userId || '',
              actorName: cookieUser?.namaLengkap || '',
              payload: { fn, domains: syncDomains },
            })
          )
        );
      }
    }

    return NextResponse.json({ result }, { headers: { 'X-App-Asset-Version': GAS_ASSET_VERSION } });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ __rpcError: true, error: msg }, { status: 400 });
  }
}
