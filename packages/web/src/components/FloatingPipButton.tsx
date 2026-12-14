'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { msToTimestamp } from '@peanut-gallery/shared';
import type { ActiveOverlayBubble } from './BubbleOverlay';
import { IconPip } from './Icons';

export interface PipParticipant {
  id: string;
  name: string;
  color: string;
}

interface FloatingPipButtonProps {
  title: string;
  subtitle?: string;
  participants?: PipParticipant[];
  currentTimeMs: number;
  isPlaying: boolean;
  countdownSec?: number | null;
  bubbles: ActiveOverlayBubble[];
  onTogglePlay?: () => void;
  onSetPlaying?: (playing: boolean) => void;
  onSeekBy?: (deltaMs: number) => void;
  onCountdownStart?: () => void;
  onSendMessage?: (text: string, isReaction?: boolean) => void;
}

interface DocPipApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/**
 * Dual-engine Floating Picture-in-Picture Bubble Window:
 * 1. On Desktop Chrome/Edge/Arc: uses Document Picture-in-Picture for a true interactive,
 *    always-on-top mini window with live chat typing & controls over native Mac/Windows apps.
 * 2. On iOS Safari / Android Chrome / Safari Desktop: streams a live 640x360 canvas bubble feed
 *    into native OS Picture-in-Picture so bubbles float over native Netflix/Plex/Hulu apps.
 */
