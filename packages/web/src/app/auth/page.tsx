'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  SPEAKER_PALETTE,
  USERNAME_RULE,
  accountError,
  accountLabel,
  isValidUsername,
  loginEmail,
  showRecoveryCode,
  tidyRecoveryCode,
} from '@peanut-gallery/shared';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { getLocalProfile, saveLocalProfile, type LocalUserProfile } from '@/lib/store';

export default function AuthPage() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [mode, setMode] = useState<'login' | 'signup' | 'recover'>('login');
  const [email, setEmail] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newCode, setNewCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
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
        const signedIn = (id: string, name: string) =>
          saveLocalProfile({
            id,
            display_name: name,
            email: accountLabel(loginEmail(email)),
            accent_color: accentColor,
          });

        if (mode === 'recover') {
          if (email.includes('@')) {
            throw new Error(
              'Recovery codes only work for username accounts. Accounts made with an email need Scott to reset them.',
            );
          }
          if (password.length < 6) throw new Error('Use a password of at least 6 characters.');
          const { data: fresh, error: err } = await supabase.rpc('peanut_recover', {
            p_username: email,
            p_code: tidyRecoveryCode(recoveryInput),
            p_password: password,
          });
          if (err) throw new Error('Could not reset the password. Try again in a minute.');
          if (typeof fresh !== 'string' || !fresh) {
            throw new Error('That username and recovery code do not match.');
          }
          const { data, error: signErr } = await supabase.auth.signInWithPassword({
            email: loginEmail(email),
            password,
          });
          if (signErr || !data.user) {
            setMode('login');
            setMessage('Password changed. Log in with it.');
            return;
          }
          signedIn(
            data.user.id,
            (data.user.user_metadata?.display_name as string) || accountLabel(data.user.email),
          );
          setRecoveryInput('');
          setNewCode(fresh);
          return;
        }

        if (mode === 'signup') {
          if (email.includes('@')) throw new Error('New accounts use a username, not an email.');
          if (!isValidUsername(email)) throw new Error(`Pick a username of ${USERNAME_RULE}.`);
          if (password.length < 6) throw new Error('Use a password of at least 6 characters.');
          const name = displayName.trim() || email.trim();
          const { data, error: err } = await supabase.auth.signUp({
            email: loginEmail(email),
            password,
            options: { data: { display_name: name, username: email.trim().toLowerCase() } },
          });
          if (err) throw new Error(accountError(err.message, true));
          if (!data.user || !data.session) {
            setMode('login');
            setMessage('Account made. Log in with it.');
            return;
          }
          signedIn(data.user.id, name);
          const { data: code } = await supabase.rpc('peanut_recovery_code');
          if (typeof code === 'string' && code) {
            setNewCode(code);
            return;
          }
          setMessage('Account created.');
          setTimeout(() => router.push('/studio'), 600);
          return;
        } else {
          const { data, error: err } = await supabase.auth.signInWithPassword({
            email: loginEmail(email),
            password,
          });
          if (err) throw new Error(accountError(err.message, false));
          if (data.user) {
            signedIn(
              data.user.id,
              (data.user.user_metadata?.display_name as string) || accountLabel(data.user.email),
            );
          }
          setMessage('Signed in.');
          setTimeout(() => router.push('/studio'), 500);
          return;
        }
      }

      const localProfile: LocalUserProfile = {
        id: `local-${(displayName || 'creator').toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}`,
        display_name: displayName.trim() || 'Guest',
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

        {newCode ? (
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-sm font-medium text-[#f5f2eb]">Save your recovery code</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#a6a39d]">
                There is no email on this account, so this code is the only way to reset a
                forgotten password. Write it down or save it somewhere safe.
              </p>
            </div>
            <div className="select-all font-mono text-xl tracking-wider text-[#e8a838]">
              {showRecoveryCode(newCode)}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(showRecoveryCode(newCode));
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
                className="rounded-lg border border-[#2a2a32] px-3 py-2 text-xs text-[#a6a39d] hover:text-[#f5f2eb]"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewCode(null);
                  setProfile(getLocalProfile());
                  router.push('/studio');
                }}
                className="flex-1 rounded-lg bg-[#f5f2eb] py-2 text-xs font-medium text-[#0b0b0d] hover:bg-[#e8a838]"
              >
                I saved it
              </button>
            </div>
          </div>
        ) : profile ? (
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

            {(!supabaseReady || mode === 'signup') && (
              <>
            <div>
              <label className="mb-1 block text-xs text-[#a6a39d]">Display name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required={!supabaseReady}
                placeholder={supabaseReady ? 'Shown on your bubbles (optional)' : undefined}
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

              </>
            )}

            {supabaseReady && (
              <>
                <div>
                  <label className="mb-1 block text-xs text-[#a6a39d]">Username</label>
                  <input
                    type="text"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
                  />
                  {mode === 'signup' && (
                    <p className="mt-1 text-xs text-[#767470]">{USERNAME_RULE}. No email needed.</p>
                  )}
                </div>
                {mode === 'recover' && (
                  <div>
                    <label className="mb-1 block text-xs text-[#a6a39d]">Recovery code</label>
                    <input
                      type="text"
                      value={recoveryInput}
                      onChange={(e) => setRecoveryInput(e.target.value)}
                      required
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-lg border border-[#232329] bg-[#0b0b0d] px-3 py-2 font-mono text-sm text-[#f5f2eb] outline-none focus:border-[#444450]"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs text-[#a6a39d]">
                    {mode === 'recover' ? 'New password' : 'Password'}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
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
              {loading ? 'Saving...' : mode === 'recover' ? 'Set new password' : 'Continue'}
            </button>

            {supabaseReady && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMessage(null);
                  setMode(mode === 'recover' ? 'login' : 'recover');
                }}
                className="block w-full text-center text-xs text-[#8e8c87] underline hover:text-[#f5f2eb]"
              >
                {mode === 'recover' ? 'Back to log in' : 'Forgot password?'}
              </button>
            )}
          </form>
        )}
      </div>
    </main>
  );
}
