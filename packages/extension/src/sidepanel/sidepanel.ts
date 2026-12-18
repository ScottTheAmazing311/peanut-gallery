import {
  BUBBLE_DEFAULT_DURATION_MS,
  msToTimestamp,
  parseTranscriptToBubbles,
  USERNAME_RULE,
  accountError,
  accountLabel,
  isValidUsername,
  loginEmail,
  showRecoveryCode,
  tidyRecoveryCode,
} from '@peanut-gallery/shared';
import { supabase } from '../shared/api-client';
import { sendToActiveTab, type AddTextEventMessage, type StoredVideoState } from '../shared/messaging';

interface TextEventLocal {
  id: string;
  timestampMs: number;
  durationMs: number;
  text: string;
  positionType: 'fixed' | 'free';
  xPercent: number | null;
  yPercent: number | null;
}

interface AppState {
  user: { id: string; email: string; displayName: string } | null;
  selectedMovie: { tmdbId: number; title: string; year: number; posterUrl: string; runtime: number } | null;
  currentTrack: {
    id: string;
    movieId: string;
    title: string;
    creatorId: string;
    speakerLabel: string;
    speakerColor: string;
  } | null;
  isRecording: boolean;
  recordingStartTime: number;
  recordAudio: boolean;
  mediaRecorder: MediaRecorder | null;
  audioChunks: Blob[];
  textEvents: TextEventLocal[];
  hasConnectedVideo: boolean;
  videoIsPlaying: boolean;
  videoTimeMs: number;
  videoTimePollId: number | null;
}

const state: AppState = {
  user: null,
  selectedMovie: null,
  currentTrack: null,
  isRecording: false,
  recordingStartTime: 0,
  recordAudio: true,
  mediaRecorder: null,
  audioChunks: [],
  textEvents: [],
  hasConnectedVideo: false,
  videoIsPlaying: false,
  videoTimeMs: 0,
  videoTimePollId: null,
};

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const screens = {
  auth: $('#screen-auth'),
  home: $('#screen-home'),
  search: $('#screen-search'),
  create: $('#screen-create'),
  record: $('#screen-record'),
  review: $('#screen-review'),
};

function showScreen(name: keyof typeof screens) {
  Object.values(screens).forEach((s) => s.classList.add('hidden'));
  screens[name].classList.remove('hidden');
}

document.querySelectorAll('.btn-back').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = (btn as HTMLElement).dataset.back as keyof typeof screens;
    showScreen(target);
  });
});

// Listen for drag-and-drop position updates from the video overlay
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'BUBBLE_MOVED') {
    const { id, xPercent, yPercent } = msg.payload;
    const ev = state.textEvents.find((e) => e.id === id);
    if (ev) {
      ev.positionType = 'free';
      ev.xPercent = xPercent;
      ev.yPercent = yPercent;
    }
  }
});

// ============================================================
// Auth
// ============================================================

async function checkAuth() {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase
      .from('users')
      .select('display_name')
      .eq('id', user.id)
      .single();

    const fallbackName =
      (user.user_metadata?.display_name as string) || accountLabel(user.email).split('@')[0] || 'Creator';
    if (!profile) {
      // Accounts made before Peanut Gallery moved in here have no profile row yet.
      await supabase.from('users').insert({ id: user.id, display_name: fallbackName });
    }

    state.user = {
      id: user.id,
      email: user.email || '',
      displayName: profile?.display_name || fallbackName,
    };
    $('#user-info').classList.remove('hidden');
    $('#user-name').textContent = state.user.displayName;
    showScreen('home');
    loadUserTracks();
  } else {
    state.user = null;
    $('#user-info').classList.add('hidden');
    showAuthPart('main');
    showScreen('auth');
  }
}

function showAuthPart(part: 'main' | 'recover' | 'code') {
  $('#auth-main').classList.toggle('hidden', part !== 'main');
  $('#auth-recover').classList.toggle('hidden', part !== 'recover');
  $('#auth-code').classList.toggle('hidden', part !== 'code');
}

/** Show a recovery code and wait on that screen until the person says they saved it. */
function showCode(code: string) {
  $('#auth-code-value').textContent = showRecoveryCode(code);
  $('#btn-code-copy').textContent = 'Copy';
  showScreen('auth');
  showAuthPart('code');
}

