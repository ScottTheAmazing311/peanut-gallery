'use client';

import { SHOWCASE_MOVIES, SHOWCASE_TRACKS, type RichTrack, type ShowcaseMovie } from './catalog';

const CUSTOM_TRACKS_KEY = 'pg_custom_tracks_v2';
const USER_RATINGS_KEY = 'pg_user_ratings_v2';
const LOCAL_PROFILE_KEY = 'pg_local_profile_v2';

export interface LocalUserProfile {
  id: string;
  display_name: string;
  email: string;
  accent_color: string;
}

export function getLocalProfile(): LocalUserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_PROFILE_KEY);
    return raw ? (JSON.parse(raw) as LocalUserProfile) : null;
  } catch {
    return null;
  }
}

export function saveLocalProfile(profile: LocalUserProfile | null): void {
  if (typeof window === 'undefined') return;
  if (!profile) {
    window.localStorage.removeItem(LOCAL_PROFILE_KEY);
  } else {
    window.localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
  }
}

export function getCustomTracks(): RichTrack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_TRACKS_KEY);
    return raw ? (JSON.parse(raw) as RichTrack[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomTrack(track: RichTrack): RichTrack[] {
  const existing = getCustomTracks();
  const idx = existing.findIndex((t) => t.id === track.id);
  const updated =
    idx >= 0
      ? existing.map((t) => (t.id === track.id ? { ...track, is_local: true } : t))
      : [{ ...track, is_local: true }, ...existing];

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(updated));
  }
  return updated;
}

export function deleteCustomTrack(trackId: string): RichTrack[] {
  const updated = getCustomTracks().filter((t) => t.id !== trackId);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_TRACKS_KEY, JSON.stringify(updated));
  }
  return updated;
}

export function getUserRatings(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(USER_RATINGS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function setUserRating(trackId: string, score: number): Record<string, number> {
  const ratings = getUserRatings();
  const updated = { ...ratings, [trackId]: score };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(USER_RATINGS_KEY, JSON.stringify(updated));
  }
  return updated;
}

export function applyUserRatingToTrack(track: RichTrack, userScore?: number): RichTrack {
  if (!userScore) return track;
  const totalBefore = track.avg_rating * track.rating_count;
  const newCount = track.rating_count + 1;
  const newAvg = Math.round(((totalBefore + userScore) / newCount) * 10) / 10;
  const bucket = Math.max(1, Math.min(5, Math.round(userScore)));
  return {
    ...track,
    avg_rating: newAvg,
    rating_count: newCount,
    rating_breakdown: {
      ...track.rating_breakdown,
      [bucket]: (track.rating_breakdown[bucket] || 0) + 1,
    },
  };
}

export function getAllTracks(): RichTrack[] {
  const custom = getCustomTracks();
  const ratings = getUserRatings();
  const customIds = new Set(custom.map((t) => t.id));
  const merged = [...custom, ...SHOWCASE_TRACKS.filter((t) => !customIds.has(t.id))];
  return merged.map((t) => applyUserRatingToTrack(t, ratings[t.id]));
}

export function getTrackById(id: string): RichTrack | undefined {
  return getAllTracks().find((t) => t.id === id);
}

export function getAllMovies(): ShowcaseMovie[] {
  const customTracks = getCustomTracks();
  const map = new Map<number, ShowcaseMovie>();
  for (const m of SHOWCASE_MOVIES) map.set(m.tmdb_id, m);
  for (const t of customTracks) {
    if (!map.has(t.movie.tmdb_id)) {
      map.set(t.movie.tmdb_id, t.movie);
    }
  }
  return Array.from(map.values());
}

export function getTracksForMovie(tmdbId: number): RichTrack[] {
  return getAllTracks().filter((t) => t.movie.tmdb_id === tmdbId);
}

export function getTracksForCreator(userId: string): RichTrack[] {
  return getAllTracks().filter((t) => t.creators.some((c) => c.user_id === userId));
}
