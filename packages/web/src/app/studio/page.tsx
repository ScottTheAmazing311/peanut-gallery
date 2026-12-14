'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUBBLE_DEFAULT_DURATION_MS,
  SPEAKER_PALETTE,
  msToTimestamp,
  type BubbleStyle,
  type TextEvent,
  type TrackCreator,
} from '@peanut-gallery/shared';
import { SHOWCASE_MOVIES, type RichTrack, type ShowcaseMovie } from '@/lib/catalog';
import { getLocalProfile, getTrackById, saveCustomTrack } from '@/lib/store';
import { safeRandomId } from '@/lib/id';
import { CinemaReelCanvas } from '@/components/CinemaReelCanvas';
import { BubbleOverlay, type ActiveOverlayBubble } from '@/components/BubbleOverlay';
import { IconMic, IconPause, IconPlay, IconUpload } from '@/components/Icons';

const SAMPLE_TRANSCRIPT = `[0:03] Scott: Look at how clean this opening composition is — pure visual storytelling.
[0:09] Mike: Fun fact: they built this entire miniature rig by hand over six weeks!
[0:16] Scott: Wait for the lighting shift right here... goosebumps every time.
[0:24] Mike: Imagine pitching this scene in a studio boardroom today.`;

export default function CreatorStudioPage() {
  const [trackId, setTrackId] = useState<string>(() => `track-custom-${Date.now()}`);
  const [selectedMovie, setSelectedMovie] = useState<ShowcaseMovie>(SHOWCASE_MOVIES[0]);
  const [trackTitle, setTrackTitle] = useState('Midnight Riff & Pop-Up Notes');
  const [trackDesc, setTrackDesc] = useState('');

  const [creators, setCreators] = useState<TrackCreator[]>([
    {
      id: 'creator-1',
      track_id: '',
      user_id: 'user-scott',
      speaker_label: 'Scott',
      color: SPEAKER_PALETTE[0],
      role: 'owner',
    },
    {
      id: 'creator-2',
      track_id: '',
      user_id: 'user-mike',
      speaker_label: 'Mike',
      color: SPEAKER_PALETTE[1],
      role: 'collaborator',
    },
  ]);
  const [activeCreatorId, setActiveCreatorId] = useState<string>('creator-1');
  const [newSpeakerName, setNewSpeakerName] = useState('');

  const [events, setEvents] = useState<TextEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const [thoughtText, setThoughtText] = useState('');
  const [draftPositionType, setDraftPositionType] = useState<'fixed' | 'free'>('fixed');
  const [draftDurationSec, setDraftDurationSec] = useState(5);
  const [placementMode, setPlacementMode] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(60000);
  const [bubbleStyle, setBubbleStyle] = useState<BubbleStyle>('popup');
  const [silhouetteMode, setSilhouetteMode] = useState(true);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioMeterRafRef = useRef<number | null>(null);
  const recordedAudioElRef = useRef<HTMLAudioElement>(null);

  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [transcriptInput, setTranscriptInput] = useState(SAMPLE_TRANSCRIPT);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);

  const [publishedId, setPublishedId] = useState<string | null>(null);

  useEffect(() => {
    const profile = getLocalProfile();
    const urlParams = new URLSearchParams(window.location.search);
    const editId = urlParams.get('edit');
    const movieParam = Number(urlParams.get('movie'));

    if (editId) {
      const existing = getTrackById(editId);
      if (existing) {
        setTrackId(existing.is_local ? existing.id : `track-remix-${Date.now()}`);
        setSelectedMovie(existing.movie);
        setTrackTitle(existing.is_local ? existing.title : `${existing.title} (Remix)`);
        setTrackDesc(existing.description || '');
        setCreators(existing.creators);
        setActiveCreatorId(existing.creators[0]?.id || 'creator-1');
        setEvents(existing.text_events);
        setDurationMs(Math.max(60000, existing.duration_ms || 60000));
        return;
      }
    }

    if (Number.isFinite(movieParam) && movieParam > 0) {
      const foundMovie = SHOWCASE_MOVIES.find((m) => m.tmdb_id === movieParam);
      if (foundMovie) setSelectedMovie(foundMovie);
    }

    if (profile) {
      setCreators((prev) => [
        {
          ...prev[0],
          user_id: profile.id,
          speaker_label: profile.display_name,
          color: profile.accent_color,
        },
        ...prev.slice(1),
      ]);
    }
  }, []);

  useEffect(() => {
    if (localVideoUrl || !isPlaying) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const delta = now - last;
      last = now;
      setCurrentTimeMs((prev) => (prev + delta >= durationMs ? 0 : prev + delta));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [localVideoUrl, isPlaying, durationMs]);

  useEffect(() => {
    const v = videoRef.current;
    if (v && localVideoUrl) {
      if (isPlaying) v.play().catch(() => {});
      else v.pause();
    }
    const a = recordedAudioElRef.current;
    if (a && recordedAudioUrl && !isRecordingMic) {
      if (isPlaying) {
        a.currentTime = currentTimeMs / 1000;
        a.play().catch(() => {});
      } else {
        a.pause();
      }
    }
  }, [isPlaying, localVideoUrl, recordedAudioUrl, isRecordingMic]);

  const seekTo = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, Math.round(ms)));
      setCurrentTimeMs(clamped);
      if (videoRef.current && localVideoUrl) videoRef.current.currentTime = clamped / 1000;
      if (recordedAudioElRef.current && recordedAudioUrl) {
        recordedAudioElRef.current.currentTime = clamped / 1000;
      }
    },
    [durationMs, localVideoUrl, recordedAudioUrl],
  );

  const creatorMap = useMemo(() => new Map(creators.map((c) => [c.id, c])), [creators]);

  const visibleBubbles = useMemo<ActiveOverlayBubble[]>(() => {
    return events
      .filter(
        (ev) => currentTimeMs >= ev.timestamp_ms && currentTimeMs <= ev.timestamp_ms + ev.duration_ms,
      )
      .map((event) => {
        const creator = creatorMap.get(event.creator_id);
        return {
          event,
          speakerLabel: creator?.speaker_label || 'Host',
          speakerColor: creator?.color || '#e8a838',
        };
      });
  }, [events, currentTimeMs, creatorMap]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId],
  );

  function addBubble(
    text: string,
    opts?: { positionType?: 'fixed' | 'free'; xPercent?: number; yPercent?: number },
  ) {
    const clean = text.trim();
    if (!clean) return;
    const posType = opts?.positionType ?? draftPositionType;
    const newEv: TextEvent = {
      id: safeRandomId('ev', 16),
      track_id: trackId,
      creator_id: activeCreatorId,
      timestamp_ms: Math.round(currentTimeMs),
      duration_ms: Math.round(draftDurationSec * 1000),
      text: clean,
      position_type: posType,
      x_percent: posType === 'free' ? (opts?.xPercent ?? 52) : null,
      y_percent: posType === 'free' ? (opts?.yPercent ?? 20) : null,
      created_at: new Date().toISOString(),
    };
    setEvents((prev) => [...prev, newEv].sort((a, b) => a.timestamp_ms - b.timestamp_ms));
    setSelectedEventId(newEv.id);
    setThoughtText('');
    setPlacementMode(false);
  }

  function handleCanvasPlaceClick(xPercent: number, yPercent: number) {
    addBubble(thoughtText.trim() || 'Pop-Up note', { positionType: 'free', xPercent, yPercent });
  }

  function handleMoveFreeEvent(eventId: string, xPercent: number, yPercent: number) {
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId
          ? { ...ev, position_type: 'free', x_percent: xPercent, y_percent: yPercent }
          : ev,
      ),
    );
  }

  function updateSelectedEvent(patch: Partial<TextEvent>) {
    if (!selectedEventId) return;
    setEvents((prev) =>
      prev
        .map((ev) => (ev.id === selectedEventId ? { ...ev, ...patch } : ev))
        .sort((a, b) => a.timestamp_ms - b.timestamp_ms),
    );
  }

  function deleteEvent(id: string) {
    setEvents((prev) => prev.filter((e) => e.id !== id));
    if (selectedEventId === id) setSelectedEventId(null);
  }

  function addCoHost() {
    const name = newSpeakerName.trim();
    if (!name) return;
    const nextColor = SPEAKER_PALETTE[creators.length % SPEAKER_PALETTE.length];
    const newCreator: TrackCreator = {
      id: `creator-${Date.now()}`,
      track_id: trackId,
      user_id: `local-${name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      speaker_label: name,
      color: nextColor,
      role: 'collaborator',
    };
    setCreators((prev) => [...prev, newCreator]);
    setActiveCreatorId(newCreator.id);
    setNewSpeakerName('');
  }

  async function toggleMicRecording() {
    setMicError(null);
    if (isRecordingMic) {
      mediaRecorderRef.current?.stop();
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
      if (audioMeterRafRef.current) cancelAnimationFrame(audioMeterRafRef.current);
      setIsRecordingMic(false);
      setMicLevel(0);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        setRecordedAudioUrl(URL.createObjectURL(blob));
      };
      recorder.start(500);
      mediaRecorderRef.current = recorder;
      setIsRecordingMic(true);
      setIsPlaying(true);

      const audioCtx = new AudioContext();
      const analyser = audioCtx.createAnalyser();
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      analyser.fftSize = 256;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        audioMeterRafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setMicError('Microphone access unavailable — text authoring works normally.');
    }
  }

  async function handleGenerateFromTranscript() {
    setAiLoading(true);
    setAiStatus(null);
    try {
      const activeCreator = creatorMap.get(activeCreatorId);
      const res = await fetch('/api/ai/generate-bubbles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: transcriptInput,
          defaultSpeaker: activeCreator?.speaker_label || 'Host',
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.bubbles)) {
        throw new Error(data.error || 'Could not parse transcript');
      }

      const updatedCreators = [...creators];
      const findOrAddCreator = (label: string): string => {
        const existing = updatedCreators.find(
          (c) => c.speaker_label.toLowerCase() === label.toLowerCase(),
        );
        if (existing) return existing.id;
        const created: TrackCreator = {
          id: safeRandomId('creator', 16),
          track_id: trackId,
          user_id: `local-${label.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          speaker_label: label,
          color: SPEAKER_PALETTE[updatedCreators.length % SPEAKER_PALETTE.length],
          role: 'collaborator',
        };
        updatedCreators.push(created);
        return created.id;
      };

      const generatedEvents: TextEvent[] = data.bubbles.map(
        (
          b: { text: string; timestamp_ms: number; duration_ms: number; speaker: string },
          idx: number,
        ) => ({
          id: safeRandomId('ev-ai', 16),
          track_id: trackId,
          creator_id: findOrAddCreator(b.speaker || 'Host'),
          timestamp_ms: Math.max(0, Math.round(b.timestamp_ms)),
          duration_ms: Math.max(2000, Math.round(b.duration_ms || BUBBLE_DEFAULT_DURATION_MS)),
          text: b.text,
          position_type: idx % 3 === 1 ? 'free' : 'fixed',
          x_percent: idx % 3 === 1 ? 52 : null,
          y_percent: idx % 3 === 1 ? 18 : null,
          created_at: new Date().toISOString(),
        }),
      );

      setCreators(updatedCreators);
      setEvents((prev) =>
        [...prev, ...generatedEvents].sort((a, b) => a.timestamp_ms - b.timestamp_ms),
      );
      setAiStatus(`Added ${generatedEvents.length} cues.`);
      setTimeout(() => setShowAiDrawer(false), 700);
    } catch (err: unknown) {
      setAiStatus(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setAiLoading(false);
    }
  }

  function handlePublish() {
    const hasFree = events.some((e) => e.position_type === 'free');
    const hasFixed = events.some((e) => e.position_type === 'fixed');
    const styleTags: RichTrack['style_tags'] = [];
    if (recordedAudioUrl) styleTags.push('audio');
    if (hasFixed) styleTags.push('fixed');
    if (hasFree) styleTags.push('free');
    if (creators.length > 1) styleTags.push('co-host');

    const newTrack: RichTrack = {
      id: trackId,
      movie_id: selectedMovie.id,
      movie: selectedMovie,
      title: trackTitle.trim() || 'Untitled Commentary',
      description: trackDesc.trim() || null,
      has_audio: Boolean(recordedAudioUrl),
      status: 'published',
      duration_ms: durationMs,
      avg_rating: 5.0,
      rating_count: 1,
      created_at: new Date().toISOString(),
      play_count: 1,
      style_tags: styleTags,
      rating_breakdown: { 5: 1, 4: 0, 3: 0, 2: 0, 1: 0 },
      creators: creators.map((c) => ({ ...c, track_id: trackId })),
      text_events: events.map((e) => ({ ...e, track_id: trackId })),
      is_local: true,
    };

    saveCustomTrack(newTrack);
    setPublishedId(newTrack.id);
  }

  function handleExportJson() {
    const payload = {
      title: trackTitle,
      movie: { tmdb_id: selectedMovie.tmdb_id, title: selectedMovie.title, year: selectedMovie.year },
      creators,
      text_events: events,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trackTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'commentary'}.peanut.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const progressPct = durationMs > 0 ? Math.min(100, (currentTimeMs / durationMs) * 100) : 0;

  return (
    <main className="mx-auto max-w-[1380px] px-4 pb-20 pt-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#f5f2eb] sm:text-2xl">Creator Studio</h1>
          <p className="text-xs text-[#8e8c87]">
            Record audio, drop fixed cues, or pin pop-up bubbles directly onto the frame.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowAiDrawer(true)}
            className="rounded-lg border border-[#2a2a32] px-3 py-1.5 font-medium text-[#f5f2eb] hover:border-[#444450]"
          >
            Import transcript
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="rounded-lg border border-[#232329] px-3 py-1.5 text-[#a6a39d] hover:text-[#f5f2eb]"
          >
            Export JSON
          </button>
          <button
            type="button"
            onClick={handlePublish}
            className="rounded-lg bg-[#f5f2eb] px-4 py-1.5 font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
          >
            Publish ({events.length})
          </button>
        </div>
      </div>

      {publishedId && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2a2a32] bg-[#16161b] px-4 py-3 text-xs">
          <span className="text-[#f5f2eb]">Track published to your catalog.</span>
          <div className="flex items-center gap-3">
            <Link href={`/watch/${publishedId}`} className="font-medium text-[#e8a838] hover:underline">
              Open in player →
            </Link>
            <button
              type="button"
              onClick={() => setPublishedId(null)}
              className="text-[#767470] hover:text-[#f5f2eb]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Stage + Timeline */}
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden rounded-xl border border-[#232329] bg-black">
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
                />
              ) : (
                <CinemaReelCanvas
                  theme={selectedMovie.reelTheme}
                  movieTitle={selectedMovie.title}
                  currentTimeMs={currentTimeMs}
                  isPlaying={isPlaying}
                />
              )}

              <BubbleOverlay
                bubbles={visibleBubbles}
                styleTheme={bubbleStyle}
                silhouetteMode={silhouetteMode}
                editable
                selectedEventId={selectedEventId}
                onSelectEvent={setSelectedEventId}
                onMoveFreeEvent={handleMoveFreeEvent}
                placementMode={placementMode}
                onCanvasPlaceClick={handleCanvasPlaceClick}
              />

              {isRecordingMic && (
                <div className="pointer-events-none absolute right-3 top-3 z-30 flex items-center gap-2 rounded-md bg-red-950/90 px-2.5 py-1 text-xs font-medium text-red-200">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                  REC {msToTimestamp(currentTimeMs)}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1e1e23] bg-[#111114] px-4 py-2.5">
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
                  onClick={() => seekTo(currentTimeMs - 3000)}
                  className="rounded-md border border-[#232329] px-2 py-1 font-mono text-xs text-[#c4c1ba] hover:text-[#f5f2eb]"
                >
                  -3s
                </button>
                <button
                  type="button"
                  onClick={() => seekTo(currentTimeMs + 3000)}
                  className="rounded-md border border-[#232329] px-2 py-1 font-mono text-xs text-[#c4c1ba] hover:text-[#f5f2eb]"
                >
                  +3s
                </button>
                <span className="ml-1 font-mono text-xs text-[#a6a39d]">
                  {msToTimestamp(currentTimeMs)} / {msToTimestamp(durationMs)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={toggleMicRecording}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium ${
                    isRecordingMic
                      ? 'border-red-500/60 bg-red-500/15 text-red-300'
                      : 'border-[#232329] text-[#c4c1ba] hover:text-[#f5f2eb]'
                  }`}
                >
                  <IconMic size={13} />
                  {isRecordingMic ? 'Stop mic' : 'Record mic'}
                </button>

                {isRecordingMic && (
                  <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#232329]">
                    <div className="h-full bg-[#e8a838]" style={{ width: `${micLevel}%` }} />
                  </div>
                )}

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#232329] px-2.5 py-1.5 text-[#a6a39d] hover:text-[#f5f2eb]">
                  <IconUpload />
                  Video
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
                      setLocalVideoUrl(URL.createObjectURL(file));
                      setCurrentTimeMs(0);
                    }}
                  />
                </label>

                <select
                  value={bubbleStyle}
                  onChange={(e) => setBubbleStyle(e.target.value as BubbleStyle)}
                  className="rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1 text-xs text-[#c4c1ba] outline-none"
                >
                  <option value="popup">Pop-Up</option>
                  <option value="glass">Glass</option>
                  <option value="minimal">Minimal</option>
                </select>
              </div>
            </div>

            {micError && (
              <div className="border-t border-[#1e1e23] bg-[#161412] px-4 py-2 text-xs text-[#e8a838]">
                {micError}
              </div>
            )}

            {recordedAudioUrl && (
              <div className="flex items-center justify-between border-t border-[#1e1e23] bg-[#0e0e11] px-4 py-2 text-xs text-[#a6a39d]">
                <span>Recorded audio</span>
                <audio ref={recordedAudioElRef} src={recordedAudioUrl} controls className="h-7" />
              </div>
            )}
          </div>

          {/* Visual Dual-Lane Timeline */}
          <div className="rounded-xl border border-[#232329] bg-[#131316] p-4">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[#8e8c87]">
                Timeline ({events.length})
              </span>
              <span className="text-[#6e6c67]">Click track to scrub · Click block to edit</span>
            </div>

            <div
              className="relative cursor-pointer rounded-lg border border-[#1f1f24] bg-[#0b0b0d] p-3"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('[data-timeline-block="true"]')) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekTo(ratio * durationMs);
              }}
            >
              <div
                className="pointer-events-none absolute inset-y-0 z-20 w-px bg-[#e8a838]"
                style={{ left: `${progressPct}%` }}
              />

              <div className="mb-2 flex justify-between font-mono text-[10px] text-[#5c5a55]">
                {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                  <span key={f}>{msToTimestamp(durationMs * f)}</span>
                ))}
              </div>

              {(['free', 'fixed'] as const).map((lane) => (
                <div key={lane} className={lane === 'free' ? 'mb-2' : ''}>
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-[#6e6c67]">
                    {lane === 'free' ? 'Pop-Up' : 'Fixed Bottom'}
                  </div>
                  <div className="relative h-7 rounded bg-[#141418]">
                    {events
                      .filter((e) => (lane === 'free' ? e.position_type === 'free' : e.position_type !== 'free'))
                      .map((ev) => {
                        const left = Math.min(96, (ev.timestamp_ms / durationMs) * 100);
                        const width = Math.max(3, (ev.duration_ms / durationMs) * 100);
                        const creator = creatorMap.get(ev.creator_id);
                        const isSel = selectedEventId === ev.id;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            data-timeline-block="true"
                            onClick={() => {
                              setSelectedEventId(ev.id);
                              seekTo(ev.timestamp_ms + 50);
                            }}
                            style={{
                              left: `${left}%`,
                              width: `${Math.min(100 - left, width)}%`,
                              backgroundColor: `${creator?.color || '#e8a838'}28`,
                              borderColor: creator?.color || '#e8a838',
                            }}
                            className={`absolute inset-y-0.5 truncate rounded border px-1.5 text-left text-[10px] text-[#f5f2eb] ${
                              isSel ? 'ring-1 ring-[#f5f2eb]' : ''
                            }`}
                          >
                            {ev.text}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>

            {selectedEvent && (
              <div className="mt-3 rounded-lg border border-[#2a2a32] bg-[#0e0e11] p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-mono text-[#e8a838]">
                    Cue @ {msToTimestamp(selectedEvent.timestamp_ms)}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteEvent(selectedEvent.id)}
                    className="text-red-400 hover:underline"
                  >
                    Delete
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      value={selectedEvent.text}
                      onChange={(e) => updateSelectedEvent({ text: e.target.value })}
                      className="w-full rounded-md border border-[#232329] bg-[#0b0b0d] px-2.5 py-1.5 text-xs text-[#f5f2eb] outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={durationMs / 1000}
                      value={(selectedEvent.timestamp_ms / 1000).toFixed(1)}
                      onChange={(e) =>
                        updateSelectedEvent({
                          timestamp_ms: Math.max(0, Math.round(Number(e.target.value) * 1000)),
                        })
                      }
                      className="w-full rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1.5 font-mono text-xs text-[#f5f2eb] outline-none"
                      title="Start time (seconds)"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step={0.5}
                      min={1.5}
                      max={15}
                      value={(selectedEvent.duration_ms / 1000).toFixed(1)}
                      onChange={(e) =>
                        updateSelectedEvent({
                          duration_ms: Math.max(1500, Math.round(Number(e.target.value) * 1000)),
                        })
                      }
                      className="w-full rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1.5 font-mono text-xs text-[#f5f2eb] outline-none"
                      title="Duration (seconds)"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <select
                      value={selectedEvent.position_type}
                      onChange={(e) => {
                        const val = e.target.value as 'fixed' | 'free';
                        updateSelectedEvent({
                          position_type: val,
                          x_percent: val === 'free' ? (selectedEvent.x_percent ?? 52) : null,
                          y_percent: val === 'free' ? (selectedEvent.y_percent ?? 20) : null,
                        });
                      }}
                      className="w-full rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1.5 text-xs text-[#f5f2eb] outline-none"
                    >
                      <option value="fixed">Fixed</option>
                      <option value="free">Pop-Up</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Setup + Composer Column */}
        <aside className="space-y-4 xl:col-span-4">
          {/* Composer first — primary action */}
          <div className="rounded-xl border border-[#2a2a32] bg-[#131316] p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[#e8a838]">
                Add cue
              </span>
              <span className="font-mono text-[#a6a39d]">{msToTimestamp(currentTimeMs)}</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                addBubble(thoughtText);
              }}
              className="mt-3 space-y-3"
            >
              <textarea
                rows={2}
                value={thoughtText}
                onChange={(e) => setThoughtText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    addBubble(thoughtText);
                  }
                }}
                placeholder="Type a thought and press Enter..."
                className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-xs text-[#f5f2eb] placeholder-[#5c5a55] outline-none focus:border-[#444450]"
              />

              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="inline-flex rounded-lg bg-[#0b0b0d] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPositionType('fixed');
                      setPlacementMode(false);
                    }}
                    className={`rounded-md px-2.5 py-1 ${
                      draftPositionType === 'fixed' ? 'bg-[#222228] text-[#f5f2eb]' : 'text-[#8e8c87]'
                    }`}
                  >
                    Fixed
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPositionType('free');
                      setPlacementMode(true);
                    }}
                    className={`rounded-md px-2.5 py-1 ${
                      draftPositionType === 'free' ? 'bg-[#222228] text-[#e8a838]' : 'text-[#8e8c87]'
                    }`}
                  >
                    Pop-Up
                  </button>
                </div>

                <select
                  value={draftDurationSec}
                  onChange={(e) => setDraftDurationSec(Number(e.target.value))}
                  className="rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1 font-mono text-xs text-[#c4c1ba]"
                >
                  {[3, 4, 5, 6, 8, 10].map((s) => (
                    <option key={s} value={s}>
                      {s}s
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-[#f5f2eb] py-2 text-xs font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
                >
                  Drop cue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftPositionType('free');
                    setPlacementMode((p) => !p);
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    placementMode
                      ? 'border-[#e8a838] text-[#e8a838]'
                      : 'border-[#232329] text-[#a6a39d] hover:text-[#f5f2eb]'
                  }`}
                >
                  Pin on frame
                </button>
              </div>
            </form>
          </div>

          {/* Speakers */}
          <div className="rounded-xl border border-[#232329] bg-[#131316] p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
              Speakers
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {creators.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCreatorId(c.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
                    c.id === activeCreatorId
                      ? 'border-[#f5f2eb] bg-[#1f1f26] text-[#f5f2eb]'
                      : 'border-[#232329] bg-[#0b0b0d] text-[#8e8c87]'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.speaker_label}
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={newSpeakerName}
                onChange={(e) => setNewSpeakerName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCoHost())}
                placeholder="Add speaker..."
                className="flex-1 rounded-lg border border-[#232329] bg-[#0b0b0d] px-2.5 py-1.5 text-xs text-[#f5f2eb] placeholder-[#5c5a55] outline-none"
              />
              <button
                type="button"
                onClick={addCoHost}
                className="rounded-lg border border-[#2a2a32] px-3 py-1.5 text-xs text-[#f5f2eb] hover:border-[#444450]"
              >
                Add
              </button>
            </div>
          </div>

          {/* Track Details */}
          <div className="rounded-xl border border-[#232329] bg-[#131316] p-4 space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
              Track details
            </h2>
            <select
              value={selectedMovie.tmdb_id}
              onChange={(e) => {
                const m = SHOWCASE_MOVIES.find((item) => item.tmdb_id === Number(e.target.value));
                if (m) setSelectedMovie(m);
              }}
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-xs text-[#f5f2eb] outline-none"
            >
              {SHOWCASE_MOVIES.map((m) => (
                <option key={m.id} value={m.tmdb_id}>
                  {m.title} ({m.year})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={trackTitle}
              onChange={(e) => setTrackTitle(e.target.value)}
              placeholder="Track title"
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-xs text-[#f5f2eb] outline-none"
            />
            <textarea
              rows={2}
              value={trackDesc}
              onChange={(e) => setTrackDesc(e.target.value)}
              placeholder="Optional description..."
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-xs text-[#f5f2eb] placeholder-[#5c5a55] outline-none"
            />
          </div>
        </aside>
      </div>

      {/* Transcript Import Modal */}
      {showAiDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[#2a2a32] bg-[#131316] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#f5f2eb]">Import transcript</h2>
              <button
                type="button"
                onClick={() => setShowAiDrawer(false)}
                className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]"
              >
                Close
              </button>
            </div>
            <p className="mt-1 text-xs text-[#8e8c87]">
              Paste timestamped or plain dialogue to convert into synced bubbles.
            </p>
            <textarea
              rows={7}
              value={transcriptInput}
              onChange={(e) => setTranscriptInput(e.target.value)}
              className="mt-3 w-full rounded-lg border border-[#232329] bg-[#0b0b0d] p-3 font-mono text-xs leading-relaxed text-[#f5f2eb] outline-none"
            />
            {aiStatus && <p className="mt-2 text-xs text-[#e8a838]">{aiStatus}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAiDrawer(false)}
                className="rounded-lg border border-[#232329] px-3.5 py-2 text-xs text-[#a6a39d]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleGenerateFromTranscript}
                className="rounded-lg bg-[#f5f2eb] px-4 py-2 text-xs font-medium text-[#0b0b0d] hover:bg-[#e8a838] disabled:opacity-60"
              >
                {aiLoading ? 'Generating...' : 'Generate cues'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