$('#btn-login').addEventListener('click', async (e) => {
  e.preventDefault();
  const typed = ($('#auth-email') as HTMLInputElement).value;
  const password = ($('#auth-password') as HTMLInputElement).value;
  if (!typed.trim() || !password) {
    showError('auth-error', 'Type your username and password.');
    return;
  }
  const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(typed), password });
  if (error) {
    showError('auth-error', accountError(error.message, false));
  } else {
    hideError('auth-error');
    await checkAuth();
  }
});

$('#btn-signup').addEventListener('click', async () => {
  const typed = ($('#auth-email') as HTMLInputElement).value;
  const password = ($('#auth-password') as HTMLInputElement).value;
  if (typed.includes('@')) {
    showError('auth-error', 'New accounts use a username, not an email.');
    return;
  }
  if (!isValidUsername(typed)) {
    showError('auth-error', `Pick a username of ${USERNAME_RULE}.`);
    return;
  }
  if (password.length < 6) {
    showError('auth-error', 'Use a password of at least 6 characters.');
    return;
  }
  const displayName = ($('#auth-display-name') as HTMLInputElement).value.trim() || typed.trim();

  const { data, error } = await supabase.auth.signUp({
    email: loginEmail(typed),
    password,
    options: { data: { display_name: displayName, username: typed.trim().toLowerCase() } },
  });
  if (error) {
    showError('auth-error', accountError(error.message, true));
    return;
  }
  if (!data.session) {
    showError('auth-error', 'The account was made but could not be signed in. Try Log In.');
    return;
  }
  hideError('auth-error');
  const { data: code } = await supabase.rpc('peanut_recovery_code');
  if (typeof code === 'string' && code) {
    showCode(code);
  } else {
    await checkAuth();
  }
});

$('#btn-forgot').addEventListener('click', () => {
  hideError('recover-error');
  const typed = ($('#auth-email') as HTMLInputElement).value;
  if (typed && !typed.includes('@')) ($('#recover-username') as HTMLInputElement).value = typed;
  showAuthPart('recover');
});

$('#btn-recover-back').addEventListener('click', () => showAuthPart('main'));

$('#recover-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = ($('#recover-username') as HTMLInputElement).value;
  const code = tidyRecoveryCode(($('#recover-code') as HTMLInputElement).value);
  const password = ($('#recover-password') as HTMLInputElement).value;
  if (username.includes('@')) {
    showError('recover-error', 'Recovery codes only work for username accounts. Accounts made with an email need Scott to reset them.');
    return;
  }
  if (password.length < 6) {
    showError('recover-error', 'Use a password of at least 6 characters.');
    return;
  }
  const { data: fresh, error } = await supabase.rpc('peanut_recover', {
    p_username: username,
    p_code: code,
    p_password: password,
  });
  if (error) {
    showError('recover-error', 'Could not reset the password. Try again in a minute.');
    return;
  }
  if (typeof fresh !== 'string' || !fresh) {
    showError('recover-error', 'That username and recovery code do not match.');
    return;
  }
  const signIn = await supabase.auth.signInWithPassword({ email: loginEmail(username), password });
  if (signIn.error) {
    showError('recover-error', 'Password changed. Go back and log in with it.');
    return;
  }
  hideError('recover-error');
  ($('#recover-code') as HTMLInputElement).value = '';
  ($('#recover-password') as HTMLInputElement).value = '';
  showCode(fresh);
});

$('#btn-code-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#auth-code-value').textContent || '');
    $('#btn-code-copy').textContent = 'Copied';
  } catch {
    $('#btn-code-copy').textContent = 'Select it to copy';
  }
});

$('#btn-code-done').addEventListener('click', async () => {
  $('#auth-code-value').textContent = '';
  showAuthPart('main');
  await checkAuth();
});

$('#logout-btn').addEventListener('click', async () => {
  await supabase.auth.signOut();
  state.user = null;
  state.currentTrack = null;
  state.selectedMovie = null;
  showScreen('auth');
  $('#user-info').classList.add('hidden');
});

// ============================================================
// Home — User's Tracks
// ============================================================

