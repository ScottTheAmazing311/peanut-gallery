import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  OVERLAY_Z_INDEX,
  SPEAKER_PALETTE,
  calculateDriftCorrection,
  computeExpectedRoomTimeMs,
  generatePartyCode,
  msToTimestamp,
  normalizePartyCode,
  type PartyControlMode,
  type PartyPlaybackState,
} from '@peanut-gallery/shared';
import { getSupabase } from '../shared/api-client';
import { buildPartyInviteUrl } from '../shared/config';
import type { OverlayRenderer } from './overlay-renderer';

export interface ExtensionPartyMember {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  service: string;
  videoTimeMs: number;
  driftMs: number;
  inAdBreak?: boolean;
}

export interface ExtensionPartyStatus {
  connected: boolean;
  code: string | null;
  isHost: boolean;
  controlMode: PartyControlMode;
  memberName: string;
  memberColor: string;
  members: ExtensionPartyMember[];
  syncLabel: string;
  driftMs: number;
  behindMs: number;
  inAdBreak: boolean;
  countdownSec: number | null;
}

interface RecentChatItem {
  id: string;
  senderName: string;
  senderColor: string;
  text: string;
  timeLabel: string;
}

function isNetflixHost(): boolean {
  return location.hostname.toLowerCase().includes('netflix.com');
}

let netflixBridgeInjected = false;
function ensureNetflixBridgeInjected(): void {
  if (netflixBridgeInjected || !isNetflixHost()) return;
  netflixBridgeInjected = true;
  try {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('netflix-bridge.js');
    script.async = false;
    (document.head || document.documentElement).appendChild(script);
    script.onload = () => script.remove();
  } catch {}
}

function detectStreamingService(): string {
  const host = location.hostname.toLowerCase();
  const title = (document.title || '').toLowerCase();
  if (host.includes('plex') || location.port === '32400' || title.includes('plex')) return 'Plex';
  if (host.includes('netflix')) return 'Netflix';
  if (host.includes('youtube')) return 'YouTube';
  if (host.includes('disneyplus')) return 'Disney+';
  if (host.includes('hulu')) return 'Hulu';
  if (host.includes('primevideo') || host.includes('amazon')) return 'Prime Video';
  if (host.includes('max.com') || host.includes('hbomax')) return 'Max';
  if (host.includes('apple')) return 'Apple TV+';
  if (host.includes('peacock')) return 'Peacock';
  if (host.includes('paramount')) return 'Paramount+';
  if (host.includes('jellyfin') || location.port === '8096') return 'Jellyfin';
  if (host.includes('localhost') || host.includes('127.0.0.1')) return 'Web Hub';
  return host;
}

