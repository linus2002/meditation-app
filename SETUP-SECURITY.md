# Security fixes: live steps for the owner

The code for these fixes is in the repo. The steps below change live services, so you do them yourself, in this order. Until you do a step, things keep working as they do today; each step says what is still exposed until it's done.

## 1. Apply the new migrations (Supabase dashboard > SQL editor)

Paste and run each file in `supabase/migrations/`, in this order. Each one is safe to run twice.

| File | What it does | Until it's applied |
| --- | --- | --- |
| `20261208000002_revoke_delete_my_account.sql` | Stops signed-in callers running `delete_my_account()`, which deleted the sign-in but skipped the full deletion (support, pictures, rooms, analytics). The app doesn't call it: Profile uses `/api/account`. | Anyone signed in can still call it from the API and leave their support data behind. |
| `20261208000003_circles_no_anonymous.sql` | Anonymous accounts can no longer join circles or report answers, and only reports from real accounts count toward auto-hiding an answer. | Anonymous accounts can still join circles and help hide answers. |
| `20261208000004_resume_cleared_at.sql` | Adds `resume_points.cleared_at`, so a place you cleared stays cleared on your other phones. | The updated app finds the column missing and falls back to deleting the row, as it does today, so a cleared place can still come back from another phone. |
| `20261208000005_storage_limits.sql` | Caps each account at 20,000 sittings and 2,000 saved places (updates to existing rows are always allowed), and limits `profiles.region` to 64 characters. | No per-account limits. |
| `20261207000001_studio_backup.sql` | Adds `studio_backups`, one row per account, so saved soundscapes, favourite sounds, Recently Played and Sound Journey follow a reader to a new phone. Only a real (not anonymous) account can read or write its own row. | Sound Studio backup quietly does nothing: the app finds the table missing and skips it, so soundscapes stay on the phone they were made on. |
| `20261208000006_rooms_realtime.sql` | Lets only signed-in, non-anonymous accounts listen, speak and appear on `room:` Realtime channels. Takes effect once the app is built with `NEXT_PUBLIC_ROOMS_PRIVATE=1` (see ROOMS.md): apply this first, then turn the switch on. | Rooms use public channels: anyone with the project's public key and a room's code can join it. Turning the switch on before applying this makes every room fail to connect. |
| `20261208000001_support_images_bucket.sql` | Creates the private Storage bucket `support-images`: not public, 3 MB per file, JPEG/PNG/WebP only, and no policies, so only the service role can use it. | The Studio creates the bucket itself (private) on the first picture upload, so this can't break uploads. Run it anyway so the size and type limits apply. |

Afterwards, check under **Storage** that `support-images` exists and is **not** marked Public.

## 2. Deploy the Studio (Vercel, the Studio project)

Deploy the Studio with this change. No new environment variables are needed: it uses the `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` it already has. Keep `SANITY_API_WRITE_TOKEN` until step 3 is done, because it's still used to delete the old pictures.

What changes:

- **New support pictures** go to the private bucket. The app user (for their own pictures only) and Studio editors get signed links that work for one hour, made fresh each time a conversation is opened. If a conversation stays open for more than an hour, close and reopen it to get new links.
- **Studio-only server functions** (Support, Rooms, Analytics) now admit only a person who is an **Administrator or Editor** on the Sanity project. Robot/API tokens and viewers are refused. Before deploying, check under Sanity > Manage > Members that everyone who uses these tabs has one of those two roles.
- Support no longer reuses a cached sign-in when someone opens a conversation or uploads a picture, and the sign-in cache has a size limit.
- Deleting an account also deletes that person's Kapwa message counts.

Until you deploy: new screenshots still go to Sanity's public dataset, and any token that can see the project (including robot and viewer tokens) can read support, rooms and analytics.

## 3. Move the old support pictures out of Sanity

Run this from the repo root after step 2. It reads `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SANITY_API_WRITE_TOKEN` from your environment or `studio/.env.local`, and never prints them.

```
node scripts/support-images-move.mjs --dry-run   # counts only, changes nothing
node scripts/support-images-move.mjs
```

For each old picture, it copies the file into the private bucket, points the database row at the copy, then deletes the Sanity asset. It also deletes leftover `support-<uuid>` pictures in Sanity that no message uses. It lists any picture it couldn't move and leaves it as it was. You can safely run it again to retry.

Until you run it, pictures sent before step 2 stay public on Sanity's CDN to anyone who has the link. The app and Studio keep showing them, and account deletion still removes them. Once a run reports 0 failed, you can remove `SANITY_API_WRITE_TOKEN` from the Studio project if nothing else uses it.

## 4. Release the app, then deploy `kapwa-chat`

1. **Release the app** (web and Android). This release includes the Kapwa change below, paging for practice history (accounts with more than 1,000 sittings now get all of them, up to 2,000), cleared-place markers, the Sound Studio sync fixes, and analytics without IP or location data.
2. **Deploy the function** after the release:
   ```
   npx supabase functions deploy kapwa-chat
   ```
   Optional secret: `KAPWA_ANON_HOURLY_LIMIT` (default 10 messages an hour for a signed-out reader's anonymous account).

What changes: `kapwa-chat` now requires a Supabase sign-in on every request. For someone who isn't signed in, the app creates an anonymous account, the same way a first video like does. The hourly limit counts per account and no longer uses the caller's IP address, which callers could fake through `x-forwarded-for`. The app's context reaches the model as wrapped data inside a user message (not a system message), limited to 2,000 characters.

Check both of these in the Supabase dashboard:
- **Auth > Providers > Anonymous sign-ins** is on. It's already needed for video likes.
- **Auth > Rate limits > Anonymous sign-ins** is at the default (30 per hour per IP) or lower. This is what stops one person from creating many anonymous accounts to get around the limit.

If you deploy the function before releasing the app, people on the old app who aren't signed in get Kapwa's built-in replies instead of AI replies. Nothing else breaks. Until you deploy, signed-out readers can bypass the hourly limit by faking their IP address, and the 8,000-character context is still sent as a system message.

Note: `supabase/config.toml` still has a comment saying signed-out readers are limited per IP. Only the comment is out of date: keep `verify_jwt = false`, because the function checks the sign-in itself.

## 5. PostHog: turn off IP collection

In PostHog, go to **Settings > Project > IP data capture** and turn on **Discard client IP data**. The SDK can't remove the IP address that requests come from (its `ip` option no longer does anything), so this setting is what removes it. The released app already asks PostHog to skip GeoIP lookup (`$geoip_disable`) and removes any `$ip` and `$geoip_*` properties from events.

Until you turn it on, PostHog stores each reader's IP address. Until the app release in step 4, it also stores the location it looks up from that address.

## 6. Done in the repo, no live step

- `supabase/.temp/` is no longer tracked by git and is now in `.gitignore`. Your local copy stays where it is.
