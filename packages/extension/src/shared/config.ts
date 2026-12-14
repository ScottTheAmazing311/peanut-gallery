const DEFAULT_HUB_URL = 'https://peanutgallery.sidequests.party';

export const WEB_HUB_URL: string = (
  import.meta.env.VITE_WEB_HUB_URL || DEFAULT_HUB_URL
).replace(/\/+$/, '');

export function buildPartyInviteUrl(
  roomCode: string,
  params: { movie?: string; service?: string; host?: string },
): string {
  const q = new URLSearchParams();
  if (params.movie) q.set('movie', params.movie);
  if (params.service) q.set('service', params.service);
  if (params.host) q.set('host', params.host);
  const qs = q.toString();
  return `${WEB_HUB_URL}/party/${encodeURIComponent(roomCode)}${qs ? `?${qs}` : ''}`;
}

export function isWebHubHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  try {
    const configuredHost = new URL(WEB_HUB_URL).hostname.toLowerCase();
    if (host === configuredHost) return true;
  } catch {}

  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    host === 'peanutgallery.app' ||
    host.endsWith('.peanutgallery.app') ||
    host.includes('sidequests') ||
    host.endsWith('.vercel.app')
  );
}
