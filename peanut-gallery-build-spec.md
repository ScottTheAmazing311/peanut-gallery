# Peanut Gallery — Build Spec

> MST3K meets Pop Up Video. A Chrome extension that overlays commentary (audio and/or text bubbles) on top of any streaming video in the browser, synced to playback. Creators record commentary tracks tied to specific movies/shows, viewers browse and apply those tracks while watching.

---

## Stack

| Layer | Tech |
|-------|------|
| Extension | Chrome Extension (Manifest V3), TypeScript |
| Frontend (web hub) | Next.js, Tailwind |
| Backend / DB | Supabase (Postgres, Auth, Storage) |
| Audio storage | Supabase Storage (v1 — small-scale friend group testing) |
| Movie catalog | TMDB API |
| AI processing | Whisper (transcription), Claude API (speaker diarization, bubble generation) |
| Deployment | Vercel (web hub), Chrome Web Store (extension) |

---

## Data Model (Supabase)

### `users`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK, from Supabase Auth |
| display_name | text | Required |
| avatar_url | text | Nullable, future use |
| created_at | timestamptz | Default now() |

### `movies`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| tmdb_id | integer | Unique, from TMDB API |
| title | text | |
| year | integer | |
| poster_url | text | From TMDB |
| backdrop_url | text | From TMDB |
| runtime_minutes | integer | |
| created_at | timestamptz | |

### `commentary_tracks`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| movie_id | uuid | FK → movies |
| title | text | e.g. "First Watch Reactions" |
| description | text | Nullable |
| has_audio | boolean | Whether an audio track exists |
| status | text | `draft`, `published` |
| duration_ms | integer | Total duration |
| avg_rating | numeric(2,1) | Computed, 0.0–5.0 (half-star increments) |
| rating_count | integer | Computed |
| created_at | timestamptz | |

### `track_creators`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| track_id | uuid | FK → commentary_tracks |
| user_id | uuid | FK → users |
| speaker_label | text | e.g. "Scott", "Mike" — used for bubble attribution |
| color | text | Hex color for this speaker's bubbles |
| role | text | `owner`, `collaborator` |

### `text_events`

Each text bubble that appears on screen during playback.

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| track_id | uuid | FK → commentary_tracks |
| creator_id | uuid | FK → track_creators |
| timestamp_ms | integer | When this bubble appears (ms from movie start) |
| duration_ms | integer | How long it stays on screen |
| text | text | The commentary text |
| position_type | text | `fixed` or `free` |
| x_percent | numeric | Nullable. For `free` — horizontal position as % of screen width |
| y_percent | numeric | Nullable. For `free` — vertical position as % of screen height |
| created_at | timestamptz | |

### `audio_tracks`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| track_id | uuid | FK → commentary_tracks |
| storage_path | text | Path in Supabase Storage |
| file_size_bytes | integer | |
| format | text | `webm`, `mp3`, etc. |
| created_at | timestamptz | |

### `ratings`

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| track_id | uuid | FK → commentary_tracks |
| user_id | uuid | FK → users |
| score | numeric(2,1) | 0.5 to 5.0, half-star increments |
| created_at | timestamptz | |
| **Unique constraint** | | `(track_id, user_id)` — one rating per user per track |

---

## Chrome Extension Architecture (Manifest V3)

### Structure

```
peanut-gallery-extension/
├── manifest.json
├── background/
│   └── service-worker.ts       # Auth state, API calls, storage coordination
├── content/
│   ├── video-observer.ts       # Detects <video> elements, monitors playback state
│   ├── overlay-renderer.ts     # Injects overlay DOM, renders text bubbles
│   ├── audio-player.ts         # Plays commentary audio in sync with video
│   └── creator-recorder.ts     # Mic capture, text bubble authoring UI
├── popup/
│   ├── popup.html              # Extension popup — browse/select tracks
│   └── popup.ts
├── sidepanel/
│   ├── sidepanel.html          # Creator tools — recording controls, bubble editor
│   └── sidepanel.ts
└── shared/
    ├── types.ts
    ├── api-client.ts           # Supabase client wrapper
    └── sync-engine.ts          # Core sync logic between video + commentary
```

