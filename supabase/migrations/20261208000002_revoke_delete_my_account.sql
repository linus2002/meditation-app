-- delete_my_account() removed the auth user directly, skipping the full
-- deletion that /api/account performs (support conversations, pictures, room
-- history, analytics and Kapwa usage first). Nothing in the app calls it;
-- the Profile screen uses /api/account. Nobody but the service role may run it.

revoke execute on function public.delete_my_account() from authenticated, anon, public;
