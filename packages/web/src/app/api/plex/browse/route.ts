import { NextRequest, NextResponse } from 'next/server';
import { validatePlexUpstreamUrl } from '@/lib/plex-guard';

export interface PlexMediaItem {
  ratingKey: string;
  title: string;
  subtitle: string | null;
  year: number | null;
  durationMs: number;
  viewOffsetMs: number;
  partKey: string | null;
  container: string | null;
  videoCodec: string | null;
  playerTitle?: string;
}

interface RawMedia {
  container?: string;
  videoCodec?: string;
  Part?: Array<{ key?: string }>;
}

interface RawItem {
  ratingKey?: string;
  type?: string;
  title?: string;
  grandparentTitle?: string;
  parentIndex?: number;
  index?: number;
  year?: number;
  duration?: number;
  viewOffset?: number;
  Media?: RawMedia[];
  Player?: { title?: string; device?: string };
}

function mapRawItem(m: RawItem): PlexMediaItem | null {
  if (!m.ratingKey) return null;
  const media = m.Media?.[0];
  const partKey = media?.Part?.[0]?.key || null;
  const isEpisode = m.type === 'episode' && Boolean(m.grandparentTitle);
  const title = isEpisode
    ? `${m.grandparentTitle} — ${m.title || 'Episode'}`
    : m.title || 'Untitled';
  const subtitle = isEpisode
    ? `S${m.parentIndex ?? '?'}E${m.index ?? '?'}`
    : m.year
      ? String(m.year)
      : null;

  return {
    ratingKey: String(m.ratingKey),
    title,
    subtitle,
    year: m.year ?? null,
    durationMs: typeof m.duration === 'number' ? m.duration : 0,
    viewOffsetMs: typeof m.viewOffset === 'number' ? m.viewOffset : 0,
    partKey,
    container: media?.container || null,
    videoCodec: media?.videoCodec || null,
    playerTitle: m.Player?.title || m.Player?.device,
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      serverUrl?: string;
      token?: string;
      query?: string;
    };
    const rawUrl = (body.serverUrl || '').trim().replace(/\/+$/, '');
    const token = (body.token || '').trim();
    const query = (body.query || '').trim();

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

    const headers = {
      Accept: 'application/json',
      'X-Plex-Token': token,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);

    try {
      const libraryUrl = query
        ? `${parsedUrl.origin}/hubs/search?query=${encodeURIComponent(query)}&limit=12`
        : `${parsedUrl.origin}/library/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=18`;

      const [sessionsRes, libRes] = await Promise.all([
        fetch(`${parsedUrl.origin}/status/sessions`, {
          headers,
          signal: controller.signal,
          cache: 'no-store',
        }),
        fetch(libraryUrl, {
          headers,
          signal: controller.signal,
          cache: 'no-store',
        }),
      ]);

      if (sessionsRes.status === 401 || libRes.status === 401) {
        return NextResponse.json(
          { error: 'Plex rejected that X-Plex-Token (401 Unauthorized).' },
          { status: 401 },
        );
      }

      const activeSessions: PlexMediaItem[] = [];
      if (sessionsRes.ok) {
        const sData = (await sessionsRes.json()) as {
          MediaContainer?: { Metadata?: RawItem[] };
        };
        for (const item of sData.MediaContainer?.Metadata || []) {
          const mapped = mapRawItem(item);
          if (mapped) activeSessions.push(mapped);
        }
      }

      const libraryItems: PlexMediaItem[] = [];
      const seenKeys = new Set<string>();
      if (libRes.ok) {
        const lData = (await libRes.json()) as {
          MediaContainer?: {
            Metadata?: RawItem[];
            Hub?: Array<{ type?: string; Metadata?: RawItem[] }>;
          };
        };

        const rawList: RawItem[] = [];
        if (lData.MediaContainer?.Hub) {
          for (const hub of lData.MediaContainer.Hub) {
            if (hub.type === 'movie' || hub.type === 'episode') {
              rawList.push(...(hub.Metadata || []));
            }
          }
        } else if (lData.MediaContainer?.Metadata) {
          rawList.push(
            ...lData.MediaContainer.Metadata.filter(
              (m) => m.type === 'movie' || m.type === 'episode',
            ),
          );
        }

        for (const item of rawList) {
          const mapped = mapRawItem(item);
          if (mapped && !seenKeys.has(mapped.ratingKey)) {
            seenKeys.add(mapped.ratingKey);
            libraryItems.push(mapped);
          }
        }
      }

      return NextResponse.json({ activeSessions, libraryItems });
    } finally {
      clearTimeout(timer);
    }
  } catch (err: unknown) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out connecting to Plex Media Server.'
        : err instanceof Error
          ? err.message
          : 'Could not browse Plex library';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
