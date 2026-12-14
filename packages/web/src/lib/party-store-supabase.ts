import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  PartyControlMode,
  PartyLiveBubble,
  PartyParticipant,
  PartyPlaybackState,
  WatchPartyRoom,
} from '@peanut-gallery/shared';

let cachedServerClient: SupabaseClient | null | undefined;
let tableUnavailable = false;

function getSupabaseServer(): SupabaseClient | null {
  if (tableUnavailable) return null;
  if (cachedServerClient !== undefined) return cachedServerClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) {
    cachedServerClient = null;
    return null;
  }

  cachedServerClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedServerClient;
}

function handleTableError(error: { code?: string; message?: string } | null): void {
  if (!error) return;
  // 42P01 / PGRST205 = table not created yet — fall back silently to in-memory hub
  if (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.message?.includes('watch_parties')
  ) {
    tableUnavailable = true;
  }
}

export async function saveRoomToSupabase(room: WatchPartyRoom): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) return;
  try {
    const { error } = await sb.from('watch_parties').upsert(
      {
        code: room.code,
        movie_title: room.movieTitle,
        movie_tmdb_id: room.movieTmdbId,
        track_id: room.trackId,
        streaming_url: room.streamingUrl,
        host_id: room.hostId,
        host_name: room.hostName,
        control_mode: room.controlMode,
        playback: room.playback,
        participants: room.participants,
        updated_at: new Date().toISOString(),
        closed_at: null,
      },
      { onConflict: 'code' },
    );
    handleTableError(error);
  } catch {}
}

export async function saveBubbleToSupabase(code: string, bubble: PartyLiveBubble): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) return;
  try {
    const { error } = await sb.from('watch_party_messages').upsert(
      {
        id: bubble.id,
        party_code: code,
        sender_id: bubble.senderId,
        sender_name: bubble.senderName,
        sender_color: bubble.senderColor,
        text: bubble.text,
        video_time_ms: Math.round(bubble.videoTimeMs),
        duration_ms: Math.round(bubble.durationMs),
        position_type: bubble.positionType,
        x_percent: bubble.xPercent,
        y_percent: bubble.yPercent,
        created_at: new Date(bubble.createdAtMs).toISOString(),
      },
      { onConflict: 'id' },
    );
    handleTableError(error);
  } catch {}
}

export async function loadRoomFromSupabase(code: string): Promise<WatchPartyRoom | null> {
  const sb = getSupabaseServer();
  if (!sb) return null;
  try {
    const { data: row, error } = await sb
      .from('watch_parties')
      .select('*')
      .eq('code', code)
      .is('closed_at', null)
      .maybeSingle();

    if (error) {
      handleTableError(error);
      return null;
    }
    if (!row) return null;

    const { data: msgRows } = await sb
      .from('watch_party_messages')
      .select('*')
      .eq('party_code', code)
      .order('created_at', { ascending: false })
      .limit(60);

    const liveBubbles: PartyLiveBubble[] = (msgRows || [])
      .reverse()
      .map((m) => ({
        id: String(m.id),
        senderId: String(m.sender_id),
        senderName: String(m.sender_name),
        senderColor: String(m.sender_color || '#38E8D0'),
        text: String(m.text),
        videoTimeMs: Number(m.video_time_ms || 0),
        durationMs: Number(m.duration_ms || 5500),
        positionType: m.position_type === 'free' ? 'free' : 'fixed',
        xPercent: m.x_percent ?? null,
        yPercent: m.y_percent ?? null,
        createdAtMs: new Date(m.created_at).getTime(),
      }));

    return {
      code: String(row.code),
      movieTitle: String(row.movie_title || 'Watch Party'),
      movieTmdbId: row.movie_tmdb_id ?? null,
      trackId: row.track_id ?? null,
      streamingUrl: row.streaming_url ?? null,
      hostId: String(row.host_id),
      hostName: String(row.host_name || 'Host'),
      controlMode: (row.control_mode === 'host_only' ? 'host_only' : 'everyone') as PartyControlMode,
      playback: (row.playback || {
        isPlaying: false,
        baseTimeMs: 0,
        anchorServerTimeMs: Date.now(),
        playbackRate: 1,
        countdownEndsAtMs: null,
        updatedBy: String(row.host_id),
        updatedByName: String(row.host_name || 'Host'),
        sequence: 1,
      }) as PartyPlaybackState,
      participants: Array.isArray(row.participants)
        ? (row.participants as PartyParticipant[])
        : [],
      liveBubbles,
      createdAtMs: new Date(row.created_at).getTime(),
    };
  } catch {
    return null;
  }
}

export async function listRoomsFromSupabase(): Promise<WatchPartyRoom[]> {
  const sb = getSupabaseServer();
  if (!sb) return [];
  try {
    const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const { data, error } = await sb
      .from('watch_parties')
      .select('*')
      .is('closed_at', null)
      .gte('updated_at', cutoff)
      .order('updated_at', { ascending: false })
      .limit(20);

    if (error) {
      handleTableError(error);
      return [];
    }

    return (data || []).map((row) => ({
      code: String(row.code),
      movieTitle: String(row.movie_title || 'Watch Party'),
      movieTmdbId: row.movie_tmdb_id ?? null,
      trackId: row.track_id ?? null,
      streamingUrl: row.streaming_url ?? null,
      hostId: String(row.host_id),
      hostName: String(row.host_name || 'Host'),
      controlMode: (row.control_mode === 'host_only' ? 'host_only' : 'everyone') as PartyControlMode,
      playback: (row.playback || {
        isPlaying: false,
        baseTimeMs: 0,
        anchorServerTimeMs: Date.now(),
        playbackRate: 1,
        countdownEndsAtMs: null,
        updatedBy: String(row.host_id),
        updatedByName: String(row.host_name || 'Host'),
        sequence: 1,
      }) as PartyPlaybackState,
      participants: Array.isArray(row.participants)
        ? (row.participants as PartyParticipant[])
        : [],
      liveBubbles: [],
      createdAtMs: new Date(row.created_at).getTime(),
    }));
  } catch {
    return [];
  }
}

export async function closeRoomInSupabase(code: string): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) return;
  try {
    const { error } = await sb
      .from('watch_parties')
      .update({ closed_at: new Date().toISOString() })
      .eq('code', code);
    handleTableError(error);
  } catch {}
}

export async function closeAllRoomsInSupabase(): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) return;
  try {
    const { error } = await sb
      .from('watch_parties')
      .update({ closed_at: new Date().toISOString() })
      .is('closed_at', null);
    handleTableError(error);
  } catch {}
}
