import { formatOffsetMs, msToTimestamp, SPEAKER_PALETTE } from '@peanut-gallery/shared';
import { supabase } from '../shared/api-client';
import { buildPartyInviteUrl, WEB_HUB_URL } from '../shared/config';
import {
  sendToActiveTab,
  type BubbleStyle,
  type CommentaryMode,
  type PartyControlMode,
  type StoredVideoState,
} from '../shared/messaging';
import type { ExtensionPartyStatus } from '../content/watch-party';

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;

let selectedTrack: any = null;
let searchTimeout: number | null = null;
let currentOffsetMs = 0;
let activePartyCode: string | null = null;
let currentInAdBreak = false;

async function init() {
  await refreshVideoStatus();
  await refreshPartyStatus();
  window.setInterval(() => {
    refreshVideoStatus();
    refreshPartyStatus();
  }, 1000);

  const result = await chrome.storage.local.get('pgActiveTrack');
  if (result.pgActiveTrack) {
    currentOffsetMs = result.pgActiveTrack.offsetMs || 0;
    $('#offset-label').textContent = formatOffsetMs(currentOffsetMs);
    if (result.pgActiveTrack.bubbleStyle) {
      ($('#pref-style') as HTMLSelectElement).value = result.pgActiveTrack.bubbleStyle;
    }
    ($('#pref-silhouettes') as HTMLInputElement).checked = Boolean(
      result.pgActiveTrack.silhouetteMode,
    );
    if (typeof result.pgActiveTrack.volume === 'number') {
      ($('#pref-volume') as HTMLInputElement).value = String(result.pgActiveTrack.volume);
    }
    showNowPlaying(result.pgActiveTrack.trackId, result.pgActiveTrack.mode);
  }

  loadRecentTracks();
}

// ---- Tabs ----

function switchTab(tab: 'commentaries' | 'party') {
  $('#tab-commentaries').classList.toggle('active', tab === 'commentaries');
  $('#tab-party').classList.toggle('active', tab === 'party');
  $('#panel-commentaries').classList.toggle('hidden', tab !== 'commentaries');
  $('#panel-party').classList.toggle('hidden', tab !== 'party');
}

$('#tab-commentaries').addEventListener('click', () => switchTab('commentaries'));
$('#tab-party').addEventListener('click', () => switchTab('party'));

// ---- Video Status ----

async function refreshVideoStatus() {
  try {
    const res = (await sendToActiveTab({ type: 'GET_VIDEO_STATE' })) as
      | { type: 'VIDEO_STATE'; payload: StoredVideoState }
      | null;
    const vs = res?.payload;
    const pill = $('#video-pill');
    if (vs && vs.hasVideo) {
      pill.classList.add('connected');
      pill.classList.remove('disconnected');
      const statusPrefix = vs.isPiP
        ? 'PiP Active · '
        : vs.isPlaying
          ? 'Playing · '
          : 'Paused · ';
      $('#video-status-text').textContent = `${statusPrefix}${vs.pageTitle || vs.pageUrl}`;
      $('#video-time').textContent = msToTimestamp(Math.round(vs.currentTimeMs));
      $('#btn-test-bubble').classList.remove('hidden');
    } else {
      pill.classList.remove('connected');
      pill.classList.add('disconnected');
      $('#video-status-text').textContent = 'No streaming video detected on this tab';
      $('#video-time').textContent = '--:--';
      $('#btn-test-bubble').classList.add('hidden');
    }
  } catch {
    $('#video-status-text').textContent = 'Open Netflix, YouTube, Plex, or Web Hub';
    $('#video-time').textContent = '--:--';
  }
}

// ---- Watch Party Sync ----

async function refreshPartyStatus() {
  try {
    const res = (await sendToActiveTab({ type: 'PARTY_GET_STATUS' })) as
      | { ok: boolean; status: ExtensionPartyStatus }
      | null;
    if (res?.ok && res.status) {
      renderPartyStatus(res.status);
    }
  } catch {}
}

