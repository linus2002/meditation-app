-- Sound Studio backup security checks. Run with `npx supabase test db`
-- against a local Supabase stack (`npx supabase start`). Everything runs in
-- one transaction and is rolled back.

begin;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@studio.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@studio.test');

set local role authenticated;

-- Reader A ------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","is_anonymous":false}';

select lives_ok(
  $$insert into public.studio_backups (user_id, data) values
    ('00000000-0000-0000-0000-0000000000a1', '{"soundscapes":[]}')$$,
  'a reader can back up their own studio');

select throws_ok(
  $$insert into public.studio_backups (user_id, data) values
    ('00000000-0000-0000-0000-0000000000b1', '{"soundscapes":[]}')$$,
  '42501', null,
  'a reader cannot write a backup for someone else');

select throws_ok(
  $$update public.studio_backups set data = '[]' where user_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '23514', null,
  'a backup must be an object');

-- Reader B ------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","is_anonymous":false}';

select is(
  (select count(*)::int from public.studio_backups),
  0,
  'a reader cannot see anyone else''s backup');

update public.studio_backups set version = 99 where user_id = '00000000-0000-0000-0000-0000000000a1';
reset role;
select is(
  (select version from public.studio_backups where user_id = '00000000-0000-0000-0000-0000000000a1'),
  1,
  'a reader cannot change anyone else''s backup');

-- An anonymous account (the kind video likes create) ---------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b1","is_anonymous":true}';

select throws_ok(
  $$insert into public.studio_backups (user_id, data) values
    ('00000000-0000-0000-0000-0000000000b1', '{"soundscapes":[]}')$$,
  '42501', null,
  'an anonymous account cannot keep a backup');

select * from finish();
rollback;
