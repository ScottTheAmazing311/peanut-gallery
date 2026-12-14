import type { NextRequest } from 'next/server';

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(h)) return true; // CGNAT / Tailscale
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function isRequestFromLocalSelfHost(request: NextRequest): boolean {
  if (process.env.ENABLE_LOCAL_PLEX_PROXY === 'true') return true;
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV) return false;
  const hostHeader = (request.headers.get('host') || '').split(':')[0];
  return isPrivateOrLoopbackHost(hostHeader);
}

/**
 * Validates a user-supplied Plex server URL before proxying:
 * - On local/self-hosted installs, permits LAN & localhost Plex servers (e.g. 127.0.0.1:32400).
 * - On public cloud hosts (Vercel / Sidequests), blocks private/loopback/cloud-metadata IPs
 *   to prevent SSRF while still permitting public HTTPS Plex servers (e.g. *.plex.direct).
 */
export function validatePlexUpstreamUrl(
  rawUrl: string,
  request: NextRequest,
): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Invalid Plex server URL (example: https://your-server.plex.direct:32400).' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// or https:// Plex URLs are supported.' };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname) && !isRequestFromLocalSelfHost(request)) {
    return {
      ok: false,
      error:
        'Local Plex addresses (127.0.0.1 / 192.168.x.x) cannot be reached from the hosted web app. Use your public HTTPS Plex URL (*.plex.direct) or enable Plex Remote Access.',
    };
  }

  return { ok: true, url: parsed };
}
