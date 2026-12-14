/**
 * Safe random ID generator that works in ALL contexts — including non-HTTPS LAN IPs
 * (e.g. http://192.168.1.3:3005 on mobile Safari/Chrome where crypto.randomUUID is undefined).
 */
export function safeRandomId(prefix = '', length = 8): string {
  let raw = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      raw = crypto.randomUUID().replace(/-/g, '');
    } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(Math.ceil(length / 2) + 4);
      crypto.getRandomValues(bytes);
      raw = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall through to Math.random fallback
  }
  if (!raw) {
    raw =
      Math.random().toString(36).slice(2) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2);
  }
  const token = raw.slice(0, length);
  return prefix ? `${prefix}-${token}` : token;
}

/**
 * Copy text to clipboard even on non-HTTPS LAN HTTP pages where navigator.clipboard is undefined.
 */
export async function safeCopyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
