'use client';

import { useEffect, useState } from 'react';
import { msToTimestamp, SPEAKER_PALETTE } from '@peanut-gallery/shared';
import type { DetectedStreamTab } from '@/lib/extension-bridge';
import { IconExternal, IconPip } from './Icons';

interface PartyJoinGuideProps {
  roomCode: string;
  movieTitle: string;
  hostName: string;
  serviceHint?: string | null;
  streamingUrl?: string | null;
  roomTimeMs: number;
  roomIsPlaying: boolean;
  participantCount: number;
  initialName: string;
  initialColor: string;
  detectedTabs: DetectedStreamTab[];
  extensionInstalled: boolean;
  onJoinRoom: (opts: {
    name: string;
    color: string;
    viewingMode: 'movie_on_top' | 'second_screen' | 'pip' | 'extension_tab';
    attachTabId?: number;
  }) => void;
}

export function PartyJoinGuide({
  roomCode,
  movieTitle,
  hostName,
  serviceHint,
  streamingUrl,
  roomTimeMs,
  roomIsPlaying,
  participantCount,
  initialName,
  initialColor,
  detectedTabs,
  extensionInstalled,
  onJoinRoom,
}: PartyJoinGuideProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  const [isMobile, setIsMobile] = useState(false);
  const [selectedMode, setSelectedMode] = useState<
    'movie_on_top' | 'second_screen' | 'pip' | 'extension_tab'
  >('second_screen');
  const [selectedTabId, setSelectedTabId] = useState<number | undefined>(undefined);

  useEffect(() => {
    const mobileUa = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const narrow = window.innerWidth < 768;
    const mobile = mobileUa || narrow;
    setIsMobile(mobile);
    if (mobile) {
      setSelectedMode((cur) => (cur === 'second_screen' ? 'movie_on_top' : cur));
    }
  }, []);

  useEffect(() => {
    if (detectedTabs.length > 0 && selectedTabId === undefined) {
      setSelectedTabId(detectedTabs[0].tabId);
      setSelectedMode('extension_tab');
    }
  }, [detectedTabs, selectedTabId]);

  const targetTimeLabel = msToTimestamp(Math.round(roomTimeMs));
  const cleanMovie = movieTitle && !movieTitle.startsWith('Watch Party ') ? movieTitle : 'your movie';

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onJoinRoom({
      name: name.trim() || 'Guest',
      color,
      viewingMode: selectedMode,
      attachTabId: selectedMode === 'extension_tab' ? selectedTabId : undefined,
    });
  }

  return (
    <main className="mx-auto max-w-lg px-4 pb-24 pt-8 sm:pt-12">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#232329] bg-[#131316] p-5 sm:p-7"
      >
        {/* Room Summary */}
        <div className="flex items-center justify-between text-xs text-[#8e8c87]">
          <span className="font-mono font-semibold text-[#e8a838]">ROOM {roomCode}</span>
          <span>
            {participantCount} {participantCount === 1 ? 'person' : 'people'} in room
          </span>
        </div>

        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[#f5f2eb]">
          Join {cleanMovie}
        </h1>
        <p className="mt-1 text-xs text-[#8e8c87]">
          Hosted by <span className="text-[#f5f2eb]">{hostName}</span>
          {serviceHint ? ` on ${serviceHint}` : ''} ·{' '}
          {roomIsPlaying
            ? `Currently playing at ${targetTimeLabel}`
            : `Queued at ${targetTimeLabel}`}
        </p>

        {/* Step 1: Identity */}
        <div className="mt-6 border-t border-[#1f1f24] pt-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
            1. Your name
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name"
            required
            className="mt-2 w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3.5 py-2.5 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            {SPEAKER_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full transition-transform ${
                  color === c
                    ? 'scale-110 ring-2 ring-[#f5f2eb] ring-offset-2 ring-offset-[#131316]'
                    : ''
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
        </div>

        {/* Step 2: Device-Specific Queue Instructions */}
        <div className="mt-6 border-t border-[#1f1f24] pt-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
            2. Queue up your movie
          </div>

          {detectedTabs.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              <p className="text-xs leading-relaxed text-[#a6a39d]">
                We found an open movie tab in Chrome — pick it below to auto-sync playback and
                overlay bubbles directly on it:
              </p>
              {detectedTabs.map((tab) => {
                const active = selectedMode === 'extension_tab' && selectedTabId === tab.tabId;
                return (
                  <button
                    key={tab.tabId}
                    type="button"
                    onClick={() => {
                      setSelectedMode('extension_tab');
                      setSelectedTabId(tab.tabId);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-xs transition-colors ${
                      active
                        ? 'border-[#e8a838] bg-[#1a1813]'
                        : 'border-[#232329] bg-[#0b0b0d] hover:border-[#383842]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#f5f2eb] truncate">{tab.title}</div>
                      <div className="mt-0.5 text-[11px] text-[#8e8c87]">
                        {tab.service} · {msToTimestamp(tab.currentTimeMs)}
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 text-[11px] font-medium text-[#e8a838]">
                      {active ? 'Selected' : 'Select'}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-3 space-y-3 rounded-xl border border-[#232329] bg-[#0b0b0d] p-4 text-xs leading-relaxed text-[#c4c1ba]">
              <ol className="space-y-2">
                <li className="flex gap-2.5">
                  <span className="font-mono font-semibold text-[#e8a838]">A.</span>
                  <span>
                    Open <strong className="text-[#f5f2eb]">{cleanMovie}</strong> on{' '}
                    {serviceHint ? `${serviceHint} or ` : ''}your streaming app / TV.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-mono font-semibold text-[#e8a838]">B.</span>
                  <span>
                    Scrub to{' '}
                    <strong className="font-mono text-[#e8a838]">{targetTimeLabel}</strong> and
                    leave it paused so you&apos;re ready for the{' '}
                    <strong className="text-[#f5f2eb]">3-2-1 Sync Start</strong>.
                  </span>
                </li>
                {!isMobile && !extensionInstalled && (
                  <li className="flex gap-2.5">
                    <span className="font-mono font-semibold text-[#e8a838]">C.</span>
                    <span className="text-[#8e8c87]">
                      On desktop Chrome,{' '}
                      <a
                        href="/install"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#e8a838] underline hover:text-[#f7f3ea]"
                      >
                        installing the Peanut Gallery extension
                      </a>{' '}
                      auto-syncs play, pause, and seek directly on Plex/Netflix.
                    </span>
                  </li>
                )}
              </ol>

              {streamingUrl && (
                <a
                  href={streamingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2a32] bg-[#16161b] px-3 py-2 text-xs font-medium text-[#f5f2eb] hover:border-[#444450]"
                >
                  Open movie stream <IconExternal />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Step 3: How to view bubbles on this device */}
        {selectedMode !== 'extension_tab' && (
          <div className="mt-6 border-t border-[#1f1f24] pt-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
              3. How you&apos;ll watch
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setSelectedMode('movie_on_top')}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  selectedMode === 'movie_on_top'
                    ? 'border-[#e8a838] bg-[#1a1813]'
                    : 'border-[#232329] bg-[#0b0b0d]'
                }`}
              >
                <div className="text-xs font-semibold text-[#f5f2eb]">Movie on top</div>
                <div className="mt-1 text-[11px] leading-snug text-[#8e8c87]">
                  Float Plex/Netflix PiP at top; read &amp; reply below.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('pip')}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  selectedMode === 'pip'
                    ? 'border-[#e8a838] bg-[#1a1813]'
                    : 'border-[#232329] bg-[#0b0b0d]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f5f2eb]">
                  <IconPip size={13} /> Float bubbles
                </div>
                <div className="mt-1 text-[11px] leading-snug text-[#8e8c87]">
                  Slim PiP strip hovering over your movie app.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedMode('second_screen')}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  selectedMode === 'second_screen'
                    ? 'border-[#e8a838] bg-[#1a1813]'
                    : 'border-[#232329] bg-[#0b0b0d]'
                }`}
              >
                <div className="text-xs font-semibold text-[#f5f2eb]">Second screen</div>
                <div className="mt-1 text-[11px] leading-snug text-[#8e8c87]">
                  Watch on TV or another screen; chat here.
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Join CTA */}
        <button
          type="submit"
          className="mt-6 w-full rounded-xl bg-[#f5f2eb] py-3 text-sm font-semibold text-[#0b0b0d] transition-colors hover:bg-[#e8a838]"
        >
          {selectedMode === 'extension_tab'
            ? 'Connect movie tab & enter room'
            : "I'm queued up — enter room"}
        </button>
      </form>
    </main>
  );
}
