import { supabase } from '../shared/api-client';
import { sendToActiveTab } from '../shared/messaging';
import type { CommentaryMode } from '../shared/messaging';

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;

// State
let selectedMovieId: string | null = null;
let selectedTrack: any = null;
let searchTimeout: number | null = null;

// ---- Init ----

async function init() {
  // Check if a track is currently active
  const result = await chrome.storage.local.get('pgActiveTrack');
  if (result.pgActiveTrack) {
    showNowPlaying(result.pgActiveTrack.trackId, result.pgActiveTrack.mode);
  }
}

// ---- Now Playing ----

async function showNowPlaying(trackId: string, mode: CommentaryMode) {
  const { data: track } = await supabase
    .from('commentary_tracks')
    .select('title')
    .eq('id', trackId)
    .maybeSingle();

  if (track) {
    $('#np-title').textContent = track.title;
    $('#np-mode').textContent = formatMode(mode);
    $('#now-playing').classList.remove('hidden');
  }
}

$('#btn-deactivate').addEventListener('click', async () => {
  await sendToActiveTab({ type: 'DEACTIVATE_TRACK' });
  $('#now-playing').classList.add('hidden');
});

// ---- Search ----

$('#search-input').addEventListener('input', () => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = window.setTimeout(doSearch, 400);
});

async function doSearch() {
  const query = ($('#search-input') as HTMLInputElement).value.trim();
  if (query.length < 2) {
    $('#search-results').innerHTML = '';
    return;
  }

  const apiToken = import.meta.env.VITE_TMDB_API_TOKEN;
  if (!apiToken) {
    $('#search-results').innerHTML = '<p class="empty-state">TMDB not configured</p>';
    return;
  }

  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=1`,
      { headers: { Authorization: `Bearer ${apiToken}`, accept: 'application/json' } },
    );
    const data = await res.json();
    renderMovieResults(data.results || []);
  } catch {
    $('#search-results').innerHTML = '<p class="empty-state">Search failed</p>';
  }
}

function renderMovieResults(movies: any[]) {
  const container = $('#search-results');
  container.innerHTML = '';

  showView('search');

  if (movies.length === 0) {
    container.innerHTML = '<p class="empty-state">No movies found</p>';
    return;
  }

  for (const movie of movies.slice(0, 10)) {
    const year = movie.release_date?.split('-')[0] || '?';
    const posterUrl = movie.poster_path
      ? `https://image.tmdb.org/t/p/w92${movie.poster_path}`
      : '';

    const item = document.createElement('div');
    item.className = 'movie-result';
    item.innerHTML = `
      ${posterUrl ? `<img src="${posterUrl}" alt="" />` : '<div style="width:36px;height:54px;background:#333;border-radius:3px"></div>'}
      <div class="movie-info">
        <div class="movie-title">${esc(movie.title)}</div>
        <div class="movie-year">${year}</div>
      </div>
    `;
    item.addEventListener('click', () => showTracksForMovie(movie.id, movie.title, year, posterUrl));
    container.appendChild(item);
  }
}

// ---- Movie Tracks ----

async function showTracksForMovie(tmdbId: number, title: string, year: string, posterUrl: string) {
  showView('tracks');

  $('#movie-header').innerHTML = `
    ${posterUrl ? `<img src="${posterUrl}" alt="" />` : ''}
    <div class="movie-info">
      <div class="movie-title">${esc(title)}</div>
      <div class="movie-year">${year}</div>
    </div>
  `;

  $('#tracks-list').innerHTML = '<p class="empty-state">Loading...</p>';

  // Find movie in our DB
  const { data: movie } = await supabase
    .from('movies')
    .select('id')
    .eq('tmdb_id', tmdbId)
    .maybeSingle();

  if (!movie) {
    $('#tracks-list').innerHTML = '<p class="empty-state">No commentaries yet for this movie</p>';
    return;
  }

  selectedMovieId = movie.id;

  // Fetch published tracks
  const { data: tracks } = await supabase
    .from('commentary_tracks')
    .select('id, title, description, has_audio, avg_rating, rating_count, track_creators(speaker_label, color)')
    .eq('movie_id', movie.id)
    .eq('status', 'published')
    .order('avg_rating', { ascending: false });

  if (!tracks || tracks.length === 0) {
    $('#tracks-list').innerHTML = '<p class="empty-state">No commentaries yet for this movie</p>';
    return;
  }

  const container = $('#tracks-list');
  container.innerHTML = '';

  for (const track of tracks) {
    const creators = (track.track_creators as any[]) || [];
    const creatorNames = creators.map((c) => c.speaker_label).join(', ');
    const stars = track.avg_rating > 0 ? '★'.repeat(Math.round(track.avg_rating)) + ` ${track.avg_rating}` : '';

    const item = document.createElement('div');
    item.className = 'track-item';
    item.innerHTML = `
      <div class="track-title">${esc(track.title)}</div>
      <div class="creators-list">${esc(creatorNames)}</div>
      ${stars ? `<div class="track-rating">${stars} (${track.rating_count})</div>` : ''}
      <div class="track-meta">${track.has_audio ? '🎙 Audio' : ''} ${creators.length > 0 ? '💬 Text' : ''}</div>
    `;
    item.addEventListener('click', () => showTrackDetail(track, creators));
    container.appendChild(item);
  }
}