### Video Observer (`video-observer.ts`)

The most critical and fragile piece. Must work across Netflix, Hulu, Disney+, HBO Max, YouTube, Amazon Prime, etc.

**How it works:**

1. On page load (and on SPA navigation), scan the DOM for `<video>` elements
2. Use a `MutationObserver` to detect dynamically injected `<video>` elements (streaming sites lazy-load them)
3. Once a `<video>` is found, attach listeners:
   - `play` — start/resume commentary
   - `pause` — pause commentary
   - `seeked` — jump commentary to `video.currentTime`
   - `timeupdate` — fine-grained sync check (fires ~4x/sec)
   - `ratechange` — match commentary playback speed
4. Poll `video.currentTime` as a fallback sync mechanism (some players intercept native events)
5. Handle edge cases:
   - Multiple `<video>` elements on page (ads, previews) — identify the "main" video by size (largest visible video element)
   - Fullscreen transitions — overlay must follow the video into fullscreen
   - Picture-in-picture — detect and warn user that overlay won't follow
   - DRM-protected content — the `<video>` element still fires events even with encrypted media, so sync works; we just can't read pixel data (which we don't need to)

**Known platform quirks to handle:**

- Netflix: Uses a custom player wrapper. The `<video>` element is inside nested shadow DOMs on some versions. May need to traverse shadow roots.
- YouTube: Multiple `<video>` elements (ads + main content). Filter by container class.
- Amazon Prime: Aggressive DOM recycling. Re-attach observers when video element is replaced.
- Disney+: Bespoke player with non-standard event behavior. Polling fallback critical here.

### Overlay Renderer (`overlay-renderer.ts`)

Injects a transparent `<div>` overlay on top of the video element.

**Overlay DOM structure:**

```html
<div id="pg-overlay" style="
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  pointer-events: none;
  z-index: 2147483647;
  overflow: hidden;
">
  <!-- Fixed thoughts: bottom-third region -->
  <div id="pg-fixed-thoughts" style="
    position: absolute;
    bottom: 0; left: 0; right: 0;
    height: 33%;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 16px 24px;
    gap: 8px;
  ">
    <!-- Bubbles injected here -->
  </div>

  <!-- Free thoughts: full canvas -->
  <div id="pg-free-thoughts" style="
    position: absolute;
    top: 0; left: 0; right: 0; bottom: 0;
  ">
    <!-- Absolutely positioned bubbles -->
  </div>
</div>
```

**Bubble rendering:**

Each `text_event` becomes a bubble:

```html
<div class="pg-bubble" style="
  background: rgba(0, 0, 0, 0.75);
  color: white;
  padding: 8px 14px;
  border-radius: 8px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 15px;
  max-width: 400px;
  border-left: 3px solid ${speaker.color};
  animation: pgFadeIn 0.3s ease-out;
">
  <span class="pg-speaker" style="
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: ${speaker.color};
    display: block;
    margin-bottom: 2px;
  ">${speaker.label}</span>
  ${event.text}
</div>
```

**Rendering loop:**

- Subscribe to `video.currentTime` via the sync engine
- Maintain a sorted list of `text_events` for the active track
- Use a sliding window — show events where `timestamp_ms <= currentTime <= timestamp_ms + duration_ms`
- Animate bubbles in/out with CSS transitions (fade in, fade out)
- For `fixed` position: stack from bottom, oldest on top, newest at bottom
- For `free` position: place at `(x_percent, y_percent)` of the overlay

### Sync Engine (`sync-engine.ts`)

Central coordinator between video playback state and commentary state.

```typescript
interface SyncState {
  videoTime: number;        // Current video time in ms
  isPlaying: boolean;
  playbackRate: number;
  activeTrack: CommentaryTrack | null;
  activeTextEvents: TextEvent[];   // Currently visible bubbles
  audioOffset: number;      // Sync correction offset in ms
}
```

**Sync strategy:**

1. Primary: Listen to `<video>` element events
2. Secondary: Poll `video.currentTime` every 250ms as drift correction
3. If audio commentary is playing, check drift between audio `currentTime` and video `currentTime` every second. If drift > 200ms, resync audio (seek to correct position)
4. On seek: immediately clear all visible bubbles, recalculate active events for new position, seek audio track

