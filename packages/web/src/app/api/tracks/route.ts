import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { SHOWCASE_TRACKS } from '@/lib/catalog';

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const movieId = request.nextUrl.searchParams.get('movie_id');
  const status = request.nextUrl.searchParams.get('status') || 'published';

  if (!supabase) {
    const filtered = SHOWCASE_TRACKS.filter((t) => {
      if (status && t.status !== status) return false;
      if (movieId && t.movie_id !== movieId && String(t.movie.tmdb_id) !== movieId) return false;
      return true;
    });
    return NextResponse.json(filtered);
  }

  let query = supabase
    .from('commentary_tracks')
    .select('*, movies(id, tmdb_id, title, year, poster_url), track_creators(id, user_id, speaker_label, color)')
    .eq('status', status)
    .order('created_at', { ascending: false });

  if (movieId) {
    query = query.eq('movie_id', movieId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const body = await request.json();

  if (!supabase) {
    return NextResponse.json(
      { id: crypto.randomUUID(), ...body, created_at: new Date().toISOString(), mode: 'local' },
      { status: 201 },
    );
  }

  const { data, error } = await supabase
    .from('commentary_tracks')
    .insert(body)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json(data, { status: 201 });
}
