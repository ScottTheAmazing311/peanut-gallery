'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  SPEAKER_PALETTE,
  normalizePartyCode,
  type PartyControlMode,
  type WatchPartyRoom,
} from '@peanut-gallery/shared';
import { SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks, getLocalProfile, saveLocalProfile } from '@/lib/store';
import { safeRandomId } from '@/lib/id';
import { ConnectedStreamsBar } from '@/components/ConnectedStreamsBar';

export default function WatchPartyLobbyPage() {
  const router = useRouter();
  const [tracks, setTracks] = useState<RichTrack[]>(SHOWCASE_TRACKS);
  const [movieTitle, setMovieTitle] = useState('');
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');
  const [streamingUrl, setStreamingUrl] = useState('');
  const [hostName, setHostName] = useState('Scott');
  const [hostColor, setHostColor] = useState<string>(SPEAKER_PALETTE[0]);
  const [controlMode, setControlMode] = useState<PartyControlMode>('everyone');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [activeRooms, setActiveRooms] = useState<WatchPartyRoom[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const all = getAllTracks();
    setTracks(all);
    const profile = getLocalProfile();
    if (profile) {
      setHostName(profile.display_name);
      setHostColor(profile.accent_color);
      setJoinName(profile.display_name);
    }

    const params = new URLSearchParams(window.location.search);
    const trackParam = params.get('track');
    if (trackParam && all.some((t) => t.id === trackParam)) {
      const matched = all.find((t) => t.id === trackParam);
      setSelectedTrackId(trackParam);
      if (matched) setMovieTitle(matched.movie.title);
      setShowAdvanced(true);
    }

    fetchActiveRooms();
    const id = window.setInterval(fetchActiveRooms, 5000);
    return () => clearInterval(id);
  }, []);

  async function fetchActiveRooms() {
    try {
      const res = await fetch('/api/party');
      if (res.ok) {
        const data = await res.json();
        setActiveRooms(data.rooms || []);
      }
    } catch {}
  }

  async function handleCreateParty(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const track = selectedTrackId ? tracks.find((t) => t.id === selectedTrackId) : undefined;
      const hostId = safeRandomId('pg', 8);
      const cleanName = hostName.trim() || 'Host';

      try {
        window.sessionStorage.setItem(
          'pg_party_identity',
          JSON.stringify({ id: hostId, name: cleanName, color: hostColor }),
        );
      } catch {}
      if (!getLocalProfile()) {
        saveLocalProfile({
          id: hostId,
          display_name: cleanName,
          email: 'host@peanutgallery.local',
          accent_color: hostColor,
        });
      }

      const res = await fetch('/api/party', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movieTitle: movieTitle.trim() || track?.movie.title || 'Movie Night',
          movieTmdbId: track?.movie.tmdb_id ?? null,
          trackId: track?.id ?? null,
          streamingUrl: streamingUrl.trim() || null,
          hostId,
          hostName: cleanName,
          hostColor,
          controlMode,
          service: 'Watch Party',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.room?.code) {
        throw new Error(data.error || 'Failed to create room');
      }
      router.push(`/party/${data.room.code}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create watch party');
      setCreating(false);
    }
  }

  function handleJoinParty(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizePartyCode(joinCode);
    if (!clean) return;
    const guestId = safeRandomId('pg', 8);
    try {
      window.sessionStorage.setItem(
        'pg_party_identity',
        JSON.stringify({
          id: guestId,
          name: joinName.trim() || 'Guest',
          color: SPEAKER_PALETTE[1],
        }),
      );
    } catch {}
    router.push(`/party/${clean}`);
  }

  async function handleCloseRoom(code: string) {
    try {
      await fetch(`/api/party/${encodeURIComponent(code)}`, { method: 'DELETE' });
      setActiveRooms((prev) => prev.filter((r) => r.code !== code));
    } catch {}
  }

  async function handleCloseAllRooms() {
    try {
      await fetch('/api/party', { method: 'DELETE' });
      setActiveRooms([]);
    } catch {}
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6">
      <div className="max-w-xl">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#f7f3ea] sm:text-4xl">
          Watch Party
        </h1>
        <p className="mt-1.5 text-sm text-[#a8a399]">
          Spin up a room, share the link, and pop live riffs over everyone&apos;s screen.
        </p>
      </div>

      <section className="mt-6">
        <ConnectedStreamsBar />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Streamlined Host Card */}
        <form
          onSubmit={handleCreateParty}
          className="rounded-2xl border border-[#272532] bg-[#16151c] p-6 lg:col-span-7"
        >
          <h2 className="font-display text-lg font-bold text-[#f7f3ea]">Start a room</h2>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b5b0a6]">Your name</label>
              <input
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                required
                className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3.5 py-2.5 text-sm text-[#f7f3ea] outline-none focus:border-[#e8a838]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b5b0a6]">
                Movie <span className="text-[#726e67]">(optional)</span>
              </label>
              <input
                type="text"
                value={movieTitle}
                onChange={(e) => setMovieTitle(e.target.value)}
                placeholder="e.g. Jurassic Park"
                className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3.5 py-2.5 text-sm text-[#f7f3ea] placeholder-[#635f59] outline-none focus:border-[#e8a838]"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-2 block text-xs font-medium text-[#b5b0a6]">Bubble color</label>
            <div className="flex flex-wrap gap-2.5">
              {SPEAKER_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHostColor(c)}
                  aria-label={`Select color ${c}`}
                  className={`h-7 w-7 rounded-full transition-transform ${
                    hostColor === c
                      ? 'scale-110 ring-2 ring-[#f7f3ea] ring-offset-2 ring-offset-[#16151c]'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {/* Collapsible Advanced Options */}
          <div className="mt-5 border-t border-[#23212d] pt-3.5">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-medium text-[#9e9a92] transition-colors hover:text-[#f7f3ea]"
            >
              {showAdvanced ? 'Hide extra options ▴' : 'More options (track, host lock, link) ▾'}
            </button>

            {showAdvanced && (
              <div className="mt-4 space-y-3.5">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-[#9e9a92]">Playback control</label>
                    <select
                      value={controlMode}
                      onChange={(e) => setControlMode(e.target.value as PartyControlMode)}
                      className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3 py-2 text-xs text-[#f7f3ea] outline-none focus:border-[#e8a838]"
                    >
                      <option value="everyone">Everyone can play / pause</option>
                      <option value="host_only">Host only</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs text-[#9e9a92]">
                      Pre-recorded track
                    </label>
                    <select
                      value={selectedTrackId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedTrackId(id);
                        const found = tracks.find((t) => t.id === id);
                        if (found && !movieTitle.trim()) setMovieTitle(found.movie.title);
                      }}
                      className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3 py-2 text-xs text-[#f7f3ea] outline-none focus:border-[#e8a838]"
                    >
                      <option value="">None (live chat only)</option>
                      {tracks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.movie.title} — {t.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-[#9e9a92]">Streaming link</label>
                  <input
                    type="url"
                    value={streamingUrl}
                    onChange={(e) => setStreamingUrl(e.target.value)}
                    placeholder="https://www.netflix.com/watch/..."
                    className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3 py-2 text-xs text-[#f7f3ea] placeholder-[#635f59] outline-none focus:border-[#e8a838]"
                  />
                </div>
              </div>
            )}
          </div>

          {error && <p className="mt-4 text-xs text-[#e0463a]">{error}</p>}

          <button
            type="submit"
            disabled={creating}
            className="mt-6 w-full rounded-xl bg-[#e8a838] py-3 text-sm font-bold text-[#0d0c11] transition-colors hover:bg-[#f0b952] disabled:opacity-60"
          >
            {creating ? 'Opening room...' : 'Start Watch Party'}
          </button>
        </form>

        {/* Ticket-Stub Join Card */}
        <form
          onSubmit={handleJoinParty}
          className="flex flex-col justify-between rounded-2xl border border-[#272532] bg-[#16151c] p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#f7f3ea]">Join with a code</h2>
              <span className="rounded-full bg-[#2ec4b6]/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#2ec4b6]">
                Admit One
              </span>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b5b0a6]">Room code</label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="REEL-4821"
                  required
                  className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3.5 py-3 font-mono text-base font-bold uppercase tracking-widest text-[#e8a838] placeholder-[#5c5852] outline-none focus:border-[#2ec4b6]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#b5b0a6]">
                  Your name <span className="text-[#726e67]">(optional)</span>
                </label>
                <input
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="e.g. Mike"
                  className="w-full rounded-xl border border-[#292734] bg-[#0d0c11] px-3.5 py-2.5 text-sm text-[#f7f3ea] placeholder-[#635f59] outline-none focus:border-[#2ec4b6]"
                />
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-dashed border-[#2c2a38] pt-5">
            <button
              type="submit"
              className="w-full rounded-xl bg-[#2ec4b6] py-3 text-sm font-bold text-[#0d0c11] transition-colors hover:bg-[#3fd4c6]"
            >
              Take your seat
            </button>
          </div>
        </form>
      </section>

      {activeRooms.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#f7f3ea]">
              Open rooms ({activeRooms.length})
            </h2>
            {activeRooms.length > 1 && (
              <button
                type="button"
                onClick={handleCloseAllRooms}
                className="rounded-lg border border-[#2c2a38] px-3 py-1.5 text-xs text-[#a8a399] transition-colors hover:border-[#e0463a]/50 hover:text-[#e0463a]"
              >
                Close all
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeRooms.map((room) => (
              <div
                key={room.code}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#272532] bg-[#16151c] p-4 transition-colors hover:border-[#3e3b4f]"
              >
                <Link href={`/party/${room.code}`} className="min-w-0 flex-1">
                  <div className="font-mono text-xs font-bold text-[#e8a838]">{room.code}</div>
                  <div className="mt-1 truncate text-sm font-semibold text-[#f7f3ea]">
                    {room.movieTitle}
                  </div>
                  <div className="text-xs text-[#8c877f]">
                    {room.hostName} · {room.participants.length} watching
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/party/${room.code}`}
                    className="rounded-lg bg-[#242230] px-3 py-1.5 text-xs font-semibold text-[#f7f3ea] transition-colors hover:bg-[#e8a838] hover:text-[#0d0c11]"
                  >
                    Join
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleCloseRoom(room.code)}
                    className="rounded-lg border border-[#2c2a38] px-2.5 py-1.5 text-xs text-[#9e9a92] transition-colors hover:border-[#e0463a]/50 hover:text-[#e0463a]"
                    title={`Close ${room.code}`}
                  >
                    Close
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
