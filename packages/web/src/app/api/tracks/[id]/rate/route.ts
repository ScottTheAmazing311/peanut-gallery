import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { MAX_RATING, MIN_RATING } from '@peanut-gallery/shared';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const { score } = await request.json();

  const numericScore = Number(score);
  if (
    !Number.isFinite(numericScore) ||
    numericScore < MIN_RATING ||
    numericScore > MAX_RATING ||
    Math.round(numericScore * 2) !== numericScore * 2
  ) {
    return NextResponse.json(
      { error: 'Score must be between 0.5 and 5.0 in 0.5 increments' },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ ok: true, track_id: id, score: numericScore, mode: 'local' });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('ratings')
    .upsert(
      { track_id: id, user_id: user.id, score: numericScore },
      { onConflict: 'track_id,user_id' },
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json(data);
}
