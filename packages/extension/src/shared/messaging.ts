import type { BubbleStyle, CommentaryMode, PartyControlMode } from '@peanut-gallery/shared';

export type { BubbleStyle, CommentaryMode, PartyControlMode };

export interface StoredVideoState {
  currentTimeMs: number;
  isPlaying: boolean;
  playbackRate: number;
  duration: number;
  hasVideo: boolean;
  isPiP: boolean;
  pageTitle: string;
  pageUrl: string;
  updatedAt: number;
}

export interface VideoStateMessage {
  type: 'VIDEO_STATE';
  payload: StoredVideoState;
}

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
    draggable?: boolean;
  };
}

export interface BubbleMovedMessage {
  type: 'BUBBLE_MOVED';
  payload: {
    id: string;
    xPercent: number;
    yPercent: number;
  };
}

export interface RemoveTextEventMessage {
  type: 'REMOVE_TEXT_EVENT';
  payload: { id: string };
}

export interface ClearOverlayMessage {
  type: 'CLEAR_OVERLAY';
}

export interface PlayVideoMessage {
  type: 'PLAY_VIDEO';
}

export interface PauseVideoMessage {
  type: 'PAUSE_VIDEO';
}

export interface SeekVideoMessage {
  type: 'SEEK_VIDEO';
  payload: { timeMs: number; relative?: boolean };
}

export interface ActivateTrackMessage {
  type: 'ACTIVATE_TRACK';
  payload: {
    trackId: string;
    mode: CommentaryMode;
    bubbleStyle?: BubbleStyle;
    silhouetteMode?: boolean;
    offsetMs?: number;
    volume?: number;
  };
}

export interface DeactivateTrackMessage {
  type: 'DEACTIVATE_TRACK';
}

export interface SetCommentaryModeMessage {
  type: 'SET_COMMENTARY_MODE';
  payload: { mode: CommentaryMode };
}

export interface UpdateOverlayPrefsMessage {
  type: 'UPDATE_OVERLAY_PREFS';
  payload: {
    bubbleStyle?: BubbleStyle;
    silhouetteMode?: boolean;
    offsetMs?: number;
    volume?: number;
    duckVideo?: boolean;
  };
}

export interface GetTrackStatusMessage {
  type: 'GET_TRACK_STATUS';
}

export interface PartyCreateMessage {
  type: 'PARTY_CREATE';
  payload: { name?: string; color?: string; controlMode?: PartyControlMode };
}

export interface PartyJoinMessage {
  type: 'PARTY_JOIN';
  payload: { code: string; name?: string; color?: string };
}

export interface PartyLeaveMessage {
  type: 'PARTY_LEAVE';
}

export interface PartyGetStatusMessage {
  type: 'PARTY_GET_STATUS';
}

export interface PartyCountdownMessage {
  type: 'PARTY_COUNTDOWN';
}

export interface PartyResyncMessage {
  type: 'PARTY_RESYNC';
}

export interface PartyAdBreakMessage {
  type: 'PARTY_AD_BREAK';
  payload: { active: boolean };
}

export interface PartySendBubbleMessage {
  type: 'PARTY_SEND_BUBBLE';
  payload: { text: string; positionType?: 'fixed' | 'free'; isReaction?: boolean };
}

export interface PartySetControlModeMessage {
  type: 'PARTY_SET_CONTROL_MODE';
  payload: { controlMode: PartyControlMode };
}

export interface SendTestBubbleMessage {
  type: 'SEND_TEST_BUBBLE';
  payload?: { text?: string; speakerLabel?: string; speakerColor?: string };
}

export interface TrackStatusMessage {
  type: 'TRACK_STATUS';
  payload: {
    active: boolean;
    trackId: string | null;
    mode: CommentaryMode | null;
    offsetMs: number;
    bubbleStyle: BubbleStyle;
    silhouetteMode: boolean;
    volume: number;
  };
}

export type Message =
  | VideoStateMessage
  | GetVideoStateMessage
  | AddTextEventMessage
  | BubbleMovedMessage
  | RemoveTextEventMessage
  | ClearOverlayMessage
  | PlayVideoMessage
  | PauseVideoMessage
  | SeekVideoMessage
  | ActivateTrackMessage
  | DeactivateTrackMessage
  | SetCommentaryModeMessage
  | UpdateOverlayPrefsMessage
  | GetTrackStatusMessage
  | TrackStatusMessage
  | PartyCreateMessage
  | PartyJoinMessage
  | PartyLeaveMessage
  | PartyGetStatusMessage
  | PartyCountdownMessage
  | PartyResyncMessage
  | PartyAdBreakMessage
  | PartySendBubbleMessage
  | PartySetControlModeMessage
  | SendTestBubbleMessage;

export function sendToRuntime(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message);
}

export async function sendToActiveTab(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage({ type: 'RELAY_TO_TAB', payload: message });
}
