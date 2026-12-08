-- A place cleared on one phone (the session was finished or restarted) must
-- not come back from the account. Instead of deleting the row, the app keeps
-- it as a marker: position 0 and `cleared_at` set (src/lib/cloud-sync.ts).
-- Markers win over older places when phones merge, and are never resumed.

alter table public.resume_points add column if not exists cleared_at timestamptz;