function renderPartyStatus(status: ExtensionPartyStatus) {
  const connected = status.connected && Boolean(status.code);
  activePartyCode = status.code;
  currentInAdBreak = Boolean(status.inAdBreak);

  $('#party-live-dot').classList.toggle('hidden', !connected);
  $('#party-setup').classList.toggle('hidden', connected);
  $('#party-active').classList.toggle('hidden', !connected);

  if (!connected) return;

  $('#party-code-badge').textContent = status.code || '';
  $('#party-sync-label').textContent = `${status.isHost ? 'Hosting · ' : ''}${status.syncLabel}`;
  $('#party-member-count').textContent = String(Math.max(1, status.members.length));

  const adBtn = $('#btn-party-adbreak');
  if (adBtn) {
    adBtn.textContent = currentInAdBreak ? 'End ad' : 'Ad break';
  }
  const catchBtn = $('#btn-party-resync');
  if (catchBtn) {
    const behindSec = Math.round((status.behindMs || 0) / 1000);
    catchBtn.textContent = behindSec >= 2 ? `Catch up (+${behindSec}s)` : 'Catch up';
  }

  const membersEl = $('#party-members');
  membersEl.innerHTML = '';
  for (const m of status.members) {
    const row = document.createElement('div');
    row.className = 'party-member';
    row.innerHTML = `
      <div class="party-member-left">
        <span class="creator-color" style="background:${m.color || '#38e8d0'}"></span>
        <span>${esc(m.name)}${m.isHost ? ' (Host)' : ''}${m.inAdBreak ? ' · Ad' : ''}</span>
      </div>
      <span class="party-member-meta">${esc(m.service)} · ${msToTimestamp(m.videoTimeMs)}</span>
    `;
    membersEl.appendChild(row);
  }
}

function showPartyError(msg: string | null) {
  const el = $('#party-error');
  if (!msg) {
    el.classList.add('hidden');
  } else {
    el.textContent = msg;
    el.classList.remove('hidden');
  }
}

$('#btn-party-create').addEventListener('click', async () => {
  showPartyError(null);
  const btn = $('#btn-party-create') as HTMLButtonElement;
  const name = ($('#party-name') as HTMLInputElement).value.trim() || 'Host';
  const controlMode = ($('#party-control-mode') as HTMLSelectElement).value as PartyControlMode;
  btn.disabled = true;
  btn.textContent = 'Creating Room...';

  try {
    const res = (await sendToActiveTab({
      type: 'PARTY_CREATE',
      payload: { name, color: SPEAKER_PALETTE[0], controlMode },
    })) as { ok: boolean; status?: ExtensionPartyStatus; error?: string } | null;

    if (!res?.ok || !res.status) {
      throw new Error(res?.error || 'Open a streaming video tab (Netflix, YouTube, Plex) first!');
    }
    renderPartyStatus(res.status);
  } catch (err: any) {
    showPartyError(err.message || 'Could not start Watch Party');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Host New Watch Party';
  }
});

$('#btn-party-join').addEventListener('click', async () => {
  showPartyError(null);
  const code = ($('#party-join-code') as HTMLInputElement).value.trim().toUpperCase();
  const name = ($('#party-name') as HTMLInputElement).value.trim() || 'Guest';
  if (!code) {
    showPartyError('Enter a room code like REEL-4821');
    return;
  }

  const btn = $('#btn-party-join') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = '...';

  try {
    const res = (await sendToActiveTab({
      type: 'PARTY_JOIN',
      payload: { code, name, color: SPEAKER_PALETTE[1] },
    })) as { ok: boolean; status?: ExtensionPartyStatus; error?: string } | null;

    if (!res?.ok || !res.status) {
      throw new Error(res?.error || 'Open a streaming video tab first!');
    }
    renderPartyStatus(res.status);
  } catch (err: any) {
    showPartyError(err.message || 'Failed to join party');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Join';
  }
});

