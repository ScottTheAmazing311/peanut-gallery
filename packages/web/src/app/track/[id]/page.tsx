'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { msToTimestamp } from '@peanut-gallery/shared';
import type { RichTrack } from '@/lib/catalog';
import { getTrackById, getUserRatings, setUserRating } from '@/lib/store';
import { MoviePoster } from '@/components/MoviePoster';
import { StarRating } from '@/components/StarRating';
import { IconCopy } from '@/components/Icons';

export default function TrackDetailPage() {
  const params = useParams<{ id: string }>();
  const [track, setTrack] = useState<RichTrack | undefined>();
  const [myRating, setMyRating] = useState<number>(0);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setTrack(getTrackById(params.id));
    setMyRating(getUserRatings()[params.id] || 0);
  }, [params.id]);

  async function handleRate(score: number) {
    setMyRating(score);
    setUserRating(params.id, score);
    setTrack(getTrackById(params.id));
    try {
      await fetch(`/api/tracks/${params.id}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score }),
      });
    } catch {}
  }

  function copyTrackId() {
    navigator.clipboard?.writeText(params.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  }

  if (!track) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <h1 className="text-xl font-semibold text-[#f5f2eb]">Track not found</h1>
        <Link href="/browse" className="mt-4 inline-block text-sm text-[#e8a838] hover:underline">
          Back to Browse
        </Link>
      </main>
    );
  }

  const creatorMap = new Map(track.creators.map((c) => [c.id, c]));
  const totalBreakdown = Object.values(track.rating_breakdown).reduce((a, b) => a + b, 0) || 1;
  const sortedEvents = [...track.text_events].sort((a, b) => a.timestamp_ms - b.timestamp_ms);

  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6">
      <Link href={`/movie/${track.movie.tmdb_id}`} className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]">
        ← {track.movie.title} ({track.movie.year})
      </Link>

      <section className="mt-6 grid gap-8 border-b border-[#1f1f24] pb-10 lg:grid-cols-12">
        <div className="flex flex-col gap-6 sm:flex-row lg:col-span-8">
          <Link href={`/movie/${track.movie.tmdb_id}`} className="shrink-0">
            <MoviePoster movie={track.movie} size="lg" />
          </Link>

          <div className="flex-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#f5f2eb] sm:text-3xl">
              {track.title}
            </h1>
            {track.description && (
              <p className="mt-2.5 text-sm leading-relaxed text-[#a6a39d]">{track.description}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[#c4c1ba]">
              {track.creators.map((c) => (
                <Link
                  key={c.id}
                  href={`/creator/${c.user_id}`}
                  className="inline-flex items-center gap-1.5 hover:text-[#f5f2eb]"
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.speaker_label}
                </Link>
              ))}
              <span className="text-[#565552]">·</span>
              <span className="text-[#8e8c87]">
                {track.has_audio ? 'Audio + Text' : 'Text only'} · {track.text_events.length} cues
              </span>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                href={`/watch/${track.id}`}
                className="rounded-lg bg-[#f5f2eb] px-4 py-2 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838]"
              >
                Watch now
              </Link>
              <Link
                href={`/party?track=${track.id}`}
                className="rounded-lg border border-[#2a2a32] px-4 py-2 text-sm font-medium text-[#f5f2eb] transition-colors hover:border-[#444450]"
              >
                Watch party
              </Link>
              <button
                type="button"
                onClick={copyTrackId}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#232329] px-3 py-2 text-xs text-[#a6a39d] hover:text-[#f5f2eb]"
              >
                <IconCopy />
                {copiedId ? 'Copied ID' : 'Copy ID'}
              </button>
              <Link
                href={`/studio?edit=${track.id}`}
                className="rounded-lg border border-[#232329] px-3 py-2 text-xs text-[#a6a39d] hover:text-[#f5f2eb]"
              >
                Remix
              </Link>
            </div>
          </div>
        </div>

        {/* Rating Summary */}
        <div className="flex flex-col justify-between rounded-xl border border-[#232329] bg-[#131316] p-5 lg:col-span-4">
          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-semibold text-[#f5f2eb]">
                {track.avg_rating.toFixed(1)}
              </span>
              <StarRating value={track.avg_rating} count={track.rating_count} size="md" />
            </div>

            <div className="mt-4 space-y-1.5">
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = track.rating_breakdown[stars] || 0;
                const pct = Math.round((count / totalBreakdown) * 100);
                return (
                  <div key={stars} className="flex items-center gap-2 text-xs">
                    <span className="w-6 font-mono text-[#767470]">{stars}★</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1f1f24]">
                      <div className="h-full rounded-full bg-[#e8a838]" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-7 text-right font-mono text-[11px] text-[#767470]">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 border-t border-[#1f1f24] pt-4">
            <div className="mb-2 text-xs text-[#8e8c87]">
              {myRating > 0 ? `Your rating: ${myRating.toFixed(1)}` : 'Rate this track'}
            </div>
            <StarRating value={myRating} interactive size="lg" onChange={handleRate} />
          </div>
        </div>
      </section>

      {/* Cue Preview */}
      <section className="mt-10">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-[#f5f2eb]">Timeline cues</h2>
          <span className="text-xs text-[#767470]">Click any line to jump to that moment</span>
        </div>

        <div className="divide-y divide-[#1d1d22] rounded-xl border border-[#232329] bg-[#131316]">
          {sortedEvents.map((ev) => {
            const creator = creatorMap.get(ev.creator_id);
            const color = creator?.color || '#e8a838';
            return (
              <Link
                key={ev.id}
                href={`/watch/${track.id}?t=${ev.timestamp_ms}`}
                className="flex items-start gap-4 px-4 py-3 transition-colors hover:bg-[#19191e]"
              >
                <span className="w-12 shrink-0 pt-0.5 font-mono text-xs text-[#8e8c87]">
                  {msToTimestamp(ev.timestamp_ms)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium" style={{ color }}>
                      {creator?.speaker_label || 'Host'}
                    </span>
                    <span className="text-[#6e6c67]">
                      {ev.position_type === 'free' ? 'Pop-Up' : 'Fixed'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-[#e7e4dd]">{ev.text}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
