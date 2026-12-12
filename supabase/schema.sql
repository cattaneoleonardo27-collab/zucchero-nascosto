-- Zucchero Nascosto — schema Supabase (progetto DataNicolodi, ref yseourgxwpugfcuuulaw)
-- Stato applicato il 2026-12-02. Il progetto conteneva già profiles/posts/clouds
-- di un altro lavoro: qui è documentato solo ciò che usa questa app.

-- 1. Profili ---------------------------------------------------------------
-- La tabella esisteva già con: id, email, role, first_login, created_at.
alter table public.profiles add column if not exists display_name text;
alter table public.profiles alter column email drop not null;
alter table public.profiles alter column role set default 'student';

alter table public.profiles enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

drop policy if exists "profiles leggibili" on public.profiles;
create policy "profiles leggibili" on public.profiles
  for select using (true);

drop policy if exists "profiles aggiornabili da admin" on public.profiles;
create policy "profiles aggiornabili da admin" on public.profiles
  for update using (public.is_admin());

-- Ripara account creati senza profilo: ognuno può inserire solo il proprio,
-- sempre come studente (mai auto-promozione ad admin).
drop policy if exists "profili creabili da soli" on public.profiles;
create policy "profili creabili da soli" on public.profiles
  for insert to authenticated
  with check (id = auth.uid() and role = 'student');

-- 2. Primo utente registrato = admin ---------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_first boolean;
begin
  perform pg_advisory_xact_lock(732451);
  select not exists (select 1 from public.profiles where role = 'admin') into is_first;

  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1)),
    case when is_first then 'admin' else 'student' end
  )
  on conflict (id) do update set email = excluded.email;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Modelli proposti ------------------------------------------------------
create table if not exists public.models (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null default 'snack' check (category in ('bibite', 'snack')),
  format text,
  sugar numeric,
  unit text default 'ml',
  slug text unique,                  -- per i modelli del catalogo: uguale all'id in src/data.js
  file_path text not null,           -- "models/<user>/<file>.glb"
  cover_path text,                   -- "media/<user>/<file>.jpg"
  license text,
  source_url text,
  status text not null default 'check'
    check (status in ('check', 'auto_rejected', 'pending', 'published', 'rejected')),
  auto_check jsonb,
  author_id uuid not null references public.profiles(id) on delete cascade,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  published_at timestamptz
);

alter table public.models enable row level security;

drop policy if exists "modelli pubblicati" on public.models;
create policy "modelli pubblicati" on public.models
  for select using (status = 'published');

drop policy if exists "modelli propri o admin" on public.models;
create policy "modelli propri o admin" on public.models
  for select using (author_id = auth.uid() or public.is_admin());

drop policy if exists "modelli inseribili" on public.models;
create policy "modelli inseribili" on public.models
  for insert to authenticated
  with check (author_id = auth.uid() and status in ('check', 'auto_rejected', 'pending'));

drop policy if exists "modelli aggiornabili" on public.models;
create policy "modelli aggiornabili" on public.models
  for update to authenticated
  using (public.is_admin() or (author_id = auth.uid() and status in ('check', 'auto_rejected', 'rejected')));

-- 4. Cartellone + commenti -------------------------------------------------
create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  data jsonb not null default '{"strokes": [], "images": []}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.boards enable row level security;

drop policy if exists "cartellone leggibile" on public.boards;
create policy "cartellone leggibile" on public.boards
  for select using (true);

drop policy if exists "cartellone scrivibile" on public.boards;
create policy "cartellone scrivibile" on public.boards
  for update to authenticated using (true);

drop policy if exists "cartellone creabile" on public.boards;
create policy "cartellone creabile" on public.boards
  for insert to authenticated with check (true);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 800),
  created_at timestamptz not null default now()
);

alter table public.comments enable row level security;

drop policy if exists "commenti leggibili" on public.comments;
create policy "commenti leggibili" on public.comments
  for select using (true);

drop policy if exists "commenti inseribili" on public.comments;
create policy "commenti inseribili" on public.comments
  for insert to authenticated with check (author_id = auth.uid());

insert into public.boards (title, data)
select 'Cartellone di classe', '{"strokes": [], "images": []}'::jsonb
where not exists (select 1 from public.boards);

-- 5. Storage ---------------------------------------------------------------
-- Bucket pubblici: models (GLB, max 25 MB) e media (immagini, max 8 MB).
drop policy if exists "storage upload autenticati" on storage.objects;
create policy "storage upload autenticati" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('models', 'media'));

drop policy if exists "storage modifica autenticati" on storage.objects;
create policy "storage modifica autenticati" on storage.objects
  for update to authenticated
  using (bucket_id in ('models', 'media'))
  with check (bucket_id in ('models', 'media'));

drop policy if exists "storage lettura modelli e media" on storage.objects;
create policy "storage lettura modelli e media" on storage.objects
  for select to authenticated
  using (bucket_id in ('models', 'media'));

drop policy if exists "storage elimina propri" on storage.objects;
create policy "storage elimina propri" on storage.objects
  for delete to authenticated
  using (bucket_id in ('models', 'media') and (storage.foldername(name))[1] = auth.uid()::text);

-- 6. Auth ------------------------------------------------------------------
-- Impostazioni progetto: mailer_autoconfirm = true, site_url = http://127.0.0.1:5199
