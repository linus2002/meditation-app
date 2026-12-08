-- Per-account ceilings, so one account can't fill the database.
--
-- Far above what any reader produces (20,000 sittings is a sitting a day for
-- over fifty years), so they only ever stop abuse. Updating a row that already
-- exists is always allowed, so a full account still syncs its own changes:
-- an upsert's BEFORE INSERT trigger runs even when it ends up updating.

create or replace function public.cap_rows_per_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cap integer := tg_argv[0]::integer;
  used integer;
begin
  if tg_table_name = 'practice_sessions' then
    if exists (select 1 from public.practice_sessions where user_id = new.user_id and id = new.id) then
      return new;
    end if;
    select count(*) into used
    from (select 1 from public.practice_sessions where user_id = new.user_id limit cap) s;
  elsif tg_table_name = 'resume_points' then
    if exists (select 1 from public.resume_points where user_id = new.user_id and item_key = new.item_key) then
      return new;
    end if;
    select count(*) into used
    from (select 1 from public.resume_points where user_id = new.user_id limit cap) s;
  else
    return new;
  end if;

  if used >= cap then
    raise exception 'row_limit_reached' using errcode = '54000';
  end if;
  return new;
end;
$$;

revoke execute on function public.cap_rows_per_user() from public, anon, authenticated;

drop trigger if exists practice_sessions_cap on public.practice_sessions;
create trigger practice_sessions_cap
  before insert on public.practice_sessions
  for each row execute function public.cap_rows_per_user('20000');

drop trigger if exists resume_points_cap on public.resume_points;
create trigger resume_points_cap
  before insert on public.resume_points
  for each row execute function public.cap_rows_per_user('2000');

-- profiles.region (unused so far) holds a short place name at most.
-- NOT VALID: enforced for every new write without failing on old rows.
alter table public.profiles drop constraint if exists profiles_region_length;
alter table public.profiles
  add constraint profiles_region_length check (region is null or char_length(region) <= 64) not valid;
