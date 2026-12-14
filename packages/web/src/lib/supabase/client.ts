import { createBrowserClient } from '@supabase/ssr';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

// No-op lock avoids navigator.locks errors on non-HTTPS LAN origins (e.g. mobile Safari over HTTP)
const safeNoopLock = async <R>(
  _name: string,
  _acquireTimeout: number,
  fn: () => Promise<R>,
): Promise<R> => await fn();

export function createClient() {
  if (!isSupabaseConfigured()) return null;
  try {
    return createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          lock: safeNoopLock,
        },
        realtime: {
          heartbeatIntervalMs: 12000,
          params: { eventsPerSecond: 20 },
        },
      },
    );
  } catch {
    return null;
  }
}