$('#btn-party-leave').addEventListener('click', async () => {
  await sendToActiveTab({ type: 'PARTY_LEAVE' });
  activePartyCode = null;
  $('#party-live-dot').classList.add('hidden');
  $('#party-setup').classList.remove('hidden');
  $('#party-active').classList.add('hidden');
});

$('#btn-copy-code').addEventListener('click', () => {
  if (!activePartyCode) return;
  navigator.clipboard?.writeText(activePartyCode);
  const btn = $('#btn-copy-code');
  btn.textContent = 'Copied';
  setTimeout(() => (btn.textContent = 'Copy code'), 1400);
});

$('#btn-share-link').addEventListener('click', async () => {
  if (!activePartyCode) return;
  const vs = (await sendToActiveTab({ type: 'GET_VIDEO_STATE' })) as
    | { type: 'VIDEO_STATE'; payload?: StoredVideoState }
    | null;
  const rawTitle = vs?.payload?.pageTitle || 'Movie';
  const cleanTitle = rawTitle.replace(/\s*[-|•]\s*(Plex|Netflix|YouTube).*$/i, '').trim() || rawTitle;
  const hostName = ($('#party-name') as HTMLInputElement)?.value?.trim() || 'Host';
  const inviteLink = buildPartyInviteUrl(activePartyCode, {
    movie: cleanTitle,
    host: hostName,
  });
  await navigator.clipboard?.writeText(inviteLink);
  const btn = $('#btn-share-link');
  btn.textContent = '✓ Invite link copied — ready to paste!';
  setTimeout(() => (btn.textContent = 'Share invite link'), 2200);
});

$('#btn-party-countdown').addEventListener('click', async () => {
  await sendToActiveTab({ type: 'PARTY_COUNTDOWN' });
});

$('#btn-party-adbreak').addEventListener('click', async () => {
  await sendToActiveTab({ type: 'PARTY_AD_BREAK', payload: { active: !currentInAdBreak } });
  refreshPartyStatus();
});

$('#btn-party-resync').addEventListener('click', async () => {
  await sendToActiveTab({ type: 'PARTY_RESYNC' });
  refreshPartyStatus();
});

$('#party-chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#party-chat-input') as HTMLInputElement;
  const text = input.value.trim();
  if (!text) return;
  await sendToActiveTab({
    type: 'PARTY_SEND_BUBBLE',
    payload: { text, positionType: 'fixed', isReaction: false },
  });
  input.value = '';
});

// ---- Commentaries Browse & Playback ----

async function loadRecentTracks() {
  const container = $('#recent-tracks');
  container.innerHTML = '<p class="empty-state">Loading tracks...</p>';

  try {
    const { data: tracks } = await supabase
      .from('commentary_tracks')
      .select(
        'id, title, description, has_audio, avg_rating, rating_count, movies(title, year), track_creators(speaker_label, color)',
      )
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(8);

    if (!tracks || tracks.length === 0) {
      container.innerHTML =
        '<p class="empty-state">No published tracks yet — record your first in Creator Tools!</p>';
      return;
    }

    container.innerHTML = '';
    for (const track of tracks) {
      const creators = (track.track_creators as any[]) || [];
      const movie = track.movies as unknown as { title: string; year: number } | null;
      const item = document.createElement('div');
      item.className = 'track-item';
      item.innerHTML = `
        <div class="track-title">${esc(track.title)}</div>
        <div class="creators-list">${esc(movie ? `${movie.title} (${movie.year})` : '')} · ${esc(
        creators.map((c) => c.speaker_label).join(', ') || 'Creator',
      )}</div>
        <div class="track-meta">${track.has_audio ? 'Audio' : 'Text'} ${
        track.avg_rating > 0 ? `· ★ ${track.avg_rating}` : ''
      }</div>
      `;
      item.addEventListener('click', () => showTrackDetail(track, creators));
      container.appendChild(item);
    }
  } catch {
    container.innerHTML = '<p class="empty-state">Connect Supabase or open Web Hub to browse</p>';
  }
}

