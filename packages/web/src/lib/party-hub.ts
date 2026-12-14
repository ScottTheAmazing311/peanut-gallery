import {
  computeExpectedRoomTimeMs,
  generatePartyCode,
  normalizePartyCode,
  type PartyAction,
  type PartyControlMode,
  type PartyLiveBubble,
  type PartyParticipant,
  type WatchPartyRoom,
} from '@peanut-gallery/shared';
import {
  closeAllRoomsInSupabase,
  closeRoomInSupabase,
  listRoomsFromSupabase,
  loadRoomFromSupabase,
  saveBubbleToSupabase,
  saveRoomToSupabase,
} from './party-store-supabase';

type Subscriber = (payload: { room?: WatchPartyRoom; closed?: boolean; serverNowMs: number }) => void;

interface PartyHubState {
  rooms: Map<string, WatchPartyRoom>;
  subscribers: Map<string, Set<Subscriber>>;
}

const globalForParty = globalThis as unknown as { __pgPartyHub?: PartyHubState };

function getHub(): PartyHubState {
  if (!globalForParty.__pgPartyHub) {
    globalForParty.__pgPartyHub = {
      rooms: new Map(),
      subscribers: new Map(),
    };
  }
  return globalForParty.__pgPartyHub;
}

const STALE_PARTICIPANT_MS = 45_000;
const MAX_LIVE_BUBBLES = 60;

function pruneParticipants(room: WatchPartyRoom, now: number) {
  room.participants = room.participants.filter((p) => now - p.lastSeenMs < STALE_PARTICIPANT_MS);
}

function broadcastRoom(room: WatchPartyRoom) {
  const hub = getHub();
  const subs = hub.subscribers.get(room.code);
  if (!subs || subs.size === 0) return;
  const payload = { room: structuredClone(room), serverNowMs: Date.now() };
  for (const cb of subs) {
    try {
      cb(payload);
    } catch {
      // Ignore closed streams
    }
  }
}

