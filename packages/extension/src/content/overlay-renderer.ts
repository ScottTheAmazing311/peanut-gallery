import {
  OVERLAY_Z_INDEX,
  FIXED_THOUGHTS_HEIGHT_PERCENT,
  type BubbleStyle,
  type TextEvent,
} from '@peanut-gallery/shared';

export interface BubbleData {
  event: TextEvent;
  speaker: { label: string; color: string };
  draggable?: boolean;
  onMove?: (xPercent: number, yPercent: number) => void;
}

export class OverlayRenderer {
  private overlay: HTMLDivElement | null = null;
  private fixedContainer: HTMLDivElement | null = null;
  private freeContainer: HTMLDivElement | null = null;
  private silhouetteBar: HTMLDivElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private activeBubbles: Map<string, HTMLDivElement> = new Map();
  private transientTimers: Map<string, number> = new Map();
  private attachedVideo: HTMLVideoElement | null = null;

  private bubbleStyle: BubbleStyle = 'popup';
  private silhouetteMode = false;
  private onBubbleMoved?: (id: string, xPercent: number, yPercent: number) => void;

  setMoveCallback(cb: (id: string, xPercent: number, yPercent: number) => void): void {
    this.onBubbleMoved = cb;
  }

  setPreferences(prefs: { bubbleStyle?: BubbleStyle; silhouetteMode?: boolean }): void {
    if (prefs.bubbleStyle) this.bubbleStyle = prefs.bubbleStyle;
    if (typeof prefs.silhouetteMode === 'boolean') {
      this.silhouetteMode = prefs.silhouetteMode;
      this.updateSilhouetteVisibility();
    }
  }

  attachToVideo(video: HTMLVideoElement): void {
    this.detach();
    this.attachedVideo = video;

    this.overlay = document.createElement('div');
    this.overlay.id = 'pg-overlay';
    Object.assign(this.overlay.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      right: '0',
      bottom: '0',
      pointerEvents: 'none',
      zIndex: String(OVERLAY_Z_INDEX),
      overflow: 'hidden',
    });