### Creator Recorder (`creator-recorder.ts`)

Runs in the sidepanel. Provides the recording interface.

**Recording flow:**

1. Creator opens sidepanel, selects a movie (search TMDB)
2. Creator starts a new commentary track
3. Creator hits "Start Recording" — this triggers:
   - Start `MediaRecorder` on the user's mic input
   - Begin capturing timestamps relative to `video.currentTime`
   - Show the bubble authoring UI
4. During recording, creator can:
   - **Just talk** — audio is captured continuously
   - **Type a thought** — opens a small text input. On submit, creates a `text_event` at the current `video.currentTime` with a default 5-second duration
   - **Drag a thought** — after typing, click and drag the bubble to position it anywhere on screen. Sets `position_type: 'free'` and records `x_percent` / `y_percent`
   - **Adjust duration** — drag the edge of a bubble on a timeline strip to extend/shorten how long it appears
5. Creator hits "Stop Recording"
6. Audio is saved to Supabase Storage
7. Text events are saved to the DB

**Post-recording AI processing (optional):**

Creator can hit "Auto-generate text bubbles from audio" which triggers:

1. Upload audio to Whisper API → get timestamped transcript
2. Send transcript to Claude API with prompt:
   - "Break this commentary into discrete thoughts. Each thought should be a self-contained observation, joke, or comment. For each thought, provide: the text, the start timestamp, a suggested duration (3-8 seconds based on length), and the speaker name if multiple speakers are detected."
3. Claude returns structured JSON of `text_events`
4. Events are inserted into the DB with `position_type: 'fixed'`
5. Creator can review and edit in the sidepanel before publishing

**Speaker diarization for co-commentary:**

If the creator indicates multiple speakers:

1. Use Whisper with `--diarize` flag (or a dedicated diarization model like pyannote)
2. Map speaker labels (SPEAKER_00, SPEAKER_01) to the `track_creators` entries
3. Each generated `text_event` gets the correct `creator_id` based on who was speaking

---

## Web Hub (Next.js)

The companion website at `peanutgallery.app` (or similar). Not the primary experience — the extension is — but serves as the discovery and community layer.

### Pages

**`/` — Home**
- Hero explaining the concept
- Featured commentary tracks
- "Install Extension" CTA

**`/browse` — Browse Commentaries**
- Search by movie title (powered by TMDB search)
- Filter by: commentary style (audio, fixed text, free text), rating, recency
- Sort by: highest rated, newest, most popular
- Each result card shows: movie poster, commentary title, creator name(s), star rating, style badges

**`/movie/[tmdb_id]` — Movie Page**
- Movie details from TMDB (poster, synopsis, year, runtime)
- List of all available commentary tracks for this movie
- Each track shows: title, creator(s), avg rating, rating count, style tags
- "Watch with this commentary" button → deep link to open extension with this track loaded

**`/track/[id]` — Track Detail**
- Full track info: title, description, creators with speaker colors
- Rating breakdown (distribution of half-star ratings)
- "Watch Now" CTA
- If viewer has watched: show their rating, allow them to update

**`/creator/[id]` — Creator Profile (v1: lightweight)**
- Display name
- List of their commentary tracks with ratings
- Total tracks, average rating across all tracks

**`/auth` — Login / Signup**
- Supabase Auth (email/password to start, Google OAuth later)
- Shared auth state between web hub and extension

### API Routes (Next.js)

```
POST   /api/tracks              — Create new track
GET    /api/tracks              — List/search tracks (with filters)
GET    /api/tracks/[id]         — Get track detail + events
PUT    /api/tracks/[id]         — Update track metadata
POST   /api/tracks/[id]/events  — Batch upsert text events
DELETE /api/tracks/[id]/events  — Delete text events
POST   /api/tracks/[id]/audio   — Upload audio file (proxy to Supabase Storage)
POST   /api/tracks/[id]/rate    — Submit or update rating
GET    /api/movies/search       — Search TMDB
GET    /api/movies/[tmdb_id]    — Get movie detail (cache in local DB)
POST   /api/ai/transcribe       — Send audio to Whisper, return timestamped transcript
POST   /api/ai/generate-bubbles — Send transcript to Claude, return text_events JSON
```

