import { VideoObserver } from './video-observer';
import { OverlayRenderer } from './overlay-renderer';
import type { Message, VideoStateMessage } from '../shared/messaging';
console.log('[PeanutGallery] Content script loaded');

const renderer = new OverlayRenderer();
let currentVideoState = {
  currentTimeMs: 0,
  isPlaying: false,
  playbackRate: 1,
  duration: 0,
  hasVideo: false,
};

const observer = new VideoObserver({
  onVideoFound(video) {
    console.log('[PeanutGallery] Attaching overlay to video');
    renderer.attachToVideo(video);
    currentVideoState.hasVideo = true;
    currentVideoState.duration = video.duration * 1000;
  },
  onVideoLost() {
    console.log('[PeanutGallery] Video lost, detaching overlay');
    renderer.detach();
    currentVideoState.hasVideo = false;
  },
  onPlay() {
    currentVideoState.isPlaying = true;
  },
  onPause() {
    currentVideoState.isPlaying = false;
  },
  onSeeked(timeMs) {
    currentVideoState.currentTimeMs = timeMs;
  },
  onTimeUpdate(timeMs) {
    currentVideoState.currentTimeMs = timeMs;
    // Write to shared storage so sidepanel can read it reliably
    chrome.storage.local.set({ pgVideoState: currentVideoState });
  },
  onRateChange(rate) {
    currentVideoState.playbackRate = rate;
  },
});

observer.start();

// Listen for messages from sidepanel/popup/background
chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  switch (message.type) {
    case 'GET_VIDEO_STATE': {
      const response: VideoStateMessage = {
        type: 'VIDEO_STATE',
        payload: { ...currentVideoState },
      };
      sendResponse(response);
      break;
    }
    case 'ADD_TEXT_EVENT': {
      const { id, text, speakerLabel, speakerColor, timestampMs, durationMs, positionType, xPercent, yPercent } =
        message.payload;
      renderer.renderBubbles([
        {
          event: {
            id,
            track_id: '',
            creator_id: '',
            timestamp_ms: timestampMs,
            duration_ms: durationMs,
            text,
            position_type: positionType,
            x_percent: xPercent ?? null,
            y_percent: yPercent ?? null,
            created_at: '',
          },
          speaker: { label: speakerLabel, color: speakerColor },
        },
      ]);
      // Auto-remove after duration
      setTimeout(() => {
        renderer.removeBubble(id);
      }, durationMs);
      sendResponse({ ok: true });
      break;
    }
    case 'REMOVE_TEXT_EVENT': {
      renderer.removeBubble(message.payload.id);
      sendResponse({ ok: true });
      break;
    }
    case 'CLEAR_OVERLAY': {
      renderer.clearBubbles();
      sendResponse({ ok: true });
      break;
    }
    default:
      break;
  }
  return true; // keep message channel open for async responses
});
