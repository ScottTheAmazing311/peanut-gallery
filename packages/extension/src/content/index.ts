import './overlay.css';
import { VideoObserver } from './video-observer';
import { OverlayRenderer } from './overlay-renderer';
import { AudioPlayer } from './audio-player';
import { WatchPartyClient } from './watch-party';
import { initWebHubBridge } from './web-bridge';
import { SyncEngine } from '../shared/sync-engine';
import { getSupabase } from '../shared/api-client';
import type { BubbleStyle, CommentaryMode, Message, StoredVideoState } from '../shared/messaging';
import type { TextEvent, TrackCreator } from '@peanut-gallery/shared';

// Activate Web Hub bridge if this tab is Peanut Gallery Web Hub (localhost / peanutgallery.app)
initWebHubBridge();

function detectServiceLabel(): string {
  const host = location.hostname.toLowerCase();
  const port = location.port;
  const title = (document.title || '').toLowerCase();

  if (host.includes('plex') || port === '32400' || title.includes('plex')) return 'Plex';
  if (host.includes('netflix')) return 'Netflix';
  if (host.includes('youtube')) return 'YouTube';
  if (host.includes('disneyplus')) return 'Disney+';
  if (host.includes('hulu')) return 'Hulu';
  if (host.includes('primevideo') || host.includes('amazon')) return 'Prime Video';
  if (host.includes('max.com') || host.includes('hbomax')) return 'Max';
  if (host.includes('apple')) return 'Apple TV+';
  if (host.includes('peacock')) return 'Peacock';
  if (host.includes('paramount')) return 'Paramount+';
  if (host.includes('jellyfin') || port === '8096') return 'Jellyfin';
  if (host.includes('tubi')) return 'Tubi';
  if (host.includes('vimeo')) return 'Vimeo';
  if (host.includes('twitch')) return 'Twitch';
  if (host === 'localhost' || host === '127.0.0.1') return 'Local Video';
  return host;
}

const renderer = new OverlayRenderer();
const audioPlayer = new AudioPlayer();
let watchParty: WatchPartyClient;

let activeTrackId: string | null = null;
let activeMode: CommentaryMode | null = null;
let activeBubbleStyle: BubbleStyle = 'popup';
let activeSilhouetteMode = false;
let activeVolume = 0.85;
let duckVideo = false;
let originalVideoVolume: number | null = null;

renderer.setMoveCallback((id, xPercent, yPercent) => {
  if (!isExtensionAlive()) return;
  try {
    chrome.runtime
      .sendMessage({
        type: 'BUBBLE_MOVED',
        payload: { id, xPercent, yPercent },
      })
      .catch(() => {});
  } catch {}
});

