import { AUDIO_DRIFT_CHECK_MS, AUDIO_DRIFT_THRESHOLD_MS } from '@peanut-gallery/shared';

/**
 * Streaming HTMLAudioElement-based commentary player.
 * Unlike AudioContext.decodeAudioData(), streaming handles 2+ hour movie commentary
 * tracks smoothly with minimal memory overhead while preserving vocal pitch on speed changes.
 */
export class AudioPlayer {
  private audioEl: HTMLAudioElement | null = null;
  private isLoadedFlag = false;
  private playbackRate = 1;
  private volume = 0.85;
  private offsetMs = 0;
  private driftCheckInterval: number | null = null;

  async loadFromUrl(url: string): Promise<void> {
    this.stop();

    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audio.volume = this.volume;
    audio.playbackRate = this.playbackRate;
    if ('preservesPitch' in audio) {
      (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
    }

    await new Promise<void>((resolve, reject) => {
      const onReady = () => {
        cleanup();
        this.isLoadedFlag = true;
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Failed to load commentary audio stream'));
      };
      const cleanup = () => {
        audio.removeEventListener('canplay', onReady);
        audio.removeEventListener('error', onError);
      };
      audio.addEventListener('canplay', onReady);
      audio.addEventListener('error', onError);
      audio.src = url;
      audio.load();
    });

    this.audioEl = audio;
    console.log('[PeanutGallery] Audio stream ready:', audio.duration, 's');
  }

  setOffsetMs(offsetMs: number): void {
    this.offsetMs = offsetMs;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.audioEl) {
      this.audioEl.volume = this.volume;
    }
  }

  play(): void {
    if (!this.audioEl || !this.isLoadedFlag) return;
    this.audioEl.play().catch((err) => {
      console.warn('[PeanutGallery] Audio autoplay deferred:', err.message);
    });
  }

  pause(): void {
    if (!this.audioEl) return;
    this.audioEl.pause();
  }

  seek(videoTimeMs: number): void {
    if (!this.audioEl || !this.isLoadedFlag) return;
    const targetSec = Math.max(0, (videoTimeMs - this.offsetMs) / 1000);
    if (Number.isFinite(this.audioEl.duration) && targetSec > this.audioEl.duration) {
      this.audioEl.pause();
      return;
    }
    this.audioEl.currentTime = targetSec;
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = rate;
    if (this.audioEl) {
      this.audioEl.playbackRate = rate;
    }
  }

  stop(): void {
    this.stopDriftCheck();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    this.isLoadedFlag = false;
  }

  isLoaded(): boolean {
    return this.isLoadedFlag && this.audioEl !== null;
  }

  startDriftCheck(getVideoTimeMs: () => number): void {
    this.stopDriftCheck();
    this.driftCheckInterval = window.setInterval(() => {
      if (!this.audioEl || this.audioEl.paused || !this.isLoadedFlag) return;
      const expectedAudioMs = Math.max(0, getVideoTimeMs() - this.offsetMs);
      const actualAudioMs = this.audioEl.currentTime * 1000;
      const drift = Math.abs(actualAudioMs - expectedAudioMs);

      if (drift > AUDIO_DRIFT_THRESHOLD_MS) {
        console.log(`[PeanutGallery] Audio drift ${drift.toFixed(0)}ms -> resyncing`);
        this.seek(getVideoTimeMs());
      }
    }, AUDIO_DRIFT_CHECK_MS);
  }

  private stopDriftCheck(): void {
    if (this.driftCheckInterval !== null) {
      clearInterval(this.driftCheckInterval);
      this.driftCheckInterval = null;
    }
  }
}
