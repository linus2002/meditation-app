-- Serenity Rooms on private Realtime channels (Realtime Authorization).
--
-- A room is the channel `room:<CODE>` (src/hooks/use-room.ts). By default it
-- is a public channel: anyone holding the project's public key and the code
-- can join it. With NEXT_PUBLIC_ROOMS_PRIVATE=1 the app joins it as a private
-- channel instead, and Realtime checks these policies: only a signed-in,
-- non-anonymous account may listen or speak (broadcast) and appear (presence)
-- on room topics. Nothing else about rooms is stored in Supabase.
--
-- Order matters: apply this migration first, then turn the switch on in the
-- app's build. Phones on the old build keep using public channels until they
-- update, and the two kinds of channel don't hear each other.
--
-- Leaving "Allow public access" on under Realtime settings keeps public
-- channels working for older builds; private channels are checked either way.

drop policy if exists "rooms: members listen" on realtime.messages;
drop policy if exists "rooms: members speak" on realtime.messages;

create policy "rooms: members listen" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and left((select realtime.topic()), 5) = 'room:'
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

create policy "rooms: members speak" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and left((select realtime.topic()), 5) = 'room:'
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );
