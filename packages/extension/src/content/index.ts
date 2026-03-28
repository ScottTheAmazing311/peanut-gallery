import { VideoObserver } from './video-observer';
import { OverlayRenderer } from './overlay-renderer';

console.log('[PeanutGallery] Content script loaded');

const renderer = new OverlayRenderer();

const observer = new VideoObserver({
  onVideoFound(video) {
    console.log('[PeanutGallery] Attaching overlay to video');
    renderer.attachToVideo(video);
    // M1: render test bubbles to verify overlay works
    renderer.renderTestBubbles();
  },
  onVideoLost() {
    console.log('[PeanutGallery] Video lost, detaching overlay');
    renderer.detach();
  },
  onPlay() {
    // M3: resume commentary
  },
  onPause() {
    // M3: pause commentary
  },
  onSeeked(timeMs) {
    // M3: seek commentary to timeMs
  },
  onTimeUpdate(_timeMs) {
    // M3: sync check
  },
  onRateChange(_rate) {
    // M3: adjust commentary playback rate
  },
});

observer.start();
