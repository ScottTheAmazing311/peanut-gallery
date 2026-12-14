import { NextRequest, NextResponse } from 'next/server';
import { validatePlexUpstreamUrl } from '@/lib/plex-guard';

export interface PlexActiveSession {
  sessionKey: string;
  title: string;
  subtitle: string | null;
  viewOffsetMs: number;
  durationMs: number;
  state: 'playing' | 'paused' | 'buffering';
  playerTitle: string;
  product: string;
  platform: string;
  userName: string;
}

interface RawPlexMetadata {
  sessionKey?: string;
  ratingKey?: string;
  title?: string;
  grandparentTitle?: string;
  viewOffset?: number;
  duration?: number;
  Player?: {
    state?: string;
    title?: string;
    device?: string;
    product?: string;
    platform?: string;
  };
  User?: {
    title?: string;
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { serverUrl?: string; token?: string };
    const rawUrl = (body.serverUrl || '').trim().replace(/\/+$/, '');
    const token = (body.token || '').trim();

    if (!rawUrl || !token) {
      return NextResponse.json(
        { error: 'Enter your Plex server URL and X-Plex-Token.' },
        { status: 400 },
      );
    }

    const check = validatePlexUpstreamUrl(rawUrl, request);
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }
    const parsedUrl = check.url;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);

    try {
      const res = await fetch(`${parsedUrl.origin}/status/sessions`, {
        headers: {
          Accept: 'application/json',
          'X-Plex-Token': token,
        },
        signal: controller.signal,
        cache: 'no-store',
      });

      if (res.status === 401) {
        return NextResponse.json(
          { error: 'Plex rejected that X-Plex-Token (401 Unauthorized).' },
          { status: 401 },
        );
      }

      if (!res.ok) {
        return NextResponse.json(
          { error: `Plex returned HTTP ${res.status}.` },
          { status: 502 },
        );
      }

      const data = (await res.json()) as {
        MediaContainer?: { Metadata?: RawPlexMetadata[] };
      };
      const items = data.MediaContainer?.Metadata || [];

      const sessions: PlexActiveSession[] = items.map((m, idx) => {
        const rawState = (m.Player?.state || 'paused').toLowerCase();
        const state: PlexActiveSession['state'] =
          rawState === 'playing' ? 'playing' : rawState === 'buffering' ? 'buffering' : 'paused';

        return {
          sessionKey: String(m.sessionKey || m.ratingKey || idx),
          title: m.grandparentTitle ? `${m.grandparentTitle} — ${m.title || 'Episode'}` : m.title || 'Plex Stream',
          subtitle: m.grandparentTitle ? m.title || null : null,
          viewOffsetMs: typeof m.viewOffset === 'number' ? m.viewOffset : 0,
          durationMs: typeof m.duration === 'number' ? m.duration : 0,
          state,
          playerTitle: m.Player?.title || m.Player?.device || 'Plex Player',
          product: m.Player?.product || 'Plex',
          platform: m.Player?.platform || '',
          userName: m.User?.title || 'Plex User',
        };
      });

      return NextResponse.json({ sessions, serverNowMs: Date.now() });
    } finally {
      clearTimeout(timer);
    }
  } catch (err: unknown) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out reaching Plex server. Check the URL and make sure Plex Media Server is running.'
        : err instanceof Error
          ? err.message
          : 'Could not reach Plex server';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
