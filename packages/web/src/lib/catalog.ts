import type { CommentaryTrack, Movie, TextEvent, TrackCreator } from '@peanut-gallery/shared';

export type ReelTheme = 'kubrick' | 'matrix' | 'noir' | 'jurassic' | 'jaws' | 'shining';

export interface ShowcaseMovie extends Movie {
  synopsis: string;
  tagline: string;
  genres: string[];
  director: string;
  accentFrom: string;
  accentTo: string;
  reelTheme: ReelTheme;
}

export interface ShowcaseCreatorProfile {
  id: string;
  display_name: string;
  handle: string;
  bio: string;
  favorite_genre: string;
  accent_color: string;
  joined_year: number;
}

export interface RichTrack extends CommentaryTrack {
  movie: ShowcaseMovie;
  creators: TrackCreator[];
  text_events: TextEvent[];
  style_tags: ('audio' | 'fixed' | 'free' | 'co-host' | 'trivia')[];
  rating_breakdown: Record<number, number>; // 1..5 bucket counts
  play_count: number;
  featured?: boolean;
  is_local?: boolean;
}

export const SHOWCASE_CREATORS: ShowcaseCreatorProfile[] = [
  {
    id: 'user-scott',
    display_name: 'Scott',
    handle: '@scott_reels',
    bio: 'Over-analyzes Kubrick camera angles at 2 AM and pauses every 14 seconds to point out boom mics.',
    favorite_genre: 'Sci-Fi & Cult Classics',
    accent_color: '#FF5E6C',
    joined_year: 2025,
  },
  {
    id: 'user-mike',
    display_name: 'Mike',
    handle: '@mikepopup',
    bio: 'Walking IMDB trivia engine. Specializes in unhinged continuity errors and 90s VFX deep dives.',
    favorite_genre: '90s Blockbusters',
    accent_color: '#38E8D0',
    joined_year: 2025,
  },
  {
    id: 'user-elena',
    display_name: 'Elena',
    handle: '@elena_cinema',
    bio: 'Cinematography nerd & sound-design obsessive. Drops crisp Pop-Up Video frame callouts.',
    favorite_genre: 'Neo-Noir & Horror',
    accent_color: '#F5B942',
    joined_year: 2025,
  },
  {
    id: 'user-devon',
    display_name: 'Devon',
    handle: '@devon_riffs',
    bio: 'First-time watcher reacting live to movies everyone assumes he already saw in high school.',
    favorite_genre: 'First-Watch Reactions',
    accent_color: '#A78BFA',
    joined_year: 2026,
  },
];

