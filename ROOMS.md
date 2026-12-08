# Serenity Rooms

Meditating together, live: one person opens a room, shares its code or link, and leads a session that everyone hears at the same moment. Members only.

## How it works

| Part | Where | What it holds |
| --- | --- | --- |
| The live room | Supabase Realtime channel `room:<CODE>` | Nothing stored. **Presence** says who is here; **broadcast** carries the host's session (start, pause, resume, stop, end) and the chat. |
| The sound | Each phone | Every phone plays the session from its own copy (`useSessionTrack`), held to the room's shared clock. No audio travels between phones. |
| The history | The Studio's server, `/api/rooms`, in its own Neon database | Each room (code, name, host, session played, times) and who attended (name, joined, left). |
| Browsing it | The Studio's **Rooms** tab (`/rooms-api`) | Read-only, for members of the Sanity project. |

- **Codes:** `K7QM-4XPA`, eight characters from 32 that can't be confused (no I, O, 0 or 1). About a trillion possibilities, from secure random numbers.
- **Host:** the person who opened the room leads while they're there; otherwise whoever has been in longest. Every phone works this out from the same presence list, so no vote is needed (`pickHost`). A phone believes "I opened this room" only from the first person it saw say so (`honourCreator`).
- **Following the host:** session changes and **End for everyone** are followed only when they come from the host as every phone sees it (`acceptPlayback`, `acceptClosed`). Chat is shown only from people in the room, under the name presence shows for them (`chatFromMember`).
- **Catching up:** a phone that connects says hello and, for 1.5 seconds, takes the newest state from whoever answers. Only then may it lead, so a host who comes back (the opener rejoining) first learns where the room is. The host answers hellos; if it is the one asking, anyone holding the state answers after a short random pause. Every change carries a version past the highest any phone has seen (`nextVersion`), so it never goes backwards.
- **Shared clock:** the host sends the session's times on its own clock along with the time it sent them. Each phone shifts them onto its own clock as they arrive (`fromHost`), so phones whose clocks disagree still play the same second. The host repeats the state, "no session" included, every 15 seconds for anyone who missed a message. Starting has a 1.5-second lead-in.
- **Sessions:** any library session with a recording, or a silent sit (5, 10 or 20 minutes).
- **Sound without a tap:** iPhones only let sound start from a tap on that phone, so the Join tap also plays a moment of silence and wakes the audio engine (`src/lib/unlock-audio.ts`). When a phone still refuses, or a call or another app takes the sound, the room shows **Tap to listen**. When the room's session plays, Sound Studio and any soundscape or music stop, and the phone app stays awake with the screen off while the room is live.
- **Recording:** each person records only their own attendance, under their sign-in, when they join and when they leave (including closing the page). Attendance is self-reported: the server can't see who was really in the live room, so it takes attendance only for rooms opened in the last 24 hours that haven't ended, or ended in the last 10 minutes (the host's own any time). Only the person who opened a room records its session and its end. The server limits a person to 12 new rooms an hour, and remembers a checked sign-in for a minute (at most 500).
- **Account deletion** removes the person's attendance, and their name from rooms they hosted. Other people's attendance stays.

Code: `src/lib/rooms.ts` (rules, tested), `src/hooks/use-room.ts` (the live room), `src/lib/rooms-api.ts`, `src/components/rooms/`, pages `/rooms` and `/room?code=`. Server: `studio/api/_lib/rooms.ts` (tested in `studio-tests/rooms.test.ts`), `studio/api/rooms.ts`, `studio/api/rooms-admin.ts`, `studio/tools/rooms.tsx`, `studio/roomsProxy.ts`.

## Setup

1. **Rooms database.** In Vercel, open the Studio project → **Storage** → create or connect a **Neon** database (e.g. `serenity-rooms`). Set the environment variable prefix to **`ROOMS_DATABASE`**: Vercel adds `_URL` to the prefix, so this gives `ROOMS_DATABASE_URL` and leaves support's `DATABASE_URL` alone. (A prefix of `ROOMS` would give `ROOMS_URL`, which the Studio doesn't read.) Leave "Create Database Branch For Deployment" unticked, so every deployment writes to the one database. Connect it to Production and Preview, then redeploy the Studio. If the connection can't be made or edited, add `ROOMS_DATABASE_URL` by hand in the Studio project's environment variables, with the connection string from Neon's **Connect** button. The tables are created on first use. For `sanity dev`, put `ROOMS_DATABASE_URL` in `studio/.env.local`.
2. **Supabase Realtime** must be on (Project Settings → Realtime). Nothing else is needed: rooms use no tables there.
3. **Optional:** `NEXT_PUBLIC_ROOMS_API` points the app at a different rooms server. By default it uses the Studio's, next to `/api/support`. `NEXT_PUBLIC_SITE_URL` makes invitation links point at the website; without it, the phone app shares the room code alone (its own address can't be opened by anyone else).
4. **Recommended: private channels.** Apply `supabase/migrations/20261208000006_rooms_realtime.sql` (policies on `realtime.messages` that let only signed-in, non-anonymous accounts listen, broadcast and appear on `room:` topics), then build the app with `NEXT_PUBLIC_ROOMS_PRIVATE=1`. Rooms then join as private channels (Realtime Authorization), so nobody without a member's sign-in can reach a room even with its code. Migration first, switch second: with the switch on and no policies, every room fails to connect. Phones on an older build use public channels and won't hear phones on private ones until they update. With the switch off (the default) rooms work exactly as before.

Without step 1, rooms still work; they just aren't recorded, and the Rooms tab says the database isn't set up.

## Limits

- **Connections:** Supabase's free plan allows about 200 Realtime connections at once across the app. One person in a room is one connection.
- **Privacy:** anyone with the code or link can join, so links shouldn't be posted publicly. There's no lock, waiting room or removing people yet.
- **Trust without private channels:** with `NEXT_PUBLIC_ROOMS_PRIVATE` off, a room is a public channel that anyone with the project's public key and the code can reach without signing in. Phones ignore session changes, "closed" and chat that don't come from the host or from people present, but presence itself is self-declared: a stranger can appear under any name, and while the real opener is away, a phone arriving can believe the first person it sees claiming to have opened the room. During the 1.5-second catch-up a phone also accepts state from anyone. Private channels close all of this to non-members; members can still misbehave.
- **Not built:** voice or video. The room plays a shared session; people don't hear each other.
- **Ending:** a room ends for everyone when the host taps **End for everyone**. If the opener just leaves, it carries on with a new host, and the history shows it as not ended.
- **Privacy notice:** the app's privacy notice should mention that room attendance (name, times) is recorded.
