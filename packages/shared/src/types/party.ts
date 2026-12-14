export type PartyControlMode = 'host_only' | 'everyone';

export interface PartyParticipant {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  isReady: boolean;
  videoTimeMs: number;
  driftMs: number;
  service: string; // e.g. 'Screening Room', 'Netflix', 'YouTube', 'Plex'
  lastSeenMs: number;
}

export interface PartyLiveBubble {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  videoTimeMs: number;
  durationMs: number;
  positionType: 'fixed' | 'free';
  xPercent: number | null;
  yPercent: number | null;
  isReaction?: boolean;
  createdAtMs: number;
}

export interface PartyPlaybackState {
  isPlaying: boolean;
  baseTimeMs: number;
  anchorServerTimeMs: number;
  playbackRate: number;
  countdownEndsAtMs: number | null; // Synchronized 3-2-1 start timestamp (server clock)
  updatedBy: string;
  updatedByName: string;
  sequence: number;
}

export interface WatchPartyRoom {
  code: string;
  movieTitle: string;
  movieTmdbId: number | null;
  trackId: string | null;
  streamingUrl: string | null;
  hostId: string;
  hostName: string;
  controlMode: PartyControlMode;
  playback: PartyPlaybackState;
  participants: PartyParticipant[];
  liveBubbles: PartyLiveBubble[];
  createdAtMs: number;
}

export type PartyAction =
  | { type: 'PLAY'; timeMs: number; playbackRate?: number }
  | { type: 'PAUSE'; timeMs: number }
  | { type: 'SEEK'; timeMs: number }
  | { type: 'RATE'; playbackRate: number; timeMs: number }
  | { type: 'COUNTDOWN_START'; startFromMs: number; countdownMs?: number }
  | { type: 'SET_CONTROL_MODE'; controlMode: PartyControlMode }
  | { type: 'SET_TRACK'; trackId: string | null }
  | { type: 'SET_READY'; isReady: boolean }
  | { type: 'HEARTBEAT'; videoTimeMs: number; service?: string }
  | {
      type: 'SEND_BUBBLE';
      text: string;
      videoTimeMs: number;
      positionType?: 'fixed' | 'free';
      xPercent?: number | null;
      yPercent?: number | null;
      isReaction?: boolean;
      durationMs?: number;
    };