export const SHOWCASE_MOVIES: ShowcaseMovie[] = [
  {
    id: 'movie-2001',
    tmdb_id: 62,
    title: '2001: A Space Odyssey',
    year: 1968,
    poster_url: null,
    backdrop_url: null,
    runtime_minutes: 149,
    created_at: '2026-01-10T00:00:00Z',
    tagline: 'An epic drama of adventure and exploration.',
    synopsis:
      'Humanity finds a mysterious obsidian monolith buried beneath the lunar surface and sets off on a voyage to Jupiter with the sentient supercomputer HAL 9000.',
    genres: ['Sci-Fi', 'Mystery', 'Classic'],
    director: 'Stanley Kubrick',
    accentFrom: '#1c1545',
    accentTo: '#c84b31',
    reelTheme: 'kubrick',
  },
  {
    id: 'movie-matrix',
    tmdb_id: 603,
    title: 'The Matrix',
    year: 1999,
    poster_url: null,
    backdrop_url: null,
    runtime_minutes: 136,
    created_at: '2026-01-12T00:00:00Z',
    tagline: 'Welcome to the Real World.',
    synopsis:
      'A computer hacker learns from mysterious rebels about the true nature of his reality and his role in the war against its controllers.',
    genres: ['Sci-Fi', 'Action', 'Cyberpunk'],
    director: 'Lana & Lilly Wachowski',
    accentFrom: '#04291a',
    accentTo: '#0f766e',
    reelTheme: 'matrix',
  },
  {
    id: 'movie-bladerunner',
    tmdb_id: 78,
    title: 'Blade Runner',
    year: 1982,
    poster_url: null,
    backdrop_url: null,
    runtime_minutes: 117,
    created_at: '2026-01-15T00:00:00Z',
    tagline: 'Man has made his match... now it is his problem.',
    synopsis:
      'In a rain-drenched neo-noir Los Angeles of 2019, a burnt-out blade runner must pursue and terminate four replicants who stole a ship in space.',
    genres: ['Sci-Fi', 'Neo-Noir', 'Thriller'],
    director: 'Ridley Scott',
    accentFrom: '#1f0e38',
    accentTo: '#e0533c',
    reelTheme: 'noir',
  },
  {
    id: 'movie-jurassic',
    tmdb_id: 329,
    title: 'Jurassic Park',
    year: 1993,
    poster_url: null,
    backdrop_url: null,
    runtime_minutes: 127,
    created_at: '2026-01-18T00:00:00Z',
    tagline: 'An adventure 65 million years in the making.',
    synopsis:
      'A pragmatic paleontologist touring an almost complete theme park on an island in Central America is tasked with protecting a couple of kids after a power failure.',
    genres: ['Adventure', 'Sci-Fi', 'Thriller'],
    director: 'Steven Spielberg',
    accentFrom: '#2d1a05',
    accentTo: '#b45309',
    reelTheme: 'jurassic',
  },
  {
    id: 'movie-jaws',
    tmdb_id: 578,
    title: 'Jaws',
    year: 1975,
    poster_url: null,
    backdrop_url: null,
    runtime_minutes: 124,
    created_at: '2026-01-20T00:00:00Z',
    tagline: "Don't go in the water.",
    synopsis:
      'When a killer shark unleashes chaos on a beach community off Cape Cod, a local sheriff, a marine biologist, and an old seafarer hunt the beast down.',
    genres: ['Thriller', 'Adventure', 'Classic'],
    director: 'Steven Spielberg',
    accentFrom: '#041e3a',
    accentTo: '#0284c7',
    reelTheme: 'jaws',
  },
  {
    id: 'movie-shining',
    tmdb_id: 694,
    title: 'The Shining',
    year: 1980,
    poster_url: null,
    backdrop_url: null,
    runtime_minutes: 146,
    created_at: '2026-01-22T00:00:00Z',
    tagline: 'A masterpiece of modern horror.',
    synopsis:
      'A family heads to an isolated hotel for the winter where a sinister presence influences the father into violence while his psychic son sees horrific forebodings.',
    genres: ['Horror', 'Psychological', 'Classic'],
    director: 'Stanley Kubrick',
    accentFrom: '#3b0d11',
    accentTo: '#b91c1c',
    reelTheme: 'shining',
  },
];

function ev(
  id: string,
  trackId: string,
  creatorId: string,
  timestampMs: number,
  durationMs: number,
  text: string,
  positionType: 'fixed' | 'free' = 'fixed',
  xPercent: number | null = null,
  yPercent: number | null = null,
): TextEvent {
  return {
    id,
    track_id: trackId,
    creator_id: creatorId,
    timestamp_ms: timestampMs,
    duration_ms: durationMs,
    text,
    position_type: positionType,
    x_percent: xPercent,
    y_percent: yPercent,
    created_at: '2026-02-01T00:00:00Z',
  };
}

