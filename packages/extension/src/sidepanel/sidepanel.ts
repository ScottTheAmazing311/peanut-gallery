import { supabase } from '../shared/api-client';
import { sendToActiveTab } from '../shared/messaging';
import type { AddTextEventMessage, VideoStateMessage } from '../shared/messaging';
import { BUBBLE_DEFAULT_DURATION_MS } from '@peanut-gallery/shared';
import { msToTimestamp } from '@peanut-gallery/shared';

// ============================================================
// State
// ============================================================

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
  videoTimeMs: number;
  videoTimePollId: number | null;
}

interface TextEventLocal {
  id: string;
  timestampMs: number;
  durationMs: number;
  text: string;
  positionType: 'fixed' | 'free';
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
  videoTimeMs: 0,
  videoTimePollId: null,
};

// ============================================================
// DOM refs
// ============================================================

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const screens = {
  auth: $('#screen-auth'),
  home: $('#screen-home'),
  search: $('#screen-search'),
  create: $('#screen-create'),
  record: $('#screen-record'),
  review: $('#screen-review'),
};

// ============================================================
// Navigation
// ============================================================

function showScreen(name: keyof typeof screens) {
  Object.values(screens).forEach((s) => s.classList.add('hidden'));
  screens[name].classList.remove('hidden');
}

// Back buttons
document.querySelectorAll('.btn-back').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = (btn as HTMLElement).dataset.back as keyof typeof screens;
    showScreen(target);
  });
});

// ============================================================
// Auth
// ============================================================

async function checkAuth() {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    // Fetch profile
    const { data: profile } = await supabase
      .from('users')
      .select('display_name')
      .eq('id', user.id)
      .single();

    state.user = {
      id: user.id,
      email: user.email || '',
      displayName: profile?.display_name || 'Anonymous',
    };
    $('#user-info').classList.remove('hidden');
    $('#user-name').textContent = state.user.displayName;
    showScreen('home');
    loadUserTracks();
  } else {
    state.user = null;
    $('#user-info').classList.add('hidden');
    showScreen('auth');
  }
}

$('#btn-login').addEventListener('click', async (e) => {
  e.preventDefault();
  const email = ($('#auth-email') as HTMLInputElement).value;
  const password = ($('#auth-password') as HTMLInputElement).value;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    showError('auth-error', error.message);
  } else {
    hideError('auth-error');
    await checkAuth();
  }
});

$('#btn-signup').addEventListener('click', async () => {
  const email = ($('#auth-email') as HTMLInputElement).value;
  const password = ($('#auth-password') as HTMLInputElement).value;
  const displayName = ($('#auth-display-name') as HTMLInputElement).value || 'Anonymous';

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } },
  });
  if (error) {
    showError('auth-error', error.message);
  } else {
    hideError('auth-error');
    // Auto-sign in after signup (Supabase does this by default when email confirm is off)
    await checkAuth();
  }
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
// Home — User's tracks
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
        <div class="track-title">${track.title}</div>
        <div class="track-meta">${movie?.title || 'Unknown'} (${movie?.year || ''})</div>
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
        speakerLabel: creator?.speaker_label || '',
        speakerColor: creator?.speaker_color || '#FF6B6B',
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
  searchTimeout = window.setTimeout(searchTMDB, 400);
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
  } catch (err) {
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

  for (const movie of results.slice(0, 15)) {
    const year = movie.release_date?.split('-')[0] || '?';
    const posterUrl = movie.poster_path
      ? `https://image.tmdb.org/t/p/w92${movie.poster_path}`
      : '';

    const item = document.createElement('div');
    item.className = 'movie-result';
    item.innerHTML = `
      ${posterUrl ? `<img src="${posterUrl}" alt="" />` : '<div style="width:40px;height:60px;background:#333;border-radius:4px"></div>'}
      <div class="movie-info">
        <div class="movie-title">${movie.title}</div>
        <div class="movie-year">${year}</div>
      </div>
    `;
    item.addEventListener('click', () => selectMovie(movie));
    container.appendChild(item);
  }
}

