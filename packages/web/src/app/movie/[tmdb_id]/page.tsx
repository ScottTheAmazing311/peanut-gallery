'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SPEAKER_PALETTE } from '@peanut-gallery/shared';
import { getMovieByTmdbId, type RichTrack, type ShowcaseMovie } from '@/lib/catalog';
import { getAllMovies, getLocalProfile, getTracksForMovie } from '@/lib/store';
import { safeRandomId } from '@/lib/id';
import { MoviePoster } from '@/components/MoviePoster';
import { TrackCard } from '@/components/TrackCard';

export default function MovieDetailPage() {
  const params = useParams<{ tmdb_id: string }>();
  const router = useRouter();
  const tmdbId = Number(params.tmdb_id);
  const [movie, setMovie] = useState<ShowcaseMovie | undefined>(() => getMovieByTmdbId(tmdbId));
  const [tracks, setTracks] = useState<RichTrack[]>([]);
  const [startingParty, setStartingParty] = useState(false);

  useEffect(() => {
    const found = getAllMovies().find((m) => m.tmdb_id === tmdbId);
    setMovie(found);
    setTracks(getTracksForMovie(tmdbId));
  }, [tmdbId]);

  async function handleStartWatchParty() {
    if (!movie) return;
    setStartingParty(true);
    try {
      const profile = getLocalProfile();
      const hostId = profile?.id || safeRandomId('host', 8);
      const hostName = profile?.display_name || 'Scott';
      const hostColor = profile?.accent_color || SPEAKER_PALETTE[0];

      try {
        window.sessionStorage.setItem(
          'pg_party_identity',
          JSON.stringify({ id: hostId, name: hostName, color: hostColor }),
        );
      } catch {}

      const res = await fetch('/api/party', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movieTitle: movie.title,
          movieTmdbId: movie.tmdb_id,
          trackId: tracks[0]?.id ?? null,
          hostId,
          hostName,
          hostColor,
          controlMode: 'everyone',
          service: 'Web Hub',
        }),
      });
      const data = await res.json();
      if (data.room?.code) {
        const q = new URLSearchParams({ movie: movie.title, host: hostName });
        router.push(`/party/${data.room.code}?${q.toString()}`);
      }
    } finally {
      setStartingParty(false);
    }
  }

  if (!movie) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <h1 className="text-xl font-semibold text-[#f5f2eb]">Film not found</h1>
        <Link href="/browse" className="mt-4 inline-block text-sm text-[#e8a838] hover:underline">
          Back to Browse
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      <Link href="/browse" className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]">
        ← Browse
      </Link>

      <section className="mt-6 flex flex-col gap-8 border-b border-[#1f1f24] pb-10 sm:flex-row">
        <MoviePoster movie={movie} size="lg" className="shrink-0" />

        <div className="flex flex-col justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#f5f2eb] sm:text-4xl">
              {movie.title}
            </h1>
            <p className="mt-1.5 text-sm text-[#8e8c87]">
              {movie.year} · {movie.runtime_minutes} min · Directed by {movie.director}
            </p>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#b9b6af]">
              {movie.synopsis}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={startingParty}
              onClick={handleStartWatchParty}
              className="rounded-lg bg-[#f5f2eb] px-4 py-2 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838] disabled:opacity-60"
            >
              {startingParty ? 'Creating party...' : 'Start Watch Party'}
            </button>
            {tracks[0] && (
              <Link
                href={`/watch/${tracks[0].id}`}
                className="rounded-lg border border-[#2a2a32] px-4 py-2 text-sm font-medium text-[#f5f2eb] transition-colors hover:border-[#444450]"
              >
                Watch top commentary
              </Link>
            )}
            <Link
              href={`/studio?movie=${movie.tmdb_id}`}
              className="rounded-lg border border-[#232329] px-4 py-2 text-sm text-[#a6a39d] transition-colors hover:text-[#f5f2eb]"
            >
              Record for this film
            </Link>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-5 text-lg font-semibold text-[#f5f2eb]">
          Commentaries ({tracks.length})
        </h2>

        {tracks.length === 0 ? (
          <p className="text-sm text-[#8e8c87]">No commentary tracks yet for this film.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {tracks.map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
