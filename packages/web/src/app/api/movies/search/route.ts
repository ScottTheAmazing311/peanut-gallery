import { NextRequest, NextResponse } from 'next/server';
import { SHOWCASE_MOVIES } from '@/lib/catalog';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('query')?.trim() || '';
  if (!query) {
    return NextResponse.json({ error: 'Missing query parameter' }, { status: 400 });
  }

  const token = process.env.TMDB_API_TOKEN;
  if (token) {
    try {
      const res = await fetch(
        `https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=1`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            accept: 'application/json',
          },
        },
      );
      if (res.ok) {
        const data = await res.json();
        return NextResponse.json(data);
      }
    } catch {
      // Fall back to curated catalog below
    }
  }

  const q = query.toLowerCase();
  const localMatches = SHOWCASE_MOVIES.filter(
    (m) =>
      m.title.toLowerCase().includes(q) ||
      m.director.toLowerCase().includes(q) ||
      m.genres.some((g) => g.toLowerCase().includes(q)),
  ).map((m) => ({
    id: m.tmdb_id,
    title: m.title,
    release_date: `${m.year}-01-01`,
    poster_path: null,
    backdrop_path: null,
    overview: m.synopsis,
    runtime: m.runtime_minutes,
  }));

  return NextResponse.json({ results: localMatches, source: 'catalog' });
}