async function selectMovie(movie: any) {
  // Fetch full movie details for runtime
  const apiToken = import.meta.env.VITE_TMDB_API_TOKEN;
  let runtime = 0;
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/movie/${movie.id}?language=en-US`,
      { headers: { Authorization: `Bearer ${apiToken}`, accept: 'application/json' } },
    );
    const detail = await res.json();
    runtime = detail.runtime || 0;
  } catch {}

  const year = parseInt(movie.release_date?.split('-')[0]) || 0;
  const posterUrl = movie.poster_path
    ? `https://image.tmdb.org/t/p/w154${movie.poster_path}`
    : '';

  state.selectedMovie = {
    tmdbId: movie.id,
    title: movie.title,
    year,
    posterUrl,
    runtime,
  };

  // Show create screen with movie info
  $('#selected-movie').innerHTML = `
    ${posterUrl ? `<img src="${posterUrl}" alt="" />` : ''}
    <div class="movie-info">
      <div class="movie-title">${movie.title}</div>
      <div class="movie-year">${year}${runtime ? ` · ${runtime} min` : ''}</div>
    </div>
  `;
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
    // Generate IDs client-side to avoid needing .select() after insert
    // (SELECT RLS on commentary_tracks requires track_creators to exist first)
    const trackId = crypto.randomUUID();
    const creatorId = crypto.randomUUID();

    // Check if movie already exists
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
      const { error: movieError } = await supabase
        .from('movies')
        .insert({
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

    // Create track_creator first (so SELECT policy on track works),
    // but we need the track to exist for the FK...
    // Instead: insert track without select, then creator, then we can read both.

    // Create commentary track
    const { error: trackError } = await supabase
      .from('commentary_tracks')
      .insert({
        id: trackId,
        movie_id: realMovieId,
        title,
        description: description || null,
        has_audio: false,
        status: 'draft',
        duration_ms: (state.selectedMovie.runtime || 120) * 60 * 1000,
      });

    if (trackError) throw trackError;

    // Create track_creator entry
    const { error: creatorError } = await supabase
      .from('track_creators')
      .insert({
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
    startVideoTimePoll();
  } catch (err: any) {
    showError('create-error', err.message || 'Failed to create track');
  }
});

// ============================================================
// Recording
// ============================================================

function startVideoTimePoll() {
  stopVideoTimePoll();
  state.videoTimePollId = window.setInterval(async () => {
    try {
      const result = await chrome.storage.local.get('pgVideoState');
      if (result.pgVideoState) {
        state.videoTimeMs = result.pgVideoState.currentTimeMs;
        $('#video-time-display').textContent = msToTimestamp(Math.round(state.videoTimeMs));
      }
    } catch {
      // Storage read failed
    }
  }, 500);
}

function stopVideoTimePoll() {
  if (state.videoTimePollId !== null) {
    clearInterval(state.videoTimePollId);
    state.videoTimePollId = null;
  }
}

let recordTimer: number | null = null;

$('#btn-toggle-record').addEventListener('click', async () => {
  if (!state.isRecording) {
    await startRecording();
  } else {
    stopRecording();
  }
});

async function startRecording() {
  state.isRecording = true;
  state.recordingStartTime = Date.now();
  state.audioChunks = [];

  const btn = $('#btn-toggle-record');
  btn.textContent = 'Stop Recording';
  btn.classList.add('recording');
  $('.indicator').classList.add('active');

  // Start audio recording if enabled
  if (($('#record-audio-toggle') as HTMLInputElement).checked) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus',
      });
      state.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) state.audioChunks.push(e.data);
      };
      state.mediaRecorder.start(1000); // collect chunks every second
      state.recordAudio = true;
    } catch (err) {
      console.warn('[PeanutGallery] Mic access denied:', err);
      state.recordAudio = false;
    }
  } else {
    state.recordAudio = false;
  }

  // Update record timer display
  recordTimer = window.setInterval(() => {
    const elapsed = Date.now() - state.recordingStartTime;
    $('#record-time').textContent = msToTimestamp(elapsed);
  }, 500);

  // Enable thought input
  ($('#btn-add-thought') as HTMLButtonElement).disabled = false;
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

// Add thought bubble
$('#btn-add-thought').addEventListener('click', () => {
  const textarea = $('#thought-text') as HTMLTextAreaElement;
  const text = textarea.value.trim();
  if (!text || !state.currentTrack) return;

  const eventId = crypto.randomUUID();
  const timestampMs = Math.round(state.videoTimeMs);

  const localEvent: TextEventLocal = {
    id: eventId,
    timestampMs,
    durationMs: BUBBLE_DEFAULT_DURATION_MS,
    text,
    positionType: 'fixed',
  };
  state.textEvents.push(localEvent);

  // Send to content script to show on video
  sendToActiveTab({
    type: 'ADD_TEXT_EVENT',
    payload: {
      id: eventId,
      text,
      speakerLabel: state.currentTrack.speakerLabel,
      speakerColor: state.currentTrack.speakerColor,
      timestampMs,
      durationMs: BUBBLE_DEFAULT_DURATION_MS,
      positionType: 'fixed',
    },
  } as AddTextEventMessage);

  textarea.value = '';
  renderEventsList();
});

// Allow Enter to add thought (Shift+Enter for newline)
$('#thought-text').addEventListener('keydown', (e: Event) => {
  const ke = e as KeyboardEvent;
  if (ke.key === 'Enter' && !ke.shiftKey) {
    ke.preventDefault();
    $('#btn-add-thought').click();
  }
});

