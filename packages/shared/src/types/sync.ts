import type { CommentaryTrack, TextEvent } from './database';

export type CommentaryMode =
  | 'all'
  | 'audio_fixed'
  | 'audio_free'
  | 'audio_only'
  | 'fixed_text'
  | 'free_text';

export type BubbleStyle = 'glass' | 'popup' | 'neon' | 'minimal';

export interface VideoState {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  duration: number;
}

export interface OverlayPreferences {
  mode: CommentaryMode;
  bubbleStyle: BubbleStyle;
  silhouetteMode: boolean;
  offsetMs: number;
  commentaryVolume: number;
  duckVideoAudio: boolean;
}

export interface SyncState {
  videoTime: number;
  isPlaying: boolean;
  playbackRate: number;
  activeTrack: CommentaryTrack | null;
  activeTextEvents: TextEvent[];
  audioOffset: number;
  preferences: OverlayPreferences;
}