$('#btn-back-search').addEventListener('click', () => showView('search'));

// ---- Track Detail ----

function showTrackDetail(track: any, creators: any[]) {
  selectedTrack = track;
  showView('detail');

  let creatorsHtml = '';
  for (const c of creators) {
    creatorsHtml += `
      <div class="detail-creator">
        <span class="creator-color" style="background:${c.color}"></span>
        <span>${esc(c.speaker_label)}</span>
      </div>
    `;
  }

  const stars = track.avg_rating > 0 ? '★'.repeat(Math.round(track.avg_rating)) + ` ${track.avg_rating}` : 'No ratings yet';

  $('#track-detail').innerHTML = `
    <div class="detail-title">${esc(track.title)}</div>
    ${track.description ? `<div class="detail-desc">${esc(track.description)}</div>` : ''}
    <div class="detail-creators">${creatorsHtml}</div>
    <div class="detail-stats">${stars}${track.rating_count > 0 ? ` (${track.rating_count} ratings)` : ''} · ${track.has_audio ? 'Audio + Text' : 'Text only'}</div>
  `;

  // Set default mode based on track capabilities
  const modeSelect = $('#mode-select') as HTMLSelectElement;
  if (track.has_audio) {
    modeSelect.value = 'all';
  } else {
    modeSelect.value = 'fixed_text';
  }
}

$('#btn-back-tracks').addEventListener('click', () => showView('tracks'));

// ---- Activate Track ----

$('#btn-activate').addEventListener('click', async () => {
  if (!selectedTrack) return;

  const mode = ($('#mode-select') as HTMLSelectElement).value as CommentaryMode;
  const btn = $('#btn-activate') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Loading...';

  try {
    await sendToActiveTab({
      type: 'ACTIVATE_TRACK',
      payload: { trackId: selectedTrack.id, mode },
    });

    showNowPlaying(selectedTrack.id, mode);
    btn.textContent = 'Playing!';
    setTimeout(() => {
      btn.textContent = 'Play Commentary';
      btn.disabled = false;
    }, 1500);
  } catch (err) {
    btn.textContent = 'Failed — try again';
    btn.disabled = false;
    console.error('[PeanutGallery] Activation failed:', err);
  }
});

// ---- Open Sidepanel ----

$('#btn-sidepanel').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    await chrome.sidePanel.open({ tabId: tab.id });
    window.close();
  }
});

// ---- View management ----

function showView(name: 'search' | 'tracks' | 'detail') {
  $('#view-search').classList.toggle('hidden', name !== 'search');
  $('#view-tracks').classList.toggle('hidden', name !== 'tracks');
  $('#view-detail').classList.toggle('hidden', name !== 'detail');
}

// ---- Helpers ----

function esc(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatMode(mode: CommentaryMode): string {
  const labels: Record<CommentaryMode, string> = {
    all: 'All',
    audio_only: 'Audio',
    fixed_text: 'Fixed Text',
    free_text: 'Free Text',
    audio_fixed: 'Audio + Fixed',
    audio_free: 'Audio + Free',
  };
  return labels[mode] || mode;
}

init();
