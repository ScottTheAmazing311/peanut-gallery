'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { msToTimestamp } from '@peanut-gallery/shared';
import type { PlexActiveSession } from '@/app/api/plex/sessions/route';

interface PlexAutoSyncCardProps {
  onPlexStateChange: (state: {
    isPlaying: boolean;
    timeMs: number;
    kind: 'play' | 'pause' | 'seek';
    title: string;
  }) => void;
}

const PLEX_PREFS_KEY = 'pg_plex_sync_prefs_v1';

export function PlexAutoSyncCard({ onPlexStateChange }: PlexAutoSyncCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [serverUrl, setServerUrl] = useState('http://127.0.0.1:32400');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<PlexActiveSession[]>([]);
  const [followedKey, setFollowedKey] = useState<string | null>(null);
  const [lastSyncedLabel, setLastSyncedLabel] = useState<string | null>(null);

  const lastSnapshotRef = useRef<{
    state: string;
    offsetMs: number;
    fetchedAtMs: number;
  } | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PLEX_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { serverUrl?: string; token?: string };
        if (parsed.serverUrl) setServerUrl(parsed.serverUrl);
        if (parsed.token) setToken(parsed.token);
      }
    } catch {}
  }, []);

  const fetchSessions = useCallback(
    async (silent = false): Promise<PlexActiveSession[]> => {
      if (!serverUrl.trim() || !token.trim()) {
        if (!silent) setError('Enter your Plex URL and X-Plex-Token first.');
        return [];
      }
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        try {
          window.localStorage.setItem(
            PLEX_PREFS_KEY,
            JSON.stringify({ serverUrl: serverUrl.trim(), token: token.trim() }),
          );
        } catch {}

        const res = await fetch('/api/plex/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ serverUrl: serverUrl.trim(), token: token.trim() }),
        });
        const data = (await res.json()) as {
          sessions?: PlexActiveSession[];
          error?: string;
        };
        if (!res.ok) {
          if (!silent) setError(data.error || 'Could not reach Plex');
          return [];
        }
        const list = data.sessions || [];
        setSessions(list);
        if (!silent && list.length === 0) {
          setError('Connected to Plex, but no active streams found. Hit play on your phone/TV first.');
        }
        return list;
      } catch {
        if (!silent) setError('Network error talking to local Plex proxy.');
        return [];
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [serverUrl, token],
  );

  // Poll the followed native Plex player (iPhone app, Apple TV, etc.) every 1.8s
  useEffect(() => {
    if (!followedKey) {
      lastSnapshotRef.current = null;
      return;
    }

    let cancelled = false;

    const tick = async () => {
      const list = await fetchSessions(true);
      if (cancelled) return;
      const match = list.find((s) => s.sessionKey === followedKey);
      if (!match) {
        setLastSyncedLabel('Waiting for Plex stream...');
        return;
      }

      const now = Date.now();
      const isPlaying = match.state === 'playing';
      const prev = lastSnapshotRef.current;

      setLastSyncedLabel(
        `${match.playerTitle} · ${isPlaying ? 'Playing' : 'Paused'} · ${msToTimestamp(match.viewOffsetMs)}`,
      );

      if (!prev) {
        // Initial lock-on: sync the room immediately to the Plex player
        lastSnapshotRef.current = {
          state: match.state,
          offsetMs: match.viewOffsetMs,
          fetchedAtMs: now,
        };
        onPlexStateChange({
          isPlaying,
          timeMs: match.viewOffsetMs,
          kind: isPlaying ? 'play' : 'pause',
          title: match.title,
        });
        return;
      }

      const elapsedMs = now - prev.fetchedAtMs;
      const expectedOffsetMs =
        prev.state === 'playing' ? prev.offsetMs + elapsedMs : prev.offsetMs;
      const jumpMs = Math.abs(match.viewOffsetMs - expectedOffsetMs);

      if (match.state !== prev.state && match.state !== 'buffering') {
        onPlexStateChange({
          isPlaying,
          timeMs: match.viewOffsetMs,
          kind: isPlaying ? 'play' : 'pause',
          title: match.title,
        });
      } else if (jumpMs > 3500) {
        onPlexStateChange({
          isPlaying,
          timeMs: match.viewOffsetMs,
          kind: 'seek',
          title: match.title,
        });
      }

      lastSnapshotRef.current = {
        state: match.state,
        offsetMs: match.viewOffsetMs,
        fetchedAtMs: now,
      };
    };

    tick();
    const id = window.setInterval(tick, 1800);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [followedKey, fetchSessions, onPlexStateChange]);

  return (
    <div className="rounded-xl border border-[#232329] bg-[#131316] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
            Plex App Auto-Sync
          </h2>
          {followedKey && lastSyncedLabel && (
            <p className="mt-0.5 text-[11px] text-emerald-400">{lastSyncedLabel}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-xs text-[#e8a838] hover:underline"
        >
          {expanded ? 'Hide' : followedKey ? 'Following' : 'Connect'}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-[#1e1e23] pt-3 text-xs">
          <p className="leading-relaxed text-[#8e8c87]">
            Automatically detects play, pause, and seek from your native <strong className="text-[#f5f2eb]">iPhone Plex app</strong> or <strong className="text-[#f5f2eb]">Apple TV</strong> via your Plex Media Server.
          </p>

          <div className="space-y-2">
            <input
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://127.0.0.1:32400"
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 font-mono text-xs text-[#f5f2eb] outline-none focus:border-[#444450]"
            />
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="X-Plex-Token (Plex → ··· → Get Info → View XML)"
              className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 font-mono text-xs text-[#f5f2eb] outline-none focus:border-[#444450]"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => fetchSessions(false)}
              className="rounded-lg bg-[#f5f2eb] px-3 py-1.5 font-medium text-[#0b0b0d] hover:bg-[#e8a838] disabled:opacity-50"
            >
              {loading ? 'Checking...' : 'Find active streams'}
            </button>
            {followedKey && (
              <button
                type="button"
                onClick={() => {
                  setFollowedKey(null);
                  setLastSyncedLabel(null);
                }}
                className="rounded-lg border border-[#2a2a32] px-3 py-1.5 text-[#a6a39d] hover:text-[#f5f2eb]"
              >
                Stop following
              </button>
            )}
          </div>

          {error && <p className="text-[11px] text-[#e8a838]">{error}</p>}

          {sessions.length > 0 && (
            <div className="space-y-1.5">
              {sessions.map((s) => {
                const active = followedKey === s.sessionKey;
                return (
                  <button
                    key={s.sessionKey}
                    type="button"
                    onClick={() => setFollowedKey(active ? null : s.sessionKey)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-[#232329] bg-[#0b0b0d] hover:border-[#383842]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[#f5f2eb]">{s.title}</div>
                      <div className="mt-0.5 text-[11px] text-[#8e8c87]">
                        {s.playerTitle} ({s.platform || s.product}) · {s.state} ·{' '}
                        {msToTimestamp(s.viewOffsetMs)}
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 font-medium text-[#e8a838]">
                      {active ? 'Following' : 'Follow'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
