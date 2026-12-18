export const OVERLAY_Z_INDEX = 2147483647;

export const POLL_INTERVAL_MS = 200;
export const AUDIO_DRIFT_CHECK_MS = 1000;
export const AUDIO_DRIFT_THRESHOLD_MS = 200;

export const BUBBLE_DEFAULT_DURATION_MS = 5000;
export const BUBBLE_MIN_DURATION_MS = 1500;
export const BUBBLE_MAX_DURATION_MS = 15000;
export const BUBBLE_FADE_IN_MS = 280;
export const BUBBLE_FADE_OUT_MS = 280;

export const FIXED_THOUGHTS_HEIGHT_PERCENT = 34;

export const MIN_RATING = 0.5;
export const MAX_RATING = 5.0;
export const RATING_STEP = 0.5;

export const SPEAKER_PALETTE = [
  '#FF5E6C', // Cinema Crimson
  '#38E8D0', // Electric Teal
  '#F5B942', // Marquee Gold
  '#A78BFA', // Projector Violet
  '#60A5FA', // Neon Cobalt
  '#FB923C', // Reel Tangerine
  '#4ADE80', // Emerald Glow
  '#F472B6', // Velvet Rose
] as const;

export const STREAMING_SITES = [
  '*://*.netflix.com/*',
  '*://*.youtube.com/*',
  '*://*.disneyplus.com/*',
  '*://*.hulu.com/*',
  '*://*.amazon.com/*',
  '*://*.primevideo.com/*',
  '*://*.hbomax.com/*',
  '*://*.max.com/*',
  '*://*.plex.tv/*',
  '*://*.tv.apple.com/*',
  '*://*.peacocktv.com/*',
  '*://*.paramountplus.com/*',
  '*://*.tubitv.com/*',
  '*://*.vimeo.com/*',
  '*://*.crunchyroll.com/*',
  '*://*.twitch.tv/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
] as const;

export const SUPABASE_STORAGE_BUCKET = 'commentary-audio';

export const CHROME_STORE_URL =
  'https://chromewebstore.google.com/detail/peanut-gallery/hjjeldemammhgbncmfeinimolcjegclj';
