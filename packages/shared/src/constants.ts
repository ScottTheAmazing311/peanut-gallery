export const OVERLAY_Z_INDEX = 2147483647;

export const POLL_INTERVAL_MS = 250;
export const AUDIO_DRIFT_CHECK_MS = 1000;
export const AUDIO_DRIFT_THRESHOLD_MS = 200;

export const BUBBLE_DEFAULT_DURATION_MS = 5000;
export const BUBBLE_MIN_DURATION_MS = 1000;
export const BUBBLE_MAX_DURATION_MS = 15000;
export const BUBBLE_FADE_IN_MS = 300;
export const BUBBLE_FADE_OUT_MS = 300;

export const FIXED_THOUGHTS_HEIGHT_PERCENT = 33;

export const MIN_RATING = 0.5;
export const MAX_RATING = 5.0;
export const RATING_STEP = 0.5;

export const STREAMING_SITES = [
  '*://*.netflix.com/*',
  '*://*.youtube.com/*',
  '*://*.disneyplus.com/*',
  '*://*.hulu.com/*',
  '*://*.amazon.com/*',
  '*://*.primevideo.com/*',
  '*://*.hbomax.com/*',
  '*://*.max.com/*',
] as const;

export const SUPABASE_STORAGE_BUCKET = 'commentary-audio';
