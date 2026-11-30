-- Trainings-Tracker: Datenbank für Supabase
-- Einmal im Supabase-Dashboard unter "SQL Editor" ausführen.
--
-- Alle Daten liegen als JSON-Dokumente in einer Tabelle, adressiert über Pfade:
--   config/rules                     Split-Regeln des Trainers
--   clients/<user-id>                Profil eines Kunden
--   clients/<user-id>/plans/<id>     Pläne
--   clients/<user-id>/logs/<id>      Trainings
-- Kunden sehen und ändern nur ihre eigenen Pfade, Trainer sehen und ändern alles.

create table if not exists public.docs (
  path       text primary key,
  parent     text not null,
  owner      uuid,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists docs_parent_idx on public.docs (parent);
create index if not exists docs_owner_idx  on public.docs (owner);

create table if not exists public.coaches (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Elternpfad und Besitzer werden immer aus dem Pfad berechnet, nie vom Client übernommen.
create or replace function public.docs_fill() returns trigger
language plpgsql as $$
declare
  parts text[] := string_to_array(new.path, '/');
  n int := coalesce(array_length(parts, 1), 0);
begin
  if n < 2 or n % 2 = 1 or exists (select 1 from unnest(parts) p where p = '') then
    raise exception 'Ungültiger Pfad: %', new.path using errcode = '22023';
  end if;
  new.parent := array_to_string(parts[1:n - 1], '/');
  new.owner := null;
  if parts[1] = 'clients' and parts[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    new.owner := parts[2]::uuid;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists docs_fill on public.docs;
create trigger docs_fill before insert or update on public.docs
  for each row execute function public.docs_fill();

create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coaches where user_id = auth.uid());
$$;

alter table public.docs enable row level security;

drop policy if exists docs_read   on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;

create policy docs_read on public.docs for select to authenticated
  using (owner = auth.uid() or public.is_coach() or parent = 'config');
create policy docs_insert on public.docs for insert to authenticated
  with check (owner = auth.uid() or public.is_coach());
create policy docs_update on public.docs for update to authenticated
  using (owner = auth.uid() or public.is_coach())
  with check (owner = auth.uid() or public.is_coach());
create policy docs_delete on public.docs for delete to authenticated
  using (owner = auth.uid() or public.is_coach());

alter table public.coaches enable row level security;
drop policy if exists coaches_read_own on public.coaches;
create policy coaches_read_own on public.coaches for select to authenticated
  using (user_id = auth.uid());

-- Trainer festlegen (nur im SQL Editor ausführbar, nicht aus der App):
--   select public.make_coach('deine@email.de');
create or replace function public.make_coach(coach_email text) returns text
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(coach_email);
  if uid is null then return 'Kein Konto mit dieser E-Mail gefunden. Erst in der App registrieren.'; end if;
  insert into public.coaches (user_id) values (uid) on conflict do nothing;
  return 'Trainer-Zugang aktiviert.';
end $$;
revoke execute on function public.make_coach(text) from public, anon, authenticated;

-- Rechte: nur angemeldete Nutzer, alles weitere regeln die Policies oben.
revoke all on public.docs, public.coaches from anon;
revoke all on public.docs, public.coaches from authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.coaches to authenticated;
revoke execute on function public.docs_fill() from public, anon, authenticated;
