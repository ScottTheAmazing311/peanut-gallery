// Typed message protocol between content script, service worker, popup, and sidepanel

// ---- Content script messages (content → sidepanel/background) ----

export interface VideoStateMessage {
  type: 'VIDEO_STATE';
  payload: {
    currentTimeMs: number;
    isPlaying: boolean;
    playbackRate: number;
    duration: number;
    hasVideo: boolean;
  };
}

// ---- Request messages (sidepanel/popup → content script) ----

export interface GetVideoStateMessage {
  type: 'GET_VIDEO_STATE';
}

export interface AddTextEventMessage {
  type: 'ADD_TEXT_EVENT';
  payload: {
    id: string;
    text: string;
    speakerLabel: string;
    speakerColor: string;
    timestampMs: number;
    durationMs: number;
    positionType: 'fixed' | 'free';
    xPercent?: number;
    yPercent?: number;
  };
}

export interface RemoveTextEventMessage {
  type: 'REMOVE_TEXT_EVENT';
  payload: { id: string };
}

export interface ClearOverlayMessage {
  type: 'CLEAR_OVERLAY';
}

export interface StartRecordingMessage {
  type: 'START_RECORDING';
}

export interface StopRecordingMessage {
  type: 'STOP_RECORDING';
}

export type Message =
  | VideoStateMessage
  | GetVideoStateMessage
  | AddTextEventMessage
  | RemoveTextEventMessage
  | ClearOverlayMessage
  | StartRecordingMessage
  | StopRecordingMessage;

// ---- Helpers ----

export function sendToRuntime(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message);
}

export async function sendToActiveTab(message: Message): Promise<unknown> {
  // Route through background service worker which has chrome.tabs access
  return chrome.runtime.sendMessage({ type: 'RELAY_TO_TAB', payload: message });
}
