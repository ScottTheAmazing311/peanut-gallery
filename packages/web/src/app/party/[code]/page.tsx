'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SPEAKER_PALETTE,
  calculateDriftCorrection,
  computeExpectedRoomTimeMs,
  msToTimestamp,
  normalizePartyCode,
  type BubbleStyle,
  type PartyAction,
  type WatchPartyRoom,
} from '@peanut-gallery/shared';
import { SHOWCASE_MOVIES, SHOWCASE_TRACKS, type RichTrack } from '@/lib/catalog';
import { getAllTracks, getLocalProfile } from '@/lib/store';
import { safeCopyText, safeRandomId } from '@/lib/id';
import { createClient as createSupabaseClient } from '@/lib/supabase/client';
import { useExtensionBridge } from '@/lib/extension-bridge';
import { CinemaReelCanvas } from '@/components/CinemaReelCanvas';
import { BubbleOverlay, type ActiveOverlayBubble } from '@/components/BubbleOverlay';
import { FloatingPipButton } from '@/components/FloatingPipButton';
import { MobileMovieOnTopView } from '@/components/MobileMovieOnTopView';
import { PartyJoinGuide } from '@/components/PartyJoinGuide';
import { PlexAutoSyncCard } from '@/components/PlexAutoSyncCard';
import { PlexStreamPicker } from '@/components/PlexStreamPicker';
import { IconCopy, IconExternal, IconPause, IconPlay, IconUpload } from '@/components/Icons';