const syncEngine = new SyncEngine({
  onBubblesUpdate(bubbles) {
    renderer.renderBubbles(bubbles);
    const video = observer.getVideo();
    if (video && duckVideo && activeTrackId) {
      if (bubbles.length > 0) {
        if (originalVideoVolume === null) originalVideoVolume = video.volume;
        video.volume = Math.max(0.15, originalVideoVolume * 0.45);
      } else if (originalVideoVolume !== null) {
        video.volume = originalVideoVolume;
        originalVideoVolume = null;
      }
    }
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

const currentVideoState: StoredVideoState = {
  currentTimeMs: 0,
  isPlaying: false,
  playbackRate: 1,
  duration: 0,
  hasVideo: false,
  isPiP: false,
  pageTitle: document.title,
  pageUrl: location.hostname,
  updatedAt: Date.now(),
};

let lastHeartbeatSentAt = 0;

function isExtensionAlive(): boolean {
  try {
    return Boolean(typeof chrome !== 'undefined' && chrome.runtime?.id);
  } catch {
    return false;
  }
}

function publishVideoState(forceHeartbeat = false) {
  if (!isExtensionAlive()) {
    observer.stop();
    return;
  }
  currentVideoState.pageTitle = document.title || location.hostname;
  currentVideoState.updatedAt = Date.now();
  try {
    chrome.storage.local.set({ pgVideoState: { ...currentVideoState } }).catch(() => {});
  } catch {}

  const now = Date.now();
  if (forceHeartbeat || now - lastHeartbeatSentAt >= 750) {
    lastHeartbeatSentAt = now;
    const partyStatus = watchParty?.getStatus();
    try {
      chrome.runtime
        .sendMessage({
          type: 'VIDEO_FRAME_HEARTBEAT',
          hasVideo: currentVideoState.hasVideo,
          service: detectServiceLabel(),
          title: currentVideoState.pageTitle,
          currentTimeMs: Math.round(currentVideoState.currentTimeMs),
          durationMs: Math.round(currentVideoState.duration),
          isPlaying: currentVideoState.isPlaying,
          partyCode: partyStatus?.connected ? partyStatus.code : null,
          partyMembersCount: partyStatus?.connected ? Math.max(1, partyStatus.members.length) : 0,
          partySyncLabel: partyStatus?.connected ? partyStatus.syncLabel : null,
        })
        .catch(() => {});
    } catch {}
  }
}

const observer = new VideoObserver({
  onVideoFound(video) {
    renderer.attachToVideo(video);
    currentVideoState.hasVideo = true;
    currentVideoState.duration = Number.isFinite(video.duration) ? video.duration * 1000 : 0;
    currentVideoState.currentTimeMs = video.currentTime * 1000;
    currentVideoState.isPlaying = !video.paused && !video.ended;
    currentVideoState.playbackRate = video.playbackRate || 1;
    publishVideoState(true);

    if (activeTrackId && audioPlayer.isLoaded()) {
      audioPlayer.startDriftCheck(() => currentVideoState.currentTimeMs);
    }
  },
  onVideoLost() {
    renderer.detach();
    currentVideoState.hasVideo = false;
    currentVideoState.isPlaying = false;
    audioPlayer.pause();
    publishVideoState(true);
  },
  onPlay() {
    currentVideoState.isPlaying = true;
    syncEngine.onPlay();
    watchParty?.onLocalPlay();
    publishVideoState(true);
  },
  onPause() {
    currentVideoState.isPlaying = false;
    syncEngine.onPause();
    watchParty?.onLocalPause();
    publishVideoState(true);
  },
  onSeeked(timeMs) {
    currentVideoState.currentTimeMs = timeMs;
    syncEngine.onSeeked(timeMs);
    watchParty?.onLocalSeeked(timeMs);
    publishVideoState(true);
  },
  onTimeUpdate(timeMs) {
    const video = observer.getVideo();
    if (video && Number.isFinite(video.duration)) {
      currentVideoState.duration = video.duration * 1000;
    }
    currentVideoState.currentTimeMs = timeMs;
    syncEngine.onTimeUpdate(timeMs);
    publishVideoState(false);
  },
  onRateChange(rate) {
    currentVideoState.playbackRate = rate;
    syncEngine.onRateChange(rate);
    watchParty?.onLocalRateChange(rate);
  },
  onPiPChange(isPiP) {
    currentVideoState.isPiP = isPiP;
    publishVideoState(true);
  },
});

watchParty = new WatchPartyClient(() => observer.getVideo(), renderer);
observer.start();

async function activateTrack(
  trackId: string,
  mode: CommentaryMode,
  opts?: { bubbleStyle?: BubbleStyle; silhouetteMode?: boolean; offsetMs?: number; volume?: number },
) {
  deactivateTrack();

  activeTrackId = trackId;
  activeMode = mode;
  if (opts?.bubbleStyle) activeBubbleStyle = opts.bubbleStyle;
  if (typeof opts?.silhouetteMode === 'boolean') activeSilhouetteMode = opts.silhouetteMode;
  if (typeof opts?.volume === 'number') activeVolume = opts.volume;
  const offsetMs = opts?.offsetMs ?? 0;

  renderer.setPreferences({
    bubbleStyle: activeBubbleStyle,
    silhouetteMode: activeSilhouetteMode,
  });
  syncEngine.setMode(mode);
  syncEngine.setOffsetMs(offsetMs);
  audioPlayer.setOffsetMs(offsetMs);
  audioPlayer.setVolume(activeVolume);

  const supabase = getSupabase();

  const { data: creators } = await supabase
    .from('track_creators')
    .select('*')
    .eq('track_id', trackId);

  const { data: events } = await supabase
    .from('text_events')
    .select('*')
    .eq('track_id', trackId)
    .order('timestamp_ms');

  syncEngine.setTrackData(
    (events as TextEvent[]) || [],
    (creators as TrackCreator[]) || [],
  );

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
          audioPlayer.seek(currentVideoState.currentTimeMs);
          if (currentVideoState.isPlaying) {
            audioPlayer.play();
          }
        } catch (err) {
          console.warn('[PeanutGallery] Failed to load audio:', err);
        }
      }
    }
  }

  syncEngine.onTimeUpdate(currentVideoState.currentTimeMs);

  if (isExtensionAlive()) {
    try {
      chrome.storage.local
        .set({
          pgActiveTrack: {
            trackId,
            mode,
            offsetMs,
            bubbleStyle: activeBubbleStyle,
            silhouetteMode: activeSilhouetteMode,
            volume: activeVolume,
          },
        })
        .catch(() => {});
    } catch {}
  }
}

