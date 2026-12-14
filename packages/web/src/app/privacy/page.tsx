import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy — Peanut Gallery',
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 pb-24 pt-12 sm:px-6">
      <Link href="/" className="text-xs text-[#8e8c87] hover:text-[#f5f2eb]">
        ← Back to Peanut Gallery
      </Link>

      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-[#f5f2eb]">Privacy Policy</h1>
      <p className="mt-2 text-xs text-[#8e8c87]">Last updated: December 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#b9b6af]">
        <section>
          <h2 className="text-base font-medium text-[#f5f2eb]">What Peanut Gallery collects</h2>
          <p className="mt-2">
            Peanut Gallery only reads the minimum playback state (current video timestamp, play/pause
            status, and page title) needed to synchronize Watch Parties and display commentary
            overlays over your active streaming tab.
          </p>
        </section>

        <section>
          <h2 className="text-base font-medium text-[#f5f2eb]">Watch Party rooms &amp; chat</h2>
          <p className="mt-2">
            When you join or host a Watch Party, your chosen display name, bubble color, playback
            timestamps, and chat messages are synced with other participants in that room via
            Supabase Realtime. We do not sell user data, run third-party ad trackers, or inspect
            browsing history outside of active commentary or Watch Party sessions.
          </p>
        </section>

        <section>
          <h2 className="text-base font-medium text-[#f5f2eb]">Local storage &amp; credentials</h2>
          <p className="mt-2">
            Preferences such as display name, speaker color, and optional Plex server connection
            settings are stored locally in your browser. If you sign in with a creator account,
            authentication is handled by Supabase Auth.
          </p>
        </section>

        <section>
          <h2 className="text-base font-medium text-[#f5f2eb]">Contact</h2>
          <p className="mt-2">
            Questions or deletion requests can be sent via the Peanut Gallery project repository or
            host domain contact page.
          </p>
        </section>
      </div>
    </main>
  );
}
