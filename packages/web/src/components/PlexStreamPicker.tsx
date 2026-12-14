'use client';

import { useCallback, useEffect, useState } from 'react';
import { msToTimestamp } from '@peanut-gallery/shared';
import type { PlexMediaItem } from '@/app/api/plex/browse/route';
import { safeRandomId } from '@/lib/id';

interface PlexStreamPickerProps {
  onSelectStream: (stream: {
    url: string;
    title: string;
    durationMs: number;
    viewOffsetMs: number;
    mode: 'hls' | 'direct';
  }) => void;
  onClose: () => void;
}

const PLEX_PREFS_KEY = 'pg_plex_sync_prefs_v1';

export function PlexStreamPicker({ onSelectStream, onClose }: PlexStreamPickerProps) {
  const [serverUrl, setServerUrl] = useState('http://127.0.0.1:32400');
  const [token, setToken] = useState('');
  const [query, setQuery] = useState('');
  const [playMode, setPlayMode] = useState<'auto' | 'hls' | 'direct'>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSessions, setActiveSessions] = useState<PlexMediaItem[]>([]);
  const [libraryItems, setLibraryItems] = useState<PlexMediaItem[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);

  const loadPlex = useCallback(
    async (urlVal: string, tokenVal: string, qVal: string) => {
      if (!urlVal.trim() || !tokenVal.trim()) {
        setError('Enter your Plex server URL and X-Plex-Token.');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        try {
          window.localStorage.setItem(
            PLEX_PREFS_KEY,
            JSON.stringify({ serverUrl: urlVal.trim(), token: tokenVal.trim() }),
          );
        } catch {}

        const res = await fetch('/api/plex/browse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serverUrl: urlVal.trim(),
            token: tokenVal.trim(),
            query: qVal.trim(),
          }),
        });
        const data = (await res.json()) as {
          activeSessions?: PlexMediaItem[];
          libraryItems?: PlexMediaItem[];
          error?: string;
        };
        if (!res.ok) {
          setError(data.error || 'Could not reach Plex Media Server.');
          return;
        }
        setActiveSessions(data.activeSessions || []);
        setLibraryItems(data.libraryItems || []);
        setHasLoaded(true);
      } catch {
        setError('Could not connect to the local Plex proxy.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PLEX_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { serverUrl?: string; token?: string };
        const sUrl = parsed.serverUrl || 'http://127.0.0.1:32400';
        const tok = parsed.token || '';
        setServerUrl(sUrl);
        setToken(tok);
        if (tok) {
          loadPlex(sUrl, tok, '');
        }
      }
    } catch {}
  }, [loadPlex]);

  function pickItem(item: PlexMediaItem) {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    const cleanToken = token.trim();
    const canNativeHls =
      typeof document !== 'undefined' &&
      Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'));
    const isMp4 = item.container?.toLowerCase() === 'mp4';

    let chosenMode: 'hls' | 'direct';
    if (playMode === 'hls') chosenMode = 'hls';
    else if (playMode === 'direct') chosenMode = 'direct';
    else if (canNativeHls) chosenMode = 'hls';
    else if (isMp4 && item.partKey) chosenMode = 'direct';
    else chosenMode = 'hls';

    if (chosenMode === 'direct' && item.partKey) {
      const url = `/api/plex/direct?serverUrl=${encodeURIComponent(
        cleanUrl,
      )}&token=${encodeURIComponent(cleanToken)}&partKey=${encodeURIComponent(item.partKey)}`;
      onSelectStream({
        url,
        title: item.title,
        durationMs: item.durationMs,
        viewOffsetMs: item.viewOffsetMs,
        mode: 'direct',
      });
      return;
    }

    const sessionId = safeRandomId('pg', 10);
    const url = `/api/plex/hls?serverUrl=${encodeURIComponent(
      cleanUrl,
    )}&token=${encodeURIComponent(cleanToken)}&ratingKey=${encodeURIComponent(
      item.ratingKey,
    )}&session=${encodeURIComponent(sessionId)}`;
    onSelectStream({
      url,
      title: item.title,
      durationMs: item.durationMs,
      viewOffsetMs: item.viewOffsetMs,
      mode: 'hls',
    });
  }

  return (
    <div className="mb-4 rounded-xl border border-[#2a2a32] bg-[#131316] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#f5f2eb]">Play directly from Plex</h2>
          <p className="mt-0.5 text-xs text-[#8e8c87]">
            Stream your movie inside Peanut Gallery with transparent overlays + live chat below.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-[#2a2a32] px-2.5 py-1 text-xs text-[#a6a39d] hover:text-[#f5f2eb]"
        >
          Close
        </button>
      </div>

      {/* Credentials & Search */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadPlex(serverUrl, token, query);
        }}
        className="mt-3 grid gap-2 sm:grid-cols-12"
      >
        <input
          type="text"
          value={serverUrl}
          onChange={(e) => setServerUrl(e.target.value)}
          placeholder="http://127.0.0.1:32400"
          className="rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 font-mono text-xs text-[#f5f2eb] outline-none focus:border-[#444450] sm:col-span-4"
        />
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="X-Plex-Token (Plex → ··· → Get Info → View XML)"
          className="rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 font-mono text-xs text-[#f5f2eb] outline-none focus:border-[#444450] sm:col-span-4"
        />
        <div className="flex gap-2 sm:col-span-4">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movie..."
            className="min-w-0 flex-1 rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-xs text-[#f5f2eb] outline-none focus:border-[#444450]"
          />
          <button
            type="submit"
            disabled={loading}
            className="shrink-0 rounded-lg bg-[#f5f2eb] px-3 py-2 text-xs font-semibold text-[#0b0b0d] hover:bg-[#e8a838] disabled:opacity-50"
          >
            {loading ? '...' : hasLoaded ? 'Search' : 'Connect'}
          </button>
        </div>
      </form>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8e8c87]">
        <span>iPhone &amp; Mac Safari play MKV/4K via HLS automatically.</span>
        <div className="flex items-center gap-1.5">
          <span>Stream mode:</span>
          <select
            value={playMode}
            onChange={(e) => setPlayMode(e.target.value as 'auto' | 'hls' | 'direct')}
            className="rounded border border-[#232329] bg-[#0b0b0d] px-2 py-0.5 text-[11px] text-[#f5f2eb]"
          >
            <option value="auto">Auto</option>
            <option value="hls">HLS Transcode (iPhone / MKV)</option>
            <option value="direct">Direct Play (MP4)</option>
          </select>
        </div>
      </div>

      {error && <p className="mt-2.5 text-xs text-[#e8a838]">{error}</p>}

      {activeSessions.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Currently playing on Plex
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {activeSessions.map((item) => (
              <button
                key={`sess-${item.ratingKey}`}
                type="button"
                onClick={() => pickItem(item)}
                className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-[#0f1412] px-3 py-2.5 text-left transition-colors hover:border-emerald-400"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[#f5f2eb]">{item.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#8e8c87]">
                    {item.playerTitle ? `${item.playerTitle} · ` : ''}
                    {msToTimestamp(item.viewOffsetMs)}
                    {item.durationMs > 0 ? ` / ${msToTimestamp(item.durationMs)}` : ''}
                  </div>
                </div>
                <span className="shrink-0 rounded bg-emerald-400 px-2 py-1 text-[11px] font-semibold text-[#0b0b0d]">
                  Play here
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {libraryItems.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8e8c87]">
            {query.trim() ? 'Search results' : 'Recently added on Plex'}
          </div>
          <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {libraryItems.map((item) => (
              <button
                key={item.ratingKey}
                type="button"
                onClick={() => pickItem(item)}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-left transition-colors hover:border-[#e8a838]"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-[#f5f2eb]">{item.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#6e6c67]">
                    {[item.subtitle, item.container?.toUpperCase(), item.durationMs > 0 ? msToTimestamp(item.durationMs) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-[#e8a838]">Load</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
