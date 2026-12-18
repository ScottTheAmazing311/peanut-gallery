/**
 * Accounts are a username and a password. The sign-in service underneath needs
 * something shaped like an email, so a username gets a made-up address that is
 * never shown and never mailed. Older accounts that signed up with a real email
 * still sign in by typing that email.
 */
const MADE_UP_PREFIX = 'pg-';
const MADE_UP_DOMAIN = 'sidequests.party';

export const USERNAME_RULE = '3 to 20 letters, numbers or underscores';

export function cleanUsername(input: string): string {
  return input.trim().toLowerCase();
}

export function isValidUsername(input: string): boolean {
  return /^[a-z0-9_]{3,20}$/.test(cleanUsername(input));
}

/** What to hand the sign-in service for whatever was typed in the username box. */
export function loginEmail(input: string): string {
  const typed = input.trim();
  if (typed.includes('@')) return typed.toLowerCase();
  return `${MADE_UP_PREFIX}${cleanUsername(typed)}@${MADE_UP_DOMAIN}`;
}

/** The name to show for an account: the username, or the email for older accounts. */
export function accountLabel(email: string | null | undefined): string {
  if (!email) return '';
  const lower = email.toLowerCase();
  if (lower.startsWith(MADE_UP_PREFIX) && lower.endsWith(`@${MADE_UP_DOMAIN}`)) {
    return lower.slice(MADE_UP_PREFIX.length, -(`@${MADE_UP_DOMAIN}`.length));
  }
  return email;
}

/** Plain words for the sign-in service's error messages. */
export function accountError(message: string, signingUp: boolean): string {
  const m = message.toLowerCase();
  if (m.includes('already registered') || m.includes('already been registered')) {
    return 'That username is taken. Pick another, or log in if it is yours.';
  }
  if (m.includes('invalid login credentials')) return 'Wrong username or password.';
  if (m.includes('password') && (m.includes('at least') || m.includes('short') || m.includes('weak'))) {
    return 'Use a password of at least 6 characters.';
  }
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a minute and try again.';
  return signingUp ? `Could not create the account: ${message}` : `Could not log in: ${message}`;
}

/** Recovery codes are shown in groups of four, like ABCD-EFGH-JKLM. */
export function tidyRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function showRecoveryCode(code: string): string {
  return tidyRecoveryCode(code).replace(/(.{4})(?=.)/g, '$1-');
}
