import { GAS_ASSET_VERSION } from '@/lib/assetVersion';
import {
  GAS_LOGIN_HTML,
  GAS_SIDEBAR_HTML,
  GAS_HEADER_HTML,
  GAS_FOOTER_HTML,
  GAS_MODAL_HTML,
} from '@/gas-mirror/partials';
import GasBootLoader from './GasBootLoader';

export default function GasExactShell({ initialTab }: { initialTab?: string }) {
  const fullBodyHtml = `
${GAS_LOGIN_HTML}
<div class="app-container" id="appShell" style="display:none;">
  ${GAS_SIDEBAR_HTML}
  <div class="main-wrapper">
    ${GAS_HEADER_HTML}
    <main class="content-body" id="viewContainer"></main>
    ${GAS_FOOTER_HTML}
  </div>
</div>
${GAS_MODAL_HTML}
<div class="toast-container" id="toastContainer"></div>
<div id="teamChatWidgetRoot" style="display:none;"></div>
`;

  return (
    <>
      <link rel="stylesheet" href={`/gas/styles.css?v=${GAS_ASSET_VERSION}`} />
      <div suppressHydrationWarning dangerouslySetInnerHTML={{ __html: fullBodyHtml }} />
      <GasBootLoader initialTab={initialTab} />
    </>
  );
}