async function loadUserTracks() {
  if (!state.user) return;

  const { data: creatorEntries } = await supabase
    .from('track_creators')
    .select('id, track_id, speaker_label, speaker_color:color, role')
    .eq('user_id', state.user.id);

  if (!creatorEntries || creatorEntries.length === 0) {
    $('#track-list').innerHTML = '<p class="empty-state">No tracks yet — create your first!</p>';
    return;
  }

  const trackIds = creatorEntries.map((e) => e.track_id);
  const { data: tracks } = await supabase
    .from('commentary_tracks')
    .select('id, title, status, movie_id, created_at, movies(title, year)')
    .in('id', trackIds)
    .order('created_at', { ascending: false });

  if (!tracks || tracks.length === 0) {
    $('#track-list').innerHTML = '<p class="empty-state">No tracks yet — create your first!</p>';
    return;
  }

  const listEl = $('#track-list');
  listEl.innerHTML = '';
  for (const track of tracks) {
    const movie = track.movies as unknown as { title: string; year: number } | null;
    const creator = creatorEntries.find((e) => e.track_id === track.id);
    const item = document.createElement('div');
    item.className = 'track-item';
    item.innerHTML = `
      <div class="track-info">
        <div class="track-title">${escapeHtml(track.title)}</div>
        <div class="track-meta">${escapeHtml(movie?.title || 'Unknown')} (${movie?.year || ''})</div>
        <span class="status-badge ${track.status}">${track.status}</span>
      </div>
      <button class="btn-delete-track" data-track-id="${track.id}" title="Delete track">✕</button>
    `;
    item.querySelector('.btn-delete-track')!.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this track and all its events?')) return;
      await supabase.from('text_events').delete().eq('track_id', track.id);
      await supabase.from('audio_tracks').delete().eq('track_id', track.id);
      await supabase.from('track_creators').delete().eq('track_id', track.id);
      await supabase.from('commentary_tracks').delete().eq('id', track.id);
      loadUserTracks();
    });
    item.addEventListener('click', () => {
      state.currentTrack = {
        id: track.id,
        movieId: track.movie_id,
        title: track.title,
        creatorId: creator?.id || '',
        speakerLabel: creator?.speaker_label || state.user?.displayName || 'Host',
        speakerColor: creator?.speaker_color || '#FF5E6C',
      };
      loadTrackEvents(track.id);
      showScreen('record');
      startVideoTimePoll();
    });
    listEl.appendChild(item);
  }
}

$('#btn-new-track').addEventListener('click', () => {
  showScreen('search');
  ($('#tmdb-search') as HTMLInputElement).value = '';
  $('#search-results').innerHTML = '';
  ($('#tmdb-search') as HTMLInputElement).focus();
});

// ============================================================
// TMDB Search
// ============================================================

let searchTimeout: number | null = null;
$('#tmdb-search').addEventListener('input', () => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = window.setTimeout(searchTMDB, 350);
});

async function searchTMDB() {
  const query = ($('#tmdb-search') as HTMLInputElement).value.trim();
  if (query.length < 2) {
    $('#search-results').innerHTML = '';
    return;
  }

  const apiToken = import.meta.env.VITE_TMDB_API_TOKEN;
  if (!apiToken) {
    $('#search-results').innerHTML = '<p class="empty-state">TMDB API token not configured</p>';
    return;
  }

  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=1`,
      { headers: { Authorization: `Bearer ${apiToken}`, accept: 'application/json' } },
    );
    const data = await res.json();
    renderSearchResults(data.results || []);
  } catch {
    $('#search-results').innerHTML = '<p class="empty-state">Search failed</p>';
  }
}

function renderSearchResults(results: any[]) {
  const container = $('#search-results');
  container.innerHTML = '';
  if (results.length === 0) {
    container.innerHTML = '<p class="empty-state">No movies found</p>';
    return;
  }

  for (const movie of results.slice(0, 12)) {
    const year = movie.release_date?.split('-')[0] || '?';
    const posterUrl = movie.poster_path ? `https://image.tmdb.org/t/p/w92${movie.poster_path}` : '';
    const item = document.createElement('div');
    item.className = 'movie-result';
    item.innerHTML = `
      ${posterUrl ? `<img src="${posterUrl}" alt="" />` : '<div style="width:38px;height:56px;background:#1e1e30;border-radius:5px"></div>'}
      <div class="movie-info">
        <div class="movie-title">${escapeHtml(movie.title)}</div>
        <div class="movie-year">${year}</div>
      </div>
    `;
    item.addEventListener('click', () => selectMovie(movie));
    container.appendChild(item);
  }
}

