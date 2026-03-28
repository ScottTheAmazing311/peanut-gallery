import type { CommentaryTrack, TextEvent } from './database';

export interface VideoState {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  duration: number;
}

export interface SyncState {
  videoTime: number;
  isPlaying: boolean;
  playbackRate: number;
  activeTrack: CommentaryTrack | null;
  activeTextEvents: TextEvent[];
  audioOffset: number;
}