export function subscribeToRoom(code: string, cb: Subscriber): () => void {
  const hub = getHub();
  const norm = normalizePartyCode(code);
  let set = hub.subscribers.get(norm);
  if (!set) {
    set = new Set();
    hub.subscribers.set(norm, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
    if (set && set.size === 0) {
      hub.subscribers.delete(norm);
    }
  };
}

export function listActiveRooms(): WatchPartyRoom[] {
  const hub = getHub();
  const now = Date.now();
  const list: WatchPartyRoom[] = [];
  for (const [code, room] of hub.rooms.entries()) {
    pruneParticipants(room, now);
    if (now - room.createdAtMs > 6 * 3600_000 && room.participants.length === 0) {
      hub.rooms.delete(code);
      continue;
    }
    list.push(room);
  }
  return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getRoom(code: string): WatchPartyRoom | null {
  const hub = getHub();
  const norm = normalizePartyCode(code);
  const room = hub.rooms.get(norm);
  if (!room) return null;
  pruneParticipants(room, Date.now());
  return room;
}

export async function getOrHydrateRoom(code: string): Promise<WatchPartyRoom | null> {
  const hub = getHub();
  const norm = normalizePartyCode(code);
  const local = hub.rooms.get(norm);
  const remote = await loadRoomFromSupabase(norm);

  if (!local && !remote) return null;
  if (!local && remote) {
    pruneParticipants(remote, Date.now());
    hub.rooms.set(norm, remote);
    return remote;
  }
  if (local && remote) {
    // Merge remote bubbles & newer playback (critical for multi-instance serverless hosting like Vercel)
    if (
      (remote.playback?.anchorServerTimeMs || 0) > (local.playback?.anchorServerTimeMs || 0) ||
      (remote.playback?.sequence || 0) > (local.playback?.sequence || 0)
    ) {
      local.playback = remote.playback;
    }
    const existingIds = new Set(local.liveBubbles.map((b) => b.id));
    for (const b of remote.liveBubbles) {
      if (!existingIds.has(b.id)) local.liveBubbles.push(b);
    }
    local.liveBubbles.sort((a, b) => a.createdAtMs - b.createdAtMs);
    if (local.liveBubbles.length > MAX_LIVE_BUBBLES) {
      local.liveBubbles = local.liveBubbles.slice(-MAX_LIVE_BUBBLES);
    }
    const pById = new Map(local.participants.map((p) => [p.id, p]));
    for (const p of remote.participants) {
      const cur = pById.get(p.id);
      if (!cur || (p.lastSeenMs || 0) > (cur.lastSeenMs || 0)) {
        pById.set(p.id, p);
      }
    }
    local.participants = Array.from(pById.values());
  }

  if (local) pruneParticipants(local, Date.now());
  return local || null;
}

export async function listActiveRoomsAsync(): Promise<WatchPartyRoom[]> {
  const local = listActiveRooms();
  const remote = await listRoomsFromSupabase();
  const byCode = new Map<string, WatchPartyRoom>();
  for (const r of remote) byCode.set(r.code, r);
  for (const r of local) byCode.set(r.code, r);
  return Array.from(byCode.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function createRoom(params: {
  code?: string;
  movieTitle: string;
  movieTmdbId?: number | null;
  trackId?: string | null;
  streamingUrl?: string | null;
  hostId: string;
  hostName: string;
  hostColor: string;
  controlMode?: PartyControlMode;
  service?: string;
}): WatchPartyRoom {
  const hub = getHub();
  let code = params.code ? normalizePartyCode(params.code) : generatePartyCode();
  while (hub.rooms.has(code)) {
    code = generatePartyCode();
  }

  const now = Date.now();
  const host: PartyParticipant = {
    id: params.hostId,
    name: params.hostName || 'Host',
    color: params.hostColor || '#FF5E6C',
    isHost: true,
    isReady: true,
    videoTimeMs: 0,
    driftMs: 0,
    service: params.service || 'Screening Room',
    lastSeenMs: now,
  };

  const room: WatchPartyRoom = {
    code,
    movieTitle: params.movieTitle || 'Watch Party',
    movieTmdbId: params.movieTmdbId ?? null,
    trackId: params.trackId === undefined ? null : params.trackId,
    streamingUrl: params.streamingUrl ?? null,
    hostId: host.id,
    hostName: host.name,
    controlMode: params.controlMode || 'everyone',
    playback: {
      isPlaying: false,
      baseTimeMs: 0,
      anchorServerTimeMs: now,
      playbackRate: 1,
      countdownEndsAtMs: null,
      updatedBy: host.id,
      updatedByName: host.name,
      sequence: 1,
    },
    participants: [host],
    liveBubbles: [],
    createdAtMs: now,
  };

  hub.rooms.set(code, room);
  void saveRoomToSupabase(room);
  return room;
}

export function joinRoom(
  code: string,
  member: { id: string; name: string; color: string; service?: string },
): WatchPartyRoom | null {
  const room = getRoom(code);
  if (!room) return null;

  const now = Date.now();
  const existing = room.participants.find((p) => p.id === member.id);
  if (existing) {
    existing.name = member.name || existing.name;
    existing.color = member.color || existing.color;
    existing.service = member.service || existing.service;
    existing.lastSeenMs = now;
  } else {
    room.participants.push({
      id: member.id,
      name: member.name || 'Guest',
      color: member.color || '#38E8D0',
      isHost: member.id === room.hostId,
      isReady: true,
      videoTimeMs: computeExpectedRoomTimeMs(room.playback, now).expectedTimeMs,
      driftMs: 0,
      service: member.service || 'Screening Room',
      lastSeenMs: now,
    });
  }

  broadcastRoom(room);
  void saveRoomToSupabase(room);
  return room;
}

export function leaveRoom(code: string, memberId: string): WatchPartyRoom | null {
  const room = getRoom(code);
  if (!room) return null;
  room.participants = room.participants.filter((p) => p.id !== memberId);
  broadcastRoom(room);
  void saveRoomToSupabase(room);
  return room;
}

export function closeRoom(code: string): boolean {
  const hub = getHub();
  const norm = normalizePartyCode(code);
  const existed = hub.rooms.delete(norm);
  const subs = hub.subscribers.get(norm);
  if (subs && subs.size > 0) {
    const payload = { closed: true, serverNowMs: Date.now() };
    for (const cb of subs) {
      try {
        cb(payload);
      } catch {}
    }
    hub.subscribers.delete(norm);
  }
  void closeRoomInSupabase(norm);
  return existed;
}

export function closeAllRooms(): number {
  const hub = getHub();
  const codes = Array.from(hub.rooms.keys());
  for (const c of codes) {
    closeRoom(c);
  }
  void closeAllRoomsInSupabase();
  return codes.length;
}

export function applyPartyAction(
  code: string,
  actor: { id: string; name: string; color: string },
  action: PartyAction,
): { room: WatchPartyRoom | null; error?: string } {
  const room = getRoom(code);
  if (!room) return { room: null, error: 'Watch party room not found' };

  const now = Date.now();
  let participant = room.participants.find((p) => p.id === actor.id);
  if (!participant) {
    participant = {
      id: actor.id,
      name: actor.name || 'Guest',
      color: actor.color || '#38E8D0',
      isHost: actor.id === room.hostId,
      isReady: true,
      videoTimeMs: 0,
      driftMs: 0,
      service: 'Screening Room',
      lastSeenMs: now,
    };
    room.participants.push(participant);
  }
  participant.lastSeenMs = now;

  const isPlaybackCommand =
    action.type === 'PLAY' ||
    action.type === 'PAUSE' ||
    action.type === 'SEEK' ||
    action.type === 'RATE' ||
    action.type === 'COUNTDOWN_START' ||
    action.type === 'SET_TRACK';

  if (
    isPlaybackCommand &&
    room.controlMode === 'host_only' &&
    actor.id !== room.hostId
  ) {
    return { room, error: 'Host-only playback controls are enabled' };
  }

  switch (action.type) {
    case 'PLAY': {
      room.playback = {
        ...room.playback,
        isPlaying: true,
        baseTimeMs: Math.max(0, action.timeMs),
        anchorServerTimeMs: now,
        playbackRate: action.playbackRate ?? room.playback.playbackRate,
        countdownEndsAtMs: null,
        updatedBy: actor.id,
        updatedByName: actor.name,
        sequence: room.playback.sequence + 1,
      };
      break;
    }
    case 'PAUSE': {
      room.playback = {
        ...room.playback,
        isPlaying: false,
        baseTimeMs: Math.max(0, action.timeMs),
        anchorServerTimeMs: now,
        countdownEndsAtMs: null,
        updatedBy: actor.id,
        updatedByName: actor.name,
        sequence: room.playback.sequence + 1,
      };
      break;
    }
    case 'SEEK': {
      room.playback = {
        ...room.playback,
        baseTimeMs: Math.max(0, action.timeMs),
        anchorServerTimeMs: now,
        countdownEndsAtMs: null,
        updatedBy: actor.id,
        updatedByName: actor.name,
        sequence: room.playback.sequence + 1,
      };
      break;
    }
    case 'RATE': {
      room.playback = {
        ...room.playback,
        baseTimeMs: Math.max(0, action.timeMs),
        anchorServerTimeMs: now,
        playbackRate: action.playbackRate,
        updatedBy: actor.id,
        updatedByName: actor.name,
        sequence: room.playback.sequence + 1,
      };
      break;
    }
    case 'COUNTDOWN_START': {
      const countdownDuration = Math.max(2000, Math.min(10000, action.countdownMs ?? 3500));
      room.playback = {
        ...room.playback,
        isPlaying: true,
        baseTimeMs: Math.max(0, action.startFromMs),
        anchorServerTimeMs: now + countdownDuration,
        countdownEndsAtMs: now + countdownDuration,
        updatedBy: actor.id,
        updatedByName: actor.name,
        sequence: room.playback.sequence + 1,
      };
      break;
    }
    case 'SET_CONTROL_MODE': {
      if (actor.id !== room.hostId) {
        return { room, error: 'Only the host can change control mode' };
      }
      room.controlMode = action.controlMode;
      break;
    }
    case 'SET_TRACK': {
      room.trackId = action.trackId;
      break;
    }
    case 'SET_READY': {
      participant.isReady = action.isReady;
      break;
    }
    case 'HEARTBEAT': {
      const expected = computeExpectedRoomTimeMs(room.playback, now).expectedTimeMs;
      participant.videoTimeMs = action.videoTimeMs;
      participant.driftMs = Math.round(action.videoTimeMs - expected);
      if (action.service) participant.service = action.service;
      break;
    }
    case 'SEND_BUBBLE': {
      const text = action.text.trim();
      if (!text) break;
      const incomingId = (action as { id?: string }).id;
      const bubbleId = incomingId || `live-${crypto.randomUUID()}`;
      if (room.liveBubbles.some((b) => b.id === bubbleId)) break;
      const bubble: PartyLiveBubble = {
        id: bubbleId,
        senderId: actor.id,
        senderName: actor.name,
        senderColor: actor.color,
        text: text.slice(0, 220),
        videoTimeMs: Math.max(0, Math.round(action.videoTimeMs)),
        durationMs: action.durationMs ?? (action.isReaction ? 2800 : 5500),
        positionType: action.positionType ?? (action.isReaction ? 'free' : 'fixed'),
        xPercent:
          action.xPercent ??
          (action.isReaction ? Math.round(14 + Math.random() * 64) : null),
        yPercent:
          action.yPercent ??
          (action.isReaction ? Math.round(16 + Math.random() * 44) : null),
        isReaction: action.isReaction,
        createdAtMs: now,
      };
      room.liveBubbles.push(bubble);
      if (room.liveBubbles.length > MAX_LIVE_BUBBLES) {
        room.liveBubbles = room.liveBubbles.slice(-MAX_LIVE_BUBBLES);
      }
      void saveBubbleToSupabase(room.code, bubble);
      break;
    }
  }

  broadcastRoom(room);
  void saveRoomToSupabase(room);
  return { room };
}
