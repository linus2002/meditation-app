-- Circles are for real accounts. Anonymous Supabase accounts (the kind a
-- first video like creates) have the authenticated role too, so the checks
-- below read the `is_anonymous` claim on the access token, as practice sync
-- does.

-- Joining: refused for anonymous accounts. Otherwise as before.
create or replace function public.join_circle(c uuid)
returns public.circles
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result public.circles;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'anonymous_not_allowed';
  end if;
  if not exists (select 1 from public.circles where id = c and status = 'open') then
    raise exception 'circle_not_open';
  end if;
  if exists (select 1 from public.circle_members where circle_id = c and user_id = me) then
    raise exception 'already_member';
  end if;
  if (select count(*) from public.circle_members where user_id = me) >= 2 then
    raise exception 'too_many_circles';
  end if;

  -- The guard trigger raises circle_full if the last seat has gone.
  insert into public.circle_members (circle_id, user_id) values (c, me);

  select * into result from public.circles where id = c;
  return result;
end;
$$;

revoke execute on function public.join_circle(uuid) from public, anon;
grant execute on function public.join_circle(uuid) to authenticated;

-- Reporting an answer: real accounts only.
drop policy if exists "reports: file" on public.response_reports;
create policy "reports: file" on public.response_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and author_id <> (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
    and public.is_circle_member(circle_id)
  );

-- Auto-hide: two different reporters with real accounts hide an answer.
-- Reports filed earlier by anonymous accounts no longer count.
create or replace function public.hide_reported_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(distinct r.reporter_id)
    from public.response_reports r
    join auth.users u on u.id = r.reporter_id
    where r.circle_id = new.circle_id
      and r.local_date = new.local_date
      and r.author_id = new.author_id
      and not coalesce(u.is_anonymous, false)
  ) >= 2 then
    update public.prompt_responses
    set hidden = true
    where circle_id = new.circle_id
      and local_date = new.local_date
      and user_id = new.author_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.hide_reported_response() from public, anon, authenticated;
