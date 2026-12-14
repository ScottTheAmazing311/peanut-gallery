'use client';

import Link from 'next/link';
import { useState } from 'react';
import { msToTimestamp, SPEAKER_PALETTE } from '@peanut-gallery/shared';
import { useExtensionBridge, type DetectedStreamTab } from '@/lib/extension-bridge';
import { getLocalProfile } from '@/lib/store';
import { IconCopy, IconExternal, IconMic } from './Icons';

const EXT_DIST_PATH = '/Users/homebase/Peanut Gallery/packages/extension/dist';

export function ConnectedStreamsBar() {
  const {
    installed,
    tabs,
    sendTestBubble,
    startPartyOnTab,
    joinPartyOnTab,
    leavePartyOnTab,
    countdownOnTab,
    sendLiveBubbleToTab,
    focusTab,
    openRecorderOnTab,
  } = useExtensionBridge();

  const [copiedPath, setCopiedPath] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [joinCodeByTab, setJoinCodeByTab] = useState<Record<number, string>>({});
  const [chatByTab, setChatByTab] = useState<Record<number, string>>({});
  const [busyTab, setBusyTab] = useState<number | null>(null);

  function flash(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2600);
  }

  function getUserIdentity() {
    const profile = getLocalProfile();
    return {
      name: profile?.display_name || 'Scott',
      color: profile?.accent_color || SPEAKER_PALETTE[0],
    };
  }

  async function handleTestBubble(tab: DetectedStreamTab) {
    setBusyTab(tab.tabId);
    try {
      await sendTestBubble(tab.tabId);
      await focusTab(tab.tabId);
      flash(`Sent test bubble to ${tab.service}`);
    } catch {
      flash('Could not send bubble — try refreshing the movie tab');
    } finally {
      setBusyTab(null);
    }
  }

  function buildInviteUrl(tab: DetectedStreamTab, code: string) {
    const q = new URLSearchParams();
    if (tab.title) q.set('movie', tab.title);
    if (tab.service) q.set('service', tab.service);
    q.set('host', getUserIdentity().name);
    return `${window.location.origin}/party/${code}?${q.toString()}`;
  }

  async function handleStartParty(tab: DetectedStreamTab) {
    setBusyTab(tab.tabId);
    try {
      const { name, color } = getUserIdentity();
      const res = await startPartyOnTab(tab.tabId, { name, color, controlMode: 'everyone' });
      const status = res?.status as { code?: string } | undefined;
      if (status?.code) {
        const inviteUrl = buildInviteUrl(tab, status.code);
        navigator.clipboard?.writeText(inviteUrl);
        flash(`Party ${status.code} live on ${tab.service} — invite link copied!`);
      }
    } catch {
      flash('Could not start Watch Party on that tab');
    } finally {
      setBusyTab(null);
    }
  }

  async function handleJoinParty(tab: DetectedStreamTab) {
    const code = (joinCodeByTab[tab.tabId] || '').trim().toUpperCase();
    if (!code) return;
    setBusyTab(tab.tabId);
    try {
      const { name, color } = getUserIdentity();
      await joinPartyOnTab(tab.tabId, { code, name, color });
      flash(`Joined ${code} on ${tab.service}`);
    } catch {
      flash('Could not join room — check code and refresh movie tab');
    } finally {
      setBusyTab(null);
    }
  }

  async function handleQuickChat(tab: DetectedStreamTab, e: React.FormEvent) {
    e.preventDefault();
    const text = (chatByTab[tab.tabId] || '').trim();
    if (!text) return;
    await sendLiveBubbleToTab(tab.tabId, text, 'fixed');
    setChatByTab((prev) => ({ ...prev, [tab.tabId]: '' }));
    flash(`Popped "${text.slice(0, 28)}" onto ${tab.service}`);
  }

  // Case 1: Extension not installed yet — quiet 1-line setup guide
  if (!installed) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#232329] bg-[#131316] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-[#a6a39d]">
          <span className="h-2 w-2 rounded-full bg-[#5c5a55]" />
          <span className="font-medium text-[#f5f2eb]">Connect to Plex, Netflix, or YouTube:</span>
          <span>
            Load unpacked extension in <code className="text-[#c4c1ba]">chrome://extensions</code>{' '}
            from <code className="text-[#e8a838]">packages/extension/dist</code>, then refresh your
            movie tab.
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(EXT_DIST_PATH);
            setCopiedPath(true);
            setTimeout(() => setCopiedPath(false), 1600);
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#2a2a32] px-2.5 py-1 text-xs text-[#f5f2eb] hover:border-[#444450]"
        >
          <IconCopy />
          {copiedPath ? 'Path copied' : 'Copy folder path'}
        </button>
      </div>
    );
  }

  // Case 2: Extension installed, waiting for a movie tab
  if (tabs.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#232329] bg-[#131316] px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#a6a39d]">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-medium text-[#f5f2eb]">Chrome Extension connected.</span>
          <span>Open a movie on Plex, Netflix, Max, or YouTube (and hit refresh once) to attach.</span>
        </div>
      </div>
    );
  }

  // Case 3: Active streaming video tab(s) detected!
  return (
    <div className="space-y-3 rounded-xl border border-[#2f3530] bg-[#121414] p-4">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-semibold text-[#f5f2eb]">
            Connected browser {tabs.length === 1 ? 'video' : `videos (${tabs.length})`}
          </span>
        </div>
        {feedback && <span className="text-[#e8a838]">{feedback}</span>}
      </div>

      <div className="space-y-3">
        {tabs.map((tab) => {
          const isBusy = busyTab === tab.tabId;
          return (
            <div
              key={tab.tabId}
              className="rounded-lg border border-[#232629] bg-[#0d0e10] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded bg-[#1e2124] px-2 py-0.5 font-medium text-[#e8a838]">
                      {tab.service}
                    </span>
                    <span className="truncate font-medium text-[#f5f2eb]">{tab.title}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#8e8c87]">
                    <span>{tab.isPlaying ? 'Playing' : 'Paused'}</span>
                    <span>·</span>
                    <span>{msToTimestamp(tab.currentTimeMs)}</span>
                    {tab.partyCode && (
                      <>
                        <span>·</span>
                        <span className="text-emerald-400">
                          Party {tab.partyCode} ({tab.partyMembersCount} synced)
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* 1-Click Direct Actions on Plex / Netflix / YouTube */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleTestBubble(tab)}
                    className="rounded-md bg-[#f5f2eb] px-3 py-1.5 font-medium text-[#0b0b0d] hover:bg-[#e8a838] disabled:opacity-50"
                  >
                    Send test bubble
                  </button>

                  {!tab.partyCode ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStartParty(tab)}
                      className="rounded-md border border-[#34343e] bg-[#18181e] px-3 py-1.5 font-medium text-[#f5f2eb] hover:border-[#e8a838] disabled:opacity-50"
                    >
                      Start Watch Party
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          countdownOnTab(tab.tabId);
                          focusTab(tab.tabId);
                        }}
                        className="rounded-md bg-[#e8a838] px-3 py-1.5 font-medium text-[#0b0b0d]"
                      >
                        3-2-1 Sync Start
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const inviteUrl = buildInviteUrl(tab, tab.partyCode!);
                          navigator.clipboard?.writeText(inviteUrl);
                          flash(`Copied invite link for ${tab.partyCode}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#2a2a32] px-2.5 py-1.5 font-mono text-[#e8a838] hover:border-[#444450]"
                      >
                        <IconCopy /> Copy invite link
                      </button>
                      <Link
                        href={`/party/${tab.partyCode}?movie=${encodeURIComponent(tab.title)}&service=${encodeURIComponent(tab.service)}&host=${encodeURIComponent(getUserIdentity().name)}`}
                        className="rounded-md border border-[#2a2a32] px-2.5 py-1.5 text-[#c4c1ba] hover:text-[#f5f2eb]"
                      >
                        Open room
                      </Link>
                      <button
                        type="button"
                        onClick={() => leavePartyOnTab(tab.tabId)}
                        className="text-[#8e8c87] hover:text-red-400"
                      >
                        Leave
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => openRecorderOnTab(tab.tabId)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#232329] px-2.5 py-1.5 text-[#c4c1ba] hover:text-[#f5f2eb]"
                  >
                    <IconMic size={12} /> Record
                  </button>

                  <button
                    type="button"
                    onClick={() => focusTab(tab.tabId)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#232329] px-2.5 py-1.5 text-[#8e8c87] hover:text-[#f5f2eb]"
                    title="Switch to this movie tab"
                  >
                    <IconExternal />
                  </button>
                </div>
              </div>

              {/* Join existing code OR send quick live bubble if already in party */}
              <div className="mt-3 border-t border-[#1c1d20] pt-2.5">
                {tab.partyCode ? (
                  <form
                    onSubmit={(e) => handleQuickChat(tab, e)}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatByTab[tab.tabId] || ''}
                      onChange={(e) =>
                        setChatByTab((prev) => ({ ...prev, [tab.tabId]: e.target.value }))
                      }
                      placeholder={`Pop a live bubble onto ${tab.service} & all synced friends...`}
                      className="flex-1 rounded-md border border-[#232329] bg-[#0b0b0d] px-3 py-1.5 text-xs text-[#f5f2eb] placeholder-[#5c5a55] outline-none focus:border-[#444450]"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[#222228] px-3 py-1.5 text-xs font-medium text-[#f5f2eb] hover:bg-[#2d2d36]"
                    >
                      Send bubble
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#767470]">Have a friend&apos;s code?</span>
                    <input
                      type="text"
                      value={joinCodeByTab[tab.tabId] || ''}
                      onChange={(e) =>
                        setJoinCodeByTab((prev) => ({
                          ...prev,
                          [tab.tabId]: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="REEL-4821"
                      className="w-28 rounded-md border border-[#232329] bg-[#0b0b0d] px-2.5 py-1 font-mono text-xs uppercase text-[#e8a838] placeholder-[#5c5a55] outline-none"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleJoinParty(tab)}
                      className="rounded-md border border-[#2a2a32] px-2.5 py-1 text-xs text-[#f5f2eb] hover:border-[#444450]"
                    >
                      Join on {tab.service}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
