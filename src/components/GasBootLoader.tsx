'use client';

import { useEffect } from 'react';
import { createClient, type ClientOptions, type PubSubClient } from '@ably/pubsub-device';
import { GAS_ASSET_VERSION } from '@/lib/assetVersion';

declare global {
  interface Window {
    __INITIAL_GAS_TAB__?: string;
    __GAS_BOOT_STARTED__?: boolean;
    Ably?: {
      createClient: (options: ClientOptions | string) => PubSubClient;
      Realtime: new (options: ClientOptions | string) => PubSubClient;
    };
  }
}

function loadScriptSequential(urls: string[], index = 0) {
  if (index >= urls.length) return;
  const src = urls[index];
  const existing = document.querySelector(`script[data-gas-src="${src}"]`);
  if (existing) {
    loadScriptSequential(urls, index + 1);
    return;
  }
  const s = document.createElement('script');
  s.src = src;
  s.async = false;
  s.setAttribute('data-gas-src', src);
  s.onload = () => loadScriptSequential(urls, index + 1);
  s.onerror = () => loadScriptSequential(urls, index + 1);
  document.body.appendChild(s);
}

export default function GasBootLoader({ initialTab }: { initialTab?: string }) {
  useEffect(() => {
    window.__INITIAL_GAS_TAB__ = initialTab || '';
    (window as unknown as { __GAS_CLIENT_VERSION__?: string }).__GAS_CLIENT_VERSION__ =
      (window as unknown as { __GAS_CLIENT_VERSION__?: string }).__GAS_CLIENT_VERSION__ || GAS_ASSET_VERSION;
    if (window.__GAS_BOOT_STARTED__) {
      const w = window as unknown as { switchTab?: (t: string) => void; appState?: { token?: string } };
      if (initialTab && w.appState?.token && typeof w.switchTab === 'function') {
        w.switchTab(initialTab);
      }
      return;
    }
    window.__GAS_BOOT_STARTED__ = true;
    window.Ably = {
      createClient,
      Realtime: function AblyDeviceRealtime(options: ClientOptions | string) {
        return createClient(options);
      } as unknown as new (options: ClientOptions | string) => PubSubClient,
    };

    loadScriptSequential([
      'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
      'https://www.gstatic.com/firebasejs/10.14.1/firebase-database-compat.js',
      `/gas/shim.js?v=${GAS_ASSET_VERSION}`,
      `/gas/scripts.js?v=${GAS_ASSET_VERSION}`,
    ]);
  }, [initialTab]);

  return null;
}
