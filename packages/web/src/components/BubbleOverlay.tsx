'use client';

import { useRef, useState } from 'react';
import type { BubbleStyle, TextEvent } from '@peanut-gallery/shared';

export interface ActiveOverlayBubble {
  event: TextEvent;
  speakerLabel: string;
  speakerColor: string;
  trackTitle?: string;
}

interface BubbleOverlayProps {
  bubbles: ActiveOverlayBubble[];
  styleTheme: BubbleStyle;
  silhouetteMode: boolean;
  /** Enables dragging free bubbles or clicking the canvas to place a bubble in Creator Studio */
  editable?: boolean;
  selectedEventId?: string | null;
  onSelectEvent?: (eventId: string) => void;
  onMoveFreeEvent?: (eventId: string, xPercent: number, yPercent: number) => void;
  onCanvasPlaceClick?: (xPercent: number, yPercent: number) => void;
  placementMode?: boolean;
}

export function BubbleOverlay({
  bubbles,
  styleTheme,
  silhouetteMode,
  editable = false,
  selectedEventId = null,
  onSelectEvent,
  onMoveFreeEvent,
  onCanvasPlaceClick,
  placementMode = false,
}: BubbleOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const fixedBubbles = bubbles.filter((b) => b.event.position_type !== 'free');
  const freeBubbles = bubbles.filter((b) => b.event.position_type === 'free');
  const latestSpeakerColor = bubbles[bubbles.length - 1]?.speakerColor || null;

  function computePercent(clientX: number, clientY: number): { x: number; y: number } {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 50, y: 30 };
    const x = Math.max(4, Math.min(76, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(6, Math.min(78, ((clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!draggingId || !onMoveFreeEvent) return;
    const { x, y } = computePercent(e.clientX, e.clientY);
    onMoveFreeEvent(draggingId, x, y);
  }

  function handlePointerUp() {
    if (draggingId) setDraggingId(null);
  }

  function handleCanvasClick(e: React.MouseEvent) {
    if (!placementMode || !onCanvasPlaceClick) return;
    if ((e.target as HTMLElement).closest('[data-pg-bubble="true"]')) return;
    const { x, y } = computePercent(e.clientX, e.clientY);
    onCanvasPlaceClick(x, y);
  }

  function renderBubbleBody(bubble: ActiveOverlayBubble, isFree: boolean) {
    const isSelected = selectedEventId === bubble.event.id;
    const baseAnim = styleTheme === 'popup' ? 'animate-pg-pop' : 'animate-pg-glass';

    if (styleTheme === 'popup') {
      return (
        <div
          className={`${baseAnim} relative max-w-[330px] rounded-2xl border-2 bg-[#12121f]/95 px-4 py-2.5 text-white shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md ${
            isSelected ? 'ring-2 ring-white' : ''
          }`}
          style={{ borderColor: bubble.speakerColor }}
        >
          <div className="mb-1 flex items-center gap-1.5">
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#09090f]"
              style={{ backgroundColor: bubble.speakerColor }}
            >
              {bubble.speakerLabel}
            </span>
            {isFree && (
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Pop-Up
              </span>
            )}
          </div>
          <p className="text-[13.5px] font-medium leading-snug text-white">{bubble.event.text}</p>
          {isFree && (
            <div
              className="absolute -bottom-2 left-6 h-3.5 w-3.5 rotate-45 border-b-2 border-r-2 bg-[#12121f]"
              style={{ borderColor: bubble.speakerColor }}
            />
          )}
        </div>
      );
    }

    if (styleTheme === 'neon') {
      return (
        <div
          className={`${baseAnim} max-w-[360px] rounded-xl border bg-[#06060e]/85 px-4 py-2.5 text-white backdrop-blur-md ${
            isSelected ? 'ring-2 ring-white' : ''
          }`}
          style={{
            borderColor: `${bubble.speakerColor}aa`,
            boxShadow: `0 0 24px ${bubble.speakerColor}40, inset 0 0 12px ${bubble.speakerColor}15`,
          }}
        >
          <span
            className="mb-0.5 block font-mono text-[10px] font-bold uppercase tracking-[0.16em]"
            style={{ color: bubble.speakerColor }}
          >
            ▸ {bubble.speakerLabel}
          </span>
          <p className="text-[14px] font-medium leading-snug text-zinc-50">{bubble.event.text}</p>
        </div>
      );
    }

    if (styleTheme === 'minimal') {
      return (
        <div
          className={`${baseAnim} max-w-[440px] rounded-lg bg-black/75 px-3.5 py-2 text-white backdrop-blur-sm ${
            isSelected ? 'ring-2 ring-[#f5b942]' : ''
          }`}
        >
          <span className="mr-2 text-xs font-bold" style={{ color: bubble.speakerColor }}>
            {bubble.speakerLabel}:
          </span>
          <span className="text-[14px] leading-snug text-zinc-100">{bubble.event.text}</span>
        </div>
      );
    }

    // Default: Classic Glass
    return (
      <div
        className={`${baseAnim} max-w-[390px] rounded-xl border border-white/15 bg-[#0a0a14]/82 px-4 py-2.5 text-white shadow-[0_10px_30px_rgba(0,0,0,0.55)] backdrop-blur-xl ${
          isSelected ? 'ring-2 ring-[#f5b942]' : ''
        }`}
        style={{ borderLeft: `4px solid ${bubble.speakerColor}` }}
      >
        <div className="mb-0.5 flex items-center justify-between gap-3">
          <span
            className="text-[11px] font-bold uppercase tracking-[0.09em]"
            style={{ color: bubble.speakerColor }}
          >
            {bubble.speakerLabel}
          </span>
          {bubble.trackTitle && (
            <span className="truncate text-[10px] text-zinc-400">{bubble.trackTitle}</span>
          )}
        </div>
        <p className="text-[14px] leading-snug text-zinc-100">{bubble.event.text}</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onClick={handleCanvasClick}
      className={`absolute inset-0 z-20 overflow-hidden select-none ${
        placementMode
          ? 'cursor-crosshair bg-[#f5b942]/[0.04] ring-2 ring-inset ring-[#f5b942]/50'
          : draggingId
            ? 'cursor-grabbing'
            : 'pointer-events-none'
      }`}
    >
      {placementMode && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-[#f5b942]/60 bg-[#0a0a12]/90 px-3.5 py-1 text-xs font-semibold text-[#f5b942] shadow-lg backdrop-blur">
          Click anywhere on the frame to drop your Pop-Up bubble
        </div>
      )}

      {/* Free-positioned spatial Pop-Up bubbles */}
      <div className="absolute inset-0">
        {freeBubbles.map((b) => {
          const left = b.event.x_percent ?? 55;
          const top = b.event.y_percent ?? 20;
          return (
            <div
              key={b.event.id}
              data-pg-bubble="true"
              style={{ left: `${left}%`, top: `${top}%` }}
              onPointerDown={(e) => {
                if (!editable) return;
                e.stopPropagation();
                onSelectEvent?.(b.event.id);
                setDraggingId(b.event.id);
              }}
              className={`absolute ${
                editable ? 'pointer-events-auto cursor-grab active:cursor-grabbing' : 'pointer-events-none'
              }`}
              title={editable ? 'Drag to reposition Pop-Up bubble' : undefined}
            >
              {renderBubbleBody(b, true)}
            </div>
          );
        })}
      </div>

      {/* Fixed thoughts container (bottom third) */}
      <div
        className={`pointer-events-none absolute inset-x-0 flex flex-col items-start justify-end gap-2 px-5 ${
          silhouetteMode ? 'bottom-12' : 'bottom-5'
        }`}
      >
        {fixedBubbles.map((b) => (
          <div
            key={b.event.id}
            data-pg-bubble="true"
            onClick={(e) => {
              if (!editable) return;
              e.stopPropagation();
              onSelectEvent?.(b.event.id);
            }}
            className={editable ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'}
          >
            {renderBubbleBody(b, false)}
          </div>
        ))}
      </div>

      {/* MST3K Classic Theater Silhouette Row */}
      {silhouetteMode && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 overflow-hidden">
          <svg
            viewBox="0 0 1200 100"
            preserveAspectRatio="none"
            className="h-full w-full"
            aria-hidden="true"
          >
            {/* Empty theater seats row */}
            {Array.from({ length: 14 }).map((_, i) => (
              <rect
                key={i}
                x={i * 88 + 8}
                y="56"
                width="74"
                height="48"
                rx="14"
                fill="#040408"
              />
            ))}
            {/* Three iconic hecklers on the right side */}
            <g className={bubbles.length > 0 ? 'animate-silhouette-talk' : ''}>
              {/* Host 1 */}
              <circle cx="885" cy="40" r="17" fill="#030307" />
              <path d="M852 100 C854 62, 916 62, 918 100 Z" fill="#030307" />
              {/* Host 2 (tall robot-ish silhouette) */}
              <rect x="964" y="24" width="22" height="24" rx="8" fill="#030307" />
              <circle cx="975" cy="18" r="7" fill="#030307" />
              <path d="M944 100 C946 56, 1004 56, 1006 100 Z" fill="#030307" />
              {/* Host 3 (popcorn crown!) */}
              <circle cx="1062" cy="36" r="18" fill="#030307" />
              <path d="M1030 100 C1032 60, 1094 60, 1096 100 Z" fill="#030307" />
            </g>
            {/* Subtle backlight rim in active speaker's color */}
            {latestSpeakerColor && (
              <line
                x1="840"
                y1="98"
                x2="1110"
                y2="98"
                stroke={latestSpeakerColor}
                strokeWidth="4"
                opacity="0.75"
              />
            )}
          </svg>
        </div>
      )}
    </div>
  );
}
