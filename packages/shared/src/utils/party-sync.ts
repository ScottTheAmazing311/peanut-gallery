import type { PartyPlaybackState } from '../types/party';

const ROOM_WORDS = [
  'REEL',
  'POP',
  'NOIR',
  'CINE',
  'FILM',
  'CUT',
  'STAR',
  'ZOOM',
  'HAL',
  'RIFF',
];

export function generatePartyCode(): string {
  const word = ROOM_WORDS[Math.floor(Math.random() * ROOM_WORDS.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${word}-${num}`;
}

export function normalizePartyCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

/**
 * Computes the authoritative expected video position (ms) right now
 * using the room's playback anchor and server-aligned clock.
 */
export function computeExpectedRoomTimeMs(
  playback: PartyPlaybackState,
  serverNowMs: number,
): { expectedTimeMs: number; shouldPlay: boolean; countdownRemainingMs: number } {
  if (playback.countdownEndsAtMs !== null) {
    const remaining = playback.countdownEndsAtMs - serverNowMs;
    if (remaining > 0) {
      return {
        expectedTimeMs: playback.baseTimeMs,
        shouldPlay: false,
        countdownRemainingMs: remaining,
      };
    }
    // Countdown finished! Advance smoothly from baseTimeMs starting at countdownEndsAtMs
    const elapsedAfterStart = Math.max(0, serverNowMs - playback.countdownEndsAtMs);
    return {
      expectedTimeMs: playback.baseTimeMs + elapsedAfterStart * playback.playbackRate,
      shouldPlay: true,
      countdownRemainingMs: 0,
    };
  }

  if (!playback.isPlaying) {
    return {
      expectedTimeMs: playback.baseTimeMs,
      shouldPlay: false,
      countdownRemainingMs: 0,
    };
  }

  const elapsed = Math.max(0, serverNowMs - playback.anchorServerTimeMs);
  return {
    expectedTimeMs: playback.baseTimeMs + elapsed * playback.playbackRate,
    shouldPlay: true,
    countdownRemainingMs: 0,
  };
}

export interface DriftCorrection {
  action: 'none' | 'rate_nudge' | 'hard_seek';
  driftMs: number; // positive = local is AHEAD of room, negative = local is BEHIND room
  targetTimeMs: number;
  suggestedRate: number;
}

/**
 * Teleparty-grade smooth drift solver:
 * - < 350ms: Locked in sync (do nothing, zero stutter)
 * - 350ms..1500ms: Gentle playbackRate nudge (0.94x or 1.06x) so audio & DRM video glide smoothly back in sync
 * - > 1500ms: Hard seek directly to targetTimeMs
 */
export function calculateDriftCorrection(
  localTimeMs: number,
  expectedTimeMs: number,
  baseRate: number,
  isPlaying: boolean,
): DriftCorrection {
  const driftMs = Math.round(localTimeMs - expectedTimeMs);
  const absDrift = Math.abs(driftMs);

  if (!isPlaying) {
    if (absDrift > 400) {
      return {
        action: 'hard_seek',
        driftMs,
        targetTimeMs: expectedTimeMs,
        suggestedRate: baseRate,
      };
    }
    return { action: 'none', driftMs, targetTimeMs: expectedTimeMs, suggestedRate: baseRate };
  }

  if (absDrift < 350) {
    return {
      action: 'none',
      driftMs,
      targetTimeMs: expectedTimeMs,
      suggestedRate: baseRate,
    };
  }

  if (absDrift <= 1500) {
    // Behind room -> speed up slightly; ahead -> slow down slightly
    const nudge = driftMs < 0 ? 1.06 : 0.94;
    return {
      action: 'rate_nudge',
      driftMs,
      targetTimeMs: expectedTimeMs,
      suggestedRate: Math.round(baseRate * nudge * 100) / 100,
    };
  }

  return {
    action: 'hard_seek',
    driftMs,
    targetTimeMs: expectedTimeMs,
    suggestedRate: baseRate,
  };
}