function deactivateTrack() {
  const video = observer.getVideo();
  if (video && originalVideoVolume !== null) {
    video.volume = originalVideoVolume;
    originalVideoVolume = null;
  }
  activeTrackId = null;
  activeMode = null;
  syncEngine.clear();
  audioPlayer.stop();
  renderer.clearBubbles();
  if (isExtensionAlive()) {
    try {
      chrome.storage.local.remove('pgActiveTrack').catch(() => {});
    } catch {}
  }
}

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  // Prevent hidden/empty iframes from racing ahead of the main video frame!
  if (window !== window.top && !currentVideoState.hasVideo) {
    return false;
  }

  switch (message.type) {
    case 'GET_VIDEO_STATE': {
      sendResponse({ type: 'VIDEO_STATE', payload: { ...currentVideoState } });
      break;
    }
    case 'SEND_TEST_BUBBLE': {
      const video = observer.getVideo();
      if (!video) {
        sendResponse({ ok: false, error: 'No video detected on this tab yet' });
        break;
      }
      const ts = Math.round(video.currentTime * 1000);
      const customText = message.payload?.text;
      renderer.addTransientBubble({
        event: {
          id: `test-pop-${Date.now()}`,
          track_id: 'test',
          creator_id: 'test',
          timestamp_ms: ts,
          duration_ms: 6000,
          text:
            customText ||
            'Peanut Gallery is locked onto this video. Pause, seek, or drag this bubble anywhere.',
          position_type: 'free',
          x_percent: 54,
          y_percent: 18,
          created_at: new Date().toISOString(),
        },
        speaker: {
          label: message.payload?.speakerLabel || 'Peanut Gallery',
          color: message.payload?.speakerColor || '#38E8D0',
        },
        draggable: true,
      });
      if (!customText) {
        renderer.addTransientBubble({
          event: {
            id: `test-fixed-${Date.now()}`,
            track_id: 'test',
            creator_id: 'test',
            timestamp_ms: ts,
            duration_ms: 6000,
            text: `Synced to ${detectServiceLabel()} — fullscreen & Watch Party are ready.`,
            position_type: 'fixed',
            x_percent: null,
            y_percent: null,
            created_at: new Date().toISOString(),
          },
          speaker: { label: 'Scott', color: '#FF5E6C' },
        });
      }
      sendResponse({ ok: true });
      break;
    }
    case 'ACTIVATE_TRACK': {
      activateTrack(message.payload.trackId, message.payload.mode, message.payload)
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    case 'DEACTIVATE_TRACK': {
      deactivateTrack();
      sendResponse({ ok: true });
      break;
    }
    case 'SET_COMMENTARY_MODE': {
      activeMode = message.payload.mode;
      syncEngine.setMode(message.payload.mode);
      sendResponse({ ok: true });
      break;
    }
    case 'UPDATE_OVERLAY_PREFS': {
      const { bubbleStyle, silhouetteMode, offsetMs, volume, duckVideo: duck } = message.payload;
      if (bubbleStyle) activeBubbleStyle = bubbleStyle;
      if (typeof silhouetteMode === 'boolean') activeSilhouetteMode = silhouetteMode;
      if (typeof offsetMs === 'number') {
        syncEngine.setOffsetMs(offsetMs);
        audioPlayer.setOffsetMs(offsetMs);
      }
      if (typeof volume === 'number') {
        activeVolume = volume;
        audioPlayer.setVolume(volume);
      }
      if (typeof duck === 'boolean') duckVideo = duck;
      renderer.setPreferences({ bubbleStyle: activeBubbleStyle, silhouetteMode: activeSilhouetteMode });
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
          offsetMs: syncEngine.getOffsetMs(),
          bubbleStyle: activeBubbleStyle,
          silhouetteMode: activeSilhouetteMode,
          volume: activeVolume,
        },
      });
      break;
    }
    case 'ADD_TEXT_EVENT': {
      const {
        id,
        text,
        speakerLabel,
        speakerColor,
        timestampMs,
        durationMs,
        positionType,
        xPercent,
        yPercent,
        draggable,
      } = message.payload;
      renderer.addTransientBubble({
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
        draggable,
      });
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
    case 'PLAY_VIDEO': {
      observer.getVideo()?.play();
      sendResponse({ ok: true });
      break;
    }
    case 'PAUSE_VIDEO': {
      observer.getVideo()?.pause();
      sendResponse({ ok: true });
      break;
    }
    case 'SEEK_VIDEO': {
      const video = observer.getVideo();
      if (video) {
        const nextSec = message.payload.relative
          ? video.currentTime + message.payload.timeMs / 1000
          : message.payload.timeMs / 1000;
        video.currentTime = Math.max(0, nextSec);
      }
      sendResponse({ ok: true });
      break;
    }
    case 'PARTY_CREATE': {
      watchParty
        .createParty(message.payload)
        .then((status) => {
          publishVideoState(true);
          sendResponse({ ok: true, status });
        })
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    case 'PARTY_JOIN': {
      watchParty
        .joinParty(message.payload)
        .then((status) => {
          publishVideoState(true);
          sendResponse({ ok: true, status });
        })
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    case 'PARTY_LEAVE': {
      watchParty
        .leaveParty(true)
        .then(() => {
          publishVideoState(true);
          sendResponse({ ok: true });
        })
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    case 'PARTY_GET_STATUS': {
      sendResponse({ ok: true, status: watchParty.getStatus() });
      break;
    }
    case 'PARTY_COUNTDOWN': {
      watchParty.startCountdown(3000);
      sendResponse({ ok: true });
      break;
    }
    case 'PARTY_RESYNC': {
      watchParty.catchUpToParty();
      sendResponse({ ok: true });
      break;
    }
    case 'PARTY_AD_BREAK': {
      watchParty.setAdBreakMode(Boolean(message.payload?.active));
      sendResponse({ ok: true });
      break;
    }
    case 'PARTY_SEND_BUBBLE': {
      watchParty.sendLiveBubble(message.payload.text, message.payload);
      sendResponse({ ok: true });
      break;
    }
    case 'PARTY_SET_CONTROL_MODE': {
      watchParty.setControlMode(message.payload.controlMode);
      sendResponse({ ok: true });
      break;
    }
    default:
      break;
  }
  return true;
});
