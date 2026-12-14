import { NextRequest, NextResponse } from 'next/server';
import { parseTranscriptToBubbles } from '@peanut-gallery/shared';

export async function POST(request: NextRequest) {
  const body = await request.json();
  const transcript = String(body.transcript || '').trim();
  const defaultSpeaker = String(body.defaultSpeaker || 'Host').trim() || 'Host';

  if (!transcript) {
    return NextResponse.json({ error: 'Transcript is required' }, { status: 400 });
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': anthropicKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-5-sonnet-latest',
          max_tokens: 2048,
          system:
            'You are a commentary editor for Peanut Gallery, a movie commentary platform. Break the provided transcript into discrete thought bubbles. Return ONLY a JSON array of objects with fields: text (1-2 punchy sentences), timestamp_ms (integer ms), duration_ms (3000-8000), speaker (string). Skip filler.',
          messages: [{ role: 'user', content: transcript }],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const rawText: string = data.content?.[0]?.text || '';
        const jsonMatch = rawText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return NextResponse.json({ bubbles: parsed, engine: 'claude' });
          }
        }
      }
    } catch {
      // Fall back cleanly to local parser
    }
  }

  const bubbles = parseTranscriptToBubbles(transcript, defaultSpeaker);
  return NextResponse.json({ bubbles, engine: 'smart-parser' });
}
