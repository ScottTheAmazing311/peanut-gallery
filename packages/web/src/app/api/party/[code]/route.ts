import { NextRequest, NextResponse } from 'next/server';
import {
  applyPartyAction,
  closeRoom,
  getOrHydrateRoom,
  joinRoom,
  leaveRoom,
  subscribeToRoom,
} from '@/lib/party-hub';
import type { PartyAction } from '@peanut-gallery/shared';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const room = await getOrHydrateRoom(code);

  if (!room) {
    return NextResponse.json(
      { error: 'Watch party room not found' },
      { status: 404, headers: CORS_HEADERS },
    );
  }

  const wantsStream = request.nextUrl.searchParams.get('stream') === '1';
  if (!wantsStream) {
    return NextResponse.json(
      { room, serverNowMs: Date.now() },
      { headers: CORS_HEADERS },
    );
  }

  // Real-time Server-Sent Events stream
  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let keepAlive: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      // Send initial snapshot immediately
      send({ room, serverNowMs: Date.now() });

      unsubscribe = subscribeToRoom(code, (payload) => {
        try {
          send(payload);
        } catch {
          // Stream closed
        }
      });

      keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
        } catch {
          if (keepAlive) clearInterval(keepAlive);
        }
      }, 15_000);
    },
    cancel() {
      if (keepAlive) clearInterval(keepAlive);
      unsubscribe?.();
    },
  });

  return new NextResponse(stream, {
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;

  try {
    const body = await request.json();
    const actor = {
      id: body.actorId || crypto.randomUUID(),
      name: body.actorName || 'Guest',
      color: body.actorColor || '#38E8D0',
    };

    // Hydrate from Supabase first so serverless instances share rooms seamlessly
    await getOrHydrateRoom(code);

    if (body.intent === 'join') {
      const room = joinRoom(code, { ...actor, service: body.service });
      if (!room) {
        return NextResponse.json(
          { error: 'Watch party room not found' },
          { status: 404, headers: CORS_HEADERS },
        );
      }
      return NextResponse.json(
        { room, serverNowMs: Date.now() },
        { headers: CORS_HEADERS },
      );
    }

    if (body.intent === 'leave') {
      const room = leaveRoom(code, actor.id);
      return NextResponse.json(
        { room, serverNowMs: Date.now() },
        { headers: CORS_HEADERS },
      );
    }

    const action = body.action as PartyAction;
    if (!action?.type) {
      return NextResponse.json(
        { error: 'Missing party action' },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const result = applyPartyAction(code, actor, action);
    if (!result.room) {
      return NextResponse.json(
        { error: result.error || 'Room not found' },
        { status: 404, headers: CORS_HEADERS },
      );
    }
    if (result.error) {
      return NextResponse.json(
        { room: result.room, error: result.error, serverNowMs: Date.now() },
        { status: 403, headers: CORS_HEADERS },
      );
    }

    return NextResponse.json(
      { room: result.room, serverNowMs: Date.now() },
      { headers: CORS_HEADERS },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid party request' },
      { status: 400, headers: CORS_HEADERS },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  closeRoom(code);
  return NextResponse.json(
    { ok: true, closed: true, code },
    { headers: CORS_HEADERS },
  );
}
