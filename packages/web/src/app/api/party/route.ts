import { NextRequest, NextResponse } from 'next/server';
import { closeAllRooms, createRoom, listActiveRoomsAsync } from '@/lib/party-hub';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const rooms = await listActiveRoomsAsync();
  return NextResponse.json(
    { rooms, serverNowMs: Date.now() },
    { headers: CORS_HEADERS },
  );
}

export async function DELETE() {
  const closedCount = closeAllRooms();
  return NextResponse.json(
    { ok: true, closedCount, rooms: [] },
    { headers: CORS_HEADERS },
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const room = createRoom({
      code: body.code,
      movieTitle: body.movieTitle || 'Watch Party',
      movieTmdbId: body.movieTmdbId ?? null,
      trackId: body.trackId ?? null,
      streamingUrl: body.streamingUrl ?? null,
      hostId: body.hostId || crypto.randomUUID(),
      hostName: body.hostName || 'Host',
      hostColor: body.hostColor || '#FF5E6C',
      controlMode: body.controlMode || 'everyone',
      service: body.service || 'Screening Room',
    });

    return NextResponse.json(
      { room, serverNowMs: Date.now() },
      { status: 201, headers: CORS_HEADERS },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create room' },
      { status: 400, headers: CORS_HEADERS },
    );
  }
}
