import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface CachedPaths {
  posterPath: string | null;
  backdropPath: string | null;
  fetchedAtMs: number;
}

const globalForPosterCache = globalThis as unknown as {
  __pgTmdbPosterCache?: Map<string, CachedPaths>;
};

function getCache(): Map<string, CachedPaths> {
  if (!globalForPosterCache.__pgTmdbPosterCache) {
    globalForPosterCache.__pgTmdbPosterCache = new Map();
  }
  return globalForPosterCache.__pgTmdbPosterCache;
}

const ALLOWED_SIZES = new Set(['w185', 'w342', 'w500', 'w780', 'w1280', 'original']);

/**
 * Resolves and caches official TMDB movie posters & backdrops by tmdb_id,
 * redirecting cleanly to https://image.tmdb.org/t/p/<size><path>.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ tmdb_id: string }> },
) {
  const { tmdb_id } = await context.params;
  const numericId = Number(tmdb_id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return new NextResponse('Invalid TMDB id', { status: 400 });
  }

  const sp = request.nextUrl.searchParams;
  const kind = sp.get('kind') === 'backdrop' ? 'backdrop' : 'poster';
  const requestedSize = sp.get('size') || (kind === 'backdrop' ? 'w1280' : 'w500');
  const size = ALLOWED_SIZES.has(requestedSize) ? requestedSize : 'w500';

  const token = process.env.TMDB_API_TOKEN?.trim();
  if (!token) {
    return new NextResponse('TMDB token not configured', { status: 404 });
  }

  const cache = getCache();
  const cacheKey = String(numericId);
  let entry = cache.get(cacheKey);

  // Refresh cache after 24h
  if (!entry || Date.now() - entry.fetchedAtMs > 86_400_000) {
    try {
      const isBearer = token.length > 40 || token.startsWith('eyJ');
      const url = isBearer
        ? `https://api.themoviedb.org/3/movie/${numericId}?language=en-US`
        : `https://api.themoviedb.org/3/movie/${numericId}?language=en-US&api_key=${encodeURIComponent(token)}`;

      const res = await fetch(url, {
        headers: isBearer
          ? { Authorization: `Bearer ${token}`, accept: 'application/json' }
          : { accept: 'application/json' },
        cache: 'no-store',
      });

      if (!res.ok) {
        return new NextResponse('Poster unavailable', { status: 404 });
      }

      const data = (await res.json()) as {
        poster_path?: string | null;
        backdrop_path?: string | null;
      };

      entry = {
        posterPath: data.poster_path || null,
        backdropPath: data.backdrop_path || null,
        fetchedAtMs: Date.now(),
      };
      cache.set(cacheKey, entry);
    } catch {
      return new NextResponse('TMDB lookup failed', { status: 502 });
    }
  }

  const path = kind === 'backdrop' ? entry.backdropPath : entry.posterPath;
  if (!path) {
    return new NextResponse('No artwork available', { status: 404 });
  }

  const imageUrl = `https://image.tmdb.org/t/p/${size}${path}`;
  return NextResponse.redirect(imageUrl, {
    status: 302,
    headers: {
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
    },
  });
}