export default function LiveWatchPartyRoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = normalizePartyCode(params.code || '');

  const [identity, setIdentity] = useState<{ id: string; name: string; color: string }>(() => ({
    id: 'pending',
    name: 'Viewer',
    color: SPEAKER_PALETTE[1],
  }));

  const [room, setRoom] = useState<WatchPartyRoom | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [partyEnded, setPartyEnded] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [syncStatus, setSyncStatus] = useState<{
    label: string;
    tone: 'good' | 'adjust' | 'paused';
  }>({
    label: 'Connecting...',
    tone: 'paused',
  });
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [durationMs, setDurationMs] = useState(60000);
  const [effectiveRate, setEffectiveRate] = useState(1);

  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [plexStreamTitle, setPlexStreamTitle] = useState<string | null>(null);
  const [showPlexPicker, setShowPlexPicker] = useState(false);
  const [movieOnTopMode, setMovieOnTopMode] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const suppressRemoteUntilRef = useRef<number>(0);
  const lastSequenceRef = useRef<number>(0);
  const realtimeChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof createSupabaseClient>>['channel']> | null>(null);

  const [allTracks, setAllTracks] = useState<RichTrack[]>(SHOWCASE_TRACKS);
  const [bubbleStyle, setBubbleStyle] = useState<BubbleStyle>('popup');
  const [silhouetteMode, setSilhouetteMode] = useState(true);
  const [liveInput, setLiveInput] = useState('');
  const [liveMode, setLiveMode] = useState<'fixed' | 'free'>('fixed');
  const [copiedCode, setCopiedCode] = useState(false);
  const [forceDemoReel, setForceDemoReel] = useState(false);
  const [hasCheckedIn, setHasCheckedIn] = useState(false);
  const [inviteMeta, setInviteMeta] = useState<{
    movie: string | null;
    service: string | null;
    host: string | null;
  }>({ movie: null, service: null, host: null });
  const [promptPipOnEnter, setPromptPipOnEnter] = useState(false);

  const {
    installed: extInstalled,
    tabs: extTabs,
    focusTab,
    joinPartyOnTab,
  } = useExtensionBridge();

  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTimeMs;
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;
  const clockOffsetRef = useRef(0);
  clockOffsetRef.current = clockOffsetMs;
  const lastAppliedAnchorRef = useRef(0);
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const hasCheckedInRef = useRef(hasCheckedIn);
  hasCheckedInRef.current = hasCheckedIn;
  const localVideoUrlRef = useRef(localVideoUrl);
  localVideoUrlRef.current = localVideoUrl;

  /**
   * Safely merges a Next.js server room snapshot with live Supabase Realtime state
   * so 4-second server heartbeats NEVER clobber newer playback, Plex participants,
   * or Realtime bubbles coming from Chrome Extension tabs!
   */
  const mergeServerRoom = useCallback(
    (prev: WatchPartyRoom | null, incoming: WatchPartyRoom): WatchPartyRoom => {
      if (!prev) return incoming;
      const now = Date.now();

      // Keep whichever playback anchor is strictly newer (never rewind to stale server playback!)
      const prevAnchor = prev.playback?.anchorServerTimeMs || 0;
      const incAnchor = incoming.playback?.anchorServerTimeMs || 0;
      const keepPrevPlayback =
        prevAnchor > incAnchor ||
        (prevAnchor === incAnchor && (prev.playback?.sequence || 0) > (incoming.playback?.sequence || 0));

      // Merge participants by id (preserve live extension members alongside server members)
      const pMap = new Map<string, WatchPartyRoom['participants'][number]>();
      for (const p of prev.participants) {
        if (now - (p.lastSeenMs || 0) < 25_000) {
          pMap.set(p.id, p);
        }
      }
      for (const p of incoming.participants) {
        const existing = pMap.get(p.id);
        if (!existing || (p.lastSeenMs || 0) >= (existing.lastSeenMs || 0)) {
          pMap.set(p.id, p);
        }
      }
      // Drop placeholder remote-host once a real host from extension/realtime is present
      const hasRealHost = Array.from(pMap.values()).some((p) => p.isHost && p.id !== 'remote-host');
      if (hasRealHost) pMap.delete('remote-host');

      // Merge live bubbles by id without losing Realtime bubbles
      const bMap = new Map<string, WatchPartyRoom['liveBubbles'][number]>();
      for (const b of prev.liveBubbles) bMap.set(b.id, b);
      for (const b of incoming.liveBubbles) bMap.set(b.id, b);
      const mergedBubbles = Array.from(bMap.values())
        .sort((a, b) => a.createdAtMs - b.createdAtMs)
        .slice(-60);

      return {
        ...incoming,
        playback: keepPrevPlayback ? prev.playback : incoming.playback,
        participants: Array.from(pMap.values()),
        liveBubbles: mergedBubbles,
      };
    },
    [],
  );

  const getDeviceServiceLabel = useCallback(() => {
    if (localVideoUrlRef.current) return 'Local video';
    if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
      return 'Mobile';
    }
    return 'Web Room';
  }, []);

  const announceRealtimePresence = useCallback(async () => {
    const ch = realtimeChannelRef.current;
    const id = identityRef.current;
    if (!ch || id.id === 'pending') return;
    if (!hasCheckedInRef.current && !id.name) return;

    const payload = {
      id: id.id,
      name: id.name || 'Guest',
      color: id.color || '#38E8D0',
      isHost: false,
      service: getDeviceServiceLabel(),
      videoTimeMs: Math.round(currentTimeRef.current),
      driftMs: 0,
    };
    try {
      await ch.track(payload);
    } catch {}
    try {
      ch.send({ type: 'broadcast', event: 'member_ping', payload });
    } catch {}
  }, [getDeviceServiceLabel]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  useEffect(() => {
    setAllTracks(getAllTracks());
    const urlParams = new URLSearchParams(window.location.search);
    const isSecondViewer = urlParams.get('guest') === '1';
    const movieQ = urlParams.get('movie');
    const serviceQ = urlParams.get('service');
    const hostQ = urlParams.get('host');
    setInviteMeta({ movie: movieQ, service: serviceQ, host: hostQ });

    if (isSecondViewer) {
      const guestNames = ['Mike', 'Elena', 'Devon', 'Alex', 'Sam'];
      const pickedName = guestNames[Math.floor(Math.random() * guestNames.length)];
      const pickedColor =
        SPEAKER_PALETTE[1 + Math.floor(Math.random() * (SPEAKER_PALETTE.length - 1))];
      setIdentity({
        id: safeRandomId('guest', 8),
        name: `${pickedName} (Viewer 2)`,
        color: pickedColor,
      });
      setHasCheckedIn(true);
      return;
    }

    try {
      const saved = window.sessionStorage.getItem('pg_party_identity');
      if (saved) {
        setIdentity(JSON.parse(saved));
        // Host who just created the room skips check-in; guests arriving fresh via link see the guided check-in
        if (!movieQ && !serviceQ) {
          setHasCheckedIn(true);
        }
        return;
      }
    } catch {}

    const profile = getLocalProfile();
    const id = safeRandomId('viewer', 8);
    const next = {
      id,
      name: profile?.display_name || '',
      color:
        profile?.accent_color ||
        SPEAKER_PALETTE[Math.floor(Math.random() * SPEAKER_PALETTE.length)],
    };
    setIdentity(next);
  }, []);

  const sendAction = useCallback(
    async (action: PartyAction) => {
      if (identity.id === 'pending') return;

      // Always attach a stable bubble ID before sending to BOTH Realtime and Local Hub so Chrome deduplicates cleanly
      const actionToSend =
        action.type === 'SEND_BUBBLE'
          ? {
              ...action,
              id: (action as { id?: string }).id || `web-live-${safeRandomId('', 10)}`,
            }
          : action;

      // Mirror playback & live bubbles onto Supabase Realtime so Chrome Extension tabs (Plex/Netflix) stay 100% synced!
      const rt = realtimeChannelRef.current;
      if (rt) {
        if (
          actionToSend.type === 'PLAY' ||
          actionToSend.type === 'PAUSE' ||
          actionToSend.type === 'SEEK' ||
          actionToSend.type === 'COUNTDOWN_START'
        ) {
          const now = Date.now() + clockOffsetRef.current;
          const nextSeq = lastSequenceRef.current + 1;
          const countdownEndsAtMs =
            actionToSend.type === 'COUNTDOWN_START'
              ? now + (actionToSend.countdownMs ?? 3000)
              : null;
          const baseTimeMs =
            actionToSend.type === 'COUNTDOWN_START'
              ? actionToSend.startFromMs
              : actionToSend.timeMs;
          const nextPlaying =
            actionToSend.type === 'PLAY' || actionToSend.type === 'COUNTDOWN_START'
              ? true
              : actionToSend.type === 'PAUSE'
                ? false
                : isPlayingRef.current;

          const nextPlayback = {
            isPlaying: nextPlaying,
            baseTimeMs,
            anchorServerTimeMs: countdownEndsAtMs ?? now,
            playbackRate: 1,
            countdownEndsAtMs,
            updatedBy: identity.id,
            updatedByName: identity.name || 'Guest',
            sequence: nextSeq,
          };

          lastAppliedAnchorRef.current = nextPlayback.anchorServerTimeMs;
          lastSequenceRef.current = nextSeq;
          setRoom((prev) => (prev ? { ...prev, playback: nextPlayback } : prev));

          rt.send({
            type: 'broadcast',
            event: 'sync_state',
            payload: nextPlayback,
          });
        } else if (actionToSend.type === 'SEND_BUBBLE' && actionToSend.text.trim()) {
          const bubbleId = (actionToSend as { id?: string }).id || `web-live-${safeRandomId('', 10)}`;
          rt.send({
            type: 'broadcast',
            event: 'live_bubble',
            payload: {
              id: bubbleId,
              senderId: identity.id,
              senderName: identity.name || 'Guest',
              senderColor: identity.color,
              text: actionToSend.text.trim(),
              videoTimeMs: actionToSend.videoTimeMs,
              durationMs: actionToSend.durationMs ?? 5500,
              positionType: actionToSend.positionType ?? 'fixed',
              xPercent: actionToSend.xPercent ?? null,
              yPercent: actionToSend.yPercent ?? null,
            },
          });
        }
      }

      try {
        const res = await fetch(`/api/party/${roomCode}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actorId: identity.id,
            actorName: identity.name || 'Guest',
            actorColor: identity.color,
            action: actionToSend,
          }),
        });
        const data = await res.json();
        if (data.error) {
          showToast(data.error);
        } else if (data.room) {
          if (typeof data.serverNowMs === 'number') {
            setClockOffsetMs(data.serverNowMs - Date.now());
          }
          setRoom((prev) => mergeServerRoom(prev, data.room));
        }
      } catch {}
    },
    [identity, roomCode, showToast, mergeServerRoom],
  );

  // Dedicated Supabase Realtime bridge keyed ONLY on roomCode so Check-In identity updates
  // never tear down and race the WebSocket subscription!
  useEffect(() => {
    if (!roomCode) return;
    const supabase = createSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    const ch = supabase.channel(`pg-party:${roomCode}`, {
      config: { broadcast: { self: false }, presence: { key: safeRandomId('rt', 8) } },
    });

    const mergeRemoteMember = (m: {
      id?: string;
      name?: string;
      color?: string;
      isHost?: boolean;
      service?: string;
      videoTimeMs?: number;
      driftMs?: number;
    }) => {
      if (!m?.id || m.id === identityRef.current.id) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const byId = new Map(prev.participants.map((p) => [p.id, p]));
        byId.set(m.id!, {
          id: m.id!,
          name: m.name || 'Friend',
          color: m.color || '#38E8D0',
          isHost: Boolean(m.isHost),
          isReady: true,
          videoTimeMs: m.videoTimeMs || 0,
          driftMs: m.driftMs || 0,
          service: m.service || 'Extension',
          lastSeenMs: Date.now(),
        });
        return { ...prev, participants: Array.from(byId.values()) };
      });
    };

    ch.on('broadcast', { event: 'sync_state' }, ({ payload }) => {
      if (!payload) return;
      const incomingAnchor = typeof payload.anchorServerTimeMs === 'number' ? payload.anchorServerTimeMs : Date.now();
      setRoom((prev) => {
        if (!prev) return prev;
        const prevAnchor = prev.playback?.anchorServerTimeMs || 0;
        if (incomingAnchor < prevAnchor && !payload.countdownEndsAtMs) {
          return prev;
        }
        return {
          ...prev,
          playback: {
            ...prev.playback,
            ...payload,
            anchorServerTimeMs: incomingAnchor,
            // Preserve silent beacon flag so periodic host sync doesn't spam toasts
            sequence: payload.isBeacon
              ? Math.max(prev.playback.sequence, payload.sequence || 1)
              : Math.max(prev.playback.sequence + 1, payload.sequence || 1),
          },
        };
      });
    })
      .on('broadcast', { event: 'live_bubble' }, ({ payload }) => {
        if (!payload?.text) return;
        const incomingId = payload.id || `rt-${Date.now()}`;
        const serverTs = Date.now() + clockOffsetRef.current;
        setRoom((prev) => {
          if (!prev) return prev;
          if (prev.liveBubbles.some((b) => b.id === incomingId)) return prev;
          return {
            ...prev,
            liveBubbles: [
              ...prev.liveBubbles.slice(-59),
              {
                id: incomingId,
                senderId: payload.senderId || 'ext',
                senderName: payload.senderName || 'Friend',
                senderColor: payload.senderColor || '#38E8D0',
                text: payload.text,
                videoTimeMs: payload.videoTimeMs || 0,
                durationMs: payload.durationMs || 5500,
                positionType: payload.positionType || 'fixed',
                xPercent: payload.xPercent ?? null,
                yPercent: payload.yPercent ?? null,
                createdAtMs: serverTs,
              },
            ],
          };
        });
      })
      .on('broadcast', { event: 'member_ping' }, ({ payload }) => {
        mergeRemoteMember(payload);
      })
      .on('broadcast', { event: 'party_ended' }, () => {
        setPartyEnded(true);
      })
      .on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState();
        for (const key of Object.keys(state)) {
          const entries = state[key] as unknown as Array<{
            id: string;
            name: string;
            color: string;
            isHost?: boolean;
            service?: string;
            videoTimeMs?: number;
            driftMs?: number;
          }>;
          const latest = entries?.[entries.length - 1];
          if (latest) mergeRemoteMember(latest);
        }
      })
      .subscribe(async (status) => {
        if (cancelled) return;
        if (status === 'SUBSCRIBED') {
          realtimeChannelRef.current = ch;
          await announceRealtimePresence();
          ch.send({ type: 'broadcast', event: 'request_snapshot', payload: {} });
        } else if (status === 'CLOSED' || status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
          // Auto-recover if iOS/Safari suspended the WebSocket after 30s in background
          window.setTimeout(() => {
            if (!cancelled) {
              try {
                ch.subscribe();
              } catch {}
            }
          }, 1500);
        }
      });

    const rtPing = window.setInterval(() => {
      announceRealtimePresence();
    }, 4000);

    const handleLeaveBroadcast = () => {
      const id = identityRef.current.id;
      if (id && id !== 'pending') {
        try {
          ch.send({ type: 'broadcast', event: 'member_leave', payload: { id } });
        } catch {}
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        announceRealtimePresence();
        try {
          ch.send({ type: 'broadcast', event: 'request_snapshot', payload: {} });
        } catch {}
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleLeaveBroadcast);

    return () => {
      cancelled = true;
      clearInterval(rtPing);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleLeaveBroadcast);
      handleLeaveBroadcast();
      if (realtimeChannelRef.current === ch) realtimeChannelRef.current = null;
      supabase.removeChannel(ch);
    };
  }, [roomCode, announceRealtimePresence]);

  // Re-announce immediately whenever user finishes Check-In or updates their name/color
  useEffect(() => {
    if (identity.id !== 'pending' && (hasCheckedIn || identity.name)) {
      announceRealtimePresence();
    }
  }, [identity, hasCheckedIn, announceRealtimePresence]);

  useEffect(() => {
    if (!roomCode || identity.id === 'pending') return;

    let closed = false;
    let eventSource: EventSource | null = null;
    const supabase = createSupabaseClient();

    async function connect() {
      let joinRes = await fetch(`/api/party/${roomCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intent: 'join',
          actorId: identity.id,
          actorName: identity.name || 'Guest',
          actorColor: identity.color,
          service: getDeviceServiceLabel(),
        }),
      });

      // If this room code originated in the Chrome Extension on Plex/Netflix, auto-bootstrap it locally so we can bridge via Supabase Realtime!
      if (joinRes.status === 404 && supabase) {
        const urlParams = new URLSearchParams(window.location.search);
        await fetch('/api/party', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: roomCode,
            movieTitle: urlParams.get('movie') || `Watch Party ${roomCode}`,
            trackId: null,
            hostId: 'remote-host',
            hostName: urlParams.get('host') || 'Host',
            hostColor: '#FF5E6C',
            controlMode: 'everyone',
            service: urlParams.get('service') || 'Stream',
          }),
        });
        joinRes = await fetch(`/api/party/${roomCode}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            intent: 'join',
            actorId: identity.id,
            actorName: identity.name || 'Guest',
            actorColor: identity.color,
            service: getDeviceServiceLabel(),
          }),
        });
      }

      if (joinRes.status === 404) {
        if (!closed) setNotFound(true);
        return;
      }

      const joinData = await joinRes.json();
      if (!closed && joinData.room) {
        if (typeof joinData.serverNowMs === 'number') {
          setClockOffsetMs(joinData.serverNowMs - Date.now());
        }
        setRoom((prev) => mergeServerRoom(prev, joinData.room));
      }

      if (closed) return;
      eventSource = new EventSource(`/api/party/${roomCode}?stream=1`);
      eventSource.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data) as {
            room?: WatchPartyRoom;
            closed?: boolean;
            serverNowMs: number;
          };
          if (payload.closed) {
            setPartyEnded(true);
            return;
          }
          if (typeof payload.serverNowMs === 'number') {
            setClockOffsetMs(payload.serverNowMs - Date.now());
          }
          if (payload.room) {
            setRoom((prev) => mergeServerRoom(prev, payload.room!));
          }
        } catch {}
      };
    }

    connect();

    const hb = window.setInterval(() => {
      sendAction({
        type: 'HEARTBEAT',
        videoTimeMs: Math.round(currentTimeRef.current),
        service: getDeviceServiceLabel(),
      });
    }, 3000);

    // Lightweight fallback poll so chat bubbles still arrive even if iOS suspends EventSource/WebSocket in background PiP
    const fallbackPoll = window.setInterval(async () => {
      if (closed) return;
      try {
        const res = await fetch(`/api/party/${roomCode}`, { cache: 'no-store' });
        if (res.status === 404) {
          setPartyEnded(true);
          return;
        }
        if (res.ok) {
          const d = (await res.json()) as { room?: WatchPartyRoom; serverNowMs?: number };
          if (typeof d.serverNowMs === 'number') {
            setClockOffsetMs(d.serverNowMs - Date.now());
          }
          if (d.room) {
            setRoom((prev) => mergeServerRoom(prev, d.room!));
          }
        }
      } catch {}
    }, 2000);

    const handleUnload = () => {
      navigator.sendBeacon?.(
        `/api/party/${roomCode}`,
        JSON.stringify({ intent: 'leave', actorId: identity.id }),
      );
    };
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      closed = true;
      clearInterval(hb);
      clearInterval(fallbackPoll);
      window.removeEventListener('beforeunload', handleUnload);
      eventSource?.close();
    };
  }, [roomCode, identity, localVideoUrl, sendAction, getDeviceServiceLabel, mergeServerRoom]);

  useEffect(() => {
    if (!room) return;
    const pb = room.playback;
    const serverNow = Date.now() + clockOffsetMs;
    const { expectedTimeMs, shouldPlay, countdownRemainingMs } = computeExpectedRoomTimeMs(
      pb,
      serverNow,
    );

    const isNewSequence = pb.sequence > lastSequenceRef.current;
    const isNewAnchor = pb.anchorServerTimeMs > lastAppliedAnchorRef.current;

    if (isNewSequence || isNewAnchor) {
      const prevSeq = lastSequenceRef.current;
      if (isNewSequence) lastSequenceRef.current = pb.sequence;
      if (isNewAnchor) lastAppliedAnchorRef.current = pb.anchorServerTimeMs;

      if (isNewSequence && prevSeq > 0 && pb.updatedBy !== identity.id) {
        if (pb.countdownEndsAtMs) {
          showToast(`${pb.updatedByName} started a 3-2-1 countdown`);
        } else if (pb.isPlaying) {
          showToast(`${pb.updatedByName} played at ${msToTimestamp(pb.baseTimeMs)}`);
        } else {
          showToast(`${pb.updatedByName} paused at ${msToTimestamp(pb.baseTimeMs)}`);
        }
      }

      suppressRemoteUntilRef.current = Date.now() + 500;
      setCurrentTimeMs(expectedTimeMs);
      setIsPlaying(shouldPlay);
      setEffectiveRate(pb.playbackRate);

      if (videoRef.current && localVideoUrl) {
        if (isNewSequence || Math.abs(videoRef.current.currentTime * 1000 - expectedTimeMs) > 1500) {
          videoRef.current.currentTime = expectedTimeMs / 1000;
        }
        videoRef.current.playbackRate = pb.playbackRate;
        if (shouldPlay) videoRef.current.play().catch(() => {});
        else videoRef.current.pause();
      }
    }

    setCountdownSec(countdownRemainingMs > 0 ? Math.min(3, Math.ceil(countdownRemainingMs / 1000)) : null);
  }, [room, clockOffsetMs, identity.id, localVideoUrl, showToast]);

  useEffect(() => {
    if (!room) return;
    const timer = window.setInterval(() => {
      const localNow = Date.now();
      setNowTickMs(localNow);
      const serverNow = localNow + clockOffsetMs;
      const { expectedTimeMs, shouldPlay, countdownRemainingMs } = computeExpectedRoomTimeMs(
        room.playback,
        serverNow,
      );

      if (countdownRemainingMs > 0) {
        const sec = Math.min(3, Math.ceil(countdownRemainingMs / 1000));
        setCountdownSec(sec);
        setIsPlaying(false);
        setCurrentTimeMs(expectedTimeMs);
        setSyncStatus({ label: `Starting in ${sec}...`, tone: 'adjust' });
        return;
      }

      if (countdownSec !== null) setCountdownSec(null);

      if (shouldPlay !== isPlayingRef.current) {
        setIsPlaying(shouldPlay);
        if (videoRef.current && localVideoUrl) {
          if (shouldPlay) videoRef.current.play().catch(() => {});
          else videoRef.current.pause();
        }
      }

      const correction = calculateDriftCorrection(
        currentTimeRef.current,
        expectedTimeMs,
        room.playback.playbackRate,
        shouldPlay,
      );

      if (!shouldPlay) {
        if (correction.action === 'hard_seek') {
          setCurrentTimeMs(expectedTimeMs);
          if (videoRef.current && localVideoUrl) videoRef.current.currentTime = expectedTimeMs / 1000;
        }
        setEffectiveRate(room.playback.playbackRate);
        setSyncStatus({ label: `Paused · ${room.playback.updatedByName}`, tone: 'paused' });
        return;
      }

      if (correction.action === 'hard_seek') {
        suppressRemoteUntilRef.current = Date.now() + 450;
        setCurrentTimeMs(expectedTimeMs);
        setEffectiveRate(room.playback.playbackRate);
        if (videoRef.current && localVideoUrl) {
          videoRef.current.currentTime = expectedTimeMs / 1000;
          videoRef.current.playbackRate = room.playback.playbackRate;
        }
        setSyncStatus({ label: 'Re-synced', tone: 'adjust' });
      } else if (correction.action === 'rate_nudge') {
        setEffectiveRate(correction.suggestedRate);
        if (videoRef.current && localVideoUrl) videoRef.current.playbackRate = correction.suggestedRate;
        setSyncStatus({ label: `Syncing (${correction.suggestedRate}x)`, tone: 'adjust' });
      } else {
        setEffectiveRate(room.playback.playbackRate);
        if (videoRef.current && localVideoUrl) videoRef.current.playbackRate = room.playback.playbackRate;
        setSyncStatus({
          label: `Synced (${correction.driftMs >= 0 ? '+' : ''}${correction.driftMs}ms)`,
          tone: 'good',
        });
      }
    }, 250);

    return () => clearInterval(timer);
  }, [room, clockOffsetMs, localVideoUrl, countdownSec]);

  useEffect(() => {
    if (localVideoUrl || !isPlaying) return;
    let last = performance.now();
    let raf = 0;
    const isLoopingDemo = forceDemoReel || Boolean(room?.trackId);
    const tick = (now: number) => {
      const delta = (now - last) * effectiveRate;
      last = now;
      setCurrentTimeMs((prev) =>
        isLoopingDemo && prev + delta >= durationMs ? 0 : prev + delta,
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [localVideoUrl, isPlaying, effectiveRate, durationMs, forceDemoReel, room?.trackId]);

  const activeTrack = useMemo(
    () => allTracks.find((t) => t.id === room?.trackId) || null,
    [allTracks, room?.trackId],
  );
  const activeMovie = useMemo(() => {
    if (activeTrack) return activeTrack.movie;
    return SHOWCASE_MOVIES.find((m) => m.tmdb_id === room?.movieTmdbId) || SHOWCASE_MOVIES[0];
  }, [activeTrack, room?.movieTmdbId]);

  const visibleBubbles = useMemo<ActiveOverlayBubble[]>(() => {
    const list: ActiveOverlayBubble[] = [];
    const nowServer = nowTickMs + clockOffsetMs;

    if (activeTrack) {
      const creatorMap = new Map(activeTrack.creators.map((c) => [c.id, c]));
      for (const ev of activeTrack.text_events) {
        if (currentTimeMs >= ev.timestamp_ms && currentTimeMs <= ev.timestamp_ms + ev.duration_ms) {
          const c = creatorMap.get(ev.creator_id);
          list.push({
            event: ev,
            speakerLabel: c?.speaker_label || 'Host',
            speakerColor: c?.color || '#e8a838',
          });
        }
      }
    }

    if (room) {
      for (const lb of room.liveBubbles) {
        const ageMs = nowServer - lb.createdAtMs;
        if (ageMs >= -2500 && ageMs <= lb.durationMs + 500) {
          list.push({
            event: {
              id: lb.id,
              track_id: room.code,
              creator_id: lb.senderId,
              timestamp_ms: lb.videoTimeMs,
              duration_ms: lb.durationMs,
              text: lb.text,
              position_type: lb.positionType,
              xPercent: lb.xPercent,
              yPercent: lb.yPercent,
              x_percent: lb.xPercent,
              y_percent: lb.yPercent,
              created_at: new Date(lb.createdAtMs).toISOString(),
            } as ActiveOverlayBubble['event'],
            speakerLabel: lb.senderName,
            speakerColor: lb.senderColor,
          });
        }
      }
    }

    return list;
  }, [activeTrack, room, currentTimeMs, clockOffsetMs, nowTickMs]);

  const isHost = room?.hostId === identity.id;
  const canControl = room?.controlMode === 'everyone' || isHost;

  function handlePlayPause() {
    if (!canControl) {
      showToast('Host-only controls active');
      return;
    }
    if (isPlaying) {
      sendAction({ type: 'PAUSE', timeMs: Math.round(currentTimeMs) });
    } else {
      sendAction({
        type: 'PLAY',
        timeMs: Math.round(currentTimeMs),
        playbackRate: room?.playback.playbackRate || 1,
      });
    }
  }

  function handleSeek(targetMs: number) {
    if (!canControl) {
      showToast('Host-only controls active');
      return;
    }
    const useDurationCap = Boolean(localVideoUrl) || forceDemoReel || Boolean(room?.trackId);
    const clamped = useDurationCap
      ? Math.max(0, Math.min(durationMs, Math.round(targetMs)))
      : Math.max(0, Math.round(targetMs));
    setCurrentTimeMs(clamped);
    sendAction({ type: 'SEEK', timeMs: clamped });
  }

  function handleCountdownStart() {
    if (!canControl) {
      showToast('Host-only controls active');
      return;
    }
    sendAction({
      type: 'COUNTDOWN_START',
      startFromMs: Math.round(currentTimeMs),
      countdownMs: 3000,
    });
  }

  function handleSendLiveBubble(e: React.FormEvent) {
    e.preventDefault();
    const text = liveInput.trim();
    if (!text) return;
    sendAction({
      type: 'SEND_BUBBLE',
      text,
      videoTimeMs: Math.round(currentTimeMs),
      positionType: liveMode,
      xPercent: liveMode === 'free' ? Math.round(16 + Math.random() * 58) : null,
      yPercent: liveMode === 'free' ? Math.round(14 + Math.random() * 44) : null,
    });
    setLiveInput('');
  }

  async function copyInvite() {
    const q = new URLSearchParams();
    const mTitle = linkedStreamTab?.title || inviteMeta.movie || room?.movieTitle;
    if (mTitle) q.set('movie', mTitle);
    const svc = linkedStreamTab?.service || inviteMeta.service;
    if (svc) q.set('service', svc);
    if (room?.hostName) q.set('host', room.hostName);
    const url = `${window.location.origin}/party/${roomCode}?${q.toString()}`;

    if (typeof navigator !== 'undefined' && navigator.share && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      try {
        await navigator.share({
          title: `Watch ${mTitle || 'a movie'} with me`,
          text: `Join my Peanut Gallery Watch Party (Room ${roomCode})`,
          url,
        });
        return;
      } catch {
        // User cancelled or share unsupported — fall back to clipboard copy
      }
    }

    await safeCopyText(url);
    setCopiedCode(true);
    showToast('Invite link copied — send it to your phone or friends!');
    setTimeout(() => setCopiedCode(false), 1800);
  }

  async function handleCompleteCheckIn(opts: {
    name: string;
    color: string;
    viewingMode: 'movie_on_top' | 'second_screen' | 'pip' | 'extension_tab';
    attachTabId?: number;
  }) {
    const updated = {
      id: identity.id === 'pending' ? safeRandomId('viewer', 8) : identity.id,
      name: opts.name,
      color: opts.color,
    };
    try {
      window.sessionStorage.setItem('pg_party_identity', JSON.stringify(updated));
    } catch {}
    setIdentity(updated);
    setHasCheckedIn(true);

    if (opts.viewingMode === 'extension_tab' && typeof opts.attachTabId === 'number') {
      try {
        await joinPartyOnTab(opts.attachTabId, {
          code: roomCode,
          name: updated.name,
          color: updated.color,
        });
        showToast(`Connected your browser video tab to room ${roomCode}`);
      } catch {
        showToast('Could not attach to that tab — try refreshing it');
      }
    } else if (opts.viewingMode === 'movie_on_top') {
      setMovieOnTopMode(true);
    } else if (opts.viewingMode === 'pip') {
      setPromptPipOnEnter(true);
    }
  }

  async function handleEndParty() {
    const rt = realtimeChannelRef.current;
    if (rt) {
      try {
        rt.send({ type: 'broadcast', event: 'party_ended', payload: { endedBy: identity.name } });
      } catch {}
    }
    try {
      await fetch(`/api/party/${roomCode}`, { method: 'DELETE' });
    } catch {}
    router.push('/party');
  }

  if (partyEnded) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-semibold text-[#f5f2eb]">Watch party {roomCode} ended</h1>
        <p className="mt-2 text-xs text-[#8e8c87]">This room has been closed.</p>
        <Link
          href="/party"
          className="mt-5 inline-block rounded-lg bg-[#f5f2eb] px-4 py-2 text-xs font-semibold text-[#0b0b0d] hover:bg-[#e8a838]"
        >
          Back to Watch Party
        </Link>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-semibold text-[#f5f2eb]">Room {roomCode} not found</h1>
        <Link href="/party" className="mt-4 inline-block text-sm text-[#e8a838] hover:underline">
          Back to Watch Party
        </Link>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-24 text-center text-sm text-[#8e8c87]">
        Connecting to room {roomCode}...
      </main>
    );
  }

  const progressPct = durationMs > 0 ? Math.min(100, (currentTimeMs / durationMs) * 100) : 0;
  const linkedStreamTab =
    extTabs.find((t) => t.partyCode === room.code) ||
    (!room.trackId && extTabs.length > 0 ? extTabs[0] : null);
  const showCompanionStage = !localVideoUrl && !forceDemoReel && (Boolean(linkedStreamTab) || !room.trackId);
  const displayMovieTitle = plexStreamTitle || linkedStreamTab?.title || inviteMeta.movie || room.movieTitle;

  // Guided Check-In screen for guests arriving via a shared link (especially on mobile!)
  if (!hasCheckedIn && room.hostId !== identity.id) {
    return (
      <PartyJoinGuide
        roomCode={room.code}
        movieTitle={displayMovieTitle}
        hostName={inviteMeta.host || room.hostName}
        serviceHint={inviteMeta.service}
        streamingUrl={room.streamingUrl}
        roomTimeMs={currentTimeMs}
        roomIsPlaying={isPlaying}
        participantCount={Math.max(1, room.participants.length)}
        initialName={identity.name}
        initialColor={identity.color}
        detectedTabs={extTabs}
        extensionInstalled={extInstalled}
        onJoinRoom={handleCompleteCheckIn}
      />
    );
  }

  // Full-viewport "Movie-on-Top" mobile theater layout (park Plex/Netflix PiP at top, chat & reply below!)
  if (movieOnTopMode) {
    return (
      <MobileMovieOnTopView
        room={room}
        movieTitle={displayMovieTitle}
        currentTimeMs={currentTimeMs}
        isPlaying={isPlaying}
        countdownSec={countdownSec}
        visibleBubbles={visibleBubbles}
        identityName={identity.name || 'Guest'}
        liveInput={liveInput}
        liveMode={liveMode}
        onChangeInput={setLiveInput}
        onChangeMode={setLiveMode}
        onSendLiveBubble={handleSendLiveBubble}
        onPlayPause={handlePlayPause}
        onSeekBy={(deltaMs) => handleSeek(currentTimeRef.current + deltaMs)}
        onCountdownStart={handleCountdownStart}
        onExit={() => setMovieOnTopMode(false)}
      />
    );
  }

  return (
    <main className="mx-auto max-w-[1380px] px-4 pb-20 pt-6 sm:px-6">
      {/* Clean Header Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Link href="/party" className="text-[#8e8c87] hover:text-[#f5f2eb]">
            ← Lobby
          </Link>
          <span className="text-[#2e2e36]">/</span>
          <button
            type="button"
            onClick={copyInvite}
            className="inline-flex items-center gap-2 rounded-md bg-[#f5f2eb] px-3 py-1.5 text-xs font-semibold text-[#0b0b0d] transition-colors hover:bg-[#e8a838]"
          >
            <IconCopy />
            <span>{copiedCode ? 'Link copied!' : `Share link (${room.code})`}</span>
          </button>

          <span className="inline-flex items-center gap-1.5 text-[#a6a39d]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                syncStatus.tone === 'good'
                  ? 'bg-emerald-400'
                  : syncStatus.tone === 'adjust'
                    ? 'bg-[#e8a838]'
                    : 'bg-[#6e6c67]'
              }`}
            />
            {syncStatus.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMovieOnTopMode(true)}
            className="inline-flex items-center rounded-md border border-[#2a2a32] px-3 py-1.5 font-medium text-[#f5f2eb] transition-colors hover:border-[#e8a838] hover:text-[#e8a838]"
            title="Park your Plex/Netflix iOS PiP movie at the top of your screen and chat + reply underneath"
          >
            Movie on top
          </button>
          <button
            type="button"
            onClick={() => setShowPlexPicker((v) => !v)}
            className={`inline-flex items-center rounded-md border px-3 py-1.5 font-medium transition-colors ${
              plexStreamTitle
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                : 'border-[#2a2a32] text-[#f5f2eb] hover:border-[#e8a838]'
            }`}
            title="Stream a movie directly from your Plex server inside Peanut Gallery with transparent bubbles"
          >
            {plexStreamTitle ? 'Change Plex movie' : 'Play from Plex'}
          </button>
          <FloatingPipButton
            title={`${linkedStreamTab ? linkedStreamTab.title : displayMovieTitle}`}
            subtitle="Tap Play on PiP to sync everyone"
            participants={room.participants.map((p) => ({
              id: p.id,
              name: p.name,
              color: p.color,
            }))}
            currentTimeMs={currentTimeMs}
            isPlaying={isPlaying}
            countdownSec={countdownSec}
            bubbles={visibleBubbles}
            onTogglePlay={handlePlayPause}
            onSetPlaying={(playing) => {
              if (!canControl) return;
              if (playing) {
                sendAction({
                  type: 'PLAY',
                  timeMs: Math.round(currentTimeRef.current),
                  playbackRate: room?.playback.playbackRate || 1,
                });
              } else {
                sendAction({ type: 'PAUSE', timeMs: Math.round(currentTimeRef.current) });
              }
            }}
            onSeekBy={(deltaMs) => handleSeek(currentTimeRef.current + deltaMs)}
            onCountdownStart={handleCountdownStart}
            onSendMessage={(text, isReaction) =>
              sendAction({
                type: 'SEND_BUBBLE',
                text,
                videoTimeMs: Math.round(currentTimeMs),
                positionType: isReaction ? 'free' : liveMode,
                isReaction,
                durationMs: isReaction ? 2600 : 5500,
              })
            }
          />
          {room.streamingUrl && (
            <a
              href={room.streamingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2a2a32] px-3 py-1.5 text-[#f5f2eb] hover:border-[#444450]"
            >
              Open stream <IconExternal />
            </a>
          )}
          <a
            href={`/party/${room.code}?guest=1`}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1.5 rounded-md border border-[#2a2a32] px-3 py-1.5 text-[#f5f2eb] hover:border-[#444450] sm:inline-flex"
          >
            Open 2nd viewer <IconExternal />
          </a>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#232329] px-3 py-1.5 text-[#a6a39d] hover:text-[#f5f2eb]">
            <IconUpload />
            Local video
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
                setLocalVideoUrl(URL.createObjectURL(file));
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleEndParty}
            className="inline-flex items-center rounded-md border border-[#2a2a32] px-3 py-1.5 text-[#a6a39d] transition-colors hover:border-red-500/40 hover:text-red-400"
          >
            End party
          </button>
        </div>
      </div>

      {showPlexPicker && (
        <PlexStreamPicker
          onClose={() => setShowPlexPicker(false)}
          onSelectStream={(stream) => {
            if (localVideoUrl?.startsWith('blob:')) URL.revokeObjectURL(localVideoUrl);
            setVideoError(null);
            setLocalVideoUrl(stream.url);
            setPlexStreamTitle(stream.title);
            if (stream.durationMs > 0) setDurationMs(stream.durationMs);
            setShowPlexPicker(false);
            showToast(`Loading ${stream.title} from Plex (${stream.mode.toUpperCase()})...`);
          }}
        />
      )}

      {videoError && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
          <span>{videoError}</span>
          <button
            type="button"
            onClick={() => {
              setVideoError(null);
              setLocalVideoUrl(null);
              setPlexStreamTitle(null);
            }}
            className="text-[#f5f2eb] underline"
          >
            Unload
          </button>
        </div>
      )}

      {promptPipOnEnter && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e8a838]/40 bg-[#1a1813] px-4 py-2.5 text-xs">
          <span className="text-[#f5f2eb]">
            Tap <strong>Float PiP window</strong> above, then switch into your movie app so bubbles hover in the corner.
          </span>
          <button
            type="button"
            onClick={() => setPromptPipOnEnter(false)}
            className="text-[#8e8c87] hover:text-[#f5f2eb]"
          >
            Got it
          </button>
        </div>
      )}

      {toast && (
        <div className="mb-3 rounded-lg border border-[#2a2a32] bg-[#16161b] px-3.5 py-2 text-xs text-[#e8a838]">
          {toast}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Player Column */}
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden rounded-xl border border-[#232329] bg-black">
            <div className="relative aspect-video w-full bg-black">
              {localVideoUrl ? (
                <video
                  ref={videoRef}
                  src={localVideoUrl}
                  playsInline
                  controls
                  className="h-full w-full object-contain"
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    const dur = v.duration;
                    if (Number.isFinite(dur) && dur > 0) setDurationMs(dur * 1000);
                    // Snap newly loaded Plex/local video straight to the live Watch Party timestamp!
                    const targetSec = currentTimeRef.current / 1000;
                    if (targetSec > 1 && (!Number.isFinite(dur) || targetSec < dur)) {
                      suppressRemoteUntilRef.current = Date.now() + 800;
                      v.currentTime = targetSec;
                    }
                    if (isPlayingRef.current) {
                      v.play().catch(() => {});
                    }
                  }}
                  onError={() => {
                    setVideoError(
                      plexStreamTitle
                        ? 'Could not play this Plex stream in this browser. On iPhone/Mac Safari use HLS mode; on Chrome desktop pick Direct Play for MP4 or watch in app.plex.tv with the extension.'
                        : 'Could not load video file.',
                    );
                  }}
                  onTimeUpdate={(e) => setCurrentTimeMs(e.currentTarget.currentTime * 1000)}
                  onPlay={() => {
                    if (Date.now() > suppressRemoteUntilRef.current && canControl) {
                      sendAction({ type: 'PLAY', timeMs: Math.round(currentTimeRef.current) });
                    }
                  }}
                  onPause={() => {
                    if (Date.now() > suppressRemoteUntilRef.current && canControl) {
                      sendAction({ type: 'PAUSE', timeMs: Math.round(currentTimeRef.current) });
                    }
                  }}
                  onSeeked={(e) => {
                    if (Date.now() > suppressRemoteUntilRef.current && canControl) {
                      sendAction({ type: 'SEEK', timeMs: Math.round(e.currentTarget.currentTime * 1000) });
                    }
                  }}
                />
              ) : showCompanionStage ? (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#0f0f13] px-5 py-6 text-center">
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#2a2a32] bg-[#16161b] px-3 py-1 text-xs text-[#a6a39d]">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    {linkedStreamTab ? `Synced with ${linkedStreamTab.service}` : 'Second-screen companion'}
                  </div>

                  <h2 className="mt-3 max-w-lg text-lg font-semibold text-[#f5f2eb] sm:text-2xl">
                    {displayMovieTitle}
                  </h2>

                  <div className="mt-2 font-mono text-3xl font-semibold tracking-tight text-[#e8a838] sm:text-4xl">
                    {msToTimestamp(currentTimeMs)}
                  </div>

                  {/* Live active bubbles right inside the second-screen stage! */}
                  {visibleBubbles.length > 0 ? (
                    <div className="mt-4 w-full max-w-md space-y-2 text-left">
                      {visibleBubbles.slice(-2).map((b) => (
                        <div
                          key={b.event.id}
                          className="rounded-lg border border-[#232329] bg-[#141418] px-3.5 py-2.5"
                          style={{ borderLeft: `3px solid ${b.speakerColor}` }}
                        >
                          <div
                            className="text-[10px] font-bold uppercase tracking-wider"
                            style={{ color: b.speakerColor }}
                          >
                            {b.speakerLabel}
                          </div>
                          <div className="mt-0.5 text-sm text-[#f5f2eb]">{b.event.text}</div>
                        </div>
                      ))}
                    </div>
                  ) : !isPlaying && currentTimeMs < 2000 ? (
                    <p className="mt-2 max-w-md text-xs leading-relaxed text-[#8e8c87]">
                      {linkedStreamTab
                        ? `Playing in your ${linkedStreamTab.service} tab. Press C on ${linkedStreamTab.service} to chat in fullscreen, or chat from here.`
                        : 'Queue your movie and hit Play or 3-2-1 Sync Start together.'}
                    </p>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
                    {linkedStreamTab && (
                      <button
                        type="button"
                        onClick={() => focusTab(linkedStreamTab.tabId)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#f5f2eb] px-3.5 py-1.5 font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
                      >
                        Jump to {linkedStreamTab.service} tab <IconExternal />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setForceDemoReel(true)}
                      className="hidden rounded-lg border border-[#2a2a32] px-3 py-1.5 text-[#8e8c87] hover:text-[#f5f2eb] sm:inline-flex"
                    >
                      Demo reel
                    </button>
                  </div>
                </div>
              ) : (
                <CinemaReelCanvas
                  theme={activeMovie.reelTheme}
                  movieTitle={room.movieTitle}
                  currentTimeMs={currentTimeMs}
                  isPlaying={isPlaying}
                />
              )}

              {!showCompanionStage && (
                <BubbleOverlay
                  bubbles={visibleBubbles}
                  styleTheme={bubbleStyle}
                  silhouetteMode={silhouetteMode}
                />
              )}

              {countdownSec !== null && (
                <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm">
                  <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#e8a838] bg-[#0b0b0d]/90">
                    <span className="font-mono text-6xl font-semibold text-[#f5f2eb]">
                      {countdownSec}
                    </span>
                  </div>
                  <p className="mt-3 text-xs uppercase tracking-[0.2em] text-[#a6a39d]">
                    Syncing playback
                  </p>
                </div>
              )}
            </div>

            {/* Transport */}
            <div className="border-t border-[#1e1e23] bg-[#111114] px-4 pb-3.5 pt-3">
              {(localVideoUrl || !showCompanionStage) && (
                <div
                  className="relative mb-3 h-3 cursor-pointer py-1"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    handleSeek(ratio * durationMs);
                  }}
                >
                  <div className="relative h-1 w-full rounded-full bg-[#26262e]">
                    <div
                      className="h-full rounded-full bg-[#e8a838]"
                      style={{ width: `${progressPct}%` }}
                    />
                    <div
                      className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f5f2eb]"
                      style={{ left: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#f5f2eb] text-[#0b0b0d] hover:bg-[#e8a838]"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? <IconPause size={13} /> : <IconPlay size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSeek(currentTimeMs - 5000)}
                    className="rounded-md border border-[#232329] px-2 py-1 font-mono text-xs text-[#c4c1ba] hover:text-[#f5f2eb]"
                  >
                    -5s
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSeek(currentTimeMs + 5000)}
                    className="rounded-md border border-[#232329] px-2 py-1 font-mono text-xs text-[#c4c1ba] hover:text-[#f5f2eb]"
                  >
                    +5s
                  </button>
                  <button
                    type="button"
                    onClick={handleCountdownStart}
                    className="rounded-md bg-[#e8a838] px-3 py-1 text-xs font-medium text-[#0b0b0d] hover:brightness-110"
                  >
                    3-2-1 Sync Start
                  </button>
                  <span className="ml-1 font-mono text-xs text-[#a6a39d]">
                    {localVideoUrl || !showCompanionStage
                      ? `${msToTimestamp(currentTimeMs)} / ${msToTimestamp(durationMs)}`
                      : msToTimestamp(currentTimeMs)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={room.trackId || ''}
                    onChange={(e) => sendAction({ type: 'SET_TRACK', trackId: e.target.value || null })}
                    className="max-w-[180px] rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1 text-xs text-[#c4c1ba] outline-none"
                  >
                    <option value="">Live chat only</option>
                    {allTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>

                  <select
                    value={bubbleStyle}
                    onChange={(e) => setBubbleStyle(e.target.value as BubbleStyle)}
                    className="rounded-md border border-[#232329] bg-[#0b0b0d] px-2 py-1 text-xs text-[#c4c1ba] outline-none"
                  >
                    <option value="popup">Pop-Up</option>
                    <option value="glass">Glass</option>
                    <option value="minimal">Minimal</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setSilhouetteMode((s) => !s)}
                    className={`rounded-md px-2 py-1 text-xs ${
                      silhouetteMode ? 'text-[#e8a838]' : 'text-[#8e8c87]'
                    }`}
                  >
                    Silhouettes
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Live Chat Bar */}
          <form
            onSubmit={handleSendLiveBubble}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#232329] bg-[#131316] p-3"
          >
            <select
              value={liveMode}
              onChange={(e) => setLiveMode(e.target.value as 'fixed' | 'free')}
              className="rounded-lg border border-[#232329] bg-[#0b0b0d] px-2.5 py-2 text-xs text-[#c4c1ba] outline-none"
            >
              <option value="fixed">Bottom</option>
              <option value="free">Pop-Up</option>
            </select>
            <input
              type="text"
              value={liveInput}
              onChange={(e) => setLiveInput(e.target.value)}
              placeholder={`Say something over the movie as ${identity.name}...`}
              className="min-w-[180px] flex-1 rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] placeholder-[#5c5a55] outline-none focus:border-[#444450]"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#f5f2eb] px-4 py-2 text-xs font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
            >
              Send
            </button>
          </form>
        </div>

        {/* Audience & Feed Column */}
        <aside className="flex flex-col gap-4 xl:col-span-4">
          <div className="rounded-xl border border-[#232329] bg-[#131316] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
                Audience ({room.participants.length})
              </h2>
              {isHost && (
                <button
                  type="button"
                  onClick={() =>
                    sendAction({
                      type: 'SET_CONTROL_MODE',
                      controlMode: room.controlMode === 'everyone' ? 'host_only' : 'everyone',
                    })
                  }
                  className="text-xs text-[#a6a39d] hover:text-[#f5f2eb]"
                >
                  {room.controlMode === 'everyone' ? 'Shared controls' : 'Host only'}
                </button>
              )}
            </div>

            <div className="divide-y divide-[#1d1d22]">
              {room.participants.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="font-medium text-[#f5f2eb]">{p.name}</span>
                    {p.isHost && <span className="text-[10px] text-[#e8a838]">Host</span>}
                  </div>
                  <div className="font-mono text-[11px] text-[#8e8c87]">
                    {msToTimestamp(p.videoTimeMs)}{' '}
                    <span className="text-[#6e6c67]">
                      ({p.driftMs >= 0 ? `+${p.driftMs}` : p.driftMs}ms)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <PlexAutoSyncCard
            onPlexStateChange={({ timeMs, kind }) => {
              if (!canControl) return;
              if (kind === 'play') {
                sendAction({
                  type: 'PLAY',
                  timeMs: Math.round(timeMs),
                  playbackRate: 1,
                });
              } else if (kind === 'pause') {
                sendAction({ type: 'PAUSE', timeMs: Math.round(timeMs) });
              } else if (kind === 'seek') {
                sendAction({ type: 'SEEK', timeMs: Math.round(timeMs) });
              }
            }}
          />

          <div className="flex h-[340px] flex-col overflow-hidden rounded-xl border border-[#232329] bg-[#131316]">
            <div className="flex items-center justify-between border-b border-[#1d1d22] px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8e8c87]">
                Room feed
              </h2>
              <span className="font-mono text-[11px] text-[#6e6c67]">{room.liveBubbles.length}</span>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {room.liveBubbles.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#6e6c67]">
                  Messages sent here pop directly over everyone&apos;s movie.
                </p>
              ) : (
                [...room.liveBubbles].reverse().map((b) => (
                  <div key={b.id} className="rounded-lg bg-[#0e0e11] px-3 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium" style={{ color: b.senderColor }}>
                        {b.senderName}
                      </span>
                      <span className="font-mono text-[#6e6c67]">{msToTimestamp(b.videoTimeMs)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#e7e4dd]">{b.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