---

## AI Processing Pipeline

### Transcription

**Input:** Audio file (webm/mp3) from Supabase Storage
**Output:** Timestamped transcript with speaker labels

```json
{
  "segments": [
    {
      "start_ms": 12400,
      "end_ms": 15800,
      "text": "Oh man, look at that shot. Kubrick was insane.",
      "speaker": "SPEAKER_00"
    },
    {
      "start_ms": 16200,
      "end_ms": 19500,
      "text": "The symmetry in every frame is wild.",
      "speaker": "SPEAKER_01"
    }
  ]
}
```

### Bubble Generation (Claude API)

**System prompt:**

```
You are a commentary editor for Peanut Gallery, a movie commentary platform.

Given a timestamped transcript of commentary, break it into discrete "thought bubbles" — self-contained observations, jokes, reactions, or comments that would appear as text overlays on screen while someone watches a movie.

Rules:
- Each thought should be 1-2 sentences max, punchy and readable at a glance
- Duration should be 3-8 seconds (shorter for quick reactions, longer for observations)
- Preserve the speaker attribution
- If a segment is just filler ("um", "uh", laughter), skip it
- If two segments form one continuous thought, merge them
- Clean up grammar lightly but preserve the speaker's voice and tone

Return JSON array:
[
  {
    "text": "The symmetry in every Kubrick frame is wild",
    "timestamp_ms": 12400,
    "duration_ms": 5000,
    "speaker": "SPEAKER_00"
  }
]
```

**Input:** The transcript JSON from Whisper
**Output:** Array of text_event objects ready to insert into the DB

---

## Creator Flow (End to End)

1. Creator installs Chrome extension, logs in
2. Navigates to a streaming service, starts the movie they want to commentate on
3. Opens the extension sidepanel → "New Commentary"
4. Searches for the movie via TMDB → selects it
5. Optionally adds a co-creator (enters their display name — they must also have an account)
6. Hits "Start Recording"
   - Extension identifies the `<video>` element on the page
   - Mic recording begins (MediaRecorder API)
   - Timer starts synced to `video.currentTime`
7. While watching:
   - Creator talks naturally (captured as audio)
   - Creator can type quick thoughts in the sidepanel text input → bubble appears on screen with speaker attribution
   - Creator can drag bubbles to reposition them (free placement mode)
8. Hits "Stop Recording"
   - Audio saved to Supabase Storage
   - All text events saved to DB
9. Post-recording options:
   - Review timeline of text events, adjust timing/duration/text
   - "Auto-generate bubbles from audio" → AI pipeline runs, adds text events from speech
   - Review AI-generated bubbles, edit/delete as needed
10. Set track metadata: title, description
11. Hit "Publish" → track status changes to `published`, visible to viewers

### Co-Commentary Paths

**Path A — Live together (one track):**
1. Both creators get on a call (Zoom, Discord, etc.)
2. One creator does the recording in the extension
3. Both talk into the single mic/recording
4. Post-recording, run speaker diarization to split speakers
5. Map SPEAKER_00/01 to the correct `track_creators` entries

**Path B — Separate recordings:**
1. Each creator records their own audio track independently
2. Each specifies their sync point: "My recording starts at movie timestamp 0:00" (or they provide an offset)
3. Both upload their audio to the same commentary track
4. The system stores them as separate `audio_tracks` entries
5. On playback, both audio tracks play simultaneously, each offset-corrected
6. Text events generated from each track are attributed to the correct creator

---

## Viewer Flow (End to End)

1. Viewer installs Chrome extension, logs in
2. Opens extension popup → "Browse Commentaries"
3. Searches for a movie → sees available tracks sorted by rating
4. Selects a track → sees detail: title, creators, style, rating
5. Chooses commentary mode:
   - **Audio only** — just hear the creators' commentary overlaid
   - **Fixed thoughts** — text bubbles appear in the bottom third
   - **Free thoughts** — text bubbles appear wherever the creator placed them
   - Can combine: audio + fixed text, audio + free text
   - Can layer multiple text tracks (but only one audio track at a time)
