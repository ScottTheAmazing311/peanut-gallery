import type { TextEvent, TrackCreator } from '@peanut-gallery/shared';
import type { CommentaryMode } from './messaging';
import type { BubbleData } from '../content/overlay-renderer';

export interface SyncEngineConfig {
  onBubblesUpdate: (bubbles: BubbleData[]) => void;
  onAudioSeek: (timeMs: number) => void;
  onAudioPlay: () => void;
  onAudioPause: () => void;
  onAudioRateChange: (rate: number) => void;
}

export class SyncEngine {
  private textEvents: TextEvent[] = [];
  private creators: Map<string, TrackCreator> = new Map();
  private mode: CommentaryMode = 'all';
  private offsetMs = 0;
  private config: SyncEngineConfig;
  private lastVideoTimeMs = 0;
  private activeBubbleIds = new Set<string>();

  constructor(config: SyncEngineConfig) {
    this.config = config;
  }

  setTrackData(events: TextEvent[], creators: TrackCreator[]): void {
    this.textEvents = [...events].sort((a, b) => a.timestamp_ms - b.timestamp_ms);
    this.creators.clear();
    for (const c of creators) {
      this.creators.set(c.id, c);
    }
    this.activeBubbleIds.clear();
    this.updateBubbles(this.lastVideoTimeMs);
  }

  setMode(mode: CommentaryMode): void {
    this.mode = mode;
    this.activeBubbleIds.clear();
    this.updateBubbles(this.lastVideoTimeMs);
  }

  setOffsetMs(offsetMs: number): void {
    this.offsetMs = offsetMs;
    this.activeBubbleIds.clear();
    this.updateBubbles(this.lastVideoTimeMs);
    if (this.hasAudio()) {
      this.config.onAudioSeek(this.lastVideoTimeMs);
    }
  }

  getOffsetMs(): number {
    return this.offsetMs;
  }

  getMode(): CommentaryMode {
    return this.mode;
  }

  clear(): void {
    this.textEvents = [];
    this.creators.clear();
    this.activeBubbleIds.clear();
    this.config.onBubblesUpdate([]);
  }

  onTimeUpdate(timeMs: number): void {
    this.lastVideoTimeMs = timeMs;
    this.updateBubbles(timeMs);
  }

  onPlay(): void {
    if (this.hasAudio()) {
      this.config.onAudioPlay();
    }
  }

  onPause(): void {
    if (this.hasAudio()) {
      this.config.onAudioPause();
    }
  }

  onSeeked(timeMs: number): void {
    this.lastVideoTimeMs = timeMs;
    this.activeBubbleIds.clear();
    this.updateBubbles(timeMs);
    if (this.hasAudio()) {
      this.config.onAudioSeek(timeMs);
    }
  }

  onRateChange(rate: number): void {
    if (this.hasAudio()) {
      this.config.onAudioRateChange(rate);
    }
  }

  private hasAudio(): boolean {
    return ['audio_only', 'audio_fixed', 'audio_free', 'all'].includes(this.mode);
  }

  private showsFixedText(): boolean {
    return ['fixed_text', 'audio_fixed', 'all'].includes(this.mode);
  }

  private showsFreeText(): boolean {
    return ['free_text', 'audio_free', 'all'].includes(this.mode);
  }

  private updateBubbles(timeMs: number): void {
    const effectiveTime = timeMs - this.offsetMs;
    const visibleBubbles: BubbleData[] = [];

    for (const event of this.textEvents) {
      const start = event.timestamp_ms;
      const end = event.timestamp_ms + event.duration_ms;

      if (effectiveTime >= start && effectiveTime <= end) {
        if (event.position_type === 'fixed' && !this.showsFixedText()) continue;
        if (event.position_type === 'free' && !this.showsFreeText()) continue;

        const creator = this.creators.get(event.creator_id);
        visibleBubbles.push({
          event,
          speaker: {
            label: creator?.speaker_label || 'Host',
            color: creator?.color || '#f5b942',
          },
        });
      }
    }

    const newIds = new Set(visibleBubbles.map((b) => b.event.id));
    const changed =
      newIds.size !== this.activeBubbleIds.size ||
      [...newIds].some((id) => !this.activeBubbleIds.has(id));

    if (changed) {
      this.activeBubbleIds = newIds;
      this.config.onBubblesUpdate(visibleBubbles);
    }
  }
}
