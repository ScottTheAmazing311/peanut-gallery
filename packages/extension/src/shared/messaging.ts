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

// ---- M3: Viewer playback messages ----

export interface ActivateTrackMessage {
  type: 'ACTIVATE_TRACK';
  payload: {
    trackId: string;
    mode: CommentaryMode;
  };
}

export interface DeactivateTrackMessage {
  type: 'DEACTIVATE_TRACK';
}

export interface SetCommentaryModeMessage {
  type: 'SET_COMMENTARY_MODE';
  payload: { mode: CommentaryMode };
}

export interface TrackStatusMessage {
  type: 'TRACK_STATUS';
  payload: {
    active: boolean;
    trackId: string | null;
    mode: CommentaryMode | null;
  };
}

export interface GetTrackStatusMessage {
  type: 'GET_TRACK_STATUS';
}

export type CommentaryMode = 'audio_only' | 'fixed_text' | 'free_text' | 'audio_fixed' | 'audio_free' | 'all';

export type Message =
  | VideoStateMessage
  | GetVideoStateMessage
  | AddTextEventMessage
  | RemoveTextEventMessage
  | ClearOverlayMessage
  | StartRecordingMessage
  | StopRecordingMessage
  | ActivateTrackMessage
  | DeactivateTrackMessage
  | SetCommentaryModeMessage
  | TrackStatusMessage
  | GetTrackStatusMessage;

// ---- Helpers ----

export function sendToRuntime(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message);
}

export async function sendToActiveTab(message: Message): Promise<unknown> {
  // Route through background service worker which has chrome.tabs access
  return chrome.runtime.sendMessage({ type: 'RELAY_TO_TAB', payload: message });
}