async function showNowPlaying(trackId: string, mode: CommentaryMode) {
  const { data: track } = await supabase
    .from('commentary_tracks')
    .select('title')
    .eq('id', trackId)
    .maybeSingle();

  $('#np-title').textContent = track?.title || 'Active Commentary';
  $('#np-mode').textContent = formatMode(mode);
  $('#now-playing').classList.remove('hidden');
}

$('#btn-deactivate').addEventListener('click', async () => {
  await sendToActiveTab({ type: 'DEACTIVATE_TRACK' });
  $('#now-playing').classList.add('hidden');
});

document.querySelectorAll('.btn-nudge').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const delta = Number((btn as HTMLElement).dataset.nudge);
    currentOffsetMs = delta === 0 ? 0 : currentOffsetMs + delta;
    $('#offset-label').textContent = formatOffsetMs(currentOffsetMs);
    await sendToActiveTab({
      type: 'UPDATE_OVERLAY_PREFS',
      payload: { offsetMs: currentOffsetMs },
    });
  });
});

$('#pref-style').addEventListener('change', async () => {
  const bubbleStyle = ($('#pref-style') as HTMLSelectElement).value as BubbleStyle;
  await sendToActiveTab({ type: 'UPDATE_OVERLAY_PREFS', payload: { bubbleStyle } });
});

$('#pref-silhouettes').addEventListener('change', async () => {
  const silhouetteMode = ($('#pref-silhouettes') as HTMLInputElement).checked;
  await sendToActiveTab({ type: 'UPDATE_OVERLAY_PREFS', payload: { silhouetteMode } });
});

$('#pref-volume').addEventListener('input', async () => {
  const volume = Number(($('#pref-volume') as HTMLInputElement).value);
  await sendToActiveTab({ type: 'UPDATE_OVERLAY_PREFS', payload: { volume } });
});

$('#search-input').addEventListener('input', () => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = window.setTimeout(doSearch, 350);
});

async function doSearch() {
  const query = ($('#search-input') as HTMLInputElement).value.trim();
  if (query.length < 2) {
    $('#search-results').innerHTML = '';
    $('#featured-section').classList.remove('hidden');
    return;
  }

  $('#featured-section').classList.add('hidden');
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

  for (const movie of movies.slice(0, 8)) {
    const year = movie.release_date?.split('-')[0] || '?';
    const posterUrl = movie.poster_path ? `https://image.tmdb.org/t/p/w92${movie.poster_path}` : '';
    const item = document.createElement('div');
    item.className = 'movie-result';
    item.innerHTML = `
      ${posterUrl ? `<img src="${posterUrl}" alt="" />` : '<div style="width:36px;height:52px;background:#1d1d2e;border-radius:5px"></div>'}
      <div class="movie-info">
        <div class="movie-title">${esc(movie.title)}</div>
        <div class="movie-year">${year}</div>
      </div>
    `;
    item.addEventListener('click', () => showTracksForMovie(movie.id, movie.title, year, posterUrl));
    container.appendChild(item);
  }
}

async function showTracksForMovie(tmdbId: number, title: string, year: string, posterUrl: string) {
  showView('tracks');
  $('#movie-header').innerHTML = `
    ${posterUrl ? `<img src="${posterUrl}" alt="" />` : ''}
    <div>
      <div class="movie-title">${esc(title)}</div>
      <div class="movie-year">${year}</div>
    </div>
  `;
  $('#tracks-list').innerHTML = '<p class="empty-state">Loading commentaries...</p>';

  const { data: movie } = await supabase
    .from('movies')
    .select('id')
    .eq('tmdb_id', tmdbId)
    .maybeSingle();

  if (!movie) {
    $('#tracks-list').innerHTML = '<p class="empty-state">No commentaries yet for this movie</p>';
    return;
  }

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
    const item = document.createElement('div');
    item.className = 'track-item';
    item.innerHTML = `
      <div class="track-title">${esc(track.title)}</div>
      <div class="creators-list">${esc(creators.map((c) => c.speaker_label).join(', '))}</div>
      <div class="track-meta">${track.has_audio ? 'Audio · ' : ''}Text ${
      track.avg_rating > 0 ? `· ★ ${track.avg_rating} (${track.rating_count})` : ''
    }</div>
    `;
    item.addEventListener('click', () => showTrackDetail(track, creators));
    container.appendChild(item);
  }
}

