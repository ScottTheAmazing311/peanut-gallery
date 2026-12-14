'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { BubbleStyle } from '@peanut-gallery/shared';
import { SHOWCASE_MOVIES, SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks } from '@/lib/store';
import { TrackCard } from '@/components/TrackCard';
import { MoviePoster } from '@/components/MoviePoster';
import { CinemaReelCanvas } from '@/components/CinemaReelCanvas';
import { BubbleOverlay, type ActiveOverlayBubble } from '@/components/BubbleOverlay';
import { ConnectedStreamsBar } from '@/components/ConnectedStreamsBar';
import { IconPause, IconPlay } from '@/components/Icons';

export default function HomePage() {
  const [tracks, setTracks] = useState<RichTrack[]>(SHOWCASE_TRACKS);
  const [previewTimeMs, setPreviewTimeMs] = useState(4200);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [bubbleStyle, setBubbleStyle] = useState<BubbleStyle>('popup');
  const [silhouetteMode, setSilhouetteMode] = useState(true);

  useEffect(() => {
    setTracks(getAllTracks());
  }, []);

  useEffect(() => {
    if (!isPreviewPlaying) return;
    const id = window.setInterval(() => {
      setPreviewTimeMs((prev) => (prev + 120 >= 58000 ? 1200 : prev + 120));
    }, 120);
    return () => clearInterval(id);
  }, [isPreviewPlaying]);

  const heroTrack = SHOWCASE_TRACKS[0];
  const heroBubbles = useMemo<ActiveOverlayBubble[]>(() => {
    const creatorMap = new Map(heroTrack.creators.map((c) => [c.id, c]));
    return heroTrack.text_events
      .filter(
        (ev) => previewTimeMs >= ev.timestamp_ms && previewTimeMs <= ev.timestamp_ms + ev.duration_ms,
      )
      .map((event) => {
        const creator = creatorMap.get(event.creator_id);
        return {
          event,
          speakerLabel: creator?.speaker_label || 'Host',
          speakerColor: creator?.color || '#e8a838',
        };
      });
  }, [heroTrack, previewTimeMs]);

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6">
      {/* Quiet Editorial Header */}
      <section className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div className="max-w-xl">
          <h1 className="text-3xl font-semibold tracking-tight text-[#f5f2eb] sm:text-4xl">
            Talk over the movie.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#8e8c87]">
            Synced audio and pop-up commentary for Netflix, YouTube, Plex, or a live watch party.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/party"
            className="rounded-lg bg-[#f5f2eb] px-4 py-2 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838]"
          >
            Start Watch Party
          </Link>
          <Link
            href="/studio"
            className="rounded-lg border border-[#2a2a32] px-4 py-2 text-sm font-medium text-[#f5f2eb] transition-colors hover:border-[#444450] hover:bg-[#16161b]"
          >
            Record Track
          </Link>
        </div>
      </section>

      {/* Live Connected Plex / Streaming Tab Bar */}
      <section className="mt-6">
        <ConnectedStreamsBar />
      </section>

      {/* Immediate Live Preview Stage */}
      <section className="mt-6 overflow-hidden rounded-2xl border border-[#232329] bg-black">
        <div className="relative aspect-[21/9] min-h-[260px] w-full bg-black sm:aspect-video sm:max-h-[480px]">
          <CinemaReelCanvas
            theme={heroTrack.movie.reelTheme}
            movieTitle={heroTrack.movie.title}
            currentTimeMs={previewTimeMs}
            isPlaying={isPreviewPlaying}
          />
          <BubbleOverlay
            bubbles={heroBubbles}
            styleTheme={bubbleStyle}
            silhouetteMode={silhouetteMode}
          />
        </div>

        {/* Minimal Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1e1e23] bg-[#111114] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPreviewPlaying((p) => !p)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#1d1d22] text-[#f5f2eb] transition-colors hover:bg-[#2a2a32]"
              aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPreviewPlaying ? <IconPause size={12} /> : <IconPlay size={12} />}
            </button>
            <span className="font-medium text-[#f5f2eb]">{heroTrack.title}</span>
            <span className="hidden text-[#767470] sm:inline">
              {heroTrack.movie.title} ({heroTrack.movie.year})
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1 text-[#8e8c87]">
              {(['popup', 'glass', 'minimal'] as BubbleStyle[]).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => setBubbleStyle(style)}
                  className={`rounded px-2 py-1 capitalize transition-colors ${
                    bubbleStyle === style
                      ? 'bg-[#222228] text-[#f5f2eb]'
                      : 'hover:text-[#f5f2eb]'
                  }`}
                >
                  {style === 'popup' ? 'Pop-Up' : style}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSilhouetteMode((s) => !s)}
              className={`rounded px-2 py-1 transition-colors ${
                silhouetteMode ? 'text-[#e8a838]' : 'text-[#8e8c87] hover:text-[#f5f2eb]'
              }`}
            >
              Silhouettes {silhouetteMode ? 'On' : 'Off'}
            </button>

            <Link
              href={`/watch/${heroTrack.id}`}
              className="font-medium text-[#f5f2eb] hover:text-[#e8a838]"
            >
              Open player →
            </Link>
          </div>
        </div>
      </section>

      {/* Featured Commentaries */}
      <section className="mt-14">
        <div className="mb-5 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-[#f5f2eb]">Commentaries</h2>
          <Link href="/browse" className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]">
            View all ({tracks.length}) →
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {tracks.slice(0, 6).map((track) => (
            <TrackCard key={track.id} track={track} />
          ))}
        </div>
      </section>

      {/* Films Shelf */}
      <section className="mt-16">
        <h2 className="mb-5 text-lg font-semibold text-[#f5f2eb]">Films</h2>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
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
                  className="aspect-[2/3] h-auto w-full transition-opacity group-hover:opacity-90"
                />
                <div className="mt-2 truncate text-xs font-medium text-[#f5f2eb] group-hover:text-[#e8a838]">
                  {movie.title}
                </div>
                <div className="text-[11px] text-[#767470]">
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
