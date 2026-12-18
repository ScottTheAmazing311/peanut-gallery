-- Peanut Gallery: full setup in a database it shares with another app.
-- Creates only Peanut Gallery's own tables, functions, sign-up step and audio
-- bucket. Touches nothing that is already there. All or nothing: if any line
-- fails, nothing is kept.
begin;

-- Peanut Gallery — Initial Schema
-- Run this in Supabase SQL Editor

-- Enable UUID generation
create extension if not exists "uuid-ossp";

-- ============================================================
-- TABLES
-- ============================================================

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.movies (
  id uuid primary key default uuid_generate_v4(),
  tmdb_id integer unique not null,
  title text not null,
  year integer not null,
  poster_url text,
  backdrop_url text,
  runtime_minutes integer not null,
  created_at timestamptz not null default now()
);

create table public.commentary_tracks (
  id uuid primary key default uuid_generate_v4(),
  movie_id uuid not null references public.movies(id) on delete cascade,
  title text not null,
  description text,
  has_audio boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  duration_ms integer not null default 0,
  avg_rating numeric(2,1) not null default 0.0,
  rating_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.track_creators (
  id uuid primary key default uuid_generate_v4(),
  track_id uuid not null references public.commentary_tracks(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  speaker_label text not null,
  color text not null,
  role text not null default 'owner' check (role in ('owner', 'collaborator')),
  unique (track_id, user_id)
);

create table public.text_events (
  id uuid primary key default uuid_generate_v4(),
  track_id uuid not null references public.commentary_tracks(id) on delete cascade,
  creator_id uuid not null references public.track_creators(id) on delete cascade,
  timestamp_ms integer not null,
  duration_ms integer not null,
  text text not null,
  position_type text not null default 'fixed' check (position_type in ('fixed', 'free')),
  x_percent numeric,
  y_percent numeric,
  created_at timestamptz not null default now()
);

create table public.audio_tracks (
  id uuid primary key default uuid_generate_v4(),
  track_id uuid not null references public.commentary_tracks(id) on delete cascade,
  storage_path text not null,
  file_size_bytes integer not null,
  format text not null,
  created_at timestamptz not null default now()
);

create table public.ratings (
  id uuid primary key default uuid_generate_v4(),
  track_id uuid not null references public.commentary_tracks(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  score numeric(2,1) not null check (score >= 0.5 and score <= 5.0),
  created_at timestamptz not null default now(),
  unique (track_id, user_id)
);

-- ============================================================
-- INDEXES
-- ============================================================

create index idx_commentary_tracks_movie_id on public.commentary_tracks(movie_id);
create index idx_commentary_tracks_status on public.commentary_tracks(status);
create index idx_track_creators_track_id on public.track_creators(track_id);
create index idx_track_creators_user_id on public.track_creators(user_id);
create index idx_text_events_track_id on public.text_events(track_id);
create index idx_text_events_timestamp on public.text_events(track_id, timestamp_ms);
create index idx_audio_tracks_track_id on public.audio_tracks(track_id);
create index idx_ratings_track_id on public.ratings(track_id);
create index idx_ratings_user_id on public.ratings(user_id);

-- ============================================================
-- RLS POLICIES
-- ============================================================

alter table public.users enable row level security;
alter table public.movies enable row level security;
alter table public.commentary_tracks enable row level security;
alter table public.track_creators enable row level security;
alter table public.text_events enable row level security;
alter table public.audio_tracks enable row level security;
alter table public.ratings enable row level security;

-- Users: anyone can read, users can update their own profile
create policy "Users are viewable by everyone" on public.users
  for select using (true);
create policy "Users can insert their own profile" on public.users
  for insert with check (auth.uid() = id);
create policy "Users can update their own profile" on public.users
  for update using (auth.uid() = id);

-- Movies: anyone can read, authenticated users can insert
create policy "Movies are viewable by everyone" on public.movies
  for select using (true);
create policy "Authenticated users can insert movies" on public.movies
  for insert with check (auth.role() = 'authenticated');

-- Commentary tracks: published visible to all, drafts visible to creators
create policy "Published tracks are viewable by everyone" on public.commentary_tracks
  for select using (
    status = 'published'
    or exists (
      select 1 from public.track_creators
      where track_creators.track_id = commentary_tracks.id
      and track_creators.user_id = auth.uid()
    )
  );
create policy "Track creators can insert tracks" on public.commentary_tracks
  for insert with check (auth.role() = 'authenticated');
create policy "Track owners can update tracks" on public.commentary_tracks
  for update using (
    exists (
      select 1 from public.track_creators
      where track_creators.track_id = commentary_tracks.id
      and track_creators.user_id = auth.uid()
      and track_creators.role = 'owner'
    )
  );
create policy "Track owners can delete tracks" on public.commentary_tracks
  for delete using (
    exists (
      select 1 from public.track_creators
      where track_creators.track_id = commentary_tracks.id
      and track_creators.user_id = auth.uid()
      and track_creators.role = 'owner'
    )
  );

-- Track creators: viewable by all, manageable by track owner
create policy "Track creators are viewable by everyone" on public.track_creators
  for select using (true);
create policy "Authenticated users can insert track creators" on public.track_creators
  for insert with check (auth.role() = 'authenticated');
create policy "Track owners can delete creators" on public.track_creators
  for delete using (
    exists (
      select 1 from public.track_creators as tc
      where tc.track_id = track_creators.track_id
      and tc.user_id = auth.uid()
      and tc.role = 'owner'
    )
  );

-- Text events: viewable if track is visible, editable by track creators
create policy "Text events are viewable with track" on public.text_events
  for select using (
    exists (
      select 1 from public.commentary_tracks
      where commentary_tracks.id = text_events.track_id
      and (
        commentary_tracks.status = 'published'
        or exists (
          select 1 from public.track_creators
          where track_creators.track_id = commentary_tracks.id
          and track_creators.user_id = auth.uid()
        )
      )
    )
  );
create policy "Track creators can insert text events" on public.text_events
  for insert with check (
    exists (
      select 1 from public.track_creators
      where track_creators.track_id = text_events.track_id
      and track_creators.user_id = auth.uid()
    )
  );
create policy "Track creators can update text events" on public.text_events
  for update using (
    exists (
      select 1 from public.track_creators
      where track_creators.track_id = text_events.track_id
      and track_creators.user_id = auth.uid()
    )
  );
create policy "Track creators can delete text events" on public.text_events
  for delete using (
    exists (
      select 1 from public.track_creators
      where track_creators.track_id = text_events.track_id
      and track_creators.user_id = auth.uid()
    )
  );

-- Audio tracks: same visibility as text events
create policy "Audio tracks are viewable with track" on public.audio_tracks
  for select using (
    exists (
      select 1 from public.commentary_tracks
      where commentary_tracks.id = audio_tracks.track_id
      and (
        commentary_tracks.status = 'published'
        or exists (
          select 1 from public.track_creators
          where track_creators.track_id = commentary_tracks.id
          and track_creators.user_id = auth.uid()
        )
      )
    )
  );
create policy "Track creators can insert audio tracks" on public.audio_tracks
  for insert with check (
    exists (
      select 1 from public.track_creators
      where track_creators.track_id = audio_tracks.track_id
      and track_creators.user_id = auth.uid()
    )
  );

-- Ratings: viewable by all, users can manage their own
create policy "Ratings are viewable by everyone" on public.ratings
  for select using (true);
create policy "Authenticated users can insert ratings" on public.ratings
  for insert with check (auth.uid() = user_id);
create policy "Users can update their own ratings" on public.ratings
  for update using (auth.uid() = user_id);
create policy "Users can delete their own ratings" on public.ratings
  for delete using (auth.uid() = user_id);

-- ============================================================
-- RATING TRIGGER — auto-update avg_rating + rating_count
-- ============================================================

create or replace function public.update_track_rating()
returns trigger as $$
begin
  if (tg_op = 'DELETE') then
    update public.commentary_tracks
    set
      avg_rating = coalesce((
        select round(avg(score)::numeric, 1)
        from public.ratings
        where track_id = old.track_id
      ), 0.0),
      rating_count = (
        select count(*)
        from public.ratings
        where track_id = old.track_id
      )
    where id = old.track_id;
    return old;
  else
    update public.commentary_tracks
    set
      avg_rating = coalesce((
        select round(avg(score)::numeric, 1)
        from public.ratings
        where track_id = new.track_id
      ), 0.0),
      rating_count = (
        select count(*)
        from public.ratings
        where track_id = new.track_id
      )
    where id = new.track_id;
    return new;
  end if;
end;
$$ language plpgsql security definer;

create trigger on_rating_change
  after insert or update or delete on public.ratings
  for each row
  execute function public.update_track_rating();

-- ============================================================
-- AUTO-CREATE USER PROFILE ON SIGNUP
-- ============================================================

create or replace function public.handle_new_pg_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Never let a profile problem block a sign-up.
  begin
    insert into public.users (id, display_name)
    values (new.id, coalesce(nullif(new.raw_user_meta_data->>'display_name', ''),
                             nullif(new.raw_user_meta_data->>'username', ''), 'Anonymous'))
    on conflict (id) do nothing;
  exception when others then
    null;
  end;
  return new;
end;
$$;

create trigger on_auth_user_created_pg
  after insert on auth.users
  for each row
  execute function public.handle_new_pg_user();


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

-- Peanut Gallery: recovery codes for username accounts.
-- A username account has no real email, so a forgotten password is reset with
-- a one-time code shown at sign-up. Only Peanut Gallery's own made-up
-- addresses (pg-<username>@sidequests.party) can use this; accounts from
-- other apps on this database are never touched.

create table if not exists public.peanut_recovery (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.peanut_recovery enable row level security;
revoke all on public.peanut_recovery from anon, authenticated;

create or replace function public.peanut_new_code(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  raw bytea := extensions.gen_random_bytes(12);
  code text := '';
begin
  for i in 0..11 loop
    code := code || substr(letters, (get_byte(raw, i) % 32) + 1, 1);
  end loop;
  insert into public.peanut_recovery (user_id, code_hash)
  values (p_user, extensions.crypt(code, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now();
  return code;
end;
$$;
revoke all on function public.peanut_new_code(uuid) from public, anon, authenticated;

-- Signed-in username account asks for a fresh recovery code (replaces the old one).
create or replace function public.peanut_recovery_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mail text;
begin
  if me is null then
    raise exception 'Sign in first';
  end if;
  select email into mail from auth.users where id = me;
  if mail is null or mail not like 'pg-%@sidequests.party' then
    raise exception 'Recovery codes are for username accounts';
  end if;
  return public.peanut_new_code(me);
end;
$$;
revoke all on function public.peanut_recovery_code() from public, anon;
grant execute on function public.peanut_recovery_code() to authenticated;

-- Forgotten password: username + recovery code + new password.
-- Returns a new recovery code (the old one stops working), or null if the
-- username and code do not match.
create or replace function public.peanut_recover(p_username text, p_code text, p_password text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uname text := lower(trim(p_username));
  code text := regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
  target uuid;
  stored text;
begin
  if uname !~ '^[a-z0-9_]{3,20}$' or length(code) <> 12 then
    return null;
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Use a password of at least 6 characters';
  end if;
  select u.id, r.code_hash into target, stored
  from auth.users u
  join public.peanut_recovery r on r.user_id = u.id
  where u.email = 'pg-' || uname || '@sidequests.party';
  if target is null or stored <> extensions.crypt(code, stored) then
    perform pg_sleep(1);
    return null;
  end if;
  update auth.users
  set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
      updated_at = now()
  where id = target;
  return public.peanut_new_code(target);
end;
$$;
revoke all on function public.peanut_recover(text, text, text) from public;
grant execute on function public.peanut_recover(text, text, text) to anon, authenticated;

-- ============================================================
-- AUDIO STORAGE
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('commentary-audio', 'commentary-audio', false, 524288000,
        array['audio/webm', 'audio/mp3', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4'])
on conflict (id) do nothing;

create policy "Peanut Gallery audio is playable by anyone"
  on storage.objects for select
  using (bucket_id = 'commentary-audio');

create policy "Signed-in creators can add Peanut Gallery audio"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'commentary-audio' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Creators can replace their own Peanut Gallery audio"
  on storage.objects for update to authenticated
  using (bucket_id = 'commentary-audio' and owner = auth.uid())
  with check (bucket_id = 'commentary-audio');

create policy "Creators can delete their own Peanut Gallery audio"
  on storage.objects for delete to authenticated
  using (bucket_id = 'commentary-audio' and owner = auth.uid());

-- Accounts that already exist here get no Peanut Gallery profile now; the app
-- makes one the first time such an account signs in to Peanut Gallery.
commit;
