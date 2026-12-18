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