async function selectMovie(movie: any) {
  const apiToken = import.meta.env.VITE_TMDB_API_TOKEN;
  let runtime = 0;
  try {
    const res = await fetch(`https://api.themoviedb.org/3/movie/${movie.id}?language=en-US`, {
      headers: { Authorization: `Bearer ${apiToken}`, accept: 'application/json' },
    });
    const detail = await res.json();
    runtime = detail.runtime || 0;
  } catch {}

  const year = parseInt(movie.release_date?.split('-')[0], 10) || 0;
  const posterUrl = movie.poster_path ? `https://image.tmdb.org/t/p/w154${movie.poster_path}` : '';

  state.selectedMovie = {
    tmdbId: movie.id,
    title: movie.title,
    year,
    posterUrl,
    runtime,
  };

  $('#selected-movie').innerHTML = `
    ${posterUrl ? `<img src="${posterUrl}" alt="" />` : ''}
    <div>
      <div class="movie-title">${escapeHtml(movie.title)}</div>
      <div class="movie-year">${year}${runtime ? ` · ${runtime} min` : ''}</div>
    </div>
  `;
  if (state.user) {
    ($('#speaker-label') as HTMLInputElement).value = state.user.displayName;
  }
  showScreen('create');
}

// ============================================================
// Create Track
// ============================================================

$('#create-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.user || !state.selectedMovie) return;

  const title = ($('#track-title') as HTMLInputElement).value.trim();
  const description = ($('#track-description') as HTMLTextAreaElement).value.trim();
  const speakerLabel = ($('#speaker-label') as HTMLInputElement).value.trim();
  const speakerColor = ($('#speaker-color') as HTMLInputElement).value;
  if (!title || !speakerLabel) return;

  try {
    const trackId = crypto.randomUUID();
    const creatorId = crypto.randomUUID();

    const { data: existingMovie } = await supabase
      .from('movies')
      .select('id')
      .eq('tmdb_id', state.selectedMovie.tmdbId)
      .maybeSingle();

    let realMovieId: string;
    if (existingMovie) {
      realMovieId = existingMovie.id;
    } else {
      realMovieId = crypto.randomUUID();
      const { error: movieError } = await supabase.from('movies').insert({
        id: realMovieId,
        tmdb_id: state.selectedMovie.tmdbId,
        title: state.selectedMovie.title,
        year: state.selectedMovie.year,
        poster_url: state.selectedMovie.posterUrl || null,
        backdrop_url: null,
        runtime_minutes: state.selectedMovie.runtime,
      });
      if (movieError) throw movieError;
    }

    const { error: trackError } = await supabase.from('commentary_tracks').insert({
      id: trackId,
      movie_id: realMovieId,
      title,
      description: description || null,
      has_audio: false,
      status: 'draft',
      duration_ms: (state.selectedMovie.runtime || 120) * 60 * 1000,
    });
    if (trackError) throw trackError;

    const { error: creatorError } = await supabase.from('track_creators').insert({
      id: creatorId,
      track_id: trackId,
      user_id: state.user.id,
      speaker_label: speakerLabel,
      color: speakerColor,
      role: 'owner',
    });
    if (creatorError) throw creatorError;

    state.currentTrack = {
      id: trackId,
      movieId: realMovieId,
      title,
      creatorId,
      speakerLabel,
      speakerColor,
    };
    state.textEvents = [];
    hideError('create-error');
    showScreen('record');
    renderEventsList();
    startVideoTimePoll();
  } catch (err: any) {
    showError('create-error', err.message || 'Failed to create track');
  }
});

// ============================================================
// Video Sync Polling (Direct Active-Tab Query + Storage Fallback)
// ============================================================