function renderEventsList() {
  const container = $('#events-list');
  if (state.textEvents.length === 0) {
    container.innerHTML = '<p class="empty-state">No events yet</p>';
    return;
  }

  container.innerHTML = '';
  const sorted = [...state.textEvents].sort((a, b) => a.timestampMs - b.timestampMs);
  for (const ev of sorted) {
    const item = document.createElement('div');
    item.className = 'event-item';
    item.innerHTML = `
      <span class="event-time">${msToTimestamp(ev.timestampMs)}</span>
      <span class="event-text">${escapeHtml(ev.text)}</span>
      <div class="event-actions">
        <button data-delete="${ev.id}" title="Delete">✕</button>
      </div>
    `;
    container.appendChild(item);
  }

  // Delete handlers
  container.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = (btn as HTMLElement).dataset.delete!;
      state.textEvents = state.textEvents.filter((ev) => ev.id !== id);
      sendToActiveTab({ type: 'REMOVE_TEXT_EVENT', payload: { id } });
      renderEventsList();
    });
  });
}

// Stop & Review
$('#btn-stop-save').addEventListener('click', () => {
  if (state.isRecording) stopRecording();
  stopVideoTimePoll();
  sendToActiveTab({ type: 'CLEAR_OVERLAY' });
  showReviewScreen();
});

// ============================================================
// Review Screen
// ============================================================

function showReviewScreen() {
  showScreen('review');

  if (!state.currentTrack) return;

  $('#review-track-info').innerHTML = `
    <h3>${escapeHtml(state.currentTrack.title)}</h3>
    <p style="color:#888;font-size:13px">${state.textEvents.length} text events${state.recordAudio && state.audioChunks.length > 0 ? ' + audio' : ''}</p>
  `;

  const container = $('#review-events');
  if (state.textEvents.length === 0) {
    container.innerHTML = '<p class="empty-state">No text events</p>';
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
        <div style="color:${state.currentTrack!.speakerColor}" class="event-speaker">${escapeHtml(state.currentTrack!.speakerLabel)}</div>
        ${escapeHtml(ev.text)}
      </div>
      <div class="event-actions">
        <button data-delete-review="${ev.id}" title="Delete">✕</button>
      </div>
    `;
    container.appendChild(item);
  }

  container.querySelectorAll('[data-delete-review]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = (btn as HTMLElement).dataset.deleteReview!;
      state.textEvents = state.textEvents.filter((ev) => ev.id !== id);
      showReviewScreen();
    });
  });
}

$('#btn-back-record').addEventListener('click', () => {
  showScreen('record');
  startVideoTimePoll();
  renderEventsList();
});

$('#btn-publish').addEventListener('click', () => saveTrack('published'));
$('#btn-save-draft').addEventListener('click', () => saveTrack('draft'));

// ============================================================
// Save / Publish
// ============================================================

async function saveTrack(status: 'draft' | 'published') {
  if (!state.currentTrack || !state.user) return;

  const publishBtn = $('#btn-publish') as HTMLButtonElement;
  const draftBtn = $('#btn-save-draft') as HTMLButtonElement;
  publishBtn.disabled = true;
  draftBtn.disabled = true;
  publishBtn.textContent = 'Saving...';

  try {
    // Save text events
    if (state.textEvents.length > 0) {
      const rows = state.textEvents.map((ev) => ({
        id: ev.id,
        track_id: state.currentTrack!.id,
        creator_id: state.currentTrack!.creatorId,
        timestamp_ms: ev.timestampMs,
        duration_ms: ev.durationMs,
        text: ev.text,
        position_type: ev.positionType,
        x_percent: null,
        y_percent: null,
      }));

      const { error: eventsError } = await supabase.from('text_events').upsert(rows);
      if (eventsError) throw eventsError;
    }

    // Save audio if recorded
    if (state.recordAudio && state.audioChunks.length > 0) {
      const audioBlob = new Blob(state.audioChunks, { type: 'audio/webm' });
      const storagePath = `${state.user.id}/${state.currentTrack.id}/commentary.webm`;

      const { error: uploadError } = await supabase.storage
        .from('commentary-audio')
        .upload(storagePath, audioBlob, {
          contentType: 'audio/webm',
          upsert: true,
        });

      if (uploadError) throw uploadError;

      // Insert or update audio_track record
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

      // Mark track as having audio
      await supabase
        .from('commentary_tracks')
        .update({ has_audio: true })
        .eq('id', state.currentTrack.id);
    }

    // Update track status
    await supabase
      .from('commentary_tracks')
      .update({ status })
      .eq('id', state.currentTrack.id);

    // Done — go back to home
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

// ============================================================
// Load existing track events (when resuming a draft)
// ============================================================

async function loadTrackEvents(trackId: string) {
  const { data } = await supabase
    .from('text_events')
    .select('id, timestamp_ms, duration_ms, text, position_type')
    .eq('track_id', trackId)
    .order('timestamp_ms');

  state.textEvents = (data || []).map((ev) => ({
    id: ev.id,
    timestampMs: ev.timestamp_ms,
    durationMs: ev.duration_ms,
    text: ev.text,
    positionType: ev.position_type as 'fixed' | 'free',
  }));
  renderEventsList();
}

// ============================================================
// Helpers
// ============================================================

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

// ============================================================
// Init
// ============================================================

checkAuth();
