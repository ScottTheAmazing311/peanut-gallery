import { POLL_INTERVAL_MS } from '@peanut-gallery/shared';

export interface VideoObserverEvents {
  onVideoFound: (video: HTMLVideoElement) => void;
  onVideoLost: () => void;
  onPlay: () => void;
  onPause: () => void;
  onSeeked: (timeMs: number) => void;
  onTimeUpdate: (timeMs: number) => void;
  onRateChange: (rate: number) => void;
  onPiPChange?: (isPiP: boolean) => void;
}

export class VideoObserver {
  private observer: MutationObserver | null = null;
  private currentVideo: HTMLVideoElement | null = null;
  private pollTimer: number | null = null;
  private rescanTimer: number | null = null;
  private listeners: VideoObserverEvents;
  private scanScheduled = false;

  constructor(listeners: VideoObserverEvents) {
    this.listeners = listeners;
  }

  start(): void {
    const target = document.body || document.documentElement;
    if (target) {
      this.observer = new MutationObserver(() => this.scheduleScan());
      this.observer.observe(target, { childList: true, subtree: true });
    }

    // Periodic fallback scan catches Shadow DOM & late-sized players (Netflix/Plex/Disney+)
    this.rescanTimer = window.setInterval(() => {
      if (!this.currentVideo || !this.currentVideo.isConnected) {
        this.scan();
      } else {
        // Also check if a larger main video appeared (e.g., ad finished -> feature video)
        const rect = this.currentVideo.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 90) {
          this.scan();
        }
      }
    }, 1500);

    // Capture media play events anywhere in the document (works even inside open shadow roots)
    document.addEventListener('play', this.handleGlobalPlay, true);

    this.scheduleScan();
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.rescanTimer !== null) {
      clearInterval(this.rescanTimer);
      this.rescanTimer = null;
    }
    document.removeEventListener('play', this.handleGlobalPlay, true);
    this.detachVideo();
  }

  getVideo(): HTMLVideoElement | null {
    return this.currentVideo;
  }

  private handleGlobalPlay = (e: Event): void => {
    const target = e.composedPath?.()[0] || e.target;
    if (target instanceof HTMLVideoElement && target !== this.currentVideo) {
      this.scan();
    }
  };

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
    } else if (!mainVideo && this.currentVideo && !this.currentVideo.isConnected) {
      this.detachVideo();
    }
  }

  private findAllVideos(root: Document | ShadowRoot | Element): HTMLVideoElement[] {
    const videos: HTMLVideoElement[] = [];

    const directVideos = root.querySelectorAll('video');
    directVideos.forEach((v) => videos.push(v));

    const allElements = root.querySelectorAll('*');
    allElements.forEach((el) => {
      if (el.shadowRoot) {
        videos.push(...this.findAllVideos(el.shadowRoot));
      }
    });

    return videos;
  }

  private selectMainVideo(videos: HTMLVideoElement[]): HTMLVideoElement | null {
    let best: HTMLVideoElement | null = null;
    let bestScore = 0;

    for (const video of videos) {
      const rect = video.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 60) continue;

      let score = rect.width * rect.height;
      // Prefer actively playing videos with valid metadata over muted hover previews
      if (!video.paused && !video.ended) score *= 1.5;
      if (video.readyState >= 2) score *= 1.2;

      if (score > bestScore) {
        bestScore = score;
        best = video;
      }
    }

    return best;
  }

  private attachVideo(video: HTMLVideoElement): void {
    this.currentVideo = video;
    console.log('[PeanutGallery] Video locked:', video.currentSrc || '(MSE/stream)');

    video.addEventListener('play', this.handlePlay);
    video.addEventListener('playing', this.handlePlay);
    video.addEventListener('pause', this.handlePause);
    video.addEventListener('seeked', this.handleSeeked);
    video.addEventListener('timeupdate', this.handleTimeUpdate);
    video.addEventListener('ratechange', this.handleRateChange);
    video.addEventListener('loadedmetadata', this.handleTimeUpdate);
    video.addEventListener('enterpictureinpicture', this.handleEnterPiP);
    video.addEventListener('leavepictureinpicture', this.handleLeavePiP);

    this.pollTimer = window.setInterval(() => {
      if (this.currentVideo && this.currentVideo.isConnected) {
        this.listeners.onTimeUpdate(this.currentVideo.currentTime * 1000);
      }
    }, POLL_INTERVAL_MS);

    this.listeners.onVideoFound(video);
  }

  private detachVideo(): void {
    if (!this.currentVideo) return;

    this.currentVideo.removeEventListener('play', this.handlePlay);
    this.currentVideo.removeEventListener('playing', this.handlePlay);
    this.currentVideo.removeEventListener('pause', this.handlePause);
    this.currentVideo.removeEventListener('seeked', this.handleSeeked);
    this.currentVideo.removeEventListener('timeupdate', this.handleTimeUpdate);
    this.currentVideo.removeEventListener('ratechange', this.handleRateChange);
    this.currentVideo.removeEventListener('loadedmetadata', this.handleTimeUpdate);
    this.currentVideo.removeEventListener('enterpictureinpicture', this.handleEnterPiP);
    this.currentVideo.removeEventListener('leavepictureinpicture', this.handleLeavePiP);

    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    this.currentVideo = null;
    this.listeners.onVideoLost();
  }

  private handlePlay = (): void => {
    this.listeners.onPlay();
  };

  private handlePause = (): void => {
    this.listeners.onPause();
  };

  private handleSeeked = (): void => {
    if (this.currentVideo) {
      this.listeners.onSeeked(this.currentVideo.currentTime * 1000);
    }
  };

  private handleTimeUpdate = (): void => {
    if (this.currentVideo) {
      this.listeners.onTimeUpdate(this.currentVideo.currentTime * 1000);
    }
  };

  private handleRateChange = (): void => {
    if (this.currentVideo) {
      this.listeners.onRateChange(this.currentVideo.playbackRate);
    }
  };

  private handleEnterPiP = (): void => {
    this.listeners.onPiPChange?.(true);
  };

  private handleLeavePiP = (): void => {
    this.listeners.onPiPChange?.(false);
  };
}
