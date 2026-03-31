import { VideoObserver } from './video-observer';
import { OverlayRenderer } from './overlay-renderer';
import { AudioPlayer } from './audio-player';
import { SyncEngine } from '../shared/sync-engine';
import { supabase } from '../shared/api-client';
import type { Message, CommentaryMode } from '../shared/messaging';
import type { TextEvent, TrackCreator } from '@peanut-gallery/shared';

console.log('[PeanutGallery] Content script loaded');

const renderer = new OverlayRenderer();
const audioPlayer = new AudioPlayer();

let activeTrackId: string | null = null;
let activeMode: CommentaryMode | null = null;

const syncEngine = new SyncEngine({
  onBubblesUpdate(bubbles) {
    renderer.renderBubbles(bubbles);
  },
  onAudioSeek(timeMs) {
    audioPlayer.seek(timeMs);
  },
  onAudioPlay() {
    audioPlayer.play();
  },
  onAudioPause() {
    audioPlayer.pause();
  },
  onAudioRateChange(rate) {
    audioPlayer.setPlaybackRate(rate);
  },
});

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

    // If a track was already activated, start drift check
    if (activeTrackId && audioPlayer.isLoaded()) {
      audioPlayer.startDriftCheck(() => currentVideoState.currentTimeMs);
    }
  },
  onVideoLost() {
    console.log('[PeanutGallery] Video lost, detaching overlay');
    renderer.detach();
    currentVideoState.hasVideo = false;
    audioPlayer.pause();
  },
  onPlay() {
    currentVideoState.isPlaying = true;
    syncEngine.onPlay();
  },
  onPause() {
    currentVideoState.isPlaying = false;
    syncEngine.onPause();
  },
  onSeeked(timeMs) {
    currentVideoState.currentTimeMs = timeMs;
    syncEngine.onSeeked(timeMs);
  },
  onTimeUpdate(timeMs) {
    currentVideoState.currentTimeMs = timeMs;
    syncEngine.onTimeUpdate(timeMs);
    // Write to shared storage so sidepanel can read it reliably
    chrome.storage.local.set({ pgVideoState: currentVideoState });
  },
  onRateChange(rate) {
    currentVideoState.playbackRate = rate;
    syncEngine.onRateChange(rate);
  },
});

observer.start();

// ---- Track activation ----

async function activateTrack(trackId: string, mode: CommentaryMode) {
  console.log('[PeanutGallery] Activating track:', trackId, 'mode:', mode);

  // Deactivate current if any
  deactivateTrack();

  activeTrackId = trackId;
  activeMode = mode;
  syncEngine.setMode(mode);

  // Fetch track creators
  const { data: creators } = await supabase
    .from('track_creators')
    .select('*')
    .eq('track_id', trackId);

  // Fetch text events
  const { data: events } = await supabase
    .from('text_events')
    .select('*')
    .eq('track_id', trackId)
    .order('timestamp_ms');

  syncEngine.setTrackData(
    (events as TextEvent[]) || [],
    (creators as TrackCreator[]) || [],
  );

  // Load audio if mode includes audio
  if (['audio_only', 'audio_fixed', 'audio_free', 'all'].includes(mode)) {
    const { data: audioTracks } = await supabase
      .from('audio_tracks')
      .select('storage_path')
      .eq('track_id', trackId);

    if (audioTracks && audioTracks.length > 0) {
      const { data: signedUrl } = await supabase.storage
        .from('commentary-audio')
        .createSignedUrl(audioTracks[0].storage_path, 3600);

      if (signedUrl?.signedUrl) {
        try {
          await audioPlayer.loadFromUrl(signedUrl.signedUrl);
          audioPlayer.startDriftCheck(() => currentVideoState.currentTimeMs);

          // Seek audio to current video position
          audioPlayer.seek(currentVideoState.currentTimeMs);

          // If video is already playing, start audio
          if (currentVideoState.isPlaying) {
            audioPlayer.play();
          }
        } catch (err) {
          console.warn('[PeanutGallery] Failed to load audio:', err);
        }
      }
    }
  }

  // Trigger initial bubble render at current position
  syncEngine.onTimeUpdate(currentVideoState.currentTimeMs);

  // Save active state
  chrome.storage.local.set({
    pgActiveTrack: { trackId, mode },
  });

  console.log('[PeanutGallery] Track activated:', events?.length, 'events,', creators?.length, 'creators');
}

function deactivateTrack() {
  activeTrackId = null;
  activeMode = null;
  syncEngine.clear();
  audioPlayer.stop();
  renderer.clearBubbles();
  chrome.storage.local.remove('pgActiveTrack');
  console.log('[PeanutGallery] Track deactivated');
}

// ---- Message listener ----

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  switch (message.type) {
    case 'GET_VIDEO_STATE': {
      sendResponse({
        type: 'VIDEO_STATE',
        payload: { ...currentVideoState },
      });
      break;
    }
    case 'ACTIVATE_TRACK': {
      activateTrack(message.payload.trackId, message.payload.mode)
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true; // async
    }
    case 'DEACTIVATE_TRACK': {
      deactivateTrack();
      sendResponse({ ok: true });
      break;
    }
    case 'SET_COMMENTARY_MODE': {
      activeMode = message.payload.mode;
      syncEngine.setMode(message.payload.mode);
      if (activeTrackId) {
        chrome.storage.local.set({
          pgActiveTrack: { trackId: activeTrackId, mode: activeMode },
        });
      }
      sendResponse({ ok: true });
      break;
    }
    case 'GET_TRACK_STATUS': {
      sendResponse({
        type: 'TRACK_STATUS',
        payload: {
          active: activeTrackId !== null,
          trackId: activeTrackId,
          mode: activeMode,
        },
      });
      break;
    }
    case 'ADD_TEXT_EVENT': {
      const { id, text, speakerLabel, speakerColor, timestampMs, durationMs, positionType, xPercent, yPercent } =
        message.payload;
      renderer.renderBubbles([
        {
          event: {
            id, track_id: '', creator_id: '',
            timestamp_ms: timestampMs, duration_ms: durationMs,
            text, position_type: positionType,
            x_percent: xPercent ?? null, y_percent: yPercent ?? null,
            created_at: '',
          },
          speaker: { label: speakerLabel, color: speakerColor },
        },
      ]);
      setTimeout(() => renderer.removeBubble(id), durationMs);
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
  return true;
});
