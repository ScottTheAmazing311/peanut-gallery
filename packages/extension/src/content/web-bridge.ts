import { isWebHubHost } from '../shared/config';

export interface TabVideoSummary {
  tabId: number;
  frameId: number;
  service: string;
  title: string;
  url: string;
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
  partyCode: string | null;
  partyMembersCount: number;
  partySyncLabel: string | null;
  updatedAt: number;
}

function isWebHubOrigin(): boolean {
  return isWebHubHost(location.hostname);
}

/**
 * Exposes a clean postMessage bridge when running on the Peanut Gallery Web Hub,
 * allowing the website to see open Plex/Netflix/YouTube tabs and trigger overlays
 * or Watch Parties directly on those tabs.
 */
export function initWebHubBridge(): boolean {
  if (window !== window.top) return false;
  if (!isWebHubOrigin()) return false;

  document.documentElement.dataset.pgExtension = '2.1.0';
  window.postMessage(
    { source: 'pg-extension', type: 'PG_EXTENSION_READY', version: '2.1.0' },
    '*',
  );

  window.addEventListener('message', async (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'pg-web' || !data.requestId) return;

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'PG_WEB_BRIDGE',
        action: data.action,
        payload: data.payload,
      });
      window.postMessage(
        {
          source: 'pg-extension',
          requestId: data.requestId,
          ok: true,
          response,
        },
        '*',
      );
    } catch (err: unknown) {
      window.postMessage(
        {
          source: 'pg-extension',
          requestId: data.requestId,
          ok: false,
          error: err instanceof Error ? err.message : 'Extension bridge error',
        },
        '*',
      );
    }
  });

  return true;
}
