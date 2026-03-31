import { AUDIO_DRIFT_CHECK_MS, AUDIO_DRIFT_THRESHOLD_MS } from '@peanut-gallery/shared';

export class AudioPlayer {
  private audioContext: AudioContext | null = null;
  private audioBuffer: AudioBuffer | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private isPlaying = false;
  private startOffset = 0; // where in the audio we are (seconds)
  private startTime = 0; // audioContext.currentTime when we started
  private playbackRate = 1;
  private driftCheckInterval: number | null = null;
  private onDriftDetected: ((audioTimeMs: number) => void) | null = null;

  async loadFromUrl(url: string): Promise<void> {
    this.stop();

    this.audioContext = new AudioContext();
    this.gainNode = this.audioContext.createGain();
    this.gainNode.connect(this.audioContext.destination);

    const response = await fetch(url);
    const arrayBuffer = await response.arrayBuffer();
    this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);

    console.log('[PeanutGallery] Audio loaded:', this.audioBuffer.duration, 'seconds');
  }

  setDriftCallback(cb: (audioTimeMs: number) => void): void {
    this.onDriftDetected = cb;
  }

  play(): void {
    if (!this.audioContext || !this.audioBuffer || this.isPlaying) return;

    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume();
    }

    this.createAndStartSource(this.startOffset);
    this.isPlaying = true;
  }

  pause(): void {
    if (!this.isPlaying || !this.audioContext) return;

    // Save current position
    this.startOffset = this.getCurrentTime();
    this.destroySource();
    this.isPlaying = false;
  }

  seek(timeMs: number): void {
    const timeSec = timeMs / 1000;
    this.startOffset = timeSec;

    if (this.isPlaying && this.audioContext && this.audioBuffer) {
      this.destroySource();
      this.createAndStartSource(timeSec);
    }
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = rate;
    if (this.sourceNode) {
      this.sourceNode.playbackRate.value = rate;
    }
  }

  stop(): void {
    this.destroySource();
    this.stopDriftCheck();
    this.isPlaying = false;
    this.startOffset = 0;
    this.audioBuffer = null;

    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    this.gainNode = null;
  }

  isLoaded(): boolean {
    return this.audioBuffer !== null;
  }

  getCurrentTime(): number {
    if (!this.audioContext || !this.isPlaying) return this.startOffset;
    return this.startOffset + (this.audioContext.currentTime - this.startTime) * this.playbackRate;
  }

  getCurrentTimeMs(): number {
    return this.getCurrentTime() * 1000;
  }

  startDriftCheck(getVideoTimeMs: () => number): void {
    this.stopDriftCheck();
    this.driftCheckInterval = window.setInterval(() => {
      if (!this.isPlaying) return;

      const audioTimeMs = this.getCurrentTimeMs();
      const videoTimeMs = getVideoTimeMs();
      const drift = Math.abs(audioTimeMs - videoTimeMs);

      if (drift > AUDIO_DRIFT_THRESHOLD_MS) {
        console.log(`[PeanutGallery] Audio drift: ${drift.toFixed(0)}ms, resyncing`);
        this.seek(videoTimeMs);
        this.onDriftDetected?.(videoTimeMs);
      }
    }, AUDIO_DRIFT_CHECK_MS);
  }

  private stopDriftCheck(): void {
    if (this.driftCheckInterval !== null) {
      clearInterval(this.driftCheckInterval);
      this.driftCheckInterval = null;
    }
  }

  private createAndStartSource(offsetSec: number): void {
    if (!this.audioContext || !this.audioBuffer || !this.gainNode) return;

    this.sourceNode = this.audioContext.createBufferSource();
    this.sourceNode.buffer = this.audioBuffer;
    this.sourceNode.playbackRate.value = this.playbackRate;
    this.sourceNode.connect(this.gainNode);

    const clampedOffset = Math.max(0, Math.min(offsetSec, this.audioBuffer.duration));
    this.startOffset = clampedOffset;
    this.startTime = this.audioContext.currentTime;

    this.sourceNode.start(0, clampedOffset);

    this.sourceNode.onended = () => {
      this.isPlaying = false;
    };
  }

  private destroySource(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.stop();
      } catch {}
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
  }
}
