-- Sound Studio backup: a signed-in reader's saved soundscapes, favourite
-- sounds, Recently Played and Sound Journey, so they follow them to another
-- phone (src/lib/sound-studio-sync.ts).
--
-- One row per account holding the studio as the phone stores it
-- (StudioStore in src/lib/sound-studio.ts). The phone stays the first copy
-- and merges this one in; `version` lets two phones writing at once notice
-- and merge again instead of overwriting each other.
--
-- Voice recordings are deliberately absent: they never leave the phone.

-- Safe to run twice, like the others: the table and policy are only made once.
create table if not exists public.studio_backups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null
    check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2097152),
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);

alter table public.studio_backups enable row level security;

-- Signed in with a real account: not anonymous, as for practice sync.
drop policy if exists "studio backups: own row" on public.studio_backups;
create policy "studio backups: own row" on public.studio_backups
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  )
  with check (
    user_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

grant select, insert, update, delete on public.studio_backups to authenticated;