export const SHOWCASE_TRACKS: RichTrack[] = [
  {
    id: 'track-2001-kubrick',
    movie_id: 'movie-2001',
    movie: SHOWCASE_MOVIES[0],
    title: "Scott & Mike's 2 AM Kubrick Spiral",
    description:
      'Two film nerds lose their minds over one-point perspective, practical centrifuge sets, and why HAL 9000 definitely had passive-aggressive Slack energy.',
    has_audio: true,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.9,
    rating_count: 142,
    created_at: '2026-02-14T21:00:00Z',
    play_count: 1840,
    featured: true,
    style_tags: ['audio', 'fixed', 'free', 'co-host'],
    rating_breakdown: { 5: 121, 4: 17, 3: 3, 2: 1, 1: 0 },
    creators: [
      {
        id: 'tc-2001-scott',
        track_id: 'track-2001-kubrick',
        user_id: 'user-scott',
        speaker_label: 'Scott',
        color: '#FF5E6C',
        role: 'owner',
      },
      {
        id: 'tc-2001-mike',
        track_id: 'track-2001-kubrick',
        user_id: 'user-mike',
        speaker_label: 'Mike',
        color: '#38E8D0',
        role: 'collaborator',
      },
    ],
    text_events: [
      ev('e-2001-1', 'track-2001-kubrick', 'tc-2001-scott', 1500, 4800, 'Okay buckle up — not a single CGI pixel in this entire movie. Every frame is pure 1968 wizardry.', 'fixed'),
      ev('e-2001-2', 'track-2001-kubrick', 'tc-2001-mike', 4200, 5200, 'POP-UP FACT: The Monolith dimensions are 1:4:9 — the squares of the first three integers!', 'free', 62, 16),
      ev('e-2001-3', 'track-2001-kubrick', 'tc-2001-scott', 9500, 5000, 'Oh man, look at that symmetry. Kubrick literally measured this with a laser spirit level in his head.', 'fixed'),
      ev('e-2001-4', 'track-2001-kubrick', 'tc-2001-mike', 13500, 4800, 'If my smart speaker ever opens with "Good afternoon, gentlemen" in that tone, I am unplugging the router.', 'fixed'),
      ev('e-2001-5', 'track-2001-kubrick', 'tc-2001-mike', 17500, 5500, 'RED EYE WATCH: HAL’s lens was an actual 160° Nikon Nikkor fish-eye lens Kubrick bought off the shelf.', 'free', 14, 20),
      ev('e-2001-6', 'track-2001-kubrick', 'tc-2001-scott', 23500, 5000, 'Notice how the space station rotation syncs with The Blue Danube waltz? Greatest flex in cinema history.', 'fixed'),
      ev('e-2001-7', 'track-2001-kubrick', 'tc-2001-mike', 28800, 4600, 'Funniest part: Zero-gravity velcro slippers were considered peak 2001 fashion.', 'free', 58, 52),
      ev('e-2001-8', 'track-2001-kubrick', 'tc-2001-scott', 34000, 5200, 'Wait for the Stargate sequence... Douglas Trumbull invented slit-scan photography just to melt audiences’ brains.', 'fixed'),
      ev('e-2001-9', 'track-2001-kubrick', 'tc-2001-mike', 40200, 5000, 'Imagine seeing this in 70mm Cinerama in 1968 before anyone had even walked on the Moon.', 'fixed'),
      ev('e-2001-10', 'track-2001-kubrick', 'tc-2001-scott', 46000, 5200, 'PRO TIP: Watch this with our Trivia Layer enabled too — double the Pop-Up energy!', 'free', 16, 26),
      ev('e-2001-11', 'track-2001-kubrick', 'tc-2001-mike', 52000, 5500, '10/10 would let a mysterious cosmic rectangle upgrade my consciousness again.', 'fixed'),
    ],
  },
  {
    id: 'track-2001-trivia',
    movie_id: 'movie-2001',
    movie: SHOWCASE_MOVIES[0],
    title: 'Pop-Up Production Trivia Layer',
    description:
      'Pure VH1 Pop-Up Video style production notes, lens specs, and behind-the-scenes anecdotes. Designed to layer cleanly on top of any riff track!',
    has_audio: false,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.7,
    rating_count: 89,
    created_at: '2026-02-18T18:00:00Z',
    play_count: 960,
    style_tags: ['free', 'trivia'],
    rating_breakdown: { 5: 68, 4: 16, 3: 4, 2: 1, 1: 0 },
    creators: [
      {
        id: 'tc-2001-elena',
        track_id: 'track-2001-trivia',
        user_id: 'user-elena',
        speaker_label: 'Pop-Up Trivia',
        color: '#F5B942',
        role: 'owner',
      },
    ],
    text_events: [
      ev('e-triv-1', 'track-2001-trivia', 'tc-2001-elena', 2500, 5000, 'BUDGET NOTE: $10.5M in 1968 (~$95M today). Over $6.5M went strictly to practical special effects.', 'free', 10, 14),
      ev('e-triv-2', 'track-2001-trivia', 'tc-2001-elena', 11000, 5200, 'SET BUILD: The spinning centrifuge set cost $750,000 and rotated at 3 mph while actors jogged in place.', 'free', 54, 18),
      ev('e-triv-3', 'track-2001-trivia', 'tc-2001-elena', 21000, 5200, 'VOICE CASTING: Douglas Rain recorded all of HAL’s lines barefoot in 9.5 hours without seeing the footage.', 'free', 12, 46),
      ev('e-triv-4', 'track-2001-trivia', 'tc-2001-elena', 32000, 5000, 'EASTER EGG: Shift each letter of H-A-L forward by one and you get I-B-M (Clarke swore it was coincidence!).', 'free', 50, 24),
      ev('e-triv-5', 'track-2001-trivia', 'tc-2001-elena', 44500, 5500, 'AUDIO DESIGN: There is zero dialogue for the first 25 minutes and the final 23 minutes of the film.', 'free', 18, 16),
    ],
  },
  {
    id: 'track-matrix-glitches',
    movie_id: 'movie-matrix',
    movie: SHOWCASE_MOVIES[1],
    title: 'Glitch Hunt: Every Secret in The Matrix',
    description:
      'Color-grading breakdowns, wire-fu physics, sushi-recipe digital rain, and Devon experiencing Neo’s bullet-time dodge for the very first time.',
    has_audio: true,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.8,
    rating_count: 215,
    created_at: '2026-02-22T20:00:00Z',
    play_count: 2710,
    featured: true,
    style_tags: ['audio', 'fixed', 'free', 'co-host', 'trivia'],
    rating_breakdown: { 5: 180, 4: 26, 3: 7, 2: 2, 1: 0 },
    creators: [
      {
        id: 'tc-mat-elena',
        track_id: 'track-matrix-glitches',
        user_id: 'user-elena',
        speaker_label: 'Elena',
        color: '#F5B942',
        role: 'owner',
      },
      {
        id: 'tc-mat-devon',
        track_id: 'track-matrix-glitches',
        user_id: 'user-devon',
        speaker_label: 'Devon',
        color: '#A78BFA',
        role: 'collaborator',
      },
    ],
    text_events: [
      ev('e-mat-1', 'track-matrix-glitches', 'tc-mat-elena', 1200, 4800, 'Fun fact right off the bat: the falling green Matrix code is literally scanned Japanese sushi cookbook recipes!', 'free', 52, 16),
      ev('e-mat-2', 'track-matrix-glitches', 'tc-mat-devon', 4500, 4500, 'Wait WHAT?! All this time the secret of the universe was spicy tuna rolls?!', 'fixed'),
      ev('e-mat-3', 'track-matrix-glitches', 'tc-mat-elena', 10000, 5000, 'Watch the color grading: green tint = inside the Matrix, cold steel blue = the real world, warm yellow = the Construct.', 'fixed'),
      ev('e-mat-4', 'track-matrix-glitches', 'tc-mat-devon', 15500, 4600, 'Every single person in 1999 immediately bought tiny frameless sunglasses and a black trench coat after this scene.', 'fixed'),
      ev('e-mat-5', 'track-matrix-glitches', 'tc-mat-elena', 20500, 5200, 'CAMERA RIG: 120 still DSLR cameras arranged in a spiral fired sequentially to pull off Bullet Time.', 'free', 12, 22),
      ev('e-mat-6', 'track-matrix-glitches', 'tc-mat-devon', 27000, 4800, 'Still looks cleaner than half the $250M superhero movies released this year, honestly.', 'fixed'),
      ev('e-mat-7', 'track-matrix-glitches', 'tc-mat-elena', 33000, 5200, 'CONTINUITY SPOT: Look at the doorknob reflection in the Oracle scene — they hid the camera inside a coat and tie!', 'free', 54, 48),
      ev('e-mat-8', 'track-matrix-glitches', 'tc-mat-devon', 40000, 5000, 'Also why didn’t the machines just use cows instead of humans? Cows never learn kung fu.', 'fixed'),
      ev('e-mat-9', 'track-matrix-glitches', 'tc-mat-elena', 47000, 5500, 'Originally the script used human brains as distributed CPUs, not batteries — studio thought audiences wouldn’t get it.', 'fixed'),
    ],
  },
  {
    id: 'track-bladerunner-noir',
    movie_id: 'movie-bladerunner',
    movie: SHOWCASE_MOVIES[2],
    title: 'Neon Rain & Practical Miniatures',
    description:
      'A chill midnight appreciation track dissecting Syd Mead’s cyberpunk architecture, Vangelis synth swells, and the eternal Deckard debate.',
    has_audio: true,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.8,
    rating_count: 118,
    created_at: '2026-03-01T23:30:00Z',
    play_count: 1490,
    featured: true,
    style_tags: ['audio', 'fixed', 'free'],
    rating_breakdown: { 5: 99, 4: 14, 3: 4, 2: 1, 1: 0 },
    creators: [
      {
        id: 'tc-br-elena',
        track_id: 'track-bladerunner-noir',
        user_id: 'user-elena',
        speaker_label: 'Elena',
        color: '#F5B942',
        role: 'owner',
      },
      {
        id: 'tc-br-scott',
        track_id: 'track-bladerunner-noir',
        user_id: 'user-scott',
        speaker_label: 'Scott',
        color: '#FF5E6C',
        role: 'collaborator',
      },
    ],
    text_events: [
      ev('e-br-1', 'track-bladerunner-noir', 'tc-br-elena', 1500, 5000, 'The Hades Landscape opening used a 13-foot miniature cityscape shot with double-exposed smoke and fiber-optic lights.', 'free', 14, 18),
      ev('e-br-2', 'track-bladerunner-noir', 'tc-br-scott', 6800, 4800, 'This is the ultimate "study/sleep with rain sounds" movie until a flying police car blasts Vangelis at 110 decibels.', 'fixed'),
      ev('e-br-3', 'track-bladerunner-noir', 'tc-br-elena', 13000, 5200, 'SYNTH CHECK: That warm brass lead is Vangelis playing a Yamaha CS-80 live while watching rough cuts.', 'free', 54, 20),
      ev('e-br-4', 'track-bladerunner-noir', 'tc-br-scott', 20000, 5000, 'Wait — did you catch the tiny amber glow in his pupils? Ridley Scott bounced light off a 45-degree two-way mirror.', 'fixed'),
      ev('e-br-5', 'track-bladerunner-noir', 'tc-br-elena', 28000, 5200, 'FUN FACT: The "enhance" photo machine scene invented a Hollywood trope that crime procedurals still abuse 40 years later.', 'fixed'),
      ev('e-br-6', 'track-bladerunner-noir', 'tc-br-scott', 36000, 5000, 'Unpopular opinion: the origami unicorn settles the Deckard replicant debate completely. Fight me in the ratings.', 'fixed'),
      ev('e-br-7', 'track-bladerunner-noir', 'tc-br-elena', 44000, 5500, 'Rutger Hauer rewrote the "Tears in Rain" monologue the night before filming. Crew literally applauded on set.', 'free', 20, 48),
    ],
  },
  {
    id: 'track-jurassic-chaos',
    movie_id: 'movie-jurassic',
    movie: SHOWCASE_MOVIES[3],
    title: 'Chaos Theory & Terrible IT Security',
    description:
      'Why sparing no expense apparently meant hiring ONE overworked Unix sysadmin for an island full of apex predators.',
    has_audio: true,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.9,
    rating_count: 194,
    created_at: '2026-03-04T19:15:00Z',
    play_count: 2320,
    featured: true,
    style_tags: ['audio', 'fixed', 'free', 'co-host'],
    rating_breakdown: { 5: 175, 4: 15, 3: 3, 2: 1, 1: 0 },
    creators: [
      {
        id: 'tc-jp-mike',
        track_id: 'track-jurassic-chaos',
        user_id: 'user-mike',
        speaker_label: 'Mike',
        color: '#38E8D0',
        role: 'owner',
      },
      {
        id: 'tc-jp-devon',
        track_id: 'track-jurassic-chaos',
        user_id: 'user-devon',
        speaker_label: 'Devon',
        color: '#A78BFA',
        role: 'collaborator',
      },
    ],
    text_events: [
      ev('e-jp-1', 'track-jurassic-chaos', 'tc-jp-mike', 1800, 4800, 'John Hammond says "Spared no expense" five times and then pays Dennis Nedry basically minimum wage.', 'fixed'),
      ev('e-jp-2', 'track-jurassic-chaos', 'tc-jp-devon', 6500, 5000, 'POP-UP DETAIL: The T-Rex water glass ripple was created by plucking a guitar string taped underneath the dashboard!', 'free', 52, 20),
      ev('e-jp-3', 'track-jurassic-chaos', 'tc-jp-mike', 13000, 5000, 'Fun fact: the 3D "It’s a Unix system!" file browser was a real Silicon Graphics app called fsn.', 'free', 14, 24),
      ev('e-jp-4', 'track-jurassic-chaos', 'tc-jp-devon', 19500, 4800, 'Look, if a lawyer runs out of the jeep to hide in a thatch-roof bathroom, you ALREADY know his contract is up.', 'fixed'),
      ev('e-jp-5', 'track-jurassic-chaos', 'tc-jp-mike', 27000, 5000, 'SOUND DESIGN: The T-Rex roar is a mashup of a baby elephant, a tiger, and an alligator pitched down.', 'free', 56, 46),
      ev('e-jp-6', 'track-jurassic-chaos', 'tc-jp-devon', 35000, 5200, 'Wait: where did that 60-foot sheer concrete cliff suddenly appear from inside the T-Rex paddock?! Greatest geography glitch ever.', 'fixed'),
      ev('e-jp-7', 'track-jurassic-chaos', 'tc-jp-mike', 43500, 5200, 'Only 15 minutes of actual dinosaur screen time in the whole film — 6 minutes CGI, 9 minutes Stan Winston animatronics.', 'fixed'),
    ],
  },
  {
    id: 'track-jaws-bruce',
    movie_id: 'movie-jaws',
    movie: SHOWCASE_MOVIES[4],
    title: 'Thank Goodness Bruce Kept Breaking',
    description:
      'How a malfunctioning mechanical shark accidentally invented the modern summer blockbuster and greatest two-note score ever written.',
    has_audio: false,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.6,
    rating_count: 74,
    created_at: '2026-03-08T16:00:00Z',
    play_count: 890,
    style_tags: ['fixed', 'free', 'trivia'],
    rating_breakdown: { 5: 52, 4: 16, 3: 5, 2: 1, 1: 0 },
    creators: [
      {
        id: 'tc-jaws-scott',
        track_id: 'track-jaws-bruce',
        user_id: 'user-scott',
        speaker_label: 'Scott',
        color: '#FF5E6C',
        role: 'owner',
      },
    ],
    text_events: [
      ev('e-jw-1', 'track-jaws-bruce', 'tc-jaws-scott', 1500, 5000, 'When John Williams first played the 2-note theme on piano, Spielberg laughed because he thought it was a joke.', 'fixed'),
      ev('e-jw-2', 'track-jaws-bruce', 'tc-jaws-scott', 8500, 5200, 'MECHANICAL WOES: Saltwater corroded the pneumatic shark named Bruce on day 1 — forcing Spielberg to shoot from the shark’s POV.', 'free', 14, 18),
      ev('e-jw-3', 'track-jaws-bruce', 'tc-jaws-scott', 17000, 5000, 'Wait for the iconic dolly zoom on Chief Brody — zooming in while physically rolling the camera backward.', 'fixed'),
      ev('e-jw-4', 'track-jaws-bruce', 'tc-jaws-scott', 26000, 5000, 'AD-LIB ALERT: "You’re gonna need a bigger boat" was improvised by Roy Scheider as an inside joke about the cramped support barge!', 'free', 50, 22),
      ev('e-jw-5', 'track-jaws-bruce', 'tc-jaws-scott', 36000, 5200, 'The Mayor of Amity Island keeping the beaches open is still the most realistic villain motivation in cinema history.', 'fixed'),
    ],
  },
  {
    id: 'track-shining-overlook',
    movie_id: 'movie-shining',
    movie: SHOWCASE_MOVIES[5],
    title: 'Impossible Architecture of the Overlook',
    description:
      'Spatial callouts highlighting the impossible windows, disappearing chairs, and Steadicam choreography that subtly make your brain uneasy.',
    has_audio: false,
    status: 'published',
    duration_ms: 60000,
    avg_rating: 4.8,
    rating_count: 106,
    created_at: '2026-03-11T22:10:00Z',
    play_count: 1310,
    style_tags: ['fixed', 'free', 'trivia'],
    rating_breakdown: { 5: 88, 4: 13, 3: 4, 2: 1, 1: 0 },
    creators: [
      {
        id: 'tc-sh-elena',
        track_id: 'track-shining-overlook',
        user_id: 'user-elena',
        speaker_label: 'Elena',
        color: '#F5B942',
        role: 'owner',
      },
    ],
    text_events: [
      ev('e-sh-1', 'track-shining-overlook', 'tc-sh-elena', 1800, 5200, 'IMPOSSIBLE WINDOW: Ullman’s office is deep inside the building’s core, yet there’s a sunlit exterior window right behind him.', 'free', 54, 18),
      ev('e-sh-2', 'track-shining-overlook', 'tc-sh-elena', 9500, 5000, 'Garrett Brown invented the Steadicam just 4 years earlier and rode a wheelchair inches off the carpet behind Danny’s Big Wheel.', 'fixed'),
      ev('e-sh-3', 'track-shining-overlook', 'tc-sh-elena', 18500, 5200, 'SOUND TRANSITION: Listen to the wheels switch from thunderous hardwood to muffled carpet — instant tension rollercoaster.', 'free', 14, 48),
      ev('e-sh-4', 'track-shining-overlook', 'tc-sh-elena', 28000, 5000, 'Kubrick filmed the blood elevator shot only 3 times because it took 9 days to clean and reset the 300 gallons of stage blood.', 'fixed'),
      ev('e-sh-5', 'track-shining-overlook', 'tc-sh-elena', 38000, 5200, 'FUN DETAIL: Every foreign release had Jack’s typewriter pages re-typed in that language ("All work and no play...").', 'free', 50, 24),
    ],
  },
];

export function getMovieByTmdbId(tmdbId: number): ShowcaseMovie | undefined {
  return SHOWCASE_MOVIES.find((m) => m.tmdb_id === tmdbId);
}

export function getMovieById(id: string): ShowcaseMovie | undefined {
  return SHOWCASE_MOVIES.find((m) => m.id === id);
}

export function getCreatorById(id: string): ShowcaseCreatorProfile | undefined {
  return SHOWCASE_CREATORS.find((c) => c.id === id);
}