export function FloatingPipButton({
  title,
  subtitle,
  participants,
  currentTimeMs,
  isPlaying,
  countdownSec = null,
  bubbles,
  onTogglePlay,
  onSetPlaying,
  onSeekBy,
  onCountdownStart,
  onSendMessage,
}: FloatingPipButtonProps) {
  const [docPipWin, setDocPipWin] = useState<Window | null>(null);
  const [videoPipActive, setVideoPipActive] = useState(false);
  const [showInlinePipPlayer, setShowInlinePipPlayer] = useState(false);
  const [streamPrimed, setStreamPrimed] = useState(false);
  const [pipSize, setPipSize] = useState<'slim' | 'standard'>('slim');
  const [supportsDocPip, setSupportsDocPip] = useState(false);
  const [pipChatInput, setPipChatInput] = useState('');
  const [pipError, setPipError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const suppressVideoEventUntilRef = useRef<number>(0);
  const hasEverPlayedRef = useRef(false);
  if (isPlaying || currentTimeMs >= 2000) {
    hasEverPlayedRef.current = true;
  }
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const videoPipActiveRef = useRef(videoPipActive);
  videoPipActiveRef.current = videoPipActive;
  const onSetPlayingRef = useRef(onSetPlaying);
  onSetPlayingRef.current = onSetPlaying;
  const onTogglePlayRef = useRef(onTogglePlay);
  onTogglePlayRef.current = onTogglePlay;
  const onSeekByRef = useRef(onSeekBy);
  onSeekByRef.current = onSeekBy;

  const canvasHeight = pipSize === 'slim' ? 136 : 360;

  useEffect(() => {
    setSupportsDocPip('documentPictureInPicture' in window);
    const v = videoRef.current as
      | (HTMLVideoElement & { webkitPresentationMode?: string })
      | null;
    if (!v) return;
    const onLeave = () => setVideoPipActive(false);
    const onWebkitMode = () => {
      setVideoPipActive(v.webkitPresentationMode === 'picture-in-picture');
    };
    const onNativePlay = () => {
      if (!videoPipActiveRef.current) return;
      if (Date.now() < suppressVideoEventUntilRef.current) return;
      if (!isPlayingRef.current) {
        if (onSetPlayingRef.current) onSetPlayingRef.current(true);
        else onTogglePlayRef.current?.();
      }
    };
    const onNativePause = () => {
      if (!videoPipActiveRef.current) return;
      if (Date.now() < suppressVideoEventUntilRef.current) return;
      if (isPlayingRef.current) {
        if (onSetPlayingRef.current) onSetPlayingRef.current(false);
        else onTogglePlayRef.current?.();
      }
    };
    v.addEventListener('leavepictureinpicture', onLeave);
    v.addEventListener('webkitpresentationmodechanged', onWebkitMode);
    v.addEventListener('play', onNativePlay);
    v.addEventListener('pause', onNativePause);
    return () => {
      v.removeEventListener('leavepictureinpicture', onLeave);
      v.removeEventListener('webkitpresentationmodechanged', onWebkitMode);
      v.removeEventListener('play', onNativePlay);
      v.removeEventListener('pause', onNativePause);
    };
  }, []);

  // Wire iOS / Android native PiP buttons (Play, Pause, -10s, +10s) via MediaSession API
  useEffect(() => {
    if (!videoPipActive && !showInlinePipPlayer) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title || 'Peanut Gallery Watch Party',
        artist: 'Peanut Gallery · Live Sync',
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', () => {
        if (onSetPlayingRef.current) onSetPlayingRef.current(true);
        else if (!isPlayingRef.current) onTogglePlayRef.current?.();
        suppressVideoEventUntilRef.current = Date.now() + 600;
        videoRef.current?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (onSetPlayingRef.current) onSetPlayingRef.current(false);
        else if (isPlayingRef.current) onTogglePlayRef.current?.();
        suppressVideoEventUntilRef.current = Date.now() + 600;
        videoRef.current?.pause();
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const sec = details?.seekOffset || 10;
        onSeekByRef.current?.(-sec * 1000);
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const sec = details?.seekOffset || 10;
        onSeekByRef.current?.(sec * 1000);
      });
    } catch {}

    return () => {
      try {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('seekbackward', null);
        navigator.mediaSession.setActionHandler('seekforward', null);
      } catch {}
    };
  }, [videoPipActive, showInlinePipPlayer, title, isPlaying]);

  // Continuously paint the live canvas feed whenever Video PiP is active
  const drawCanvasFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const isSlim = h <= 160;

    // Pure black background blends seamlessly into widescreen letterbox bars
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const drawParticipantHeader = (barH: number, fontSize: number, dotR: number) => {
      ctx.fillStyle = '#0b0b0d';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillStyle = '#1b1b20';
      ctx.fillRect(0, barH, w, 1);

      // Timestamp on the right
      ctx.fillStyle = isPlaying ? '#a6a39d' : '#e8a838';
      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
      const timeText = msToTimestamp(currentTimeMs);
      const timeW = ctx.measureText(timeText).width;
      const rightLimit = w - timeW - 24;
      ctx.fillText(timeText, w - timeW - 14, Math.round(barH * 0.66));

      // Participants & their colors on the left (instead of room code)
      if (participants && participants.length > 0) {
        let x = 14;
        const centerY = Math.round(barH / 2);
        const textY = Math.round(barH * 0.66);
        ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;

        for (let i = 0; i < participants.length; i++) {
          const p = participants[i];
          const label = p.name.slice(0, 14);
          const labelW = ctx.measureText(label).width;
          const itemW = dotR * 2 + 6 + labelW + 14;

          if (x + itemW > rightLimit) {
            const remaining = participants.length - i;
            ctx.fillStyle = '#6e6c67';
            ctx.fillText(`+${remaining}`, x, textY);
            break;
          }

          ctx.fillStyle = p.color || '#e8a838';
          ctx.beginPath();
          ctx.arc(x + dotR, centerY, dotR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = p.color || '#f5f2eb';
          ctx.fillText(label, x + dotR * 2 + 6, textY);
          x += itemW;
        }
      } else {
        ctx.fillStyle = isPlaying ? '#34d399' : '#e8a838';
        ctx.beginPath();
        ctx.arc(18, Math.round(barH / 2), dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4d1c9';
        ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillText(title.slice(0, 32), 32, Math.round(barH * 0.66));
      }
    };

    if (isSlim) {
      // Compact ~1/3-height floating ticker strip (640 x 136)
      drawParticipantHeader(34, 15, 5);

      if (countdownSec !== null && countdownSec > 0) {
        ctx.fillStyle = '#e8a838';
        ctx.font = '700 54px ui-monospace, SFMono-Regular, monospace';
        const txt = `STARTING IN ${countdownSec}...`;
        ctx.fillText(txt, (w - ctx.measureText(txt).width) / 2, 104);
        return;
      }

      const latest = bubbles[bubbles.length - 1];
      if (!latest) {
        // Show the play-to-sync prompt ONLY at the very beginning before playback starts; pure black otherwise
        if (!hasEverPlayedRef.current && !isPlaying && currentTimeMs < 2000) {
          ctx.fillStyle = '#7e7b75';
          ctx.font = '500 18px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillText('Tap Play on PiP to sync everyone', 18, 92);
        }
        return;
      }

      ctx.fillStyle = latest.speakerColor || '#e8a838';
      ctx.fillRect(14, 46, 5, h - 58);

      ctx.font = '700 14px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(latest.speakerLabel.toUpperCase(), 28, 62);

      ctx.fillStyle = '#f5f2eb';
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, sans-serif';
      const lines = wrapCanvasText(ctx, latest.event.text, w - 44, 2);
      lines.forEach((line, idx) => {
        ctx.fillText(line, 28, 92 + idx * 28);
      });
      return;
    }

    // Standard 16:9 multi-bubble view (640 x 360)
    drawParticipantHeader(46, 17, 6);

    if (countdownSec !== null && countdownSec > 0) {
      ctx.fillStyle = '#e8a838';
      ctx.font = '700 120px ui-monospace, SFMono-Regular, monospace';
      const s = String(countdownSec);
      ctx.fillText(s, (w - ctx.measureText(s).width) / 2, h / 2 + 52);
      ctx.fillStyle = '#a6a39d';
      ctx.font = '600 18px -apple-system, sans-serif';
      const label = 'SYNCING PLAYBACK';
      ctx.fillText(label, (w - ctx.measureText(label).width) / 2, h / 2 + 92);
      return;
    }

    const recent = bubbles.slice(-3);
    if (recent.length === 0) {
      if (!hasEverPlayedRef.current && !isPlaying && currentTimeMs < 2000) {
        ctx.fillStyle = '#6e6c67';
        ctx.font = '500 18px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.fillText(subtitle || 'Tap Play on PiP to sync everyone', 24, h / 2 + 12);
      }
      return;
    }

    let y = 74;
    for (const b of recent) {
      ctx.font = '500 19px -apple-system, BlinkMacSystemFont, sans-serif';
      const lines = wrapCanvasText(ctx, b.event.text, w - 76, 3);
      const cardH = 38 + lines.length * 24;

      ctx.fillStyle = '#15151a';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(18, y, w - 36, cardH, 12);
      } else {
        ctx.rect(18, y, w - 36, cardH);
      }
      ctx.fill();

      ctx.fillStyle = b.speakerColor || '#e8a838';
      ctx.fillRect(18, y, 5, cardH);

      ctx.fillStyle = b.speakerColor || '#e8a838';
      ctx.font = '700 14px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(b.speakerLabel.toUpperCase(), 34, y + 24);

      ctx.fillStyle = '#f5f2eb';
      ctx.font = '500 19px -apple-system, BlinkMacSystemFont, sans-serif';
      lines.forEach((line, idx) => {
        ctx.fillText(line, 34, y + 48 + idx * 24);
      });

      y += cardH + 12;
      if (y > h - 20) break;
    }
  }, [title, subtitle, participants, currentTimeMs, isPlaying, countdownSec, bubbles]);

  // Pre-prime the muted playsInline canvas video stream automatically on mount so
  // tapping "Float PiP window" the VERY FIRST TIME pops straight into iOS/Android PiP
  // synchronously without requiring a second tap!
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || typeof canvas.captureStream !== 'function') return;

    let cancelled = false;
    try {
      drawCanvasFrame();
      if (!video.srcObject) {
        const stream = canvas.captureStream(15);
        video.srcObject = stream;
      }
      video.muted = true;
      video
        .play()
        .then(() => {
          if (!cancelled) setStreamPrimed(true);
        })
        .catch(() => {
          // Low Power Mode or strict autoplay policy — will prime on first tap instead
        });
    } catch {}

    return () => {
      cancelled = true;
    };
    // Only run once on mount (or when pipSize changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipSize]);

  useEffect(() => {
    const active = videoPipActive || showInlinePipPlayer;
    if (!active && !streamPrimed) return;
    drawCanvasFrame();
    const id = window.setInterval(drawCanvasFrame, active ? 200 : 1000);
    return () => clearInterval(id);
  }, [videoPipActive, showInlinePipPlayer, streamPrimed, drawCanvasFrame]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (docPipWin && !docPipWin.closed) {
        docPipWin.close();
      }
      if (document.pictureInPictureElement && document.pictureInPictureElement === videoRef.current) {
        document.exitPictureInPicture().catch(() => {});
      }
    };
  }, [docPipWin]);

  function triggerNativePipSync(video: HTMLVideoElement): boolean {
    const safariVideo = video as HTMLVideoElement & {
      webkitSupportsPresentationMode?: (mode: string) => boolean;
      webkitSetPresentationMode?: (mode: string) => void;
    };
    if (
      typeof safariVideo.webkitSupportsPresentationMode === 'function' &&
      safariVideo.webkitSupportsPresentationMode('picture-in-picture') &&
      typeof safariVideo.webkitSetPresentationMode === 'function'
    ) {
      safariVideo.webkitSetPresentationMode('picture-in-picture');
      setVideoPipActive(true);
      return true;
    }
    if (typeof video.requestPictureInPicture === 'function') {
      video
        .requestPictureInPicture()
        .then(() => setVideoPipActive(true))
        .catch(() => {
          setPipError(
            'Tap "Pop out PiP" on the player below (or open in full Safari via the compass icon).',
          );
        });
      return true;
    }
    return false;
  }

  async function openVideoCanvasPip() {
    setPipError(null);
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    // Fast synchronous path when the stream is already pre-primed (1-tap launch on iOS Safari & Android Chrome!)
    if (video.srcObject && video.readyState >= 2) {
      try {
        drawCanvasFrame();
        if (video.paused) video.play().catch(() => {});
        const ok = triggerNativePipSync(video);
        if (!ok) {
          setShowInlinePipPlayer(true);
          setPipError(
            'PiP is blocked in this in-app browser — tap the Safari compass icon bottom-right to open in Safari.',
          );
        }
        return;
      } catch {
        setShowInlinePipPlayer(true);
        setPipError(
          'Tap "Pop out PiP" below, or open this link in Safari (compass icon bottom-right).',
        );
        return;
      }
    }

    // First tap: show the visible inline live bubble player and prime the canvas video stream
    setShowInlinePipPlayer(true);

    try {
      drawCanvasFrame();
      if (typeof canvas.captureStream !== 'function') {
        setPipError(
          'This browser does not support live canvas PiP. Open this link in Safari or Chrome.',
        );
        return;
      }

      const stream = canvas.captureStream(15);
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      setStreamPrimed(true);

      // Give WebKit a brief tick to decode the first frame
      if (video.readyState < 2) {
        await new Promise<void>((resolve) => {
          const done = () => {
            video.removeEventListener('loadeddata', done);
            resolve();
          };
          video.addEventListener('loadeddata', done, { once: true });
          setTimeout(done, 450);
        });
      }

      // Attempt immediate PiP pop-out (succeeds on Desktop Safari/Chrome/Android; on iOS Safari,
      // if the user gesture expired across await, the player stays visible with a 1-tap Pop out PiP button)
      const safariVideo = video as HTMLVideoElement & {
        webkitSupportsPresentationMode?: (mode: string) => boolean;
        webkitSetPresentationMode?: (mode: string) => void;
      };
      if (
        typeof safariVideo.webkitSupportsPresentationMode === 'function' &&
        safariVideo.webkitSupportsPresentationMode('picture-in-picture') &&
        typeof safariVideo.webkitSetPresentationMode === 'function'
      ) {
        try {
          safariVideo.webkitSetPresentationMode('picture-in-picture');
          setVideoPipActive(true);
        } catch {
          setPipError('Bubble feed ready below — tap "Pop out PiP" once to float it.');
        }
      } else if (typeof video.requestPictureInPicture === 'function') {
        try {
          await video.requestPictureInPicture();
          setVideoPipActive(true);
        } catch {
          setPipError('Bubble feed ready below — tap "Pop out PiP" once to float it.');
        }
      } else {
        setPipError(
          'In-app browsers block PiP — tap the Safari compass icon (bottom-right) to open in full Safari.',
        );
      }
    } catch {
      setPipError(
        'Tap "Pop out PiP" below, or tap the Safari compass icon (bottom-right) to open in full Safari.',
      );
    }
  }

  async function toggleFloatingPip() {
    setPipError(null);

    // Close if already open
    if (docPipWin && !docPipWin.closed) {
      docPipWin.close();
      setDocPipWin(null);
      return;
    }
    if (videoPipActive) {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture().catch(() => {});
      }
      setVideoPipActive(false);
      return;
    }

    // Engine 1: Interactive Document Picture-in-Picture (Desktop Chrome/Arc/Edge)
    const docPip = (window as unknown as { documentPictureInPicture?: DocPipApi })
      .documentPictureInPicture;
    if (docPip) {
      try {
        const pipWin = await docPip.requestWindow({
          width: pipSize === 'slim' ? 340 : 380,
          height: pipSize === 'slim' ? 210 : 340,
        });
        pipWin.document.title = `Peanut Gallery — ${title}`;
        Object.assign(pipWin.document.body.style, {
          margin: '0',
          background: '#0b0b0d',
          color: '#f5f2eb',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif",
          overflow: 'hidden',
        });
        pipWin.addEventListener('pagehide', () => setDocPipWin(null));
        setDocPipWin(pipWin);
        return;
      } catch {
        // Fall through cleanly to Canvas Video PiP
      }
    }

    // Engine 2: Universal Canvas Video PiP (iOS Safari, Android Chrome, Safari, Firefox)
    await openVideoCanvasPip();
  }

  const isActive = Boolean(docPipWin && !docPipWin.closed) || videoPipActive;

  return (
    <>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleFloatingPip}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
            isActive
              ? 'border-[#e8a838] bg-[#e8a838]/15 text-[#e8a838]'
              : 'border-[#2a2a32] text-[#f5f2eb] hover:border-[#444450]'
          }`}
          title="Pop out a floating always-on-top bubble window over any app (Plex desktop, Apple TV, Netflix mobile)"
        >
          <IconPip />
          {isActive ? 'Close floating PiP' : 'Float PiP window'}
        </button>

        {/* Secondary button for desktop users who specifically want Video PiP (floats over macOS fullscreen spaces!) */}
        {supportsDocPip && !isActive && (
          <button
            type="button"
            onClick={openVideoCanvasPip}
            className="hidden rounded-md border border-[#232329] px-2.5 py-1.5 text-xs text-[#8e8c87] hover:text-[#f5f2eb] sm:inline-flex"
            title="Launch Canvas Video PiP (floats even over native macOS fullscreen apps)"
          >
            Video PiP
          </button>
        )}
      </div>

      {pipError && <div className="w-full text-[11px] text-[#e8a838]">{pipError}</div>}

      {/* Hidden Canvas powering the live video stream (640x136 slim strip or 640x360 standard) */}
      <canvas ref={canvasRef} width={640} height={canvasHeight} className="hidden" />

      {/* On-screen Live Bubble Video Player — kept tiny & compositor-visible (opacity 0.01, non-zero size) when idle so iOS Safari allows 1-tap synchronous PiP */}
      <div
        className={
          showInlinePipPlayer
            ? 'mt-2 w-full max-w-sm overflow-hidden rounded-xl border border-[#2a2a32] bg-[#0b0b0d]'
            : 'pointer-events-none fixed bottom-0 left-0 h-2 w-8 opacity-[0.01]'
        }
      >
        {showInlinePipPlayer && (
          <div className="flex items-center justify-between border-b border-[#1f1f24] bg-[#131316] px-3 py-1.5 text-[11px]">
            <span className="font-medium text-[#f5f2eb]">
              {pipSize === 'slim' ? 'Slim PiP Strip' : 'Full PiP Card'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = pipSize === 'slim' ? 'standard' : 'slim';
                  setPipSize(next);
                  setStreamPrimed(false);
                  const canvas = canvasRef.current;
                  const video = videoRef.current;
                  if (canvas && video && typeof canvas.captureStream === 'function') {
                    canvas.height = next === 'slim' ? 136 : 360;
                    drawCanvasFrame();
                    video.srcObject = canvas.captureStream(15);
                    video.play().catch(() => {});
                    setStreamPrimed(true);
                  }
                }}
                className="rounded border border-[#2a2a32] px-2 py-0.5 text-[#a6a39d] hover:text-[#f5f2eb]"
              >
                {pipSize === 'slim' ? 'Taller' : 'Slim (1/3)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = videoRef.current;
                  if (v) triggerNativePipSync(v);
                }}
                className="rounded bg-[#e8a838] px-2.5 py-0.5 font-semibold text-[#0b0b0d]"
              >
                Pop out PiP
              </button>
              <button
                type="button"
                onClick={() => setShowInlinePipPlayer(false)}
                className="text-[#8e8c87] hover:text-[#f5f2eb]"
              >
                Hide
              </button>
            </div>
          </div>
        )}
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          controls={showInlinePipPlayer}
          className={
            showInlinePipPlayer
              ? pipSize === 'slim'
                ? 'w-full bg-black'
                : 'aspect-video w-full bg-black'
              : 'h-2 w-8'
          }
        />
      </div>

      {/* Interactive Document PiP Portal (Desktop Chromium) */}
      {docPipWin &&
        !docPipWin.closed &&
        createPortal(
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              height: '100vh',
              background: '#0b0b0d',
              color: '#f5f2eb',
              padding: '12px',
              boxSizing: 'border-box',
              gap: '10px',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid #1f1f24',
                paddingBottom: '8px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {title}
                </div>
                <div style={{ fontSize: '11px', color: '#8e8c87', fontFamily: 'ui-monospace, monospace' }}>
                  {isPlaying ? 'Playing' : 'Paused'} · {msToTimestamp(currentTimeMs)}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                {onTogglePlay && (
                  <button
                    type="button"
                    onClick={onTogglePlay}
                    style={{
                      background: '#f5f2eb',
                      color: '#0b0b0d',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '4px 9px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {isPlaying ? 'Pause' : 'Play'}
                  </button>
                )}
                {onCountdownStart && (
                  <button
                    type="button"
                    onClick={onCountdownStart}
                    style={{
                      background: '#e8a838',
                      color: '#0b0b0d',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    3-2-1
                  </button>
                )}
              </div>
            </div>

            {/* Live Bubbles Stage */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: countdownSec ? 'center' : 'flex-end',
                gap: '8px',
              }}
            >
              {countdownSec !== null && countdownSec > 0 ? (
                <div style={{ textAlign: 'center' }}>
                  <div
                    style={{
                      fontSize: '56px',
                      fontWeight: 700,
                      color: '#e8a838',
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    {countdownSec}
                  </div>
                  <div style={{ fontSize: '11px', color: '#8e8c87', letterSpacing: '0.16em' }}>
                    SYNCING PLAYBACK
                  </div>
                </div>
              ) : bubbles.length === 0 ? (
                <div style={{ color: '#6e6c67', fontSize: '12px', textAlign: 'center', padding: '16px' }}>
                  {subtitle || 'Floating over your movie — waiting for next bubble...'}
                </div>
              ) : (
                bubbles.map((b) => (
                  <div
                    key={b.event.id}
                    style={{
                      background: '#141418',
                      border: '1px solid #232329',
                      borderLeft: `3px solid ${b.speakerColor}`,
                      borderRadius: '10px',
                      padding: '8px 11px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: b.speakerColor,
                        marginBottom: '2px',
                      }}
                    >
                      {b.speakerLabel}
                    </div>
                    <div style={{ fontSize: '13px', lineHeight: 1.38, color: '#f5f2eb' }}>
                      {b.event.text}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Live Chat Input inside the Floating Window */}
            {onSendMessage && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = pipChatInput.trim();
                    if (!clean) return;
                    onSendMessage(clean, false);
                    setPipChatInput('');
                  }}
                  style={{ display: 'flex', gap: '6px' }}
                >
                  <input
                    type="text"
                    value={pipChatInput}
                    onChange={(e) => setPipChatInput(e.target.value)}
                    placeholder="Say something over the movie..."
                    style={{
                      flex: 1,
                      background: '#141418',
                      border: '1px solid #2a2a32',
                      borderRadius: '8px',
                      padding: '7px 10px',
                      color: '#f5f2eb',
                      fontSize: '12px',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      background: '#f5f2eb',
                      color: '#0b0b0d',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0 12px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>,
          docPipWin.document.body,
        )}
    </>
  );
}