    this.freeContainer = document.createElement('div');
    this.freeContainer.id = 'pg-free-thoughts';
    Object.assign(this.freeContainer.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      right: '0',
      bottom: '0',
    });

    this.fixedContainer = document.createElement('div');
    this.fixedContainer.id = 'pg-fixed-thoughts';
    Object.assign(this.fixedContainer.style, {
      position: 'absolute',
      bottom: this.silhouetteMode ? '48px' : '18px',
      left: '0',
      right: '0',
      height: `${FIXED_THOUGHTS_HEIGHT_PERCENT}%`,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      alignItems: 'flex-start',
      padding: '12px 24px',
      gap: '8px',
    });

    this.silhouetteBar = this.createSilhouetteBar();

    this.overlay.appendChild(this.freeContainer);
    this.overlay.appendChild(this.fixedContainer);
    this.overlay.appendChild(this.silhouetteBar);

    this.mountOverlayForVideo(video);

    this.resizeObserver = new ResizeObserver(() => this.syncSize(video));
    this.resizeObserver.observe(video);
    this.syncSize(video);

    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange);

    console.log('[PeanutGallery] Overlay v2 attached');
  }

  detach(): void {
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.overlay?.remove();
    this.overlay = null;
    this.fixedContainer = null;
    this.freeContainer = null;
    this.silhouetteBar = null;
    this.attachedVideo = null;
    for (const t of this.transientTimers.values()) clearTimeout(t);
    this.transientTimers.clear();
    this.activeBubbles.clear();
  }

  /** Renders synced playback bubbles (diffed cleanly without flickering). */
  renderBubbles(bubbles: BubbleData[]): void {
    if (!this.fixedContainer || !this.freeContainer) return;

    const activeIds = new Set(bubbles.map((b) => b.event.id));

    for (const [id, el] of this.activeBubbles) {
      if (!activeIds.has(id) && !this.transientTimers.has(id)) {
        el.classList.add('pg-fade-out');
        setTimeout(() => el.remove(), 260);
        this.activeBubbles.delete(id);
      }
    }

    for (const bubble of bubbles) {
      if (this.activeBubbles.has(bubble.event.id)) continue;
      this.appendBubbleElement(bubble);
    }

    this.updateSilhouetteTalking(bubbles.length > 0, bubbles[bubbles.length - 1]?.speaker.color);
  }

  /** Adds a single live creator preview bubble without wiping out existing bubbles. */
  addTransientBubble(bubble: BubbleData): void {
    if (!this.fixedContainer || !this.freeContainer) return;
    if (this.activeBubbles.has(bubble.event.id)) {
      this.removeBubble(bubble.event.id);
    }
    this.appendBubbleElement(bubble);
    this.updateSilhouetteTalking(true, bubble.speaker.color);

    const timer = window.setTimeout(() => {
      this.transientTimers.delete(bubble.event.id);
      this.removeBubble(bubble.event.id);
    }, bubble.event.duration_ms);
    this.transientTimers.set(bubble.event.id, timer);
  }

  removeBubble(id: string): void {
    const timer = this.transientTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.transientTimers.delete(id);
    }
    const el = this.activeBubbles.get(id);
    if (el) {
      el.classList.add('pg-fade-out');
      setTimeout(() => el.remove(), 260);
      this.activeBubbles.delete(id);
    }
    if (this.activeBubbles.size === 0) {
      this.updateSilhouetteTalking(false);
    }
  }

  clearBubbles(): void {
    for (const timer of this.transientTimers.values()) clearTimeout(timer);
    this.transientTimers.clear();
    for (const el of this.activeBubbles.values()) el.remove();
    this.activeBubbles.clear();
    this.updateSilhouetteTalking(false);
  }

  private handleFullscreenChange = (): void => {
    if (!this.attachedVideo || !this.overlay) return;
    this.mountOverlayForVideo(this.attachedVideo);
    this.syncSize(this.attachedVideo);
  };

  private mountOverlayForVideo(video: HTMLVideoElement): void {
    if (!this.overlay) return;
    const fsEl = document.fullscreenElement || (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement;
    const targetParent =
      fsEl && fsEl !== video && fsEl.contains(video) ? (fsEl as HTMLElement) : video.parentElement;

    if (!targetParent) return;
    const computedPos = getComputedStyle(targetParent).position;
    if (computedPos === 'static') {
      targetParent.style.position = 'relative';
    }
    if (this.overlay.parentElement !== targetParent) {
      targetParent.appendChild(this.overlay);
    }
  }

  private appendBubbleElement(bubble: BubbleData): void {
    if (!this.fixedContainer || !this.freeContainer) return;
    const el = this.createBubbleElement(bubble);

    if (
      bubble.event.position_type === 'free' &&
      bubble.event.x_percent != null &&
      bubble.event.y_percent != null
    ) {
      Object.assign(el.style, {
        position: 'absolute',
        left: `${bubble.event.x_percent}%`,
        top: `${bubble.event.y_percent}%`,
      });
      if (bubble.draggable) {
        this.enableDrag(el, bubble.event.id, bubble.onMove);
      }
      this.freeContainer.appendChild(el);
    } else {
      if (bubble.draggable) {
        this.enableDrag(el, bubble.event.id, bubble.onMove);
      }
      this.fixedContainer.appendChild(el);
    }

    this.activeBubbles.set(bubble.event.id, el);
  }

  private enableDrag(
    el: HTMLDivElement,
    eventId: string,
    onMove?: (xPercent: number, yPercent: number) => void,
  ): void {
    el.style.pointerEvents = 'auto';
    el.style.cursor = 'grab';
    el.style.userSelect = 'none';
    el.title = 'Drag anywhere on the movie to move this user’s bubbles';

    let dragging = false;
    let moved = false;
    let grabOffsetX = 0;
    let grabOffsetY = 0;

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      moved = false;
      el.style.cursor = 'grabbing';

      const elRect = el.getBoundingClientRect();
      grabOffsetX = e.clientX - elRect.left;
      grabOffsetY = e.clientY - elRect.top;

      // Seamlessly promote a bottom-docked (fixed) bubble into the free overlay layer without jumping
      if (this.overlay && this.freeContainer && el.parentElement !== this.freeContainer) {
        const overlayRect = this.overlay.getBoundingClientRect();
        if (overlayRect.width > 0 && overlayRect.height > 0) {
          const curX = ((elRect.left - overlayRect.left) / overlayRect.width) * 100;
          const curY = ((elRect.top - overlayRect.top) / overlayRect.height) * 100;
          Object.assign(el.style, {
            position: 'absolute',
            left: `${curX.toFixed(1)}%`,
            top: `${curY.toFixed(1)}%`,
          });
          this.freeContainer.appendChild(el);
        }
      }

      // Pause auto-removal while user is actively sliding the bubble
      const activeTimer = this.transientTimers.get(eventId);
      if (activeTimer) {
        clearTimeout(activeTimer);
        this.transientTimers.delete(eventId);
      }

      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging || !this.overlay) return;
      const rect = this.overlay.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      moved = true;
      const rawX = ((e.clientX - grabOffsetX - rect.left) / rect.width) * 100;
      const rawY = ((e.clientY - grabOffsetY - rect.top) / rect.height) * 100;
      const x = Math.max(2, Math.min(82, rawX));
      const y = Math.max(3, Math.min(84, rawY));
      const roundedX = Math.round(x * 10) / 10;
      const roundedY = Math.round(y * 10) / 10;
      el.style.left = `${roundedX}%`;
      el.style.top = `${roundedY}%`;
      onMove?.(roundedX, roundedY);
      this.onBubbleMoved?.(eventId, roundedX, roundedY);
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      el.style.cursor = 'grab';
      // Give the newly placed bubble a fresh 3.5s visibility window before fading
      const timer = window.setTimeout(() => {
        this.removeBubble(eventId);
      }, 3500);
      this.transientTimers.set(eventId, timer);
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (moved) e.preventDefault();
    });
  }

  private createBubbleElement(bubble: BubbleData): HTMLDivElement {
    const el = document.createElement('div');
    el.className = this.bubbleStyle === 'popup' ? 'pg-bubble pg-pop-in' : 'pg-bubble pg-fade-in';
    el.dataset.eventId = bubble.event.id;

    const color = bubble.speaker.color || '#f5b942';

    if (this.bubbleStyle === 'popup') {
      Object.assign(el.style, {
        background: 'rgba(15, 15, 28, 0.94)',
        color: '#ffffff',
        padding: '10px 14px',
        borderRadius: '14px',
        border: `2px solid ${color}`,
        boxShadow: '0 12px 34px rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(12px)',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: '14px',
        lineHeight: '1.35',
        maxWidth: '360px',
      });
    } else if (this.bubbleStyle === 'neon') {
      Object.assign(el.style, {
        background: 'rgba(6, 6, 14, 0.86)',
        color: '#ffffff',
        padding: '10px 14px',
        borderRadius: '10px',
        border: `1.5px solid ${color}`,
        boxShadow: `0 0 22px ${color}55`,
        backdropFilter: 'blur(10px)',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: '14px',
        lineHeight: '1.35',
        maxWidth: '380px',
      });
    } else if (this.bubbleStyle === 'minimal') {
      Object.assign(el.style, {
        background: 'rgba(0, 0, 0, 0.76)',
        color: '#ffffff',
        padding: '7px 12px',
        borderRadius: '8px',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: '14px',
        lineHeight: '1.35',
        maxWidth: '440px',
      });
    } else {
      // Classic Glass
      Object.assign(el.style, {
        background: 'rgba(10, 10, 20, 0.84)',
        color: '#ffffff',
        padding: '9px 14px',
        borderRadius: '10px',
        border: '1px solid rgba(255,255,255,0.14)',
        borderLeft: `4px solid ${color}`,
        backdropFilter: 'blur(12px)',
        boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: '14px',
        lineHeight: '1.35',
        maxWidth: '400px',
      });
    }

    const speakerEl = document.createElement('span');
    speakerEl.className = 'pg-speaker';
    if (this.bubbleStyle === 'popup') {
      Object.assign(speakerEl.style, {
        display: 'inline-block',
        fontSize: '10px',
        fontWeight: '800',
        textTransform: 'uppercase',
        letterSpacing: '0.07em',
        background: color,
        color: '#09090f',
        padding: '2px 7px',
        borderRadius: '999px',
        marginBottom: '5px',
      });
    } else {
      Object.assign(speakerEl.style, {
        fontSize: '11px',
        fontWeight: '700',
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        color,
        display: 'block',
        marginBottom: '2px',
      });
    }
    speakerEl.textContent = bubble.speaker.label;

    const textEl = document.createElement('div');
    textEl.textContent = bubble.event.text;

    el.appendChild(speakerEl);
    el.appendChild(textEl);

    return el;
  }

  private createSilhouetteBar(): HTMLDivElement {
    const bar = document.createElement('div');
    bar.id = 'pg-silhouettes';
    Object.assign(bar.style, {
      position: 'absolute',
      left: '0',
      right: '0',
      bottom: '0',
      height: '52px',
      pointerEvents: 'none',
      display: this.silhouetteMode ? 'block' : 'none',
    });

    bar.innerHTML = `
      <svg viewBox="0 0 1200 100" preserveAspectRatio="none" style="width:100%;height:100%;display:block">
        <rect x="8" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="96" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="184" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="272" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="360" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="448" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="536" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="624" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="712" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <rect x="1116" y="58" width="74" height="46" rx="14" fill="#040408"/>
        <g id="pg-silhouette-hosts">
          <circle cx="885" cy="40" r="17" fill="#030307"/>
          <path d="M852 100 C854 62, 916 62, 918 100 Z" fill="#030307"/>
          <rect x="964" y="24" width="22" height="24" rx="8" fill="#030307"/>
          <circle cx="975" cy="18" r="7" fill="#030307"/>
          <path d="M944 100 C946 56, 1004 56, 1006 100 Z" fill="#030307"/>
          <circle cx="1062" cy="36" r="18" fill="#030307"/>
          <path d="M1030 100 C1032 60, 1094 60, 1096 100 Z" fill="#030307"/>
        </g>
        <line id="pg-silhouette-glow" x1="840" y1="98" x2="1110" y2="98" stroke="#f5b942" stroke-width="4" opacity="0"/>
      </svg>
    `;
    return bar;
  }

  private updateSilhouetteVisibility(): void {
    if (this.silhouetteBar) {
      this.silhouetteBar.style.display = this.silhouetteMode ? 'block' : 'none';
    }
    if (this.fixedContainer) {
      this.fixedContainer.style.bottom = this.silhouetteMode ? '48px' : '18px';
    }
  }

  private updateSilhouetteTalking(talking: boolean, color?: string): void {
    if (!this.silhouetteBar) return;
    const hosts = this.silhouetteBar.querySelector('#pg-silhouette-hosts');
    const glow = this.silhouetteBar.querySelector('#pg-silhouette-glow');
    if (hosts) {
      hosts.classList.toggle('pg-silhouette-talking', talking);
    }
    if (glow) {
      glow.setAttribute('opacity', talking ? '0.8' : '0');
      if (color) glow.setAttribute('stroke', color);
    }
  }

  private syncSize(video: HTMLVideoElement): void {
    if (!this.overlay) return;
    const rect = video.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      Object.assign(this.overlay.style, {
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
    }
  }
}
