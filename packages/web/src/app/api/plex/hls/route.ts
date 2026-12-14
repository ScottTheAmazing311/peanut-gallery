import { NextRequest, NextResponse } from 'next/server';
import { validatePlexUpstreamUrl } from '@/lib/plex-guard';

export const dynamic = 'force-dynamic';

function rewritePlaylist(text: string, baseUrl: URL, token: string): string {
  const lines = text.split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." attributes inside tags like #EXT-X-MAP or #EXT-X-MEDIA
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          const resolved = new URL(rawUri, baseUrl);
          if (!resolved.searchParams.has('X-Plex-Token')) {
            resolved.searchParams.set('X-Plex-Token', token);
          }
          const proxied = `/api/plex/hls?target=${encodeURIComponent(
            resolved.toString(),
          )}&token=${encodeURIComponent(token)}`;
          return `URI="${proxied}"`;
        });
      }

      // Rewrite playlist/segment URI lines
      const resolved = new URL(trimmed, baseUrl);
      if (!resolved.searchParams.has('X-Plex-Token')) {
        resolved.searchParams.set('X-Plex-Token', token);
      }
      return `/api/plex/hls?target=${encodeURIComponent(
        resolved.toString(),
      )}&token=${encodeURIComponent(token)}`;
    })
    .join('\n');
}

/**
 * Proxies Plex Universal HLS transcode playlists (.m3u8) and media segments (.ts / .m4s)
 * so iPhone Safari and desktop browsers can play MKV/HEVC/DTS Plex movies cleanly with
 * transparent Peanut Gallery overlays and zero CORS issues.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const token = (sp.get('token') || '').trim();
  const targetParam = sp.get('target');
  const serverUrl = (sp.get('serverUrl') || '').trim().replace(/\/+$/, '');
  const ratingKey = (sp.get('ratingKey') || '').trim();
  const session = (sp.get('session') || 'pg-hls-session').trim();

  if (!token) {
    return NextResponse.json({ error: 'Missing Plex token' }, { status: 400 });
  }

  let upstreamUrl: URL;
  try {
    if (targetParam) {
      const check = validatePlexUpstreamUrl(targetParam, request);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      upstreamUrl = check.url;
      if (!upstreamUrl.searchParams.has('X-Plex-Token')) {
        upstreamUrl.searchParams.set('X-Plex-Token', token);
      }
    } else if (serverUrl && ratingKey) {
      const check = validatePlexUpstreamUrl(serverUrl, request);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      const base = check.url;
      upstreamUrl = new URL('/video/:/transcode/universal/start.m3u8', base.origin);
      upstreamUrl.searchParams.set('path', `/library/metadata/${ratingKey}`);
      upstreamUrl.searchParams.set('mediaIndex', '0');
      upstreamUrl.searchParams.set('partIndex', '0');
      upstreamUrl.searchParams.set('protocol', 'hls');
      upstreamUrl.searchParams.set('fastSeek', '1');
      upstreamUrl.searchParams.set('directPlay', '0');
      upstreamUrl.searchParams.set('directStream', '1');
      upstreamUrl.searchParams.set('subtitleSize', '100');
      upstreamUrl.searchParams.set('audioBoost', '100');
      upstreamUrl.searchParams.set('videoQuality', '80');
      upstreamUrl.searchParams.set('maxVideoBitrate', '4000');
      upstreamUrl.searchParams.set('session', session);
      upstreamUrl.searchParams.set('X-Plex-Product', 'Peanut Gallery');
      upstreamUrl.searchParams.set('X-Plex-Platform', 'Safari');
      upstreamUrl.searchParams.set('X-Plex-Client-Identifier', `pg-web-${session}`);
      upstreamUrl.searchParams.set('X-Plex-Token', token);
    } else {
      return NextResponse.json(
        { error: 'Provide either target or serverUrl + ratingKey' },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json({ error: 'Invalid Plex stream URL' }, { status: 400 });
  }

  const forwardHeaders: Record<string, string> = {
    'X-Plex-Token': token,
  };
  const range = request.headers.get('range');
  if (range) forwardHeaders.Range = range;

  try {
    const res = await fetch(upstreamUrl.toString(), {
      headers: forwardHeaders,
      cache: 'no-store',
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Plex HLS returned HTTP ${res.status}` },
        { status: res.status },
      );
    }

    const contentType = res.headers.get('content-type') || '';
    const isPlaylist =
      contentType.includes('mpegurl') ||
      contentType.includes('m3u8') ||
      upstreamUrl.pathname.endsWith('.m3u8');

    if (isPlaylist) {
      const text = await res.text();
      const rewritten = rewritePlaylist(text, upstreamUrl, token);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    // Stream binary .ts / .m4s media segments cleanly
    const outHeaders = new Headers();
    outHeaders.set('Content-Type', contentType || 'video/mp2t');
    outHeaders.set('Access-Control-Allow-Origin', '*');
    const contentLength = res.headers.get('content-length');
    if (contentLength) outHeaders.set('Content-Length', contentLength);
    const contentRange = res.headers.get('content-range');
    if (contentRange) outHeaders.set('Content-Range', contentRange);
    const acceptRanges = res.headers.get('accept-ranges');
    if (acceptRanges) outHeaders.set('Accept-Ranges', acceptRanges);

    return new NextResponse(res.body, {
      status: res.status,
      headers: outHeaders,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Plex HLS proxy error' },
      { status: 502 },
    );
  }
}
