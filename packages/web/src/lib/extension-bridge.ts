'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PartyControlMode } from '@peanut-gallery/shared';

export interface DetectedStreamTab {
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

function sendBridgeRequest<T = unknown>(action: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('Extension did not respond'));
    }, 5000);

    function onMessage(event: MessageEvent) {
      if (event.source !== window) return;
      const d = event.data;
      if (!d || d.source !== 'pg-extension' || d.requestId !== requestId) return;
      clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      if (d.ok) resolve(d.response as T);
      else reject(new Error(d.error || 'Extension error'));
    }

    window.addEventListener('message', onMessage);
    window.postMessage({ source: 'pg-web', requestId, action, payload }, '*');
  });
}

export function useExtensionBridge() {
  const [installed, setInstalled] = useState(false);
  const [tabs, setTabs] = useState<DetectedStreamTab[]>([]);

  const refreshTabs = useCallback(async () => {
    try {
      const res = await sendBridgeRequest<{ tabs?: DetectedStreamTab[] }>('LIST_TABS');
      setInstalled(true);
      // Filter out our own web hub tab so we show streaming tabs (Plex, Netflix, YouTube, etc.)
      const externalTabs = (res?.tabs || []).filter((t) => {
        try {
          const u = new URL(t.url);
          return u.origin !== window.location.origin;
        } catch {
          return true;
        }
      });
      setTabs(externalTabs);
    } catch {
      // Extension not installed or not yet ready
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (document.documentElement.dataset.pgExtension) {
      setInstalled(true);
      refreshTabs();
    }

    const onReady = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data?.source === 'pg-extension' && event.data?.type === 'PG_EXTENSION_READY') {
        setInstalled(true);
        refreshTabs();
      }
    };
    window.addEventListener('message', onReady);

    const poll = window.setInterval(() => {
      if (document.documentElement.dataset.pgExtension) {
        refreshTabs();
      }
    }, 1500);

    return () => {
      window.removeEventListener('message', onReady);
      clearInterval(poll);
    };
  }, [refreshTabs]);

  const commandTab = useCallback(
    async (tabId: number, message: Record<string, unknown>) => {
      const res = await sendBridgeRequest<Record<string, unknown>>('COMMAND_TAB', {
        tabId,
        message,
      });
      setTimeout(refreshTabs, 250);
      return res;
    },
    [refreshTabs],
  );

  const sendTestBubble = useCallback(
    (tabId: number, text?: string) =>
      commandTab(tabId, { type: 'SEND_TEST_BUBBLE', payload: text ? { text } : undefined }),
    [commandTab],
  );

  const startPartyOnTab = useCallback(
    (tabId: number, opts: { name: string; color: string; controlMode: PartyControlMode }) =>
      commandTab(tabId, { type: 'PARTY_CREATE', payload: opts }),
    [commandTab],
  );

  const joinPartyOnTab = useCallback(
    (tabId: number, opts: { code: string; name: string; color: string }) =>
      commandTab(tabId, { type: 'PARTY_JOIN', payload: opts }),
    [commandTab],
  );

  const leavePartyOnTab = useCallback(
    (tabId: number) => commandTab(tabId, { type: 'PARTY_LEAVE' }),
    [commandTab],
  );

  const countdownOnTab = useCallback(
    (tabId: number) => commandTab(tabId, { type: 'PARTY_COUNTDOWN' }),
    [commandTab],
  );

  const sendLiveBubbleToTab = useCallback(
    (tabId: number, text: string, positionType: 'fixed' | 'free' = 'fixed') =>
      commandTab(tabId, {
        type: 'PARTY_SEND_BUBBLE',
        payload: { text, positionType, isReaction: false },
      }),
    [commandTab],
  );

  const focusTab = useCallback(
    (tabId: number) => sendBridgeRequest('FOCUS_TAB', { tabId }),
    [],
  );

  const openRecorderOnTab = useCallback(
    (tabId: number) => sendBridgeRequest('OPEN_SIDEPANEL', { tabId }),
    [],
  );

  return {
    installed,
    tabs,
    refreshTabs,
    sendTestBubble,
    startPartyOnTab,
    joinPartyOnTab,
    leavePartyOnTab,
    countdownOnTab,
    sendLiveBubbleToTab,
    focusTab,
    openRecorderOnTab,
  };
}
