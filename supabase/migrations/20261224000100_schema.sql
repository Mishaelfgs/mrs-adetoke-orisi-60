-- Mrs Adetoke Orisi @60: tables, reveal logic and access rules.

create type public.contribution_status as enum ('pending', 'approved', 'rejected');
create type public.media_kind as enum ('voice', 'video');

-- ---------------------------------------------------------------- tables

create table public.administrators (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.birthday_messages (
  id uuid primary key default gen_random_uuid(),
  contributor_name text not null check (char_length(btrim(contributor_name)) between 2 and 80),
  relationship text check (char_length(relationship) <= 60),
  message text not null check (char_length(btrim(message)) between 2 and 3000),
  status public.contribution_status not null default 'pending',
  reviewed_at timestamptz,
  reviewed_by uuid references public.administrators (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.voice_messages (
  id uuid primary key default gen_random_uuid(),
  contributor_name text not null check (char_length(btrim(contributor_name)) between 2 and 80),
  relationship text check (char_length(relationship) <= 60),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_seconds integer not null check (duration_seconds between 1 and 185),
  status public.contribution_status not null default 'pending',
  reviewed_at timestamptz,
  reviewed_by uuid references public.administrators (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.video_messages (
  id uuid primary key default gen_random_uuid(),
  contributor_name text not null check (char_length(btrim(contributor_name)) between 2 and 80),
  relationship text check (char_length(relationship) <= 60),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_seconds integer not null check (duration_seconds between 1 and 95),
  status public.contribution_status not null default 'pending',
  reviewed_at timestamptz,
  reviewed_by uuid references public.administrators (id) on delete set null,
  created_at timestamptz not null default now()
);

-- A recording is only listed once its upload has been checked by the server.
create table public.media_uploads (
  id uuid primary key default gen_random_uuid(),
  kind public.media_kind not null,
  contributor_name text not null,
  relationship text,
  storage_path text not null unique,
  mime_type text not null,
  duration_seconds integer not null,
  expires_at timestamptz not null default now() + interval '2 hours',
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 200),
  sort_order integer not null default 0,
  is_featured boolean not null default false,
  uploaded_by uuid references public.administrators (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index gallery_one_featured on public.gallery_images (is_featured) where is_featured;

create table public.celebration_settings (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  is_revealed boolean not null default false,
  revealed_at timestamptz,
  revealed_by uuid references public.administrators (id) on delete set null,
  schedule_enabled boolean not null default false,
  scheduled_for timestamptz,
  schedule_timezone text not null default 'Africa/Lagos',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (not schedule_enabled or scheduled_for is not null)
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (key, window_start)
);

create index on public.birthday_messages (status, created_at desc);
create index on public.voice_messages (status, created_at desc);
create index on public.video_messages (status, created_at desc);
create index on public.gallery_images (sort_order, created_at);

-- Default: reveal at the start of 25 December 2026 in Lagos. Admins can change it.
insert into public.celebration_settings (schedule_enabled, scheduled_for)
values (true, timestamp '2026-12-25 00:00:00' at time zone 'Africa/Lagos');

-- ------------------------------------------------------------- functions

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administrators where user_id = auth.uid());
$$;

-- True after a manual reveal OR once the scheduled time has passed, so the
-- reveal is on time even if the background job is late.
create function public.is_revealed() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select is_revealed or (schedule_enabled and scheduled_for <= now())
    from public.celebration_settings
  ), false);
$$;

create function public.get_celebration_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('revealed', public.is_revealed(), 'server_time', now());
$$;

create function public.enforce_admin_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(60251226);
  if (select count(*) from public.administrators) >= 2 then
    raise exception 'Only two administrators are allowed';
  end if;
  return new;
end $$;
create trigger administrators_limit before insert on public.administrators
for each row execute function public.enforce_admin_limit();

create function public.stamp_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.reviewed_at := now();
    new.reviewed_by := (select id from public.administrators where user_id = auth.uid());
  end if;
  return new;
end $$;
create trigger review_stamp before update on public.birthday_messages
for each row execute function public.stamp_review();
create trigger review_stamp before update on public.voice_messages
for each row execute function public.stamp_review();
create trigger review_stamp before update on public.video_messages
for each row execute function public.stamp_review();

-- Reversing also switches the schedule off; otherwise it would reveal again.
create function public.set_reveal(p_revealed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.celebration_settings set
    is_revealed = p_revealed,
    revealed_at = case when p_revealed then now() end,
    revealed_by = case when p_revealed
      then (select id from public.administrators where user_id = auth.uid()) end,
    schedule_enabled = false,
    updated_at = now()
  where singleton;
end $$;

-- p_local is the wall-clock time in p_timezone.
create function public.set_reveal_schedule(p_enabled boolean, p_local timestamp, p_timezone text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_at timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if not p_enabled then
    -- If the scheduled moment has already passed, the reveal has happened: keep it.
    update public.celebration_settings
    set is_revealed = public.is_revealed(), schedule_enabled = false, updated_at = now()
    where singleton;
    return;
  end if;
  if p_local is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Choose a valid date, time and timezone';
  end if;
  v_at := p_local at time zone p_timezone;
  if v_at <= now() then
    raise exception 'The scheduled time must be in the future';
  end if;
  if public.is_revealed() then
    raise exception 'The celebration is already revealed. Reverse it before scheduling.';
  end if;
  update public.celebration_settings
  set schedule_enabled = true, scheduled_for = v_at, schedule_timezone = p_timezone, updated_at = now()
  where singleton;
end $$;

create function public.run_scheduled_reveal() returns void
language sql security definer set search_path = '' as $$
  update public.celebration_settings
  set is_revealed = true, revealed_at = scheduled_for, revealed_by = null,
      schedule_enabled = false, updated_at = now()
  where schedule_enabled and scheduled_for <= now() and not is_revealed;
$$;

-- Returns true when the caller is still within the limit.
create function public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_hits integer;
begin
  insert into public.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

create function public.complete_media_upload(p_upload uuid, p_size bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u public.media_uploads; v_id uuid;
begin
  select * into u from public.media_uploads where id = p_upload for update;
  if not found or u.completed_at is not null or u.expires_at < now() then
    raise exception 'Upload not found or already completed';
  end if;
  if u.kind = 'voice' then
    insert into public.voice_messages (contributor_name, relationship, storage_path, mime_type, size_bytes, duration_seconds)
    values (u.contributor_name, u.relationship, u.storage_path, u.mime_type, p_size, u.duration_seconds)
    returning id into v_id;
  else
    insert into public.video_messages (contributor_name, relationship, storage_path, mime_type, size_bytes, duration_seconds)
    values (u.contributor_name, u.relationship, u.storage_path, u.mime_type, p_size, u.duration_seconds)
    returning id into v_id;
  end if;
  update public.media_uploads set completed_at = now() where id = u.id;
  return v_id;
end $$;

create function public.set_featured_image(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.gallery_images set is_featured = false where is_featured and id <> p_id;
  update public.gallery_images set is_featured = true where id = p_id;
end $$;

-- ---------------------------------------------------------------- grants
-- Start from nothing, then allow only what each role needs.

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select on public.birthday_messages, public.voice_messages, public.video_messages,
  public.gallery_images to anon, authenticated;
grant select on public.administrators, public.celebration_settings to authenticated;
-- Admins can change a tribute's status but not rewrite someone's words.
grant update (status) on public.birthday_messages, public.voice_messages, public.video_messages to authenticated;
grant delete on public.birthday_messages, public.voice_messages, public.video_messages to authenticated;
grant insert, delete on public.gallery_images to authenticated;
grant update (caption, sort_order) on public.gallery_images to authenticated;

grant execute on function public.is_admin(), public.is_revealed(), public.get_celebration_state()
  to anon, authenticated;
grant execute on function public.set_reveal(boolean),
  public.set_reveal_schedule(boolean, timestamp, text),
  public.set_featured_image(uuid) to authenticated;

-- ------------------------------------------------------------------- RLS

alter table public.administrators enable row level security;
alter table public.birthday_messages enable row level security;
alter table public.voice_messages enable row level security;
alter table public.video_messages enable row level security;
alter table public.media_uploads enable row level security;
alter table public.gallery_images enable row level security;
alter table public.celebration_settings enable row level security;
alter table public.rate_limits enable row level security;

create policy "admins read admins" on public.administrators
  for select to authenticated using (public.is_admin());
create policy "admins read settings" on public.celebration_settings
  for select to authenticated using (public.is_admin());

do $$
declare t text;
begin
  foreach t in array array['birthday_messages', 'voice_messages', 'video_messages'] loop
    execute format('create policy "read approved after reveal" on public.%I for select to anon, authenticated
      using (status = ''approved'' and public.is_revealed())', t);
    execute format('create policy "admins read" on public.%I for select to authenticated using (public.is_admin())', t);
    execute format('create policy "admins review" on public.%I for update to authenticated
      using (public.is_admin()) with check (public.is_admin())', t);
    execute format('create policy "admins delete" on public.%I for delete to authenticated using (public.is_admin())', t);
  end loop;
end $$;

create policy "gallery is public" on public.gallery_images
  for select to anon, authenticated using (true);
create policy "admins add photos" on public.gallery_images
  for insert to authenticated with check (public.is_admin());
create policy "admins edit photos" on public.gallery_images
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins delete photos" on public.gallery_images
  for delete to authenticated using (public.is_admin());
