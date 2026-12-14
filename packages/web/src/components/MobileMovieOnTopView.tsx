'use client';

import { useEffect, useRef, useState } from 'react';
import { msToTimestamp, type WatchPartyRoom } from '@peanut-gallery/shared';
import type { ActiveOverlayBubble } from './BubbleOverlay';
import { IconPause, IconPlay } from './Icons';

interface MobileMovieOnTopViewProps {
  room: WatchPartyRoom;
  movieTitle: string;
  currentTimeMs: number;
  isPlaying: boolean;
  countdownSec: number | null;
  visibleBubbles: ActiveOverlayBubble[];
  identityName: string;
  liveInput: string;
  liveMode: 'fixed' | 'free';
  onChangeInput: (val: string) => void;
  onChangeMode: (mode: 'fixed' | 'free') => void;
  onSendLiveBubble: (e: React.FormEvent) => void;
  onPlayPause: () => void;
  onSeekBy: (deltaMs: number) => void;
  onCountdownStart: () => void;
  onExit: () => void;
}

/**
 * Keyboard-aware full-viewport mobile theater layout for the "Flipped PiP" setup:
 * - Tracks window.visualViewport live so when the iPhone keyboard opens, the entire layout
 *   locks cleanly between the top edge and the top of the keyboard (zero page scroll!).
 * - Automatically compacts the top PiP dock & control strip when the keyboard is open so
 *   live chat messages fit cleanly in the exact window between your PiP movie and the keys.
 * - Keeps the keyboard open when tapping Send so you can fire off riffs without re-tapping.
 */
