import { POLL_INTERVAL_MS } from '@peanut-gallery/shared';

export interface VideoObserverEvents {
  onVideoFound: (video: HTMLVideoElement) => void;
  onVideoLost: () => void;
  onPlay: () => void;
  onPause: () => void;
  onSeeked: (timeMs: number) => void;
  onTimeUpdate: (timeMs: number) => void;
  onRateChange: (rate: number) => void;
}

export class VideoObserver {
  private observer: MutationObserver | null = null;
  private currentVideo: HTMLVideoElement | null = null;
  private pollTimer: number | null = null;
  private listeners: VideoObserverEvents;
  private scanScheduled = false;

  constructor(listeners: VideoObserverEvents) {
    this.listeners = listeners;
  }

  start(): void {
    this.observer = new MutationObserver(() => this.scheduleScan());
    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    // Initial scan
    this.scheduleScan();
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.detachVideo();
  }

  getVideo(): HTMLVideoElement | null {
    return this.currentVideo;
  }

  private scheduleScan(): void {
    if (this.scanScheduled) return;
    this.scanScheduled = true;
    requestAnimationFrame(() => {
      this.scanScheduled = false;
      this.scan();
    });
  }

  private scan(): void {
    const videos = this.findAllVideos(document);
    const mainVideo = this.selectMainVideo(videos);

    if (mainVideo && mainVideo !== this.currentVideo) {
      this.detachVideo();
      this.attachVideo(mainVideo);
    } else if (!mainVideo && this.currentVideo) {
      this.detachVideo();
    }
  }

  private findAllVideos(root: Document | ShadowRoot | Element): HTMLVideoElement[] {
    const videos: HTMLVideoElement[] = [];

    // Direct video elements
    const directVideos = root.querySelectorAll('video');
    directVideos.forEach((v) => videos.push(v));

    // Traverse shadow DOMs (Netflix, etc.)
    const allElements = root.querySelectorAll('*');
    allElements.forEach((el) => {
      if (el.shadowRoot) {
        videos.push(...this.findAllVideos(el.shadowRoot));
      }
    });

    return videos;
  }

  private selectMainVideo(videos: HTMLVideoElement[]): HTMLVideoElement | null {
    let largest: HTMLVideoElement | null = null;
    let largestArea = 0;

    for (const video of videos) {
      const rect = video.getBoundingClientRect();
      // Must be visible
      if (rect.width === 0 || rect.height === 0) continue;

      const area = rect.width * rect.height;
      if (area > largestArea) {
        largestArea = area;
        largest = video;
      }
    }

    return largest;
  }

  private attachVideo(video: HTMLVideoElement): void {
    this.currentVideo = video;
    console.log('[PeanutGallery] Video found:', video.src || '(blob/MSE)');

    video.addEventListener('play', this.handlePlay);
    video.addEventListener('pause', this.handlePause);
    video.addEventListener('seeked', this.handleSeeked);
    video.addEventListener('timeupdate', this.handleTimeUpdate);
    video.addEventListener('ratechange', this.handleRateChange);

    // Fallback poll for platforms that suppress events
    this.pollTimer = window.setInterval(() => {
      if (this.currentVideo) {
        this.listeners.onTimeUpdate(this.currentVideo.currentTime * 1000);
      }
    }, POLL_INTERVAL_MS);

    this.listeners.onVideoFound(video);
  }

  private detachVideo(): void {
    if (!this.currentVideo) return;

    this.currentVideo.removeEventListener('play', this.handlePlay);
    this.currentVideo.removeEventListener('pause', this.handlePause);
    this.currentVideo.removeEventListener('seeked', this.handleSeeked);
    this.currentVideo.removeEventListener('timeupdate', this.handleTimeUpdate);
    this.currentVideo.removeEventListener('ratechange', this.handleRateChange);

    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    this.currentVideo = null;
    this.listeners.onVideoLost();
  }

  private handlePlay = (): void => {
    console.log('[PeanutGallery] Video play');
    this.listeners.onPlay();
  };

  private handlePause = (): void => {
    console.log('[PeanutGallery] Video pause');
    this.listeners.onPause();
  };

  private handleSeeked = (): void => {
    if (this.currentVideo) {
      const timeMs = this.currentVideo.currentTime * 1000;
      console.log('[PeanutGallery] Video seeked to', timeMs);
      this.listeners.onSeeked(timeMs);
    }
  };

  private handleTimeUpdate = (): void => {
    if (this.currentVideo) {
      this.listeners.onTimeUpdate(this.currentVideo.currentTime * 1000);
    }
  };

  private handleRateChange = (): void => {
    if (this.currentVideo) {
      console.log('[PeanutGallery] Playback rate:', this.currentVideo.playbackRate);
      this.listeners.onRateChange(this.currentVideo.playbackRate);
    }
  };
}
