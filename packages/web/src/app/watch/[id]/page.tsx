'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatOffsetMs,
  msToTimestamp,
  type BubbleStyle,
  type CommentaryMode,
} from '@peanut-gallery/shared';
import { SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks, getTrackById, getUserRatings, setUserRating } from '@/lib/store';
import { CinemaReelCanvas } from '@/components/CinemaReelCanvas';
import { BubbleOverlay, type ActiveOverlayBubble } from '@/components/BubbleOverlay';
import { FloatingPipButton } from '@/components/FloatingPipButton';
import { StarRating } from '@/components/StarRating';
import { IconFullscreen, IconPause, IconPlay, IconUpload, IconUsers } from '@/components/Icons';

function playPopChime(volume: number) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(Math.max(0.01, volume * 0.14), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    setTimeout(() => ctx.close(), 250);
  } catch {}
}

export default function ScreeningRoomPage() {
  const params = useParams<{ id: string }>();
  const [allTracks, setAllTracks] = useState<RichTrack[]>(SHOWCASE_TRACKS);
  const [primaryTrack, setPrimaryTrack] = useState<RichTrack | undefined>(() =>
    SHOWCASE_TRACKS.find((t) => t.id === params.id),
  );
  const [layeredTrackIds, setLayeredTrackIds] = useState<string[]>([]);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(60000);
  const [playbackRate, setPlaybackRate] = useState(1);

  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<CommentaryMode>('all');
  const [bubbleStyle, setBubbleStyle] = useState<BubbleStyle>('popup');
  const [silhouetteMode, setSilhouetteMode] = useState(true);
  const [offsetMs, setOffsetMs] = useState(0);
  const [voiceReadout, setVoiceReadout] = useState(false);
  const [popChime, setPopChime] = useState(true);
  const [commentaryVolume, setCommentaryVolume] = useState(0.8);
  const [movieVolume, setMovieVolume] = useState(0.7);
  const [duckMovieAudio, setDuckMovieAudio] = useState(true);

  const [myRating, setMyRating] = useState(0);
  const spokenIdsRef = useRef<Set<string>>(new Set());
  const prevActiveIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const tracks = getAllTracks();
    setAllTracks(tracks);
    const found = tracks.find((t) => t.id === params.id) || tracks[0];
    setPrimaryTrack(found);
    if (found) setDurationMs(Math.max(60000, found.duration_ms || 60000));
    setMyRating(getUserRatings()[params.id] || 0);

    const urlParams = new URLSearchParams(window.location.search);
    const tParam = Number(urlParams.get('t'));
    if (Number.isFinite(tParam) && tParam > 0) setCurrentTimeMs(tParam);
  }, [params.id]);

  const siblingTracks = useMemo(() => {
    if (!primaryTrack) return [];
    return allTracks.filter(
      (t) => t.movie.tmdb_id === primaryTrack.movie.tmdb_id && t.id !== primaryTrack.id,
    );
  }, [allTracks, primaryTrack]);

  const activeTracks = useMemo(() => {
    if (!primaryTrack) return [];
    return [primaryTrack, ...siblingTracks.filter((t) => layeredTrackIds.includes(t.id))];
  }, [primaryTrack, siblingTracks, layeredTrackIds]);

  const allCombinedEvents = useMemo(() => {
    const list: ActiveOverlayBubble[] = [];
    for (const track of activeTracks) {
      const creatorMap = new Map(track.creators.map((c) => [c.id, c]));
      for (const event of track.text_events) {
        const creator = creatorMap.get(event.creator_id);
        list.push({
          event,
          speakerLabel: creator?.speaker_label || 'Host',
          speakerColor: creator?.color || '#e8a838',
          trackTitle: activeTracks.length > 1 ? track.title : undefined,
        });
      }
    }
    return list.sort((a, b) => a.event.timestamp_ms - b.event.timestamp_ms);
  }, [activeTracks]);

  const visibleBubbles = useMemo(() => {
    const showFixed = ['fixed_text', 'audio_fixed', 'all'].includes(mode);
    const showFree = ['free_text', 'audio_free', 'all'].includes(mode);
    const effectiveTime = currentTimeMs - offsetMs;

    return allCombinedEvents.filter(({ event }) => {
      const inWindow =
        effectiveTime >= event.timestamp_ms &&
        effectiveTime <= event.timestamp_ms + event.duration_ms;
      if (!inWindow) return false;
      if (event.position_type === 'fixed' && !showFixed) return false;
      if (event.position_type === 'free' && !showFree) return false;
      return true;
    });
  }, [allCombinedEvents, currentTimeMs, offsetMs, mode]);

  useEffect(() => {
    if (localVideoUrl || !isPlaying) return;
    let lastTick = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      const delta = (now - lastTick) * playbackRate;
      lastTick = now;
      setCurrentTimeMs((prev) => (prev + delta >= durationMs ? 0 : prev + delta));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [localVideoUrl, isPlaying, playbackRate, durationMs]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !localVideoUrl) return;
    video.playbackRate = playbackRate;
    const targetVol = duckMovieAudio && visibleBubbles.length > 0 ? movieVolume * 0.35 : movieVolume;
    video.volume = Math.max(0, Math.min(1, targetVol));
  }, [localVideoUrl, playbackRate, movieVolume, duckMovieAudio, visibleBubbles.length]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !localVideoUrl) return;
    if (isPlaying) video.play().catch(() => {});
    else video.pause();
  }, [isPlaying, localVideoUrl]);

  useEffect(() => {
    const currentIds = new Set(visibleBubbles.map((b) => b.event.id));
    const newlyEntered = visibleBubbles.filter((b) => !prevActiveIdsRef.current.has(b.event.id));
    prevActiveIdsRef.current = currentIds;

    if (!isPlaying || newlyEntered.length === 0) return;

    if (popChime && newlyEntered.some((b) => b.event.position_type === 'free')) {
      playPopChime(commentaryVolume);
    }

    const audioAllowed = ['audio_only', 'audio_fixed', 'audio_free', 'all'].includes(mode);
    if (voiceReadout && audioAllowed && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      for (const item of newlyEntered) {
        if (spokenIdsRef.current.has(item.event.id)) continue;
        spokenIdsRef.current.add(item.event.id);
        const utter = new SpeechSynthesisUtterance(item.event.text);
        utter.volume = commentaryVolume;
        utter.rate = Math.min(1.6, 1.05 * playbackRate);
        const hash = item.speakerLabel.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        utter.pitch = 0.85 + (hash % 5) * 0.1;
        window.speechSynthesis.speak(utter);
      }
    }
  }, [visibleBubbles, isPlaying, popChime, voiceReadout, commentaryVolume, mode, playbackRate]);

  useEffect(() => {
    if (!isPlaying && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isPlaying]);

  const seekTo = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, ms));
      setCurrentTimeMs(clamped);
      spokenIdsRef.current.clear();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (videoRef.current && localVideoUrl) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [durationMs, localVideoUrl],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTimeMs + 5000);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentTimeMs - 5000);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else playerContainerRef.current?.requestFullscreen().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTimeMs, seekTo]);

  function handleLocalFile(file: File | undefined) {
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    setLocalVideoUrl(URL.createObjectURL(file));
    setLocalVideoName(file.name);
    setCurrentTimeMs(0);
    setIsPlaying(true);
  }

  function handleRate(score: number) {
    setMyRating(score);
    setUserRating(params.id, score);
    setPrimaryTrack(getTrackById(params.id));
  }

  function toggleLayerTrack(id: string) {
    setLayeredTrackIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  if (!primaryTrack) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <h1 className="text-xl font-semibold text-[#f5f2eb]">Track not found</h1>
        <Link href="/browse" className="mt-4 inline-block text-sm text-[#e8a838] hover:underline">
          Back to Browse
        </Link>
      </main>
    );
  }

  const progressPct = durationMs > 0 ? Math.min(100, (currentTimeMs / durationMs) * 100) : 0;

  return (
    <main className="mx-auto max-w-[1380px] px-4 pb-20 pt-6 sm:px-6">
      {/* Top Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-sm">
          <Link href={`/track/${primaryTrack.id}`} className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]">
            ← Details
          </Link>
          <span className="text-[#2e2e36]">/</span>
          <h1 className="font-semibold text-[#f5f2eb]">{primaryTrack.title}</h1>
          <span className="hidden text-xs text-[#8e8c87] sm:inline">
            {primaryTrack.movie.title} ({primaryTrack.movie.year})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <FloatingPipButton
            title={primaryTrack.title}
            subtitle={`${primaryTrack.movie.title} (${primaryTrack.movie.year})`}
            currentTimeMs={currentTimeMs}
            isPlaying={isPlaying}
            bubbles={visibleBubbles}
            onTogglePlay={() => setIsPlaying((p) => !p)}
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#232329] px-3 py-1.5 text-[#c4c1ba] hover:border-[#444450] hover:text-[#f5f2eb]">
            <IconUpload />
            {localVideoName ? localVideoName.slice(0, 18) : 'Local video'}
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => handleLocalFile(e.target.files?.[0])}
            />
          </label>
          {localVideoUrl && (
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(localVideoUrl);
                setLocalVideoUrl(null);
                setLocalVideoName(null);
                setDurationMs(Math.max(60000, primaryTrack.duration_ms || 60000));
              }}
              className="text-[#8e8c87] hover:text-[#f5f2eb]"
            >
              Use reel
            </button>
          )}
          <Link
            href={`/party?track=${primaryTrack.id}`}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#f5f2eb] px-3 py-1.5 font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
          >
            <IconUsers size={13} />
            Watch party
          </Link>
          <Link
            href={`/studio?edit=${primaryTrack.id}`}
            className="rounded-md border border-[#232329] px-3 py-1.5 text-[#a6a39d] hover:text-[#f5f2eb]"
          >
            Edit
          </Link>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Player Column */}
        <div className="space-y-4 xl:col-span-8">
          <div
            ref={playerContainerRef}
            className="overflow-hidden rounded-xl border border-[#232329] bg-black"
          >
            <div className="relative aspect-video w-full bg-black">
              {localVideoUrl ? (
                <video
                  ref={videoRef}
                  src={localVideoUrl}
                  playsInline
                  className="h-full w-full object-contain"
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) setDurationMs(dur * 1000);
                  }}
                  onTimeUpdate={(e) => setCurrentTimeMs(e.currentTarget.currentTime * 1000)}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                />
              ) : (
                <CinemaReelCanvas
                  theme={primaryTrack.movie.reelTheme}
                  movieTitle={primaryTrack.movie.title}
                  currentTimeMs={currentTimeMs}
                  isPlaying={isPlaying}
                />
              )}

              <BubbleOverlay
                bubbles={visibleBubbles}
                styleTheme={bubbleStyle}
                silhouetteMode={silhouetteMode}
              />

              {offsetMs !== 0 && (
                <div className="pointer-events-none absolute right-3 top-3 z-30 rounded-md bg-black/80 px-2.5 py-1 font-mono text-[11px] text-[#e8a838]">
                  Offset {formatOffsetMs(offsetMs)}
                </div>
              )}
            </div>

            {/* Scrubber & Transport */}
            <div className="border-t border-[#1e1e23] bg-[#111114] px-4 pb-3.5 pt-3">
              <div
                className="relative mb-3 h-4 cursor-pointer py-1.5"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  seekTo(ratio * durationMs);
                }}
              >
                <div className="relative h-1 w-full rounded-full bg-[#26262e]">
                  <div
                    className="h-full rounded-full bg-[#e8a838]"
                    style={{ width: `${progressPct}%` }}
                  />
                  {allCombinedEvents.map(({ event, speakerColor, speakerLabel }) => {
                    const leftPct = Math.min(99, (event.timestamp_ms / durationMs) * 100);
                    return (
                      <div
                        key={event.id}
                        title={`${msToTimestamp(event.timestamp_ms)} — ${speakerLabel}: ${event.text}`}
                        className="absolute top-1/2 h-2.5 w-1 -translate-y-1/2 rounded-full opacity-80"
                        style={{ left: `${leftPct}%`, backgroundColor: speakerColor }}
                      />
                    );
                  })}
                  <div
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f5f2eb]"
                    style={{ left: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#f5f2eb] text-[#0b0b0d] hover:bg-[#e8a838]"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? <IconPause size={13} /> : <IconPlay size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(currentTimeMs - 5000)}
                    className="rounded-md border border-[#232329] px-2 py-1 font-mono text-xs text-[#c4c1ba] hover:text-[#f5f2eb]"
                  >
                    -5s
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(currentTimeMs + 5000)}
                    className="rounded-md border border-[#232329] px-2 py-1 font-mono text-xs text-[#c4c1ba] hover:text-[#f5f2eb]"
                  >
                    +5s
                  </button>
                  <span className="ml-1 font-mono text-xs text-[#a6a39d]">
                    {msToTimestamp(currentTimeMs)} / {msToTimestamp(durationMs)}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <select
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    className="rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1 font-mono text-xs text-[#c4c1ba] outline-none"
                  >
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                      <option key={r} value={r}>
                        {r}x
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setSilhouetteMode((s) => !s)}
                    className={`rounded-md px-2 py-1 ${
                      silhouetteMode ? 'text-[#e8a838]' : 'text-[#8e8c87] hover:text-[#f5f2eb]'
                    }`}
                  >
                    Silhouettes
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                      else playerContainerRef.current?.requestFullscreen().catch(() => {});
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#232329] text-[#a6a39d] hover:text-[#f5f2eb]"
                    aria-label="Fullscreen"
                  >
                    <IconFullscreen />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Compact Controls Bar */}
          <div className="grid gap-4 rounded-xl border border-[#232329] bg-[#131316] p-4 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-[#767470]">Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as CommentaryMode)}
                    className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-2.5 py-1.5 text-xs text-[#f5f2eb] outline-none"
                  >
                    <option value="all">Audio + All Text</option>
                    <option value="audio_fixed">Audio + Fixed</option>
                    <option value="audio_free">Audio + Pop-Up</option>
                    <option value="fixed_text">Fixed Only</option>
                    <option value="free_text">Pop-Up Only</option>
                    <option value="audio_only">Audio Only</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-[#767470]">Style</label>
                  <select
                    value={bubbleStyle}
                    onChange={(e) => setBubbleStyle(e.target.value as BubbleStyle)}
                    className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-2.5 py-1.5 text-xs text-[#f5f2eb] outline-none"
                  >
                    <option value="popup">Pop-Up</option>
                    <option value="glass">Glass</option>
                    <option value="neon">Neon</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[#767470]">Sync nudge</span>
                  <span className="font-mono text-[#e8a838]">{formatOffsetMs(offsetMs)}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[-5000, -500, 0, 500, 5000].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => setOffsetMs((prev) => (delta === 0 ? 0 : prev + delta))}
                      className="rounded-md border border-[#232329] bg-[#0b0b0d] py-1 font-mono text-[11px] text-[#c4c1ba] hover:border-[#444450] hover:text-[#f5f2eb]"
                    >
                      {delta === 0 ? '0s' : delta > 0 ? `+${delta / 1000}s` : `${delta / 1000}s`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#c4c1ba]">
                  <input
                    type="checkbox"
                    checked={voiceReadout}
                    onChange={(e) => setVoiceReadout(e.target.checked)}
                    className="accent-[#e8a838]"
                  />
                  Voice readout
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#c4c1ba]">
                  <input
                    type="checkbox"
                    checked={popChime}
                    onChange={(e) => setPopChime(e.target.checked)}
                    className="accent-[#e8a838]"
                  />
                  Pop chime
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#c4c1ba]">
                  <input
                    type="checkbox"
                    checked={duckMovieAudio}
                    onChange={(e) => setDuckMovieAudio(e.target.checked)}
                    className="accent-[#e8a838]"
                  />
                  Duck video
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px] text-[#767470]">
                <label className="block">
                  <div className="mb-1 flex justify-between">
                    <span>Commentary</span>
                    <span className="font-mono">{Math.round(commentaryVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={commentaryVolume}
                    onChange={(e) => setCommentaryVolume(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between">
                    <span>Movie</span>
                    <span className="font-mono">{Math.round(movieVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={movieVolume}
                    onChange={(e) => setMovieVolume(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
              </div>

              {siblingTracks.length > 0 && (
                <div className="border-t border-[#1e1e23] pt-2.5">
                  <div className="mb-1.5 text-[11px] text-[#767470]">Layer companion tracks</div>
                  <div className="flex flex-wrap gap-1.5">
                    {siblingTracks.map((st) => {
                      const active = layeredTrackIds.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => toggleLayerTrack(st.id)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] transition-colors ${
                            active
                              ? 'border-[#e8a838] bg-[#e8a838]/10 text-[#e8a838]'
                              : 'border-[#232329] bg-[#0b0b0d] text-[#a6a39d] hover:text-[#f5f2eb]'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {st.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Cues + Rating */}
        <aside className="flex flex-col gap-4 xl:col-span-4">
          <div className="flex h-[520px] flex-col overflow-hidden rounded-xl border border-[#232329] bg-[#131316]">
            <div className="flex items-center justify-between border-b border-[#1d1d22] px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
                Cues ({allCombinedEvents.length})
              </h2>
              <span className="font-mono text-[11px] text-[#e8a838]">
                {visibleBubbles.length} active
              </span>
            </div>

            <div className="flex-1 divide-y divide-[#1b1b20] overflow-y-auto">
              {allCombinedEvents.map(({ event, speakerLabel, speakerColor }) => {
                const isLive = visibleBubbles.some((b) => b.event.id === event.id);
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => seekTo(event.timestamp_ms + offsetMs + 50)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      isLive ? 'bg-[#1c1a15]' : 'hover:bg-[#18181d]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium" style={{ color: speakerColor }}>
                        {speakerLabel}
                      </span>
                      <span className="font-mono text-[#767470]">
                        {msToTimestamp(event.timestamp_ms)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#e7e4dd]">{event.text}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#232329] bg-[#131316] px-4 py-3">
            <span className="text-xs text-[#8e8c87]">Rate track</span>
            <StarRating
              value={myRating || primaryTrack.avg_rating}
              interactive
              size="md"
              onChange={handleRate}
            />
          </div>
        </aside>
      </div>
    </main>
  );
}