async function pollVideoStateOnce() {
  let vs: StoredVideoState | null = null;
  try {
    const res = (await sendToActiveTab({ type: 'GET_VIDEO_STATE' })) as
      | { type: 'VIDEO_STATE'; payload: StoredVideoState }
      | null;
    if (res?.payload?.hasVideo) {
      vs = res.payload;
    }
  } catch {}

  if (!vs) {
    try {
      const stored = await chrome.storage.local.get('pgVideoState');
      const candidate = stored.pgVideoState as StoredVideoState | undefined;
      if (candidate?.hasVideo && Date.now() - (candidate.updatedAt || 0) < 4000) {
        vs = candidate;
      }
    } catch {}
  }

  const playBtn = $('#btn-play-pause') as HTMLButtonElement;
  const badge = $('#sync-source-badge');

  if (vs && vs.hasVideo) {
    state.hasConnectedVideo = true;
    state.videoIsPlaying = vs.isPlaying;
    state.videoTimeMs = vs.currentTimeMs;
    $('#connection-time').textContent = msToTimestamp(Math.round(vs.currentTimeMs));
    $('#connection-title').textContent = vs.pageTitle || vs.pageUrl || 'Video Connected';
    $('#connection-dot').className = 'dot-connected';
    playBtn.textContent = vs.isPlaying ? '⏸' : '▶';
    playBtn.disabled = false;
    badge.textContent = 'Video Sync';
    badge.classList.remove('fallback');
  } else {
    state.hasConnectedVideo = false;
    state.videoIsPlaying = false;
    $('#connection-time').textContent = state.isRecording
      ? msToTimestamp(Date.now() - state.recordingStartTime)
      : '--:--';
    $('#connection-title').textContent = 'No video detected — using timer fallback';
    $('#connection-dot').className = 'dot-disconnected';
    playBtn.disabled = true;
    badge.textContent = 'Timer Fallback';
    badge.classList.add('fallback');
  }
}

function startVideoTimePoll() {
  stopVideoTimePoll();
  pollVideoStateOnce();
  state.videoTimePollId = window.setInterval(pollVideoStateOnce, 400);
}

function stopVideoTimePoll() {
  if (state.videoTimePollId !== null) {
    clearInterval(state.videoTimePollId);
    state.videoTimePollId = null;
  }
}

$('#btn-play-pause').addEventListener('click', () => {
  sendToActiveTab({ type: state.videoIsPlaying ? 'PAUSE_VIDEO' : 'PLAY_VIDEO' });
});
$('#btn-seek-back').addEventListener('click', () => {
  sendToActiveTab({ type: 'SEEK_VIDEO', payload: { timeMs: -5000, relative: true } });
});
$('#btn-seek-fwd').addEventListener('click', () => {
  sendToActiveTab({ type: 'SEEK_VIDEO', payload: { timeMs: 5000, relative: true } });
});

// ============================================================
// Recording & Thought Authoring
// ============================================================

let recordTimer: number | null = null;

$('#btn-toggle-record').addEventListener('click', async () => {
  if (!state.isRecording) await startRecording();
  else stopRecording();
});

async function startRecording() {
  state.isRecording = true;
  state.recordingStartTime = Date.now();
  state.audioChunks = [];

  if (state.hasConnectedVideo) {
    sendToActiveTab({ type: 'PLAY_VIDEO' });
  }

  const btn = $('#btn-toggle-record');
  btn.textContent = 'Stop Recording';
  btn.classList.add('recording');
  $('.indicator').classList.add('active');

  if (($('#record-audio-toggle') as HTMLInputElement).checked) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      state.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) state.audioChunks.push(e.data);
      };
      state.mediaRecorder.start(1000);
      state.recordAudio = true;
    } catch {
      state.recordAudio = false;
    }
  } else {
    state.recordAudio = false;
  }

  recordTimer = window.setInterval(() => {
    $('#record-time').textContent = msToTimestamp(Date.now() - state.recordingStartTime);
  }, 300);
}

function stopRecording() {
  state.isRecording = false;
  const btn = $('#btn-toggle-record');
  btn.textContent = 'Start Recording';
  btn.classList.remove('recording');
  $('.indicator').classList.remove('active');

  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    state.mediaRecorder.stop();
    state.mediaRecorder.stream.getTracks().forEach((t) => t.stop());
  }
  if (recordTimer) {
    clearInterval(recordTimer);
    recordTimer = null;
  }
}

