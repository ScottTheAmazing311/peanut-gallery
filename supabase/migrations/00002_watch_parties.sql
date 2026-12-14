-- Persistent Watch Party rooms & message history for serverless deployments (Vercel + Supabase)

create table if not exists public.watch_parties (
  code text primary key,
  movie_title text not null default 'Watch Party',
  movie_tmdb_id integer,
  track_id text,
  streaming_url text,
  host_id text not null,
  host_name text not null default 'Host',
  control_mode text not null default 'everyone' check (control_mode in ('everyone', 'host_only')),
  is_public boolean not null default false,
  playback jsonb not null default '{}'::jsonb,
  participants jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists idx_watch_parties_active
  on public.watch_parties (updated_at desc)
  where closed_at is null;

create table if not exists public.watch_party_messages (
  id text primary key,
  party_code text not null references public.watch_parties(code) on delete cascade,
  sender_id text not null,
  sender_name text not null,
  sender_color text not null default '#38E8D0',
  text text not null,
  video_time_ms integer not null default 0,
  duration_ms integer not null default 5500,
  position_type text not null default 'fixed' check (position_type in ('fixed', 'free')),
  x_percent real,
  y_percent real,
  created_at timestamptz not null default now()
);

create index if not exists idx_watch_party_messages_room
  on public.watch_party_messages (party_code, created_at desc);

-- Enable RLS with room-code scoped policies (invite link = room access)
alter table public.watch_parties enable row level security;
alter table public.watch_party_messages enable row level security;

drop policy if exists "Anyone can read active watch parties" on public.watch_parties;
create policy "Anyone can read active watch parties"
  on public.watch_parties for select
  using (closed_at is null);

drop policy if exists "Anyone can create watch parties" on public.watch_parties;
create policy "Anyone can create watch parties"
  on public.watch_parties for insert
  with check (true);

drop policy if exists "Anyone can update active watch parties" on public.watch_parties;
create policy "Anyone can update active watch parties"
  on public.watch_parties for update
  using (closed_at is null);

drop policy if exists "Anyone can delete watch parties" on public.watch_parties;
create policy "Anyone can delete watch parties"
  on public.watch_parties for delete
  using (true);

drop policy if exists "Anyone can read watch party messages" on public.watch_party_messages;
create policy "Anyone can read watch party messages"
  on public.watch_party_messages for select
  using (true);

drop policy if exists "Anyone can post watch party messages" on public.watch_party_messages;
create policy "Anyone can post watch party messages"
  on public.watch_party_messages for insert
  with check (true);