export function MobileMovieOnTopView({
  room,
  movieTitle,
  currentTimeMs,
  isPlaying,
  countdownSec,
  visibleBubbles,
  identityName,
  liveInput,
  liveMode,
  onChangeInput,
  onChangeMode,
  onSendLiveBubble,
  onPlayPause,
  onSeekBy,
  onCountdownStart,
  onExit,
}: MobileMovieOnTopViewProps) {
  const [dockSize, setDockSize] = useState<'compact' | 'standard' | 'tall'>('standard');
  const [hideDockHint, setHideDockHint] = useState(false);
  const [viewport, setViewport] = useState<{
    height: number;
    offsetTop: number;
    keyboardOpen: boolean;
  }>(() => ({
    height: typeof window !== 'undefined' ? window.innerHeight : 700,
    offsetTop: 0,
    keyboardOpen: false,
  }));

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Lock background page scroll and track iOS Safari's visualViewport (exact keyboard bounds)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    const updateViewport = () => {
      const vv = window.visualViewport;
      if (vv) {
        const kbOpen = vv.height < window.innerHeight - 120;
        setViewport({
          height: Math.round(vv.height),
          offsetTop: Math.round(vv.offsetTop),
          keyboardOpen: kbOpen,
        });
      } else {
        setViewport({
          height: window.innerHeight,
          offsetTop: 0,
          keyboardOpen: false,
        });
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  // Auto-scroll chat to bottom when new messages arrive OR when keyboard opens/resizes
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [room.liveBubbles.length, viewport.height]);

  // Compute exact top PiP dock height so chat fits comfortably between the PiP movie and the keyboard
  const dockHeightPx = viewport.keyboardOpen
    ? dockSize === 'compact'
      ? Math.min(110, Math.round(viewport.height * 0.25))
      : dockSize === 'tall'
        ? Math.min(180, Math.round(viewport.height * 0.4))
        : Math.min(148, Math.round(viewport.height * 0.33))
    : dockSize === 'compact'
      ? Math.round(viewport.height * 0.24)
      : dockSize === 'tall'
        ? Math.round(viewport.height * 0.42)
        : Math.round(viewport.height * 0.33);

  const latestBubble = visibleBubbles[visibleBubbles.length - 1] || null;

  function handleFormSubmit(e: React.FormEvent) {
    onSendLiveBubble(e);
    // Keep the mobile keyboard open after sending so user can keep chatting seamlessly
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  return (
    <div
      className="fixed left-0 right-0 z-50 flex flex-col overflow-hidden bg-black text-[#f5f2eb]"
      style={{
        top: `${viewport.offsetTop}px`,
        height: `${viewport.height}px`,
      }}
    >
      {/* Top pure-black Movie PiP Dock */}
      <div
        className="relative flex shrink-0 flex-col items-center justify-center border-b border-[#1c1c22] bg-black px-4 transition-[height] duration-150"
        style={{ height: `${dockHeightPx}px` }}
      >
        {countdownSec !== null && countdownSec > 0 ? (
          <div className="flex flex-col items-center">
            <span className="font-mono text-5xl font-bold text-[#e8a838]">{countdownSec}</span>
            <span className="mt-1 text-[10px] uppercase tracking-[0.2em] text-[#8e8c87]">
              Hit play on your movie
            </span>
          </div>
        ) : !hideDockHint && !isPlaying && currentTimeMs < 2000 && !viewport.keyboardOpen ? (
          <button
            type="button"
            onClick={() => setHideDockHint(true)}
            className="max-w-xs text-center text-xs leading-relaxed text-[#6e6c67]"
          >
            <div className="font-medium text-[#a6a39d]">Park your movie PiP here</div>
            <div className="mt-1">
              Float {movieTitle} in iOS PiP at the top, then read &amp; reply below.
            </div>
            <div className="mt-1 text-[10px] text-[#52504c]">Tap to hide</div>
          </button>
        ) : null}
      </div>

      {/* Single Ultra-Compact Bar: Controls + Participant Color Dots + Dock Size + Exit */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[#1f1f24] bg-[#0e0e11] px-2.5 py-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onPlayPause}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#f5f2eb] text-[#0b0b0d]"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <IconPause size={11} /> : <IconPlay size={11} />}
          </button>
          {!viewport.keyboardOpen && (
            <>
              <button
                type="button"
                onClick={() => onSeekBy(-5000)}
                className="rounded border border-[#232329] px-1.5 py-0.5 font-mono text-[10.5px] text-[#c4c1ba]"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={() => onSeekBy(5000)}
                className="rounded border border-[#232329] px-1.5 py-0.5 font-mono text-[10.5px] text-[#c4c1ba]"
              >
                +5s
              </button>
            </>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onCountdownStart}
            className="rounded bg-[#e8a838] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#0b0b0d]"
          >
            3-2-1
          </button>
          <span className="font-mono text-[11px] text-[#e8a838]">
            {msToTimestamp(currentTimeMs)}
          </span>

          {/* Inline participant color dots + names */}
          <div className="ml-1 flex min-w-0 items-center gap-1.5 overflow-x-auto">
            {room.participants.map((p) => (
              <span
                key={p.id}
                className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium"
                style={{ color: p.color }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: p.color }} />
                {p.name}
              </span>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              setDockSize((cur) =>
                cur === 'standard' ? 'compact' : cur === 'compact' ? 'tall' : 'standard',
              )
            }
            className="rounded border border-[#232329] px-1.5 py-0.5 text-[10.5px] text-[#a6a39d]"
            title="Resize top PiP movie dock"
          >
            {dockSize === 'compact' ? 'S' : dockSize === 'tall' ? 'L' : 'M'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="rounded border border-[#2a2a32] px-1.5 py-0.5 text-[10.5px] text-[#f5f2eb]"
          >
            Exit
          </button>
        </div>
      </div>

      {/* Spotlight Bubble (shown only when keyboard is closed so keyboard mode gives maximum chat space) */}
      {!viewport.keyboardOpen && latestBubble && (
        <div
          className="shrink-0 border-b border-[#1f1f24] bg-[#131317] px-3 py-1.5"
          style={{ borderLeft: `3px solid ${latestBubble.speakerColor}` }}
        >
          <div
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: latestBubble.speakerColor }}
          >
            {latestBubble.speakerLabel}
          </div>
          <div className="mt-0.5 text-xs leading-snug text-[#f5f2eb]">
            {latestBubble.event.text}
          </div>
        </div>
      )}

      {/* Live Scrolling Chat Feed — fits snugly between PiP movie and keyboard */}
      <div
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain bg-[#0b0b0d] px-2.5 py-2"
        onClick={() => {
          // Tapping the chat feed dismisses the keyboard if the user wants full height
          if (document.activeElement === inputRef.current) {
            inputRef.current?.blur();
          }
        }}
      >
        {room.liveBubbles.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#5c5a55]">
            Chat here — messages pop onto everyone&apos;s movie.
          </p>
        ) : (
          room.liveBubbles.map((b) => (
            <div
              key={b.id}
              className={`rounded-lg bg-[#131316] px-2.5 ${
                viewport.keyboardOpen ? 'py-1.5' : 'py-2'
              }`}
            >
              <div className="flex items-baseline gap-2">
                <span
                  className="shrink-0 text-[11px] font-semibold"
                  style={{ color: b.senderColor }}
                >
                  {b.senderName}
                </span>
                <span className="min-w-0 flex-1 text-[13px] leading-snug text-[#f0ede6]">
                  {b.text}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[#5c5a55]">
                  {msToTimestamp(b.videoTimeMs)}
                </span>
              </div>
            </div>
          ))
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Pinned Reply Composer — stays directly above the iPhone keyboard and keeps it open on Send */}
      <form
        onSubmit={handleFormSubmit}
        className="flex shrink-0 items-center gap-1.5 border-t border-[#1f1f24] bg-[#111114] px-2.5 py-2"
        style={{
          paddingBottom: viewport.keyboardOpen
            ? '8px'
            : 'max(0.55rem, env(safe-area-inset-bottom))',
        }}
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChangeMode(liveMode === 'fixed' ? 'free' : 'fixed')}
          className="shrink-0 rounded-lg border border-[#232329] bg-[#0b0b0d] px-2 py-2 text-[11px] text-[#c4c1ba]"
          title="Toggle Bottom vs Pop-Up placement"
        >
          {liveMode === 'fixed' ? 'Bot' : 'Pop'}
        </button>
        <input
          ref={inputRef}
          type="text"
          enterKeyHint="send"
          value={liveInput}
          onChange={(e) => onChangeInput(e.target.value)}
          placeholder={`Reply as ${identityName}...`}
          className="min-w-0 flex-1 rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-[16px] leading-tight text-[#f5f2eb] placeholder-[#5c5a55] outline-none focus:border-[#444450]"
        />
        <button
          type="submit"
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          className="shrink-0 rounded-lg bg-[#f5f2eb] px-3.5 py-2 text-xs font-semibold text-[#0b0b0d] active:bg-[#e8a838]"
        >
          Send
        </button>
      </form>
    </div>
  );
}