$('#thought-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#thought-text') as HTMLInputElement;
  const text = input.value.trim();
  if (!text || !state.currentTrack) return;

  const positionType = ($('#bubble-position') as HTMLSelectElement).value as 'fixed' | 'free';
  const durationMs = Number(($('#bubble-duration') as HTMLSelectElement).value) || BUBBLE_DEFAULT_DURATION_MS;
  const eventId = crypto.randomUUID();

  // Smart timestamp: exact video time when connected, otherwise elapsed recording time (never stuck at 0:00!)
  const timestampMs = state.hasConnectedVideo
    ? Math.round(state.videoTimeMs)
    : state.isRecording
      ? Math.max(0, Date.now() - state.recordingStartTime)
      : Math.round(state.videoTimeMs);

  const xPercent = positionType === 'free' ? 54 : null;
  const yPercent = positionType === 'free' ? 18 : null;

  state.textEvents.push({
    id: eventId,
    timestampMs,
    durationMs,
    text,
    positionType,
    xPercent,
    yPercent,
  });

  sendToActiveTab({
    type: 'ADD_TEXT_EVENT',
    payload: {
      id: eventId,
      text,
      speakerLabel: state.currentTrack.speakerLabel,
      speakerColor: state.currentTrack.speakerColor,
      timestampMs,
      durationMs,
      positionType,
      xPercent: xPercent ?? undefined,
      yPercent: yPercent ?? undefined,
      draggable: positionType === 'free',
    },
  } as AddTextEventMessage);

  input.value = '';
  input.focus();
  renderEventsList();
});

function renderEventsList() {
  $('#events-count').textContent = String(state.textEvents.length);
  const container = $('#events-list');
  if (state.textEvents.length === 0) {
    container.innerHTML = '<p class="empty-state">No thought bubbles yet — type one above!</p>';
    return;
  }

  container.innerHTML = '';
  const sorted = [...state.textEvents].sort((a, b) => a.timestampMs - b.timestampMs);
  for (const ev of sorted) {
    const item = document.createElement('div');
    item.className = 'event-item';
    item.innerHTML = `
      <span class="event-time">${msToTimestamp(ev.timestampMs)}</span>
      <span class="event-text">${escapeHtml(ev.text)}${
      ev.positionType === 'free' ? '<span class="event-tag">Pop-Up</span>' : ''
    }</span>
      <div class="event-actions">
        <button data-delete="${ev.id}" title="Delete">✕</button>
      </div>
    `;
    item.addEventListener('click', () => {
      sendToActiveTab({ type: 'SEEK_VIDEO', payload: { timeMs: ev.timestampMs } });
    });
    item.querySelector('[data-delete]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      state.textEvents = state.textEvents.filter((x) => x.id !== ev.id);
      sendToActiveTab({ type: 'REMOVE_TEXT_EVENT', payload: { id: ev.id } });
      renderEventsList();
    });
    container.appendChild(item);
  }
}

$('#btn-stop-save').addEventListener('click', () => {
  if (state.isRecording) stopRecording();
  stopVideoTimePoll();
  sendToActiveTab({ type: 'CLEAR_OVERLAY' });
  showReviewScreen();
});

// ============================================================
// Review & Auto-Generate Bubbles
// ============================================================

function showReviewScreen() {
  showScreen('review');
  if (!state.currentTrack) return;

  $('#review-track-info').innerHTML = `
    <div style="font-weight:800;font-size:14px">${escapeHtml(state.currentTrack.title)}</div>
    <div style="color:#8f8fa8;font-size:12px;margin-top:2px">${state.textEvents.length} bubbles${
    state.recordAudio && state.audioChunks.length > 0 ? ' + recorded audio' : ''
  }</div>
  `;

  const container = $('#review-events');
  if (state.textEvents.length === 0) {
    container.innerHTML = '<p class="empty-state">No text events yet</p>';
    return;
  }

  container.innerHTML = '';
  const sorted = [...state.textEvents].sort((a, b) => a.timestampMs - b.timestampMs);
  for (const ev of sorted) {
    const item = document.createElement('div');
    item.className = 'event-item';
    item.innerHTML = `
      <span class="event-time">${msToTimestamp(ev.timestampMs)}</span>
      <div class="event-text">
        <div style="color:${state.currentTrack.speakerColor};font-weight:700;font-size:11px">${escapeHtml(
      state.currentTrack.speakerLabel,
    )}</div>
        ${escapeHtml(ev.text)}
      </div>
      <div class="event-actions">
        <button data-delete-review="${ev.id}" title="Delete">✕</button>
      </div>
    `;
    item.querySelector('[data-delete-review]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      state.textEvents = state.textEvents.filter((x) => x.id !== ev.id);
      showReviewScreen();
    });
    container.appendChild(item);
  }
}

