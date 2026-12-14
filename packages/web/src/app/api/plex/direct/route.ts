import { NextRequest, NextResponse } from 'next/server';
import { validatePlexUpstreamUrl } from '@/lib/plex-guard';

export const dynamic = 'force-dynamic';

/**
 * Range-aware direct-play proxy for MP4/H.264 Plex files.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const serverUrl = (sp.get('serverUrl') || '').trim().replace(/\/+$/, '');
  const token = (sp.get('token') || '').trim();
  const partKey = (sp.get('partKey') || '').trim();

  if (!serverUrl || !token || !partKey) {
    return NextResponse.json(
      { error: 'Missing serverUrl, token, or partKey' },
      { status: 400 },
    );
  }

  const check = validatePlexUpstreamUrl(serverUrl, request);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  let upstreamUrl: URL;
  try {
    const base = check.url;
    upstreamUrl = new URL(partKey, base.origin);
    upstreamUrl.searchParams.set('X-Plex-Token', token);
  } catch {
    return NextResponse.json({ error: 'Invalid Plex direct URL' }, { status: 400 });
  }

  const headers: Record<string, string> = { 'X-Plex-Token': token };
  const range = request.headers.get('range');
  if (range) headers.Range = range;

  try {
    const res = await fetch(upstreamUrl.toString(), {
      headers,
      cache: 'no-store',
    });

    const outHeaders = new Headers();
    outHeaders.set('Content-Type', res.headers.get('content-type') || 'video/mp4');
    outHeaders.set('Accept-Ranges', res.headers.get('accept-ranges') || 'bytes');
    outHeaders.set('Access-Control-Allow-Origin', '*');
    const contentLength = res.headers.get('content-length');
    if (contentLength) outHeaders.set('Content-Length', contentLength);
    const contentRange = res.headers.get('content-range');
    if (contentRange) outHeaders.set('Content-Range', contentRange);

    return new NextResponse(res.body, {
      status: res.status,
      headers: outHeaders,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Plex direct stream failed' },
      { status: 502 },
    );
  }
}
