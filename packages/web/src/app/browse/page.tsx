'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SHOWCASE_MOVIES, SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks } from '@/lib/store';
import { TrackCard } from '@/components/TrackCard';
import { MoviePoster } from '@/components/MoviePoster';
import { IconSearch } from '@/components/Icons';

type StyleFilter = 'all' | 'audio' | 'free' | 'co-host' | 'trivia';
type SortOption = 'rating' | 'popular' | 'newest';

export default function BrowsePage() {
  const [tracks, setTracks] = useState<RichTrack[]>(SHOWCASE_TRACKS);
  const [query, setQuery] = useState('');
  const [styleFilter, setStyleFilter] = useState<StyleFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('rating');

  useEffect(() => {
    setTracks(getAllTracks());
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks
      .filter((t) => {
        if (q) {
          const hay = [
            t.title,
            t.movie.title,
            t.movie.director,
            ...t.creators.map((c) => c.speaker_label),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (styleFilter !== 'all') {
          if (styleFilter === 'audio') {
            if (!t.has_audio) return false;
          } else if (!t.style_tags.includes(styleFilter)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'popular') return b.play_count - a.play_count;
        if (sortBy === 'newest') return b.created_at.localeCompare(a.created_at);
        return b.avg_rating - a.avg_rating || b.rating_count - a.rating_count;
      });
  }, [tracks, query, styleFilter, sortBy]);

  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f7f3ea] sm:text-4xl">
            Commentary Tracks
          </h1>
          <p className="mt-1 text-sm text-[#a8a399]">
            {filtered.length} {filtered.length === 1 ? 'track' : 'tracks'} ready to sync over your
            movie.
          </p>
        </div>

        <Link
          href="/studio"
          className="inline-flex items-center justify-center rounded-xl bg-[#e8a838] px-4 py-2.5 text-sm font-bold text-[#0d0c11] transition-colors hover:bg-[#f0b952]"
        >
          + Record a track
        </Link>
      </div>

      {/* Compact Filter Bar */}
      <div className="mt-6 flex flex-col gap-3 border-b border-[#252330] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All'],
              ['audio', 'Audio'],
              ['free', 'Pop-Up'],
              ['co-host', 'Multi-Host'],
              ['trivia', 'Trivia'],
            ] as [StyleFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStyleFilter(key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                styleFilter === key
                  ? 'bg-[#e8a838] text-[#0d0c11]'
                  : 'bg-[#16151c] text-[#a8a399] hover:text-[#f7f3ea]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#726e67]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search film or host..."
              className="w-full rounded-xl border border-[#272532] bg-[#16151c] py-2 pl-8 pr-3 text-xs text-[#f7f3ea] placeholder-[#726e67] outline-none focus:border-[#e8a838]"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-xl border border-[#272532] bg-[#16151c] px-3 py-2 text-xs text-[#d6d1c7] outline-none focus:border-[#e8a838]"
          >
            <option value="rating">Top rated</option>
            <option value="popular">Most played</option>
            <option value="newest">Newest</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-[#272532] bg-[#16151c] p-12 text-center">
          <p className="text-sm font-medium text-[#f7f3ea]">No tracks match that filter.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setStyleFilter('all');
            }}
            className="mt-3 text-xs font-semibold text-[#e8a838] hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {filtered.map((track) => (
            <TrackCard key={track.id} track={track} />
          ))}
        </div>
      )}

      {/* Compact Films Strip */}
      <section className="mt-14 border-t border-[#22202b] pt-10">
        <h2 className="font-display mb-4 text-lg font-bold text-[#f7f3ea]">Browse by film</h2>
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-6">
          {SHOWCASE_MOVIES.map((movie) => {
            const count = tracks.filter((t) => t.movie.tmdb_id === movie.tmdb_id).length;
            return (
              <Link
                key={movie.id}
                href={`/movie/${movie.tmdb_id}`}
                className="group flex flex-col"
              >
                <MoviePoster
                  movie={movie}
                  size="md"
                  className="aspect-[2/3] h-auto w-full transition-transform group-hover:-translate-y-0.5"
                />
                <div className="mt-2 truncate text-xs font-semibold text-[#f7f3ea] group-hover:text-[#e8a838]">
                  {movie.title}
                </div>
                <div className="text-[11px] text-[#8c877f]">
                  {count} {count === 1 ? 'track' : 'tracks'}
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
