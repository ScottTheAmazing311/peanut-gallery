'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { normalizePartyCode } from '@peanut-gallery/shared';
import { SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks } from '@/lib/store';
import { TrackCard } from '@/components/TrackCard';
import { CinemaReelCanvas } from '@/components/CinemaReelCanvas';
import { BubbleOverlay, type ActiveOverlayBubble } from '@/components/BubbleOverlay';
import { ConnectedStreamsBar } from '@/components/ConnectedStreamsBar';
import { IconPause, IconPlay } from '@/components/Icons';

export default function HomePage() {
  const router = useRouter();
  const [tracks, setTracks] = useState<RichTrack[]>(SHOWCASE_TRACKS);
  const [previewTimeMs, setPreviewTimeMs] = useState(4200);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [silhouetteMode, setSilhouetteMode] = useState(true);
  const [quickCode, setQuickCode] = useState('');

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

  function handleQuickJoin(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizePartyCode(quickCode);
    if (!clean) return;
    router.push(`/party/${clean}`);
  }

  return (
    <main className="cinema-spotlight">
      <div className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6 sm:pt-14">
        {/* Playful Cinema Hero */}
        <section className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-8">
          <img
            src="/logo.png"
            alt="Cinema Peanut mascot"
            width={88}
            height={88}
            className="peanut-3d-badge h-20 w-20 shrink-0 -rotate-2 rounded-2xl object-cover sm:h-[88px] sm:w-[88px]"
          />

          <div className="min-w-0 flex-1">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-[#f7f3ea] sm:text-5xl">
              Talk over the movie.
            </h1>
            <p className="mt-2.5 max-w-xl text-base leading-relaxed text-[#a8a399]">
              Grab the balcony seats. Sync Plex, Netflix, or YouTube with friends and pop live
              commentary bubbles right over the screen.
            </p>

            {/* Primary CTA + Instant Room Code Ticket Input */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/party"
                className="inline-flex items-center justify-center rounded-xl bg-[#e8a838] px-5 py-3 text-sm font-bold text-[#0d0c11] shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-[#f0b952]"
              >
                Start a Watch Party
              </Link>

              <form
                onSubmit={handleQuickJoin}
                className="flex items-center overflow-hidden rounded-xl border border-[#2d2a3a] bg-[#16151c] p-1 focus-within:border-[#2ec4b6]"
              >
                <input
                  type="text"
                  value={quickCode}
                  onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
                  placeholder="Code: REEL-4821"
                  aria-label="Room code"
                  className="w-40 bg-transparent px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#f7f3ea] placeholder-[#6e6a63] outline-none sm:w-44"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#252331] px-3.5 py-1.5 text-xs font-semibold text-[#f7f3ea] transition-colors hover:bg-[#2ec4b6] hover:text-[#0d0c11]"
                >
                  Join
                </button>
              </form>
            </div>
          </div>
        </section>

        {/* Live Browser Tab Connection Strip (quiet unless extension detects a streaming tab) */}
        <section className="mt-8">
          <ConnectedStreamsBar />
        </section>

        {/* Streamlined Live Preview Window */}
        <section className="mt-8 overflow-hidden rounded-2xl border border-[#292734] bg-black shadow-2xl shadow-black/50">
          <div className="relative aspect-[16/10] min-h-[250px] w-full bg-black sm:aspect-video sm:max-h-[450px]">
            <CinemaReelCanvas
              theme={heroTrack.movie.reelTheme}
              movieTitle={heroTrack.movie.title}
              currentTimeMs={previewTimeMs}
              isPlaying={isPreviewPlaying}
            />
            <BubbleOverlay
              bubbles={heroBubbles}
              styleTheme="popup"
              silhouetteMode={silhouetteMode}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#23212d] bg-[#14131a] px-4 py-3 text-xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsPreviewPlaying((p) => !p)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#23212f] text-[#f7f3ea] transition-colors hover:bg-[#e8a838] hover:text-[#0d0c11]"
                aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
              >
                {isPreviewPlaying ? <IconPause size={12} /> : <IconPlay size={12} />}
              </button>
              <div>
                <span className="font-semibold text-[#f7f3ea]">{heroTrack.title}</span>
                <span className="ml-2 hidden text-[#8c877f] sm:inline">
                  {heroTrack.movie.title} ({heroTrack.movie.year})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSilhouetteMode((s) => !s)}
                className={`rounded-full px-3 py-1 font-medium transition-colors ${
                  silhouetteMode
                    ? 'bg-[#e8a838]/15 text-[#e8a838]'
                    : 'bg-[#201e29] text-[#9e9a92] hover:text-[#f7f3ea]'
                }`}
              >
                Balcony {silhouetteMode ? 'On' : 'Off'}
              </button>

              <Link
                href={`/watch/${heroTrack.id}`}
                className="font-semibold text-[#f7f3ea] transition-colors hover:text-[#e8a838]"
              >
                Try full player →
              </Link>
            </div>
          </div>
        </section>

        {/* Curated Featured Commentaries (compact 4-pack) */}
        <section className="mt-14">
          <div className="mb-5 flex items-baseline justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-[#f7f3ea]">
                Pop-Up Commentary Tracks
              </h2>
              <p className="mt-0.5 text-xs text-[#9e9a92]">
                Sync a riff track over a classic or record your own in Studio.
              </p>
            </div>
            <Link
              href="/browse"
              className="text-xs font-semibold text-[#e8a838] transition-colors hover:text-[#f0b952]"
            >
              Browse all ({tracks.length}) →
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {tracks.slice(0, 4).map((track) => (
              <TrackCard key={track.id} track={track} />
            ))}
          </div>
        </section>

        {/* Quiet Footer */}
        <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-[#22202b] pt-6 text-xs text-[#7e7a73]">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#e0463a]" />
              <span className="h-2 w-2 rounded-full bg-[#2ec4b6]" />
            </span>
            <span>Peanut Gallery</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/studio" className="hover:text-[#f7f3ea]">
              Record a track
            </Link>
            <Link href="/install" className="hover:text-[#f7f3ea]">
              Get the extension
            </Link>
            <Link href="/privacy" className="hover:text-[#f7f3ea]">
              Privacy
            </Link>
            <a
              href="https://sidequests.party"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#e8a838]"
            >
              Side Quests ↗
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
