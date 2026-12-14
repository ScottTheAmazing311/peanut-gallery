import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const { events } = await request.json();
  if (!Array.isArray(events)) {
    return NextResponse.json({ error: 'Expected events array' }, { status: 400 });
  }

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ ok: true, track_id: id, count: events.length, mode: 'local' });
  }

  const rows = events.map((ev) => ({ ...ev, track_id: id }));
  const { data, error } = await supabase.from('text_events').upsert(rows).select();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, events: data });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const { eventIds } = await request.json();
  const supabase = await createClient();

  if (!supabase) {
    return NextResponse.json({ ok: true, track_id: id, mode: 'local' });
  }

  let query = supabase.from('text_events').delete().eq('track_id', id);
  if (Array.isArray(eventIds) && eventIds.length > 0) {
    query = query.in('id', eventIds);
  }
  const { error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
