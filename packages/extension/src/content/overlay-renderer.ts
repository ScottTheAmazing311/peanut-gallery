import { OVERLAY_Z_INDEX, FIXED_THOUGHTS_HEIGHT_PERCENT } from '@peanut-gallery/shared';
import type { TextEvent, TrackCreator } from '@peanut-gallery/shared';

export interface BubbleData {
  event: TextEvent;
  speaker: { label: string; color: string };
}

export class OverlayRenderer {
  private overlay: HTMLDivElement | null = null;
  private fixedContainer: HTMLDivElement | null = null;
  private freeContainer: HTMLDivElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private activeBubbles: Map<string, HTMLDivElement> = new Map();

  attachToVideo(video: HTMLVideoElement): void {
    this.detach();

    // Create overlay as sibling of video — follows into fullscreen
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

    // Fixed thoughts container (bottom 33%)
    this.fixedContainer = document.createElement('div');
    this.fixedContainer.id = 'pg-fixed-thoughts';
    Object.assign(this.fixedContainer.style, {
      position: 'absolute',
      bottom: '0',
      left: '0',
      right: '0',
      height: `${FIXED_THOUGHTS_HEIGHT_PERCENT}%`,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      padding: '16px 24px',
      gap: '8px',
    });

    // Free thoughts container (full canvas)
    this.freeContainer = document.createElement('div');
    this.freeContainer.id = 'pg-free-thoughts';
    Object.assign(this.freeContainer.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      right: '0',
      bottom: '0',
    });

    this.overlay.appendChild(this.freeContainer);
    this.overlay.appendChild(this.fixedContainer);

    // Insert overlay. Ensure parent is positioned.
    const parent = video.parentElement;
    if (parent) {
      const parentPosition = getComputedStyle(parent).position;
      if (parentPosition === 'static') {
        parent.style.position = 'relative';
      }
      parent.appendChild(this.overlay);
    }

    // Track video resizing
    this.resizeObserver = new ResizeObserver(() => this.syncSize(video));
    this.resizeObserver.observe(video);
    this.syncSize(video);

    console.log('[PeanutGallery] Overlay attached');
  }

  detach(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.overlay?.remove();
    this.overlay = null;
    this.fixedContainer = null;
    this.freeContainer = null;
    this.activeBubbles.clear();
  }

  renderBubbles(bubbles: BubbleData[]): void {
    if (!this.fixedContainer || !this.freeContainer) return;

    const activeIds = new Set(bubbles.map((b) => b.event.id));

    // Remove bubbles that are no longer active
    for (const [id, el] of this.activeBubbles) {
      if (!activeIds.has(id)) {
        el.classList.add('pg-fade-out');
        const element = el;
        setTimeout(() => element.remove(), 300);
        this.activeBubbles.delete(id);
      }
    }

    // Add new bubbles
    for (const bubble of bubbles) {
      if (this.activeBubbles.has(bubble.event.id)) continue;

      const el = this.createBubbleElement(bubble);

      if (bubble.event.position_type === 'free' && bubble.event.x_percent != null && bubble.event.y_percent != null) {
        Object.assign(el.style, {
          position: 'absolute',
          left: `${bubble.event.x_percent}%`,
          top: `${bubble.event.y_percent}%`,
        });
        this.freeContainer.appendChild(el);
      } else {
        this.fixedContainer.appendChild(el);
      }

      this.activeBubbles.set(bubble.event.id, el);
    }
  }

  removeBubble(id: string): void {
    const el = this.activeBubbles.get(id);
    if (el) {
      el.classList.add('pg-fade-out');
      setTimeout(() => el.remove(), 300);
      this.activeBubbles.delete(id);
    }
  }

  clearBubbles(): void {
    for (const [id, el] of this.activeBubbles) {
      el.remove();
    }
    this.activeBubbles.clear();
  }

  renderTestBubbles(): void {
    const testBubbles: BubbleData[] = [
      {
        event: {
          id: 'test-1',
          track_id: '',
          creator_id: '',
          timestamp_ms: 0,
          duration_ms: 999999,
          text: 'Oh man, look at that shot. Kubrick was insane.',
          position_type: 'fixed',
          x_percent: null,
          y_percent: null,
          created_at: '',
        },
        speaker: { label: 'Scott', color: '#FF6B6B' },
      },
      {
        event: {
          id: 'test-2',
          track_id: '',
          creator_id: '',
          timestamp_ms: 0,
          duration_ms: 999999,
          text: 'The symmetry in every frame is wild.',
          position_type: 'fixed',
          x_percent: null,
          y_percent: null,
          created_at: '',
        },
        speaker: { label: 'Mike', color: '#4ECDC4' },
      },
    ];

    this.renderBubbles(testBubbles);
  }

  private createBubbleElement(bubble: BubbleData): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'pg-bubble pg-fade-in';
    el.dataset.eventId = bubble.event.id;

    Object.assign(el.style, {
      background: 'rgba(0, 0, 0, 0.75)',
      color: 'white',
      padding: '8px 14px',
      borderRadius: '8px',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: '15px',
      maxWidth: '400px',
      borderLeft: `3px solid ${bubble.speaker.color}`,
    });

    const speakerEl = document.createElement('span');
    speakerEl.className = 'pg-speaker';
    Object.assign(speakerEl.style, {
      fontSize: '11px',
      fontWeight: '600',
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      color: bubble.speaker.color,
      display: 'block',
      marginBottom: '2px',
    });
    speakerEl.textContent = bubble.speaker.label;

    const textEl = document.createElement('span');
    textEl.textContent = bubble.event.text;

    el.appendChild(speakerEl);
    el.appendChild(textEl);

    return el;
  }

  private syncSize(video: HTMLVideoElement): void {
    if (!this.overlay) return;
    const rect = video.getBoundingClientRect();
    Object.assign(this.overlay.style, {
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
  }
}
