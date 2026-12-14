'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks } from '@/lib/store';
import { TrackCard } from '@/components/TrackCard';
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
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#f5f2eb] sm:text-3xl">
            Browse commentaries
          </h1>
          <p className="mt-1 text-sm text-[#8e8c87]">
            {filtered.length} {filtered.length === 1 ? 'track' : 'tracks'} available
          </p>
        </div>

        <Link
          href="/studio"
          className="inline-flex items-center justify-center rounded-lg bg-[#f5f2eb] px-4 py-2 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838]"
        >
          New track
        </Link>
      </div>

      {/* Compact Filter Bar */}
      <div className="mt-6 flex flex-col gap-3 border-b border-[#1f1f24] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1">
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
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                styleFilter === key
                  ? 'bg-[#222228] text-[#f5f2eb]'
                  : 'text-[#8e8c87] hover:text-[#f5f2eb]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-60">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6e6c67]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search film, title, host..."
              className="w-full rounded-lg border border-[#232329] bg-[#131316] py-1.5 pl-8 pr-3 text-xs text-[#f5f2eb] placeholder-[#6e6c67] outline-none focus:border-[#444450]"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-lg border border-[#232329] bg-[#131316] px-2.5 py-1.5 text-xs text-[#c4c1ba] outline-none focus:border-[#444450]"
          >
            <option value="rating">Top rated</option>
            <option value="popular">Most played</option>
            <option value="newest">Newest</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-10 rounded-xl border border-[#232329] bg-[#131316] p-12 text-center">
          <p className="text-sm font-medium text-[#f5f2eb]">No tracks match that filter.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setStyleFilter('all');
            }}
            className="mt-3 text-xs text-[#e8a838] hover:underline"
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
    </main>
  );
}
