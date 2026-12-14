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
  const [selectedTrackId, setSelectedTrackId] = useState<string>(SHOWCASE_TRACKS[0].id);
  const [streamingUrl, setStreamingUrl] = useState('');
  const [hostName, setHostName] = useState('Scott');
  const [hostColor, setHostColor] = useState<string>(SPEAKER_PALETTE[0]);
  const [controlMode, setControlMode] = useState<PartyControlMode>('everyone');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('Mike');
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
      setSelectedTrackId(trackParam);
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
      const track = tracks.find((t) => t.id === selectedTrackId);
      const hostId = safeRandomId('pg', 8);

      try {
        window.sessionStorage.setItem(
          'pg_party_identity',
          JSON.stringify({ id: hostId, name: hostName.trim() || 'Host', color: hostColor }),
        );
      } catch {}
      if (!getLocalProfile()) {
        saveLocalProfile({
          id: hostId,
          display_name: hostName.trim() || 'Host',
          email: 'host@peanutgallery.local',
          accent_color: hostColor,
        });
      }

      const res = await fetch('/api/party', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movieTitle: track?.movie.title || 'Custom Stream',
          movieTmdbId: track?.movie.tmdb_id ?? null,
          trackId: track?.id ?? null,
          streamingUrl: streamingUrl.trim() || null,
          hostId,
          hostName: hostName.trim() || 'Host',
          hostColor,
          controlMode,
          service: 'Screening Room',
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
        <h1 className="text-2xl font-semibold tracking-tight text-[#f5f2eb] sm:text-3xl">
          Watch Party
        </h1>
        <p className="mt-1.5 text-sm text-[#8e8c87]">
          Keep play, pause, and seek synced across devices — with commentary and live chat overlaid
          directly on the film.
        </p>
      </div>

      <section className="mt-6">
        <ConnectedStreamsBar />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Host a Room */}
        <form
          onSubmit={handleCreateParty}
          className="rounded-xl border border-[#232329] bg-[#131316] p-6 lg:col-span-7"
        >
          <h2 className="text-base font-semibold text-[#f5f2eb]">Host a room</h2>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-[#a6a39d]">Your name</label>
              <input
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                required
                className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#a6a39d]">Playback control</label>
              <select
                value={controlMode}
                onChange={(e) => setControlMode(e.target.value as PartyControlMode)}
                className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
              >
                <option value="everyone">Shared controls</option>
                <option value="host_only">Host only</option>
              </select>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs text-[#a6a39d]">Commentary track</label>
            <select
              value={selectedTrackId}
              onChange={(e) => setSelectedTrackId(e.target.value)}
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.movie.title} ({t.movie.year}) — {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs text-[#a6a39d]">
              Streaming link <span className="text-[#6e6c67]">(optional)</span>
            </label>
            <input
              type="url"
              value={streamingUrl}
              onChange={(e) => setStreamingUrl(e.target.value)}
              placeholder="https://www.netflix.com/watch/..."
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] placeholder-[#5c5a55] outline-none focus:border-[#444450]"
            />
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs text-[#a6a39d]">Speaker color</label>
            <div className="flex flex-wrap gap-2">
              {SPEAKER_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHostColor(c)}
                  className={`h-6 w-6 rounded-full transition-transform ${
                    hostColor === c
                      ? 'scale-110 ring-2 ring-[#f5f2eb] ring-offset-2 ring-offset-[#131316]'
                      : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {error && <p className="mt-4 text-xs text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={creating}
            className="mt-6 w-full rounded-lg bg-[#f5f2eb] py-2.5 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838] disabled:opacity-60"
          >
            {creating ? 'Creating room...' : 'Create room'}
          </button>
        </form>

        {/* Join + Extension Note */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <form
            onSubmit={handleJoinParty}
            className="rounded-xl border border-[#232329] bg-[#131316] p-6"
          >
            <h2 className="text-base font-semibold text-[#f5f2eb]">Join with code</h2>

            <div className="mt-4 space-y-3">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="REEL-4821"
                required
                className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3.5 py-2.5 font-mono text-sm font-semibold uppercase tracking-widest text-[#e8a838] placeholder-[#5c5a55] outline-none focus:border-[#444450]"
              />
              <input
                type="text"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
              />
              <button
                type="submit"
                className="w-full rounded-lg border border-[#34343e] bg-[#1a1a1f] py-2.5 text-sm font-medium text-[#f5f2eb] transition-colors hover:border-[#4a4a56]"
              >
                Join room
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-[#1f1f24] bg-[#101013] p-5 text-xs leading-relaxed text-[#8e8c87]">
            <div className="font-medium text-[#d6d3cb]">Watching on Netflix, YouTube, or Plex?</div>
            <p className="mt-1.5">
              Open the same title in Chrome, click the Peanut Gallery extension, switch to{' '}
              <span className="text-[#f5f2eb]">Watch Party</span>, and share the room code. Play,
              pause, seek, and live bubbles stay synced across devices.
            </p>
          </div>
        </div>
      </section>

      {activeRooms.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#f5f2eb]">
              Open rooms ({activeRooms.length})
            </h2>
            {activeRooms.length > 1 && (
              <button
                type="button"
                onClick={handleCloseAllRooms}
                className="rounded-md border border-[#2a2a32] px-3 py-1 text-xs text-[#a6a39d] transition-colors hover:border-red-500/40 hover:text-red-400"
              >
                Close all
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeRooms.map((room) => (
              <div
                key={room.code}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#232329] bg-[#131316] p-4 transition-colors hover:border-[#3a3a44]"
              >
                <Link href={`/party/${room.code}`} className="min-w-0 flex-1">
                  <div className="font-mono text-xs font-semibold text-[#e8a838]">{room.code}</div>
                  <div className="mt-1 truncate text-sm font-medium text-[#f5f2eb]">
                    {room.movieTitle}
                  </div>
                  <div className="text-xs text-[#767470]">
                    {room.hostName} · {room.participants.length} watching
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/party/${room.code}`}
                    className="rounded-md bg-[#1e1e24] px-2.5 py-1 text-xs font-medium text-[#f5f2eb] hover:bg-[#e8a838] hover:text-[#0b0b0d]"
                  >
                    Join
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleCloseRoom(room.code)}
                    className="rounded-md border border-[#2a2a32] px-2.5 py-1 text-xs text-[#8e8c87] transition-colors hover:border-red-500/40 hover:text-red-400"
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