$('#btn-back-search').addEventListener('click', () => showView('search'));

function showTrackDetail(track: any, creators: any[]) {
  selectedTrack = track;
  showView('detail');

  const creatorsHtml = creators
    .map(
      (c) => `
      <div class="detail-creator">
        <span class="creator-color" style="background:${c.color}"></span>
        <span>${esc(c.speaker_label)}</span>
      </div>`,
    )
    .join('');

  const stars =
    track.avg_rating > 0
      ? `★ ${track.avg_rating} (${track.rating_count} ratings)`
      : 'No ratings yet';

  $('#track-detail').innerHTML = `
    <div class="detail-title">${esc(track.title)}</div>
    ${track.description ? `<div class="detail-desc">${esc(track.description)}</div>` : ''}
    <div class="detail-creators">${creatorsHtml}</div>
    <div class="detail-stats">${stars} · ${track.has_audio ? 'Audio + Text' : 'Text only'}</div>
  `;

  const modeSelect = $('#mode-select') as HTMLSelectElement;
  modeSelect.value = track.has_audio ? 'all' : 'fixed_text';
}

$('#btn-back-tracks').addEventListener('click', () => showView('search'));

$('#btn-activate').addEventListener('click', async () => {
  if (!selectedTrack) return;
  const mode = ($('#mode-select') as HTMLSelectElement).value as CommentaryMode;
  const bubbleStyle = ($('#pref-style') as HTMLSelectElement).value as BubbleStyle;
  const silhouetteMode = ($('#pref-silhouettes') as HTMLInputElement).checked;
  const volume = Number(($('#pref-volume') as HTMLInputElement).value);

  const btn = $('#btn-activate') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Syncing...';

  try {
    await sendToActiveTab({
      type: 'ACTIVATE_TRACK',
      payload: {
        trackId: selectedTrack.id,
        mode,
        bubbleStyle,
        silhouetteMode,
        offsetMs: currentOffsetMs,
        volume,
      },
    });
    showNowPlaying(selectedTrack.id, mode);
    btn.textContent = '✓ Playing!';
    setTimeout(() => {
      btn.textContent = '▶ Sync & Play Commentary';
      btn.disabled = false;
    }, 1200);
  } catch {
    btn.textContent = 'Failed — reload video tab';
    btn.disabled = false;
  }
});

$('#btn-sidepanel').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id) {
    await chrome.sidePanel.open({ tabId: tab.id });
    window.close();
  }
});

$('#btn-webhub').addEventListener('click', () => {
  chrome.tabs.create({ url: WEB_HUB_URL });
});

$('#btn-test-bubble').addEventListener('click', async () => {
  const btn = $('#btn-test-bubble') as HTMLButtonElement;
  btn.textContent = 'Sent!';
  await sendToActiveTab({ type: 'SEND_TEST_BUBBLE' });
  setTimeout(() => (btn.textContent = 'Test'), 1200);
});

function showView(name: 'search' | 'tracks' | 'detail') {
  $('#view-search').classList.toggle('hidden', name !== 'search');
  $('#view-tracks').classList.toggle('hidden', name !== 'tracks');
  $('#view-detail').classList.toggle('hidden', name !== 'detail');
}

function esc(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatMode(mode: CommentaryMode): string {
  const labels: Record<CommentaryMode, string> = {
    all: 'Audio + All Text',
    audio_only: 'Audio Only',
    fixed_text: 'Fixed Text',
    free_text: 'Pop-Up Free',
    audio_fixed: 'Audio + Fixed',
    audio_free: 'Audio + Pop-Up',
  };
  return labels[mode] || mode;
}

init();
