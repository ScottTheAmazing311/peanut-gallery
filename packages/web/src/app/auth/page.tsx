'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SPEAKER_PALETTE } from '@peanut-gallery/shared';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { getLocalProfile, saveLocalProfile, type LocalUserProfile } from '@/lib/store';

export default function AuthPage() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('Scott');
  const [accentColor, setAccentColor] = useState<string>(SPEAKER_PALETTE[0]);
  const [profile, setProfile] = useState<LocalUserProfile | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setProfile(getLocalProfile());
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const supabase = createClient();
      if (supabase) {
        if (mode === 'signup') {
          const { data, error: err } = await supabase.auth.signUp({
            email,
            password,
            options: { data: { display_name: displayName || 'Creator' } },
          });
          if (err) throw err;
          if (data.user) {
            saveLocalProfile({
              id: data.user.id,
              display_name: displayName || email.split('@')[0],
              email,
              accent_color: accentColor,
            });
          }
          setMessage('Account created.');
          setTimeout(() => router.push('/studio'), 600);
          return;
        } else {
          const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
          if (err) throw err;
          if (data.user) {
            saveLocalProfile({
              id: data.user.id,
              display_name:
                (data.user.user_metadata?.display_name as string) || email.split('@')[0],
              email,
              accent_color: accentColor,
            });
          }
          setMessage('Signed in.');
          setTimeout(() => router.push('/studio'), 500);
          return;
        }
      }

      const localProfile: LocalUserProfile = {
        id: `local-${(displayName || 'creator').toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}`,
        display_name: displayName.trim() || 'Scott',
        email: email.trim() || 'local@peanutgallery',
        accent_color: accentColor,
      };
      saveLocalProfile(localProfile);
      setProfile(localProfile);
      setMessage('Profile saved.');
      setTimeout(() => router.push('/studio'), 400);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    saveLocalProfile(null);
    setProfile(null);
  }

  return (
    <main className="mx-auto max-w-sm px-4 pb-24 pt-14">
      <div className="rounded-2xl border border-[#272532] bg-[#16151c] p-6">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="Peanut Gallery"
            width={40}
            height={40}
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#e8a838]/30"
          />
          <div>
            <h1 className="font-display text-xl font-bold text-[#f7f3ea]">
              {profile ? profile.display_name : 'Take your seat'}
            </h1>
            <p className="text-xs text-[#9e9a92]">
              {supabaseReady
                ? 'Synced with your Chrome extension.'
                : 'Pick your name & bubble color for watch parties.'}
            </p>
          </div>
        </div>

        {profile ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-center gap-3 rounded-lg border border-[#232329] bg-[#0b0b0d] p-3">
              <span
                className="h-3.5 w-3.5 rounded-full"
                style={{ backgroundColor: profile.accent_color }}
              />
              <div>
                <div className="text-sm font-medium text-[#f5f2eb]">{profile.display_name}</div>
                <div className="text-xs text-[#767470]">{profile.email}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => router.push('/studio')}
                className="flex-1 rounded-lg bg-[#f5f2eb] py-2 text-xs font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
              >
                Open Studio
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border border-[#2a2a32] px-3 py-2 text-xs text-[#a6a39d] hover:text-[#f5f2eb]"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {supabaseReady && (
              <div className="grid grid-cols-2 rounded-lg bg-[#0b0b0d] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`rounded-md py-1.5 font-medium ${
                    mode === 'login' ? 'bg-[#1f1f24] text-[#f5f2eb]' : 'text-[#8e8c87]'
                  }`}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`rounded-md py-1.5 font-medium ${
                    mode === 'signup' ? 'bg-[#1f1f24] text-[#f5f2eb]' : 'text-[#8e8c87]'
                  }`}
                >
                  Sign up
                </button>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs text-[#a6a39d]">Display name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#a6a39d]">Speaker color</label>
              <div className="flex flex-wrap gap-2">
                {SPEAKER_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAccentColor(c)}
                    className={`h-6 w-6 rounded-full transition-transform ${
                      accentColor === c ? 'scale-110 ring-2 ring-[#f5f2eb] ring-offset-2 ring-offset-[#131316]' : ''
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>

            {supabaseReady && (
              <>
                <div>
                  <label className="mb-1 block text-xs text-[#a6a39d]">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#a6a39d]">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
                  />
                </div>
              </>
            )}

            {error && <p className="text-xs text-red-400">{error}</p>}
            {message && <p className="text-xs text-emerald-400">{message}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#f5f2eb] py-2.5 text-sm font-medium text-[#0b0b0d] transition-colors hover:bg-[#e8a838] disabled:opacity-60"
            >
              {loading ? 'Saving...' : 'Continue'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