function callNetflixMainPlayer(
  action: 'SEEK' | 'PLAY' | 'PAUSE',
  timeMs?: number,
): Promise<boolean> {
  ensureNetflixBridgeInjected();
  return new Promise((resolve) => {
    const requestId = `nf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMsg);
      resolve(false);
    }, 350);

    function onMsg(event: MessageEvent) {
      if (event.source !== window) return;
      const d = event.data;
      if (!d || d.source !== 'pg-netflix-main' || d.requestId !== requestId) return;
      clearTimeout(timeout);
      window.removeEventListener('message', onMsg);
      resolve(Boolean(d.handled));
    }

    window.addEventListener('message', onMsg);
    window.postMessage(
      {
        source: 'pg-content',
        target: 'pg-netflix-main',
        requestId,
        action,
        timeMs,
      },
      '*',
    );
  });
}

export class WatchPartyClient {
  private channel: RealtimeChannel | null = null;
  private getVideo: () => HTMLVideoElement | null;
  private renderer: OverlayRenderer;

  private memberId: string = `ext-${crypto.randomUUID().slice(0, 8)}`;
  private memberName = 'Viewer';
  private memberColor: string = SPEAKER_PALETTE[0];
  private roomCode: string | null = null;
  private isHost = false;
  private controlMode: PartyControlMode = 'everyone';
  private playback: PartyPlaybackState | null = null;
  private members: ExtensionPartyMember[] = [];
  private remotePings = new Map<string, ExtensionPartyMember & { lastSeenMs: number }>();
  private knownMemberIds = new Set<string>();
  private customPosBySender = new Map<string, { xPercent: number; yPercent: number }>();
  private syncLabel = 'Not in a party';
  private driftMs = 0;
  private behindMs = 0;
  private inAdBreak = false;
  private pendingCatchUpAfterSnapshot = false;
  private countdownSec: number | null = null;

  private suppressOutboundUntil = 0;
  private driftInterval: number | null = null;
  private hubPullInterval: number | null = null;
  private seenBubbleIds = new Set<string>();

  // On-video HUD & interactive chat bar (works in fullscreen!)
  private hudEl: HTMLDivElement | null = null;
  private chatDrawerEl: HTMLDivElement | null = null;
  private membersStripEl: HTMLDivElement | null = null;
  private chatLogEl: HTMLDivElement | null = null;
  private chatInputEl: HTMLInputElement | null = null;
  private adToggleBtnEl: HTMLButtonElement | null = null;
  private catchUpDrawerBtnEl: HTMLButtonElement | null = null;
  private chatMode: 'fixed' | 'free' = 'fixed';
  private chatOpen = false;
  private chatOnlyMode = false;
  private hasPinnedTarget = false;
  private crosshairVisible = false;
  private crosshairHideTimer: number | null = null;
  private targetXPercent = 50;
  private targetYPercent = 28;
  private crosshairEl: HTMLDivElement | null = null;
  private crosshairBtnEl: HTMLButtonElement | null = null;
  private modeBtnEl: HTMLButtonElement | null = null;
  private expandedPanelEl: HTMLDivElement | null = null;
  private caretBtnEl: HTMLButtonElement | null = null;
  private recentChats: RecentChatItem[] = [];
  private countdownEl: HTMLDivElement | null = null;

  constructor(getVideo: () => HTMLVideoElement | null, renderer: OverlayRenderer) {
    this.getVideo = getVideo;
    this.renderer = renderer;
  }

  getStatus(): ExtensionPartyStatus {
    return {
      connected: this.roomCode !== null && this.channel !== null,
      code: this.roomCode,
      isHost: this.isHost,
      controlMode: this.controlMode,
      memberName: this.memberName,
      memberColor: this.memberColor,
      members: this.members,
      syncLabel: this.syncLabel,
      driftMs: this.driftMs,
      behindMs: this.behindMs,
      inAdBreak: this.inAdBreak,
      countdownSec: this.countdownSec,
    };
  }

  async createParty(opts: {
    name?: string;
    color?: string;
    controlMode?: PartyControlMode;
  }): Promise<ExtensionPartyStatus> {
    const code = generatePartyCode();
    return this.connectToRoom(code, {
      isHost: true,
      name: opts.name || 'Host',
      color: opts.color || SPEAKER_PALETTE[0],
      controlMode: opts.controlMode || 'everyone',
    });
  }

  async joinParty(opts: {
    code: string;
    name?: string;
    color?: string;
  }): Promise<ExtensionPartyStatus> {
    const clean = normalizePartyCode(opts.code);
    if (!clean) throw new Error('Enter a valid room code');
    return this.connectToRoom(clean, {
      isHost: false,
      name: opts.name || 'Guest',
      color: opts.color || SPEAKER_PALETTE[1],
    });
  }

  async leaveParty(notifyRoomEnded = false): Promise<void> {
    if (this.driftInterval !== null) {
      clearInterval(this.driftInterval);
      this.driftInterval = null;
    }
    if (this.hubPullInterval !== null) {
      clearInterval(this.hubPullInterval);
      this.hubPullInterval = null;
    }
    this.seenBubbleIds.clear();
    if (this.channel) {
      try {
        if (notifyRoomEnded && this.isHost) {
          this.channel.send({
            type: 'broadcast',
            event: 'party_ended',
            payload: { endedBy: this.memberName },
          });
        } else {
          this.channel.send({
            type: 'broadcast',
            event: 'member_leave',
            payload: { id: this.memberId },
          });
        }
      } catch {}
      await getSupabase().removeChannel(this.channel);
      this.channel = null;
    }
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    window.removeEventListener('keydown', this.handleGlobalShortcut, true);

    this.roomCode = null;
    this.isHost = false;
    this.playback = null;
    this.members = [];
    this.remotePings.clear();
    this.knownMemberIds.clear();
    this.customPosBySender.clear();
    this.recentChats = [];
    this.chatOpen = false;
    this.inAdBreak = false;
    this.pendingCatchUpAfterSnapshot = false;
    this.syncLabel = 'Not in a party';
    this.driftMs = 0;
    this.behindMs = 0;
    this.countdownSec = null;
    this.removeHud();
    this.removeChatDrawer();
    this.removeCrosshair();
    this.removeCountdown();
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) {
        chrome.storage.local.remove('pgWatchParty').catch(() => {});
      }
    } catch {
      // Ignore invalidated extension context after reload
    }
  }

  toggleChatDrawer(forceState?: boolean): void {
    if (!this.roomCode) return;
    this.chatOpen = typeof forceState === 'boolean' ? forceState : !this.chatOpen;
    if (this.chatDrawerEl) {
      this.chatDrawerEl.style.display = this.chatOpen ? 'flex' : 'none';
      if (this.chatOpen) {
        setTimeout(() => this.chatInputEl?.focus(), 30);
      }
    }
    this.updateHud();
  }

  /**
   * Ad Break shield: suspends outbound play/pause/seek broadcasts & drift-fighting
   * while your ad plays so you don't disrupt the rest of the room.
   * When the ad finishes, hit Catch Up to jump directly to everyone else's live time!
   */
  setAdBreakMode(active: boolean): void {
    if (!this.roomCode) return;
    this.inAdBreak = active;
    if (active) {
      this.syncLabel = 'In ad break';
    } else {
      this.catchUpToParty();
      return;
    }
    this.updateHud();
    this.updateDrawerButtons();
    this.broadcastPresence();
    this.persistState();
  }

  /**
   * 1-Click Catch Up: exits Ad Break mode, requests the freshest live timestamp
   * from the room, and jumps your player directly to where everyone else is right now.
   */
  catchUpToParty(): void {
    if (!this.roomCode) return;
    this.inAdBreak = false;
    this.pendingCatchUpAfterSnapshot = true;

    // Immediately snap to our best current estimate of the room clock
    if (this.playback) {
      this.applyRemotePlayback(this.playback, true);
    }

    // Also ask the host/room for a fresh live snapshot in case their clock shifted during a long ad
    if (this.channel) {
      this.channel.send({ type: 'broadcast', event: 'request_snapshot', payload: {} });
    }

    this.syncLabel = 'Caught up!';
    this.behindMs = 0;
    this.updateHud();
    this.updateDrawerButtons();
    this.broadcastPresence();
    this.persistState();
  }

  // ---- Outbound video events from local <video> ----

  private looksLikeAdClip(video: HTMLVideoElement): boolean {
    if (!this.playback) return false;
    // Heuristic: if the room is >3 min into a movie, and the local video suddenly swaps to a short (<120s) clip,
    // treat it as an ad so we never accidentally rewind everyone else to 0:00!
    const expected = computeExpectedRoomTimeMs(this.playback, Date.now()).expectedTimeMs;
    if (
      expected > 180_000 &&
      Number.isFinite(video.duration) &&
      video.duration > 0 &&
      video.duration < 120
    ) {
      return true;
    }
    return false;
  }

  onLocalPlay(): void {
    const video = this.getVideo();
    if (!video || !this.canBroadcast(video)) return;
    this.broadcastPlayback({
      isPlaying: true,
      baseTimeMs: Math.round(video.currentTime * 1000),
      anchorServerTimeMs: Date.now(),
      playbackRate: video.playbackRate || 1,
      countdownEndsAtMs: null,
    });
  }

  onLocalPause(): void {
    const video = this.getVideo();
    if (!video || !this.canBroadcast(video)) return;
    this.broadcastPlayback({
      isPlaying: false,
      baseTimeMs: Math.round(video.currentTime * 1000),
      anchorServerTimeMs: Date.now(),
      playbackRate: video.playbackRate || 1,
      countdownEndsAtMs: null,
    });
  }

  onLocalSeeked(timeMs: number): void {
    const video = this.getVideo();
    if (!video || !this.canBroadcast(video)) return;
    this.broadcastPlayback({
      isPlaying: !video.paused && !video.ended,
      baseTimeMs: Math.round(timeMs),
      anchorServerTimeMs: Date.now(),
      playbackRate: video.playbackRate || 1,
      countdownEndsAtMs: null,
    });
  }

  onLocalRateChange(rate: number): void {
    const video = this.getVideo();
    if (!video || !this.canBroadcast(video)) return;
    this.broadcastPlayback({
      isPlaying: !video.paused && !video.ended,
      baseTimeMs: Math.round(video.currentTime * 1000),
      anchorServerTimeMs: Date.now(),
      playbackRate: rate,
      countdownEndsAtMs: null,
    });
  }

  // ---- Explicit Party Commands ----

  startCountdown(countdownMs = 3000): void {
    if (!this.roomCode || !this.channel) return;
    if (this.controlMode === 'host_only' && !this.isHost) return;
    this.inAdBreak = false;
    const video = this.getVideo();
    const startFromMs = video ? Math.round(video.currentTime * 1000) : 0;
    const targetMs = Date.now() + countdownMs;

    this.broadcastPlayback({
      isPlaying: true,
      baseTimeMs: startFromMs,
      anchorServerTimeMs: targetMs,
      playbackRate: video?.playbackRate || 1,
      countdownEndsAtMs: targetMs,
    });
  }

  setControlMode(mode: PartyControlMode): void {
    if (!this.isHost || !this.channel) return;
    this.controlMode = mode;
    this.channel.send({
      type: 'broadcast',
      event: 'party_meta',
      payload: { controlMode: mode },
    });
    this.persistState();
  }

  sendLiveBubble(
    text: string,
    opts?: { positionType?: 'fixed' | 'free'; isReaction?: boolean },
  ): void {
    if (!this.channel || !text.trim()) return;
    const video = this.getVideo();
    const isReaction = Boolean(opts?.isReaction);
    const useCrosshair = this.hasPinnedTarget && !isReaction;
    const positionType = useCrosshair
      ? 'free'
      : opts?.positionType ?? (isReaction ? 'free' : this.chatMode);
    const xPercent = useCrosshair
      ? Math.round(this.targetXPercent)
      : positionType === 'free'
        ? Math.round(16 + Math.random() * 60)
        : null;
    const yPercent = useCrosshair
      ? Math.round(this.targetYPercent)
      : positionType === 'free'
        ? Math.round(14 + Math.random() * 45)
        : null;
    const payload = {
      id: `party-bubble-${crypto.randomUUID()}`,
      senderId: this.memberId,
      senderName: this.memberName,
      senderColor: this.memberColor,
      text: text.trim().slice(0, 220),
      videoTimeMs: video ? Math.round(video.currentTime * 1000) : 0,
      durationMs: isReaction ? 2800 : 5500,
      positionType,
      xPercent,
      yPercent,
    };

    this.renderIncomingBubble(payload);
    this.channel.send({
      type: 'broadcast',
      event: 'live_bubble',
      payload,
    });
    this.mirrorToLocalHub({
      type: 'SEND_BUBBLE',
      id: payload.id,
      text: payload.text,
      videoTimeMs: payload.videoTimeMs,
      durationMs: payload.durationMs,
      positionType: payload.positionType,
      xPercent: payload.xPercent,
      yPercent: payload.yPercent,
      isReaction,
    });
  }

  private mirrorToLocalHub(action: Record<string, unknown>): void {
    if (!this.roomCode) return;
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
        const cleanTitle =
          (document.title || 'Movie')
            .replace(/\s*[-|•]\s*(Plex|Netflix|YouTube).*$/i, '')
            .trim() || 'Movie';
        chrome.runtime
          .sendMessage({
            type: 'PARTY_MIRROR_TO_HUB',
            code: this.roomCode,
            body: {
              actorId: this.memberId,
              actorName: this.memberName,
              actorColor: this.memberColor,
              action,
            },
            createMeta: {
              movieTitle: cleanTitle,
              trackId: null,
              hostId: this.memberId,
              hostName: this.memberName,
              hostColor: this.memberColor,
              controlMode: this.controlMode,
              service: detectStreamingService(),
            },
          })
          .catch(() => {});
      }
    } catch {}
  }

  forceResyncNow(): void {
    this.catchUpToParty();
  }

  // ---- Internal Connection & Sync Logic ----

  private async connectToRoom(
    code: string,
    opts: { isHost: boolean; name: string; color: string; controlMode?: PartyControlMode },
  ): Promise<ExtensionPartyStatus> {
    await this.leaveParty();

    this.roomCode = code;
    this.isHost = opts.isHost;
    this.memberName = opts.name;
    this.memberColor = opts.color;
    this.controlMode = opts.controlMode || 'everyone';
    this.syncLabel = 'Connecting...';

    const video = this.getVideo();
    if (opts.isHost) {
      this.playback = {
        isPlaying: Boolean(video && !video.paused && !video.ended),
        baseTimeMs: video ? Math.round(video.currentTime * 1000) : 0,
        anchorServerTimeMs: Date.now(),
        playbackRate: video?.playbackRate || 1,
        countdownEndsAtMs: null,
        updatedBy: this.memberId,
        updatedByName: this.memberName,
        sequence: 1,
      };
    }

    const channel = getSupabase().channel(`pg-party:${code}`, {
      config: {
        broadcast: { self: false },
        presence: { key: this.memberId },
      },
    });

    channel
      .on('broadcast', { event: 'sync_state' }, ({ payload }) => {
        const pb = payload as PartyPlaybackState & { isBeacon?: boolean };
        if (!pb || typeof pb.sequence !== 'number') return;
        const incomingAnchor = pb.anchorServerTimeMs || 0;
        const curAnchor = this.playback?.anchorServerTimeMs || 0;
        const shouldAccept =
          this.pendingCatchUpAfterSnapshot ||
          !this.playback ||
          incomingAnchor >= curAnchor ||
          pb.sequence >= this.playback.sequence;

        if (shouldAccept) {
          this.playback = pb;
          if (!this.inAdBreak) {
            this.pendingCatchUpAfterSnapshot = false;
            // For periodic silent beacons, let the 500ms drift loop nudge smoothly instead of hard-seeking
            this.applyRemotePlayback(pb, !pb.isBeacon);
          }
        }
      })
      .on('broadcast', { event: 'party_meta' }, ({ payload }) => {
        if (payload?.controlMode) {
          this.controlMode = payload.controlMode;
          this.persistState();
        }
      })
      .on('broadcast', { event: 'request_snapshot' }, () => {
        // Answer with authoritative live playback state (Host or any non-ad participant)
        if (!this.inAdBreak && (this.isHost || this.playback)) {
          const v = this.getVideo();
          if (v && this.looksLikeAdClip(v)) return;
          if (!this.isHost && !this.playback) return;
          const fresh: PartyPlaybackState = {
            ...(this.playback || {
              isPlaying: false,
              baseTimeMs: 0,
              anchorServerTimeMs: Date.now(),
              playbackRate: 1,
              countdownEndsAtMs: null,
              updatedBy: this.memberId,
              updatedByName: this.memberName,
              sequence: 1,
            }),
            isPlaying: Boolean(v && !v.paused && !v.ended),
            baseTimeMs: v ? Math.round(v.currentTime * 1000) : this.playback?.baseTimeMs || 0,
            anchorServerTimeMs: Date.now(),
            playbackRate: v?.playbackRate || this.playback?.playbackRate || 1,
          };
          if (this.isHost) {
            this.playback = fresh;
            channel.send({ type: 'broadcast', event: 'sync_state', payload: fresh });
            channel.send({
              type: 'broadcast',
              event: 'party_meta',
              payload: { controlMode: this.controlMode },
            });
          }
        }
      })
      .on('broadcast', { event: 'live_bubble' }, ({ payload }) => {
        if (payload?.text) {
          this.renderIncomingBubble(payload);
        }
      })
      .on('broadcast', { event: 'member_ping' }, ({ payload }) => {
        if (!payload?.id || payload.id === this.memberId) return;
        this.remotePings.set(payload.id, {
          id: payload.id,
          name: payload.name || 'Guest',
          color: payload.color || '#38E8D0',
          isHost: Boolean(payload.isHost),
          service: payload.service || 'Mobile',
          videoTimeMs: payload.videoTimeMs || 0,
          driftMs: payload.driftMs || 0,
          inAdBreak: Boolean(payload.inAdBreak),
          lastSeenMs: Date.now(),
        });
        this.rebuildMembers(channel);
      })
      .on('broadcast', { event: 'member_leave' }, ({ payload }) => {
        if (payload?.id) {
          this.remotePings.delete(payload.id);
          this.rebuildMembers(channel);
        }
      })
      .on('broadcast', { event: 'party_ended' }, () => {
        this.leaveParty(false);
      })
      .on('presence', { event: 'sync' }, () => {
        this.rebuildMembers(channel);
      });

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Realtime connection timed out'));
        }
      }, 9000);
      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timeout);
          this.channel = channel;
          await this.broadcastPresence();
          if (!this.isHost) {
            channel.send({ type: 'broadcast', event: 'request_snapshot', payload: {} });
          }
          if (!settled) {
            settled = true;
            resolve();
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          clearTimeout(timeout);
          if (!settled) {
            settled = true;
            reject(new Error(`Realtime channel error (${status})`));
          } else if (this.roomCode === code && this.channel === channel) {
            // Silently resubscribe if WebSocket dropped after 30s+ idle
            window.setTimeout(() => {
              if (this.roomCode === code && this.channel === channel) {
                try {
                  channel.subscribe();
                } catch {}
              }
            }, 1500);
          }
        }
      });
    });

    this.syncLabel = this.isHost ? 'Hosting' : 'Synced';

    this.mountHud();
    this.mountChatDrawer();
    this.toggleChatDrawer(true);

    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.handleFullscreenChange);
    window.addEventListener('keydown', this.handleGlobalShortcut, true);

    this.startDriftLoop();
    this.startHubPullLoop();
    this.persistState();
    return this.getStatus();
  }

  private startHubPullLoop(): void {
    if (this.hubPullInterval !== null) clearInterval(this.hubPullInterval);
    this.hubPullInterval = window.setInterval(async () => {
      if (!this.roomCode) return;
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime?.id) return;
        const res = (await chrome.runtime.sendMessage({
          type: 'PARTY_PULL_FROM_HUB',
          code: this.roomCode,
        })) as {
          ok?: boolean;
          room?: {
            playback?: PartyPlaybackState;
            participants?: Array<{
              id: string;
              name: string;
              color: string;
              isHost?: boolean;
              service?: string;
              videoTimeMs?: number;
              driftMs?: number;
            }>;
            liveBubbles?: Array<{
              id: string;
              senderId: string;
              senderName: string;
              senderColor: string;
              text: string;
              videoTimeMs: number;
              durationMs: number;
              positionType: 'fixed' | 'free';
              xPercent: number | null;
              yPercent: number | null;
              createdAtMs: number;
            }>;
          };
          serverNowMs?: number;
        } | null;

        if (!res?.ok || !res.room) return;
        const now = res.serverNowMs || Date.now();

        // 1. Pull any unseen mobile/web chat bubbles (deduplicated by bubble ID!)
        for (const b of res.room.liveBubbles || []) {
          if (this.seenBubbleIds.has(b.id)) continue;
          if (b.senderId === this.memberId) {
            this.seenBubbleIds.add(b.id);
            continue;
          }
          // Only pop recent bubbles (ignore ancient history on rejoin)
          if (now - b.createdAtMs <= 18_000) {
            this.renderIncomingBubble({
              id: b.id,
              senderName: b.senderName,
              senderColor: b.senderColor,
              text: b.text,
              videoTimeMs: b.videoTimeMs,
              durationMs: b.durationMs,
              positionType: b.positionType,
              xPercent: b.xPercent,
              yPercent: b.yPercent,
            });
          } else {
            this.seenBubbleIds.add(b.id);
          }
        }

        // 2. Merge mobile/web participants into the Plex widget chip bar
        let memberChanged = false;
        for (const p of res.room.participants || []) {
          if (!p?.id || p.id === this.memberId || p.id === 'remote-host') continue;
          this.remotePings.set(p.id, {
            id: p.id,
            name: p.name || 'Guest',
            color: p.color || '#38E8D0',
            isHost: Boolean(p.isHost),
            service: p.service || 'Mobile',
            videoTimeMs: p.videoTimeMs || 0,
            driftMs: p.driftMs || 0,
            lastSeenMs: Date.now(),
          });
          memberChanged = true;
        }
        if (memberChanged && this.channel) {
          this.rebuildMembers(this.channel);
        }

        // 3. Apply newer remote playback actions from mobile (Play/Pause/Seek/3-2-1)
        const remotePb = res.room.playback;
        if (
          remotePb &&
          remotePb.updatedBy &&
          remotePb.updatedBy !== this.memberId &&
          remotePb.updatedBy !== 'remote-host' &&
          remotePb.anchorServerTimeMs > (this.playback?.anchorServerTimeMs || 0)
        ) {
          this.playback = remotePb;
          if (!this.inAdBreak) {
            this.applyRemotePlayback(remotePb, true);
          }
        }
      } catch {
        // Ignore if local hub isn't running
      }
    }, 1500);
  }

  private rebuildMembers(channel: RealtimeChannel): void {
    const now = Date.now();
    const byId = new Map<string, ExtensionPartyMember>();

    // Always include self
    const video = this.getVideo();
    byId.set(this.memberId, {
      id: this.memberId,
      name: this.memberName,
      color: this.memberColor,
      isHost: this.isHost,
      service: detectStreamingService(),
      videoTimeMs: video ? Math.round(video.currentTime * 1000) : 0,
      driftMs: this.driftMs,
      inAdBreak: this.inAdBreak,
    });

    // Merge Supabase Presence state
    try {
      const state = channel.presenceState();
      for (const key of Object.keys(state)) {
        const entries = state[key] as unknown as ExtensionPartyMember[];
        const latest = entries?.[entries.length - 1];
        if (latest?.id) {
          byId.set(latest.id, latest);
        }
      }
    } catch {}

    // Merge broadcast member_ping entries (pruning stale > 18s)
    for (const [id, entry] of this.remotePings.entries()) {
      if (now - entry.lastSeenMs > 18000) {
        this.remotePings.delete(id);
      } else {
        byId.set(id, {
          id: entry.id,
          name: entry.name,
          color: entry.color,
          isHost: entry.isHost,
          service: entry.service,
          videoTimeMs: entry.videoTimeMs,
          driftMs: entry.driftMs,
          inAdBreak: entry.inAdBreak,
        });
      }
    }

    const nextList = Array.from(byId.values());

    // Announce brand-new remote joiners in the on-video widget feed
    for (const m of nextList) {
      if (m.id !== this.memberId && !this.knownMemberIds.has(m.id)) {
        this.knownMemberIds.add(m.id);
        this.recentChats.push({
          id: `join-${m.id}-${Date.now()}`,
          senderName: m.name,
          senderColor: m.color || '#38E8D0',
          text: `joined from ${m.service}`,
          timeLabel: '',
        });
        if (this.recentChats.length > 18) this.recentChats = this.recentChats.slice(-18);
        this.renderChatLog();
      }
    }

    this.members = nextList;
    this.updateHud();
    this.renderMembersStrip();
    this.persistState();
  }

  private async broadcastPresence(): Promise<void> {
    if (!this.channel) return;
    const video = this.getVideo();
    const payload = {
      id: this.memberId,
      name: this.memberName,
      color: this.memberColor,
      isHost: this.isHost,
      service: detectStreamingService(),
      videoTimeMs: video ? Math.round(video.currentTime * 1000) : 0,
      driftMs: this.driftMs,
      inAdBreak: this.inAdBreak,
    };
    await this.channel.track(payload).catch(() => {});
    try {
      this.channel.send({ type: 'broadcast', event: 'member_ping', payload });
    } catch {}
    this.mirrorToLocalHub({
      type: 'HEARTBEAT',
      videoTimeMs: payload.videoTimeMs,
      service: payload.service,
    });
    this.rebuildMembers(this.channel);
  }

  private getOverlayMountRoot(): HTMLElement {
    const fs =
      document.fullscreenElement ||
      (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement;
    if (fs instanceof HTMLElement && fs.tagName !== 'VIDEO') {
      return fs;
    }
    return document.body;
  }

  private handleFullscreenChange = (): void => {
    const root = this.getOverlayMountRoot();
    if (this.hudEl && this.hudEl.parentElement !== root) root.appendChild(this.hudEl);
    if (this.chatDrawerEl && this.chatDrawerEl.parentElement !== root) {
      root.appendChild(this.chatDrawerEl);
    }
    if (this.countdownEl && this.countdownEl.parentElement !== root) {
      root.appendChild(this.countdownEl);
    }
    if (this.crosshairEl && this.crosshairEl.parentElement !== root) {
      root.appendChild(this.crosshairEl);
      this.positionCrosshair();
    }
  };

  private handleGlobalShortcut = (e: KeyboardEvent): void => {
    if (!this.roomCode) return;
    const active = document.activeElement as HTMLElement | null;
    const isTyping =
      active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable);

    if (e.key === 'Escape' && this.chatOpen) {
      e.preventDefault();
      e.stopPropagation();
      this.toggleChatDrawer(false);
      return;
    }

    if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      e.stopPropagation();
      this.toggleChatDrawer();
    }
  };

  private canBroadcast(video: HTMLVideoElement): boolean {
    if (!this.channel || !this.roomCode) return false;
    if (this.inAdBreak) return false;
    if (this.looksLikeAdClip(video)) return false;
    if (Date.now() < this.suppressOutboundUntil) return false;
    if (this.controlMode === 'host_only' && !this.isHost) return false;
    return true;
  }

  private broadcastPlayback(
    partial: Pick<
      PartyPlaybackState,
      'isPlaying' | 'baseTimeMs' | 'anchorServerTimeMs' | 'playbackRate' | 'countdownEndsAtMs'
    >,
  ): void {
    if (!this.channel) return;
    const next: PartyPlaybackState = {
      ...partial,
      updatedBy: this.memberId,
      updatedByName: this.memberName,
      sequence: (this.playback?.sequence || 0) + 1,
    };
    this.playback = next;
    this.channel.send({ type: 'broadcast', event: 'sync_state', payload: next });
    if (next.countdownEndsAtMs) {
      this.mirrorToLocalHub({
        type: 'COUNTDOWN_START',
        startFromMs: next.baseTimeMs,
        countdownMs: Math.max(2000, next.countdownEndsAtMs - Date.now()),
      });
    } else if (next.isPlaying) {
      this.mirrorToLocalHub({
        type: 'PLAY',
        timeMs: next.baseTimeMs,
        playbackRate: next.playbackRate,
      });
    } else {
      this.mirrorToLocalHub({
        type: 'PAUSE',
        timeMs: next.baseTimeMs,
      });
    }

    if (next.countdownEndsAtMs) {
      this.applyRemotePlayback(next, true);
    }
    this.updateHud();
    this.persistState();
  }

  private async applyRemotePlayback(pb: PartyPlaybackState, forceSeek: boolean): Promise<void> {
    const video = this.getVideo();
    if (!video || this.inAdBreak) return;

    const { expectedTimeMs, shouldPlay, countdownRemainingMs } = computeExpectedRoomTimeMs(
      pb,
      Date.now(),
    );

    this.suppressOutboundUntil = Date.now() + 800;

    if (countdownRemainingMs > 0) {
      this.countdownSec = Math.min(3, Math.ceil(countdownRemainingMs / 1000));
      this.showCountdown(this.countdownSec);
      if (!video.paused) await this.safePauseVideo(video);
      if (Math.abs(video.currentTime * 1000 - expectedTimeMs) > 400) {
        await this.safeSeekVideo(video, expectedTimeMs);
      }
      this.syncLabel = `Starting in ${this.countdownSec}...`;
      this.updateHud();
      return;
    }

    this.countdownSec = null;
    this.removeCountdown();

    if (forceSeek) {
      await this.safeSeekVideo(video, expectedTimeMs);
      video.playbackRate = pb.playbackRate;
      if (shouldPlay && video.paused) {
        await this.safePlayVideo(video);
      } else if (!shouldPlay && !video.paused) {
        await this.safePauseVideo(video);
      }
      this.syncLabel = shouldPlay ? 'Synced' : `Paused · ${pb.updatedByName}`;
      this.updateHud();
      this.persistState();
    }
  }

  private startDriftLoop(): void {
    if (this.driftInterval !== null) clearInterval(this.driftInterval);
    let tickCount = 0;

    this.driftInterval = window.setInterval(async () => {
      const video = this.getVideo();
      if (!video || !this.playback) return;

      const { expectedTimeMs, shouldPlay, countdownRemainingMs } = computeExpectedRoomTimeMs(
        this.playback,
        Date.now(),
      );

      const localMs = video.currentTime * 1000;
      const autoDetectedAd = this.looksLikeAdClip(video);

      // Track how far behind the room this viewer is (used for the Catch Up button!)
      this.behindMs = Math.max(0, Math.round(expectedTimeMs - localMs));

      // If viewer is in Ad Break mode (manual or auto-detected short ad clip):
      // DO NOT fight the ad player — just show live gap and keep Catch Up ready!
      if (this.inAdBreak || autoDetectedAd) {
        const behindSec = Math.max(1, Math.round(this.behindMs / 1000));
        this.syncLabel = `Ad break · ${behindSec}s behind`;
        this.updateHud();
        this.updateDrawerButtons();
        tickCount++;
        if (tickCount % 8 === 0) {
          this.broadcastPresence();
          this.persistState();
        }
        return;
      }

      if (countdownRemainingMs > 0) {
        const sec = Math.min(3, Math.ceil(countdownRemainingMs / 1000));
        this.countdownSec = sec;
        this.showCountdown(sec);
        if (!video.paused) {
          this.suppressOutboundUntil = Date.now() + 500;
          await this.safePauseVideo(video);
        }
        this.syncLabel = `Starting in ${sec}...`;
        this.updateHud();
        return;
      }

      if (this.countdownSec !== null) {
        this.countdownSec = null;
        this.removeCountdown();
        this.suppressOutboundUntil = Date.now() + 800;
        await this.safeSeekVideo(video, expectedTimeMs);
        await this.safePlayVideo(video);
      }

      // If this tab is the authoritative Host driving playback, never fight Plex's own buffer with
      // self-seeks — instead re-anchor to the real video clock and send a silent beacon every 4s!
      const isAuthoritativeHost =
        this.isHost &&
        this.playback.updatedBy === this.memberId &&
        !this.playback.countdownEndsAtMs;

      if (isAuthoritativeHost) {
        const playingNow = !video.paused && !video.ended;
        this.driftMs = 0;
        this.behindMs = 0;
        this.syncLabel = playingNow ? 'Hosting · Synced' : `Paused (${msToTimestamp(localMs)})`;
        this.updateHud();
        this.updateDrawerButtons();

        tickCount++;
        if (tickCount % 8 === 0) {
          const fresh: PartyPlaybackState = {
            ...this.playback,
            isPlaying: playingNow,
            baseTimeMs: Math.round(localMs),
            anchorServerTimeMs: Date.now(),
            playbackRate: video.playbackRate || 1,
            countdownEndsAtMs: null,
          };
          this.playback = fresh;
          this.channel?.send({
            type: 'broadcast',
            event: 'sync_state',
            payload: { ...fresh, isBeacon: true },
          });
          this.broadcastPresence();
          this.persistState();
        }
        return;
      }

      const correction = calculateDriftCorrection(
        localMs,
        expectedTimeMs,
        this.playback.playbackRate,
        shouldPlay,
      );
      this.driftMs = correction.driftMs;

      if (!shouldPlay) {
        if (!video.paused) {
          this.suppressOutboundUntil = Date.now() + 550;
          await this.safePauseVideo(video);
        }
        this.syncLabel = `Paused (${msToTimestamp(expectedTimeMs)})`;
      } else {
        if (video.paused) {
          this.suppressOutboundUntil = Date.now() + 550;
          await this.safePlayVideo(video);
        }
        if (correction.action === 'hard_seek') {
          this.suppressOutboundUntil = Date.now() + 800;
          await this.safeSeekVideo(video, expectedTimeMs);
          video.playbackRate = this.playback.playbackRate;
          this.syncLabel = 'Re-synced';
        } else if (correction.action === 'rate_nudge') {
          this.suppressOutboundUntil = Date.now() + 450;
          video.playbackRate = correction.suggestedRate;
          this.syncLabel = `Syncing (${correction.suggestedRate}x)`;
        } else {
          if (video.playbackRate !== this.playback.playbackRate) {
            this.suppressOutboundUntil = Date.now() + 450;
            video.playbackRate = this.playback.playbackRate;
          }
          this.syncLabel = `Synced (${correction.driftMs >= 0 ? '+' : ''}${correction.driftMs}ms)`;
        }
      }

      this.updateHud();
      this.updateDrawerButtons();

      tickCount++;
      if (tickCount % 8 === 0) {
        this.broadcastPresence();
        this.persistState();
      }
    }, 500);
  }

  /**
   * Platform-safe seek: uses Netflix's internal Cadmium API on netflix.com
   * to prevent M7375 errors, and standard HTMLVideoElement.currentTime everywhere else.
   */
  private async safeSeekVideo(video: HTMLVideoElement, targetMs: number): Promise<void> {
    const safeMs = Math.max(0, Math.round(targetMs));
    if (isNetflixHost()) {
      const handled = await callNetflixMainPlayer('SEEK', safeMs);
      if (handled) return;
    }
    const safeSec = safeMs / 1000;
    if (Number.isFinite(video.duration) && safeSec > video.duration) return;
    try {
      video.currentTime = safeSec;
    } catch (err) {
      console.warn('[PeanutGallery] Seek deferred:', err);
    }
  }

  private async safePlayVideo(video: HTMLVideoElement): Promise<void> {
    if (isNetflixHost()) {
      const handled = await callNetflixMainPlayer('PLAY');
      if (handled) return;
    }
    video.play().catch(() => {});
  }

  private async safePauseVideo(video: HTMLVideoElement): Promise<void> {
    if (isNetflixHost()) {
      const handled = await callNetflixMainPlayer('PAUSE');
      if (handled) return;
    }
    video.pause();
  }

  private renderIncomingBubble(payload: {
    id: string;
    senderName: string;
    senderColor: string;
    text: string;
    videoTimeMs: number;
    durationMs: number;
    positionType: 'fixed' | 'free';
    xPercent: number | null;
    yPercent: number | null;
  }): void {
    if (payload.id && this.seenBubbleIds.has(payload.id)) return;
    if (payload.id) this.seenBubbleIds.add(payload.id);

    const senderKey = (payload.senderName || 'guest').trim().toLowerCase();
    const isSelf = senderKey === this.memberName.trim().toLowerCase();
    const savedPos = !isSelf ? this.customPosBySender.get(senderKey) : undefined;
    const effectivePositionType: 'fixed' | 'free' = savedPos ? 'free' : payload.positionType;
    const effectiveX = savedPos ? savedPos.xPercent : payload.xPercent;
    const effectiveY = savedPos ? savedPos.yPercent : payload.yPercent;

    this.renderer.addTransientBubble({
      event: {
        id: payload.id,
        track_id: this.roomCode || 'party',
        creator_id: payload.senderName,
        timestamp_ms: payload.videoTimeMs,
        duration_ms: payload.durationMs,
        text: payload.text,
        position_type: effectivePositionType,
        x_percent: effectiveX,
        y_percent: effectiveY,
        created_at: new Date().toISOString(),
      },
      speaker: {
        label: payload.senderName,
        color: payload.senderColor || '#e8a838',
      },
      draggable: true,
      onMove: (xPercent, yPercent) => {
        if (isSelf) {
          this.targetXPercent = xPercent;
          this.targetYPercent = yPercent;
          this.hasPinnedTarget = true;
          this.updateCrosshairButton();
          this.updateModeButton();
        } else {
          this.customPosBySender.set(senderKey, { xPercent, yPercent });
        }
      },
    });

    this.recentChats.push({
      id: payload.id,
      senderName: payload.senderName,
      senderColor: payload.senderColor || '#e8a838',
      text: payload.text,
      timeLabel: msToTimestamp(payload.videoTimeMs),
    });
    if (this.recentChats.length > 18) {
      this.recentChats = this.recentChats.slice(-18);
    }
    this.renderChatLog();
  }

  // ---- Floating On-Video Party Pill (with 1-Click Catch Up) + Collapsible Chat Drawer ----

  private mountHud(): void {
    this.removeHud();
    const hud = document.createElement('div');
    hud.id = 'pg-party-hud';
    Object.assign(hud.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      zIndex: String(OVERLAY_Z_INDEX),
      background: 'rgba(13, 13, 16, 0.88)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      borderRadius: '999px',
      padding: '6px 12px',
      color: '#f5f2eb',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: '12px',
      fontWeight: '600',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      backdropFilter: 'blur(14px)',
      boxShadow: '0 8px 28px rgba(0,0,0,0.5)',
      opacity: '0.82',
      transition: 'opacity 0.2s ease',
      pointerEvents: 'auto',
      userSelect: 'none',
    });
    hud.addEventListener('mouseenter', () => {
      hud.style.opacity = '1';
    });
    hud.addEventListener('mouseleave', () => {
      hud.style.opacity = this.chatOpen || this.inAdBreak ? '0.96' : '0.72';
    });
    hud.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLElement;
      if (target.closest('[data-pg-catchup="true"]')) {
        this.catchUpToParty();
        return;
      }
      this.toggleChatDrawer();
    });
    this.getOverlayMountRoot().appendChild(hud);
    this.hudEl = hud;
    this.updateHud();
  }

  private updateHud(): void {
    if (!this.hudEl || !this.roomCode) return;
    const count = Math.max(1, this.members.length);
    const showCatchUpPill = this.inAdBreak || this.behindMs > 2000;
    const behindSec = Math.max(1, Math.round(this.behindMs / 1000));

    this.hudEl.innerHTML = `
      <span style="width:7px;height:7px;border-radius:50%;background:${
        this.inAdBreak ? '#e8a838' : '#34d399'
      }"></span>
      <span style="font-family:ui-monospace,monospace;color:#e8a838">${this.roomCode}</span>
      <span style="color:#666">·</span>
      <span style="color:#d4d1ca">${count} synced</span>
      <span style="color:#666">·</span>
      <span style="color:#9e9b95;font-weight:500">${this.syncLabel}</span>
      ${
        showCatchUpPill
          ? `<button type="button" data-pg-catchup="true" style="all:unset;box-sizing:border-box;display:inline-flex;align-items:center;margin-left:2px;padding:4px 10px;border-radius:999px;background:#e8a838;color:#0b0b0d;font-size:11px;font-weight:700;line-height:1.2;white-space:nowrap;cursor:pointer">Catch up${
              this.behindMs > 1500 ? ` (+${behindSec}s)` : ''
            }</button>`
          : ''
      }
      <span style="margin-left:2px;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,0.1);color:#f5f2eb;font-size:11px;cursor:pointer">${
        this.chatOpen ? 'Hide' : 'Chat (C)'
      }</span>
    `;
  }

  private removeHud(): void {
    this.hudEl?.remove();
    this.hudEl = null;
  }

  private mountChatDrawer(): void {
    this.removeChatDrawer();
    const drawer = document.createElement('div');
    drawer.id = 'pg-party-chat';
    Object.assign(drawer.style, {
      position: 'fixed',
      right: '16px',
      bottom: '76px',
      width: '340px',
      maxWidth: 'calc(100vw - 32px)',
      zIndex: String(OVERLAY_Z_INDEX),
      background: 'rgba(13, 13, 16, 0.94)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      borderRadius: '14px',
      padding: '12px',
      color: '#f5f2eb',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: '12px',
      lineHeight: '1.35',
      boxSizing: 'border-box',
      backdropFilter: 'blur(16px)',
      boxShadow: '0 16px 48px rgba(0, 0, 0, 0.65)',
      display: 'none',
      flexDirection: 'column',
      gap: '8px',
      pointerEvents: 'auto',
    });

    const stopAll = (e: Event) => e.stopPropagation();
    drawer.addEventListener('click', stopAll);
    drawer.addEventListener('mousedown', stopAll);
    drawer.addEventListener('keydown', stopAll);
    drawer.addEventListener('keyup', stopAll);
    drawer.addEventListener('keypress', stopAll);

    // Row 1: Room code + Share link + Close
    const header = document.createElement('div');
    Object.assign(header.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '8px',
      paddingBottom: '8px',
      borderBottom: '1px solid rgba(255,255,255,0.08)',
    });

    const titleSpan = document.createElement('span');
    Object.assign(titleSpan.style, {
      fontWeight: '700',
      fontSize: '12px',
      lineHeight: '1.2',
      color: '#e8a838',
      fontFamily: 'ui-monospace, SFMono-Regular, monospace',
      whiteSpace: 'nowrap',
      flexShrink: '0',
    });
    titleSpan.textContent = `${this.roomCode}`;

    const headerActions = document.createElement('div');
    Object.assign(headerActions.style, { display: 'flex', alignItems: 'center', gap: '6px' });

    const btnCopy = this.makeMiniBtn('Share link', () => {
      if (this.roomCode) {
        const link = buildPartyInviteUrl(this.roomCode, {
          movie: (document.title || 'Movie')
            .replace(/\s*[-|•]\s*(Plex|Netflix|YouTube).*$/i, '')
            .trim(),
          service: detectStreamingService(),
          host: this.memberName,
        });
        navigator.clipboard?.writeText(link);
      }
      btnCopy.textContent = 'Copied!';
      setTimeout(() => (btnCopy.textContent = 'Share link'), 1800);
    }, true);

    const btnEnd = this.makeMiniBtn(this.isHost ? 'End' : 'Leave', () => {
      this.leaveParty(this.isHost);
    });
    btnEnd.style.color = '#f87171';
    const btnClose = this.makeMiniBtn('×', () => this.toggleChatDrawer(false));
    headerActions.append(btnCopy, btnEnd, btnClose);
    header.append(titleSpan, headerActions);

    // Row 2: Clean Sync Controls (3-2-1 Sync, Ad break, Catch up)
    const controlsRow = document.createElement('div');
    Object.assign(controlsRow.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
    });

    const btnSync = this.makeMiniBtn('3-2-1 Sync', () => this.startCountdown(3000));
    const btnAd = this.makeMiniBtn('Ad break', () => this.setAdBreakMode(!this.inAdBreak));
    const btnCatchUp = this.makeMiniBtn('Catch up', () => this.catchUpToParty());
    btnSync.style.flex = '1';
    btnAd.style.flex = '1';
    btnCatchUp.style.flex = '1';

    this.adToggleBtnEl = btnAd;
    this.catchUpDrawerBtnEl = btnCatchUp;
    controlsRow.append(btnSync, btnAd, btnCatchUp);

    // Synced members chip bar (shows mobile & desktop viewers live inside the Plex widget!)
    const membersStrip = document.createElement('div');
    Object.assign(membersStrip.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '5px',
      paddingBottom: '4px',
      borderBottom: '1px solid rgba(255,255,255,0.06)',
    });
    this.membersStripEl = membersStrip;

    // Mini recent chat feed
    const log = document.createElement('div');
    Object.assign(log.style, {
      maxHeight: '140px',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      fontSize: '12px',
    });
    this.chatLogEl = log;

    // Placement toggle row
    const toolsRow = document.createElement('div');
    Object.assign(toolsRow.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '4px',
    });

    const placementHint = document.createElement('span');
    placementHint.style.fontSize = '10.5px';
    placementHint.style.color = '#8e8c87';
    placementHint.textContent = 'Bubble placement';

    const modeBtn = this.makeMiniBtn('Bottom', () => {
      if (this.hasPinnedTarget) {
        this.clearPinnedTarget();
      } else {
        this.chatMode = this.chatMode === 'fixed' ? 'free' : 'fixed';
        this.updateModeButton();
      }
    });
    this.modeBtnEl = modeBtn;
    this.updateModeButton();

    toolsRow.append(placementHint, modeBtn);

    // Collapsible upper section (hidden in "Chat only" mode)
    const expandedPanel = document.createElement('div');
    Object.assign(expandedPanel.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
    });
    expandedPanel.append(header, controlsRow, membersStrip, log, toolsRow);
    this.expandedPanelEl = expandedPanel;

    // Input Form with caret toggle (▾ = collapse to chat only, ▴ = expand options)
    const form = document.createElement('form');
    Object.assign(form.style, { display: 'flex', alignItems: 'center', gap: '6px' });

    const caretBtn = document.createElement('button');
    caretBtn.type = 'button';
    caretBtn.textContent = '▾';
    caretBtn.title = 'Chat only (hide controls)';
    Object.assign(caretBtn.style, {
      all: 'unset',
      boxSizing: 'border-box',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '28px',
      height: '32px',
      borderRadius: '8px',
      background: 'rgba(255,255,255,0.08)',
      color: '#d6d3cb',
      fontSize: '13px',
      lineHeight: '1',
      flexShrink: '0',
      cursor: 'pointer',
    });
    caretBtn.addEventListener('click', () => {
      this.chatOnlyMode = !this.chatOnlyMode;
      this.applyChatOnlyMode();
    });
    this.caretBtnEl = caretBtn;

    // Crosshair target button (⊕) — lets you place/drag a target anywhere on the video for where your text pops up!
    const crosshairBtn = document.createElement('button');
    crosshairBtn.type = 'button';
    crosshairBtn.title = 'Place crosshair on video for bubble position';
    crosshairBtn.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>';
    Object.assign(crosshairBtn.style, {
      all: 'unset',
      boxSizing: 'border-box',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '28px',
      height: '32px',
      borderRadius: '8px',
      background: 'rgba(255,255,255,0.08)',
      color: '#d6d3cb',
      flexShrink: '0',
      cursor: 'pointer',
    });
    crosshairBtn.addEventListener('click', () => {
      this.handleCrosshairButtonClick();
    });
    crosshairBtn.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.clearPinnedTarget();
    });
    this.crosshairBtnEl = crosshairBtn;

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Say something over the movie...';
    Object.assign(input.style, {
      flex: '1',
      minWidth: '0',
      background: '#09090b',
      border: '1px solid rgba(255,255,255,0.14)',
      borderRadius: '8px',
      padding: '7px 10px',
      height: '32px',
      boxSizing: 'border-box',
      color: '#f5f2eb',
      fontSize: '12.5px',
      lineHeight: '1.2',
      outline: 'none',
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.toggleChatDrawer(false);
      }
    });
    this.chatInputEl = input;

    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.textContent = 'Send';
    Object.assign(sendBtn.style, {
      all: 'unset',
      boxSizing: 'border-box',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#f5f2eb',
      color: '#0b0b0d',
      borderRadius: '8px',
      padding: '0 12px',
      height: '32px',
      fontWeight: '700',
      fontSize: '12px',
      lineHeight: '1.2',
      whiteSpace: 'nowrap',
      flexShrink: '0',
      cursor: 'pointer',
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      this.sendLiveBubble(val, { positionType: this.chatMode, isReaction: false });
      input.value = '';
    });

    form.append(caretBtn, crosshairBtn, input, sendBtn);
    drawer.append(expandedPanel, form);
    this.getOverlayMountRoot().appendChild(drawer);
    this.chatDrawerEl = drawer;
    this.applyChatOnlyMode();
    this.updateCrosshairButton();
    this.updateDrawerButtons();
    this.renderMembersStrip();
    this.renderChatLog();
  }

  private handleCrosshairButtonClick(): void {
    if (this.crosshairVisible) {
      // Hide the reticle immediately, keeping the pinned position active!
      this.removeCrosshair();
      this.updateCrosshairButton();
      return;
    }
    this.hasPinnedTarget = true;
    this.mountCrosshair();
    this.updateCrosshairButton();
    this.updateModeButton();
  }

  private clearPinnedTarget(): void {
    this.hasPinnedTarget = false;
    this.chatMode = 'fixed';
    this.removeCrosshair();
    this.updateCrosshairButton();
    this.updateModeButton();
  }

  private updateModeButton(): void {
    if (!this.modeBtnEl) return;
    if (this.hasPinnedTarget) {
      this.modeBtnEl.textContent = 'Pinned (reset)';
      this.modeBtnEl.style.color = '#e8a838';
    } else {
      this.modeBtnEl.textContent = this.chatMode === 'fixed' ? 'Bottom' : 'Pop-Up';
      this.modeBtnEl.style.color = '#d6d3cb';
    }
  }

  private updateCrosshairButton(): void {
    if (!this.crosshairBtnEl) return;
    if (this.crosshairVisible) {
      this.crosshairBtnEl.style.background = '#e8a838';
      this.crosshairBtnEl.style.color = '#0b0b0d';
      this.crosshairBtnEl.title = 'Drag crosshair on video (auto-hides 1s after release · double-click to reset to bottom)';
    } else if (this.hasPinnedTarget) {
      this.crosshairBtnEl.style.background = 'rgba(232,168,56,0.22)';
      this.crosshairBtnEl.style.color = '#e8a838';
      this.crosshairBtnEl.title = 'Bubbles pinned to crosshair spot — click to move · double-click to reset to bottom';
    } else {
      this.crosshairBtnEl.style.background = 'rgba(255,255,255,0.08)';
      this.crosshairBtnEl.style.color = '#d6d3cb';
      this.crosshairBtnEl.title = 'Place crosshair on video for bubble position';
    }
  }

  private scheduleCrosshairFade(delayMs = 1000): void {
    if (this.crosshairHideTimer !== null) {
      clearTimeout(this.crosshairHideTimer);
      this.crosshairHideTimer = null;
    }
    this.crosshairHideTimer = window.setTimeout(() => {
      if (this.crosshairEl) {
        this.crosshairEl.style.transition = 'opacity 0.25s ease';
        this.crosshairEl.style.opacity = '0';
        window.setTimeout(() => {
          this.removeCrosshair();
          this.updateCrosshairButton();
        }, 260);
      }
    }, delayMs);
  }

  private mountCrosshair(): void {
    this.removeCrosshair();
    this.crosshairVisible = true;
    const el = document.createElement('div');
    el.id = 'pg-target-crosshair';
    const accent = this.memberColor || '#e8a838';
    Object.assign(el.style, {
      position: 'fixed',
      zIndex: String(OVERLAY_Z_INDEX),
      width: '38px',
      height: '38px',
      transform: 'translate(-50%, -50%)',
      cursor: 'grab',
      pointerEvents: 'auto',
      userSelect: 'none',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      opacity: '1',
      filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.85))',
    });
    el.innerHTML = `
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <circle cx="18" cy="18" r="11" stroke="${accent}" stroke-width="1.8" stroke-dasharray="4 3" fill="rgba(11,11,13,0.35)"/>
        <circle cx="18" cy="18" r="2.5" fill="${accent}"/>
        <line x1="18" y1="2" x2="18" y2="10" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="18" y1="26" x2="18" y2="34" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="2" y1="18" x2="10" y2="18" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="26" y1="18" x2="34" y2="18" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    `;

    let dragging = false;
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.crosshairHideTimer !== null) {
        clearTimeout(this.crosshairHideTimer);
        this.crosshairHideTimer = null;
      }
      el.style.transition = '';
      el.style.opacity = '1';
      dragging = true;
      el.style.cursor = 'grabbing';

      const onMove = (ev: MouseEvent) => {
        if (!dragging) return;
        const video = this.getVideo();
        const rect = video
          ? video.getBoundingClientRect()
          : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
        if (rect.width <= 0 || rect.height <= 0) return;
        const xPct = ((ev.clientX - rect.left) / rect.width) * 100;
        const yPct = ((ev.clientY - rect.top) / rect.height) * 100;
        this.targetXPercent = Math.max(4, Math.min(84, xPct));
        this.targetYPercent = Math.max(6, Math.min(84, yPct));
        this.positionCrosshair();
      };

      const onUp = () => {
        dragging = false;
        el.style.cursor = 'grab';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        this.chatInputEl?.focus();
        // Auto-fade the crosshair reticle 1 second after placing while keeping the spot pinned!
        this.scheduleCrosshairFade(1000);
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    el.addEventListener('click', (e) => e.stopPropagation());

    this.getOverlayMountRoot().appendChild(el);
    this.crosshairEl = el;
    this.positionCrosshair();
  }

  private positionCrosshair(): void {
    if (!this.crosshairEl) return;
    const video = this.getVideo();
    const rect = video
      ? video.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const px = rect.left + (this.targetXPercent / 100) * rect.width;
    const py = rect.top + (this.targetYPercent / 100) * rect.height;
    this.crosshairEl.style.left = `${px}px`;
    this.crosshairEl.style.top = `${py}px`;
  }

  private removeCrosshair(): void {
    if (this.crosshairHideTimer !== null) {
      clearTimeout(this.crosshairHideTimer);
      this.crosshairHideTimer = null;
    }
    this.crosshairVisible = false;
    this.crosshairEl?.remove();
    this.crosshairEl = null;
  }

  private applyChatOnlyMode(): void {
    if (this.expandedPanelEl) {
      this.expandedPanelEl.style.display = this.chatOnlyMode ? 'none' : 'flex';
    }
    if (this.drawerPaddingTarget()) {
      this.chatDrawerEl!.style.padding = this.chatOnlyMode ? '8px' : '12px';
      this.chatDrawerEl!.style.borderRadius = this.chatOnlyMode ? '12px' : '14px';
    }
    if (this.caretBtnEl) {
      this.caretBtnEl.textContent = this.chatOnlyMode ? '▴' : '▾';
      this.caretBtnEl.title = this.chatOnlyMode
        ? 'Expand room controls'
        : 'Chat only (hide controls)';
    }
  }

  private drawerPaddingTarget(): boolean {
    return Boolean(this.chatDrawerEl);
  }

  private renderMembersStrip(): void {
    if (!this.membersStripEl) return;
    this.membersStripEl.innerHTML = '';
    const list =
      this.members.length > 0
        ? this.members
        : [
            {
              id: this.memberId,
              name: this.memberName,
              color: this.memberColor,
              isHost: this.isHost,
              service: detectStreamingService(),
              videoTimeMs: 0,
              driftMs: 0,
            },
          ];
    for (const m of list) {
      const chip = document.createElement('span');
      Object.assign(chip.style, {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '2px 7px',
        borderRadius: '999px',
        background: 'rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.08)',
        fontSize: '10.5px',
        color: '#e7e4dd',
      });
      const dot = document.createElement('span');
      Object.assign(dot.style, {
        width: '6px',
        height: '6px',
        borderRadius: '50%',
        background: m.color || '#38E8D0',
      });
      const label = document.createElement('span');
      label.textContent = `${m.name} · ${m.service}`;
      chip.append(dot, label);
      this.membersStripEl.appendChild(chip);
    }
  }

  private updateDrawerButtons(): void {
    if (this.adToggleBtnEl) {
      this.adToggleBtnEl.textContent = this.inAdBreak ? 'In ad' : 'Ad break';
      this.adToggleBtnEl.style.background = this.inAdBreak
        ? 'rgba(232,168,56,0.22)'
        : 'rgba(255,255,255,0.08)';
      this.adToggleBtnEl.style.color = this.inAdBreak ? '#e8a838' : '#d6d3cb';
    }
    if (this.catchUpDrawerBtnEl) {
      const behindSec = Math.round(this.behindMs / 1000);
      this.catchUpDrawerBtnEl.textContent =
        behindSec >= 2 ? `Catch up +${behindSec}s` : 'Catch up';
    }
  }

  private renderChatLog(): void {
    if (!this.chatLogEl) return;
    if (this.recentChats.length === 0) {
      this.chatLogEl.innerHTML =
        '<div style="color:#78756f;font-size:11px;padding:4px 2px">Press C anytime to toggle chat. Hit "Ad break" during ads, then "Catch up" to jump back to everyone.</div>';
      return;
    }
    this.chatLogEl.innerHTML = '';
    for (const item of this.recentChats.slice(-8)) {
      const row = document.createElement('div');
      Object.assign(row.style, {
        background: 'rgba(255,255,255,0.04)',
        borderRadius: '7px',
        padding: '4px 7px',
        lineHeight: '1.35',
      });
      const who = document.createElement('span');
      who.style.fontWeight = '700';
      who.style.color = item.senderColor;
      who.style.marginRight = '6px';
      who.textContent = item.senderName;
      const body = document.createElement('span');
      body.style.color = '#f0ede6';
      body.textContent = item.text;
      row.append(who, body);
      this.chatLogEl.appendChild(row);
    }
    this.chatLogEl.scrollTop = this.chatLogEl.scrollHeight;
  }

  private makeMiniBtn(label: string, onClick: () => void, highlight = false): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    Object.assign(b.style, {
      all: 'unset',
      boxSizing: 'border-box',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: highlight ? '#e8a838' : 'rgba(255,255,255,0.08)',
      color: highlight ? '#0b0b0d' : '#d6d3cb',
      borderRadius: '7px',
      padding: '5px 9px',
      minHeight: '26px',
      fontSize: '11px',
      fontWeight: '600',
      lineHeight: '1.2',
      whiteSpace: 'nowrap',
      flexShrink: '0',
      cursor: 'pointer',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    });
    b.addEventListener('click', onClick);
    return b;
  }

  private removeChatDrawer(): void {
    this.chatDrawerEl?.remove();
    this.chatDrawerEl = null;
    this.expandedPanelEl = null;
    this.caretBtnEl = null;
    this.crosshairBtnEl = null;
    this.modeBtnEl = null;
    this.membersStripEl = null;
    this.chatLogEl = null;
    this.chatInputEl = null;
    this.adToggleBtnEl = null;
    this.catchUpDrawerBtnEl = null;
  }

  private showCountdown(sec: number): void {
    if (!this.countdownEl) {
      const el = document.createElement('div');
      el.id = 'pg-party-countdown';
      Object.assign(el.style, {
        position: 'fixed',
        inset: '0',
        zIndex: String(OVERLAY_Z_INDEX),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(5, 5, 10, 0.72)',
        backdropFilter: 'blur(6px)',
        pointerEvents: 'none',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      });
      this.getOverlayMountRoot().appendChild(el);
      this.countdownEl = el;
    }
    this.countdownEl.innerHTML = `
      <div style="width:120px;height:120px;border-radius:50%;border:2px solid #e8a838;background:rgba(11,11,13,0.92);display:flex;align-items:center;justify-content:center">
        <span style="font-family:ui-monospace,monospace;font-size:60px;font-weight:700;color:#f5f2eb">${sec}</span>
      </div>
      <div style="margin-top:12px;font-size:12px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;color:#a6a39d">
        Syncing devices
      </div>
    `;
  }

  private removeCountdown(): void {
    this.countdownEl?.remove();
    this.countdownEl = null;
  }

  private persistState(): void {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) {
        chrome.storage.local.set({ pgWatchParty: this.getStatus() }).catch(() => {});
      }
    } catch {}
  }
}
