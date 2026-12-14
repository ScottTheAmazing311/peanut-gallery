import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { SHOWCASE_TRACKS } from '@/lib/catalog';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const supabase = await createClient();

  if (!supabase) {
    const track = SHOWCASE_TRACKS.find((t) => t.id === id);
    if (!track) return NextResponse.json({ error: 'Track not found' }, { status: 404 });
    return NextResponse.json(track);
  }

  const { data, error } = await supabase
    .from('commentary_tracks')
    .select('*, movies(*), track_creators(*), text_events(*), audio_tracks(*)')
    .eq('id', id)
    .single();

  if (error || !data) {
    const fallback = SHOWCASE_TRACKS.find((t) => t.id === id);
    if (fallback) return NextResponse.json(fallback);
    return NextResponse.json({ error: error?.message || 'Track not found' }, { status: 404 });
  }
  return NextResponse.json(data);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = await request.json();
  const supabase = await createClient();

  if (!supabase) {
    return NextResponse.json({ id, ...body, mode: 'local' });
  }

  const { data, error } = await supabase
    .from('commentary_tracks')
    .update(body)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json(data);
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const supabase = await createClient();

  if (!supabase) {
    return NextResponse.json({ ok: true, id, mode: 'local' });
  }

  const { error } = await supabase.from('commentary_tracks').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, id });
}