$('#btn-generate-bubbles').addEventListener('click', () => {
  const raw = ($('#ai-transcript') as HTMLTextAreaElement).value.trim();
  if (!raw || !state.currentTrack) return;
  const generated = parseTranscriptToBubbles(raw, state.currentTrack.speakerLabel);
  for (const g of generated) {
    state.textEvents.push({
      id: crypto.randomUUID(),
      timestampMs: g.timestamp_ms,
      durationMs: g.duration_ms,
      text: g.text,
      positionType: 'fixed',
      xPercent: null,
      yPercent: null,
    });
  }
  ($('#ai-transcript') as HTMLTextAreaElement).value = '';
  showReviewScreen();
});

$('#btn-back-record').addEventListener('click', () => {
  showScreen('record');
  startVideoTimePoll();
  renderEventsList();
});

$('#btn-publish').addEventListener('click', () => saveTrack('published'));
$('#btn-save-draft').addEventListener('click', () => saveTrack('draft'));

async function saveTrack(status: 'draft' | 'published') {
  if (!state.currentTrack || !state.user) return;
  const publishBtn = $('#btn-publish') as HTMLButtonElement;
  const draftBtn = $('#btn-save-draft') as HTMLButtonElement;
  publishBtn.disabled = true;
  draftBtn.disabled = true;
  publishBtn.textContent = 'Saving...';

  try {
    if (state.textEvents.length > 0) {
      const rows = state.textEvents.map((ev) => ({
        id: ev.id,
        track_id: state.currentTrack!.id,
        creator_id: state.currentTrack!.creatorId,
        timestamp_ms: ev.timestampMs,
        duration_ms: ev.durationMs,
        text: ev.text,
        position_type: ev.positionType,
        x_percent: ev.xPercent,
        y_percent: ev.yPercent,
      }));
      const { error } = await supabase.from('text_events').upsert(rows);
      if (error) throw error;
    }

    if (state.recordAudio && state.audioChunks.length > 0) {
      const audioBlob = new Blob(state.audioChunks, { type: 'audio/webm' });
      const storagePath = `${state.user.id}/${state.currentTrack.id}/commentary.webm`;

      const { error: uploadError } = await supabase.storage
        .from('commentary-audio')
        .upload(storagePath, audioBlob, { contentType: 'audio/webm', upsert: true });
      if (uploadError) throw uploadError;

      const { data: existing } = await supabase
        .from('audio_tracks')
        .select('id')
        .eq('track_id', state.currentTrack.id)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('audio_tracks')
          .update({ storage_path: storagePath, file_size_bytes: audioBlob.size, format: 'webm' })
          .eq('id', existing.id);
      } else {
        await supabase.from('audio_tracks').insert({
          track_id: state.currentTrack.id,
          storage_path: storagePath,
          file_size_bytes: audioBlob.size,
          format: 'webm',
        });
      }

      await supabase
        .from('commentary_tracks')
        .update({ has_audio: true })
        .eq('id', state.currentTrack.id);
    }

    await supabase.from('commentary_tracks').update({ status }).eq('id', state.currentTrack.id);

    state.currentTrack = null;
    state.textEvents = [];
    state.audioChunks = [];
    showScreen('home');
    loadUserTracks();
  } catch (err: any) {
    alert('Save failed: ' + (err.message || 'Unknown error'));
  } finally {
    publishBtn.disabled = false;
    draftBtn.disabled = false;
    publishBtn.textContent = 'Publish Track';
  }
}

async function loadTrackEvents(trackId: string) {
  const { data } = await supabase
    .from('text_events')
    .select('id, timestamp_ms, duration_ms, text, position_type, x_percent, y_percent')
    .eq('track_id', trackId)
    .order('timestamp_ms');

  state.textEvents = (data || []).map((ev) => ({
    id: ev.id,
    timestampMs: ev.timestamp_ms,
    durationMs: ev.duration_ms,
    text: ev.text,
    positionType: ev.position_type as 'fixed' | 'free',
    xPercent: ev.x_percent,
    yPercent: ev.y_percent,
  }));
  renderEventsList();
}

function showError(id: string, msg: string) {
  const el = $(`#${id}`);
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError(id: string) {
  $(`#${id}`).classList.add('hidden');
}

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

checkAuth();