6. Navigates to the movie on their streaming service
7. Extension detects the `<video>` element
8. Viewer hits "Sync & Play" in the popup/sidepanel
   - Extension attaches to the video
   - Commentary starts from the current video position
9. During playback:
   - Text bubbles appear/disappear in sync with the video
   - Audio commentary plays in sync
   - If viewer pauses → commentary pauses
   - If viewer seeks → commentary seeks
   - If viewer changes playback speed → audio commentary adjusts (text timing auto-adjusts)
10. After watching, viewer can rate the track (0.5–5.0 stars, half-star increments)

---

## Rating System

- Half-star ratings: 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0
- One rating per user per track (upsert on re-rate)
- `avg_rating` and `rating_count` on `commentary_tracks` are computed columns (or updated via trigger)
- Browse/search results sort by rating by default (with minimum rating count threshold to avoid 1-rating-5-star tracks dominating)
- Rating UI: 5 stars, click to set, half-star precision (click left half of star = .5, right half = .0)

---

## Milestone Plan

### M1 — Foundation (Week 1-2)
- [ ] Supabase project setup: schema, auth, storage bucket
- [ ] Chrome extension scaffold (Manifest V3, TypeScript, build pipeline)
- [ ] Video observer: detect `<video>`, attach play/pause/seek listeners
- [ ] Basic overlay renderer: render hardcoded test bubbles on top of video
- [ ] Test on Netflix, YouTube, Disney+

### M2 — Creator Recording (Week 3-4)
- [ ] Sidepanel UI: new track flow, TMDB search, movie selection
- [ ] Mic recording via MediaRecorder API
- [ ] Text bubble authoring: type thought → appears on screen at current timestamp
- [ ] Save audio to Supabase Storage
- [ ] Save text events to Supabase DB
- [ ] Basic timeline review: see events on a timeline, edit text/timing

### M3 — Viewer Playback (Week 5-6)
- [ ] Extension popup: browse tracks, search by movie
- [ ] Sync engine: lock commentary to video playback state
- [ ] Audio commentary playback synced to video
- [ ] Text bubble rendering with fade in/out
- [ ] Commentary mode selector (audio, fixed, free)
- [ ] Drift correction (audio ↔ video sync check)

### M4 — AI Features (Week 7-8)
- [ ] Whisper transcription endpoint
- [ ] Claude bubble generation endpoint
- [ ] Speaker diarization for multi-person audio
- [ ] "Auto-generate bubbles" button in creator flow
- [ ] Review/edit AI-generated bubbles

### M5 — Community & Polish (Week 9-10)
- [ ] Rating system (submit, display, sort)
- [ ] Web hub: home, browse, movie page, track detail, creator profile
- [ ] Free thought placement: drag-and-drop bubble positioning
- [ ] Multi-text-track layering for viewers
- [ ] Co-creator flow: add collaborator, speaker label/color assignment

### M6 — Hardening (Week 11-12)
- [ ] Cross-platform testing: Netflix, Hulu, HBO Max, Amazon Prime, YouTube, Disney+
- [ ] Fullscreen overlay support
- [ ] Edge cases: ads, previews, multiple video elements
- [ ] Performance optimization: overlay rendering, memory usage
- [ ] Error handling, offline graceful degradation

---

## Open Questions / Future Considerations

- **Monetization:** Eventually creators could charge per track or there's a membership model with profit sharing for contributors. Not in scope for v1.
- **Mobile:** A companion PWA / second-screen experience could let mobile users hear audio commentary while watching on a TV. Deprioritized for now.
- **Moderation:** If this grows beyond friend group, need content moderation for commentary tracks. Flag/report system.
- **Sync precision:** Some streaming services add variable-length intros/recaps. May need a manual "nudge" control (±5 seconds) for viewers to fine-tune sync.
- **Legal:** Commentary is transformative use / fair use territory, but worth monitoring. We never touch the video content itself — we only overlay on top of the user's own playback.
