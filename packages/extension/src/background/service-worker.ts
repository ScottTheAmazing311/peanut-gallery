import { WEB_HUB_URL } from '../shared/config';
import type { TabVideoSummary } from '../content/web-bridge';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });

chrome.runtime.onInstalled.addListener(() => {
  console.log('[PeanutGallery] Extension v2.1 installed');
});

const videoFrameByTab = new Map<number, number>();
const detectedVideosByTab = new Map<number, TabVideoSummary>();

chrome.tabs.onRemoved.addListener((tabId) => {
  videoFrameByTab.delete(tabId);
  detectedVideosByTab.delete(tabId);
});

async function getTargetTab(): Promise<chrome.tabs.Tab | undefined> {
  const [focused] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (focused?.id) return focused;
  const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
  return current;
}

async function ensureContentScriptInjected(tabId: number): Promise<boolean> {
  try {
    const manifest = chrome.runtime.getManifest();
    const cs = manifest.content_scripts?.[0];
    if (!cs?.js?.length) return false;
    if (cs.css?.length) {
      await chrome.scripting.insertCSS({ target: { tabId, allFrames: true }, files: cs.css }).catch(() => {});
    }
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: cs.js,
    });
    // Give the loader 250ms to import the module and register listeners
    await new Promise((r) => setTimeout(r, 250));
    return true;
  } catch {
    return false;
  }
}

async function sendToSpecificTab(tabId: number, payload: unknown): Promise<unknown> {
  const preferredFrameId = videoFrameByTab.get(tabId);
  try {
    return preferredFrameId !== undefined
      ? await chrome.tabs.sendMessage(tabId, payload, { frameId: preferredFrameId })
      : await chrome.tabs.sendMessage(tabId, payload, { frameId: 0 });
  } catch {
    videoFrameByTab.delete(tabId);
    try {
      return await chrome.tabs.sendMessage(tabId, payload);
    } catch {
      // Self-heal: if tab was already open before extension reload, inject content script and retry!
      const injected = await ensureContentScriptInjected(tabId);
      if (injected) {
        return await chrome.tabs.sendMessage(tabId, payload, { frameId: 0 });
      }
      throw new Error('Could not reach page — please refresh this tab once and try again.');
    }
  }
}

function getFreshDetectedTabs(): TabVideoSummary[] {
  const now = Date.now();
  const list: TabVideoSummary[] = [];
  for (const [tabId, info] of detectedVideosByTab.entries()) {
    if (now - info.updatedAt > 25_000) {
      detectedVideosByTab.delete(tabId);
      continue;
    }
    list.push(info);
  }
  return list.sort((a, b) => Number(b.isPlaying) - Number(a.isPlaying) || b.updatedAt - a.updatedAt);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Content script telemetry: tracks which tabs/frames currently have an active <video>
  if (message?.type === 'VIDEO_FRAME_HEARTBEAT' && sender.tab?.id !== undefined) {
    const tabId = sender.tab.id;
    const frameId = sender.frameId ?? 0;

    if (message.hasVideo) {
      videoFrameByTab.set(tabId, frameId);
      detectedVideosByTab.set(tabId, {
        tabId,
        frameId,
        service: message.service || sender.tab.url || 'Browser Video',
        title: message.title || sender.tab.title || 'Untitled Video',
        url: sender.tab.url || '',
        currentTimeMs: message.currentTimeMs || 0,
        durationMs: message.durationMs || 0,
        isPlaying: Boolean(message.isPlaying),
        partyCode: message.partyCode || null,
        partyMembersCount: message.partyMembersCount || 0,
        partySyncLabel: message.partySyncLabel || null,
        updatedAt: Date.now(),
      });
    } else if (videoFrameByTab.get(tabId) === frameId) {
      videoFrameByTab.delete(tabId);
      detectedVideosByTab.delete(tabId);
    }
    return false;
  }

  // Mirror Watch Party bubbles & playback to the Web Hub server
  // so mobile devices receive every message even if iOS suspends the Supabase WebSocket!
  if (message?.type === 'PARTY_MIRROR_TO_HUB') {
    const { code, body, createMeta } = message;
    if (code && body) {
      (async () => {
        const url = `${WEB_HUB_URL}/api/party/${encodeURIComponent(code)}`;
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (res.status === 404 && createMeta) {
            await fetch(`${WEB_HUB_URL}/api/party`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code, ...createMeta }),
            });
            await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            });
          }
        } catch {
          // Web Hub unreachable — Supabase Realtime handles delivery
        }
      })();
    }
    return false;
  }

  // Pull latest Watch Party room snapshot from the Web Hub server
  // so mobile -> Chrome Desktop chats & playback sync work even if mobile's WebSocket drops!
  if (message?.type === 'PARTY_PULL_FROM_HUB') {
    const { code } = message;
    if (!code) {
      sendResponse({ ok: false });
      return false;
    }
    (async () => {
      try {
        const res = await fetch(
          `${WEB_HUB_URL}/api/party/${encodeURIComponent(code)}`,
          { cache: 'no-store' },
        );
        if (res.status === 404) {
          sendResponse({ ok: false, notFound: true });
          return;
        }
        if (!res.ok) {
          sendResponse({ ok: false });
          return;
        }
        const data = await res.json();
        sendResponse({ ok: true, room: data.room, serverNowMs: data.serverNowMs });
      } catch {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

  // Relay from Popup / Sidepanel -> Active Tab
  if (message?.type === 'RELAY_TO_TAB') {
    (async () => {
      try {
        const tab = await getTargetTab();
        if (!tab?.id) {
          sendResponse(null);
          return;
        }
        const response = await sendToSpecificTab(tab.id, message.payload);
        sendResponse(response);
      } catch (err: unknown) {
        sendResponse({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Refresh your movie tab once and try again.',
        });
      }
    })();
    return true;
  }

  // Bridge commands from Peanut Gallery Web Hub (localhost / peanutgallery.app)
  if (message?.type === 'PG_WEB_BRIDGE') {
    (async () => {
      try {
        const { action, payload } = message;

        if (action === 'LIST_TABS') {
          // Prune any closed tabs cleanly against live chrome.tabs
          const allTabs = await chrome.tabs.query({});
          const openIds = new Set(allTabs.map((t) => t.id).filter((id): id is number => id !== undefined));
          for (const tabId of detectedVideosByTab.keys()) {
            if (!openIds.has(tabId)) {
              detectedVideosByTab.delete(tabId);
              videoFrameByTab.delete(tabId);
            }
          }
          sendResponse({ tabs: getFreshDetectedTabs() });
          return;
        }

        if (action === 'COMMAND_TAB' && typeof payload?.tabId === 'number') {
          const res = await sendToSpecificTab(payload.tabId, payload.message);
          sendResponse(res);
          return;
        }

        if (action === 'FOCUS_TAB' && typeof payload?.tabId === 'number') {
          const tab = await chrome.tabs.update(payload.tabId, { active: true });
          if (tab?.windowId) {
            await chrome.windows.update(tab.windowId, { focused: true });
          }
          sendResponse({ ok: true });
          return;
        }

        if (action === 'OPEN_SIDEPANEL' && typeof payload?.tabId === 'number') {
          const tab = await chrome.tabs.update(payload.tabId, { active: true });
          if (tab?.windowId) {
            await chrome.windows.update(tab.windowId, { focused: true });
          }
          await chrome.sidePanel.open({ tabId: payload.tabId });
          sendResponse({ ok: true });
          return;
        }

        sendResponse({ ok: false, error: 'Unknown bridge action' });
      } catch (err: unknown) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Bridge command failed',
        });
      }
    })();
    return true;
  }

  return false;
});
