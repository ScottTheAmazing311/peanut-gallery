import type { GeneratedBubble } from '../types/api';
import { BUBBLE_MAX_DURATION_MS, BUBBLE_MIN_DURATION_MS } from '../constants';
import { timestampToMs } from './time';

const FILLER_REGEX = /^(um+|uh+|hmm+|ah+|oh+|haha+|lol|yeah|yep|okay|ok)[.!?]*$/i;
const TIMED_SPEAKER_REGEX = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–—]?\s*([A-Za-z][A-Za-z0-9 _.-]{0,24}):\s*(.+)$/;
const TIMED_ONLY_REGEX = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–—]?\s*(.+)$/;
const SPEAKER_ONLY_REGEX = /^([A-Za-z][A-Za-z0-9 _.-]{0,24}):\s*(.+)$/;

function estimateDurationMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const raw = 2400 + words * 280;
  return Math.max(BUBBLE_MIN_DURATION_MS, Math.min(BUBBLE_MAX_DURATION_MS, Math.round(raw / 500) * 500));
}

/**
 * Parses a raw commentary transcript (timestamped or plain prose) into structured thought bubbles.
 * Used both for instant client-side authoring and as a reliable fallback when LLM keys are absent.
 */
export function parseTranscriptToBubbles(
  transcript: string,
  defaultSpeaker = 'Host',
  startAtMs = 2000,
): GeneratedBubble[] {
  const lines = transcript
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const bubbles: GeneratedBubble[] = [];
  let cursorMs = startAtMs;

  for (const line of lines) {
    let timestampMs: number | null = null;
    let speaker = defaultSpeaker;
    let text = line;

    const timedSpeaker = line.match(TIMED_SPEAKER_REGEX);
    if (timedSpeaker) {
      timestampMs = timestampToMs(timedSpeaker[1]);
      speaker = timedSpeaker[2].trim();
      text = timedSpeaker[3].trim();
    } else {
      const timedOnly = line.match(TIMED_ONLY_REGEX);
      if (timedOnly) {
        timestampMs = timestampToMs(timedOnly[1]);
        text = timedOnly[2].trim();
      } else {
        const speakerOnly = line.match(SPEAKER_ONLY_REGEX);
        if (speakerOnly) {
          speaker = speakerOnly[1].trim();
          text = speakerOnly[2].trim();
        }
      }
    }

    if (!text || FILLER_REGEX.test(text)) continue;

    // Split overly long paragraphs into punchy 1-2 sentence bubbles
    const chunks =
      text.length > 150
        ? (text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [text]).map((c) => c.trim()).filter(Boolean)
        : [text];

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!chunk || FILLER_REGEX.test(chunk)) continue;
      const durationMs = estimateDurationMs(chunk);
      const ts = timestampMs !== null && i === 0 ? timestampMs : cursorMs;
      bubbles.push({
        text: chunk,
        timestamp_ms: ts,
        duration_ms: durationMs,
        speaker,
      });
      cursorMs = ts + Math.min(durationMs, 4500) + 800;
    }
  }

  return bubbles.sort((a, b) => a.timestamp_ms - b.timestamp_ms);
}
