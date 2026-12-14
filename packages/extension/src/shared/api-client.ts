import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

function hasValidChromeStorage(): boolean {
  try {
    return Boolean(typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local);
  } catch {
    return false;
  }
}

function isExtensionPage(): boolean {
  try {
    return typeof location !== 'undefined' && location.protocol === 'chrome-extension:';
  } catch {
    return false;
  }
}

// Safe storage adapter for chrome.storage.local — gracefully handles extension reloads
const chromeStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    if (!hasValidChromeStorage()) return null;
    try {
      const result = await chrome.storage.local.get(key);
      return result[key] ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (!hasValidChromeStorage()) return;
    try {
      await chrome.storage.local.set({ [key]: value });
    } catch {
      // Ignore invalidated extension context after reload
    }
  },
  removeItem: async (key: string): Promise<void> => {
    if (!hasValidChromeStorage()) return;
    try {
      await chrome.storage.local.remove(key);
    } catch {
      // Ignore invalidated extension context after reload
    }
  },
};

// No-op lock avoids navigator.locks SecurityError in sandboxed/opaque iframes
const safeNoopLock = async <R>(
  _name: string,
  _acquireTimeout: number,
  fn: () => Promise<R>,
): Promise<R> => await fn();

let cachedClient: SupabaseClient | null = null;

/**
 * Lazily creates the Supabase client on first use.
 * - Never executes at module import time (zero overhead / zero errors on streaming tabs & iframes).
 * - In content scripts (web pages like Plex/Netflix), disables auth background refresh timers,
 *   session persistence, and navigator.locks so reloading the extension never throws in open tabs.
 */
export function getSupabase(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const inExtPage = isExtensionPage();

  cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storage: chromeStorageAdapter,
      autoRefreshToken: inExtPage,
      persistSession: inExtPage,
      detectSessionInUrl: false,
      lock: safeNoopLock,
    },
    realtime: {
      heartbeatIntervalMs: 12000,
      params: { eventsPerSecond: 20 },
    },
  });

  return cachedClient;
}

// Lazy proxy so existing imports (`supabase.from(...)`, `supabase.auth...`) stay zero-cost on load
export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getSupabase();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
