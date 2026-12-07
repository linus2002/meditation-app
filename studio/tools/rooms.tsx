import * as React from 'react';
import { Badge, Box, Button, Card, Flex, Heading, Spinner, Stack, Text } from '@sanity/ui';
import { RefreshIcon } from '@sanity/icons/Refresh';
import { UsersIcon } from '@sanity/icons/Users';
import { useClient, type Tool } from 'sanity';

/**
 * Serenity's Rooms tab: the meditation rooms people held together in the app,
 * who hosted, what was played and who attended.
 *
 * The records live in their own Neon database, not in Sanity. This tab reads
 * them through /rooms-api: a Vercel function (api/rooms-admin.ts) when hosted,
 * which only answers members of this Sanity project, and the dev server
 * (roomsProxy.ts) locally. The browser never holds the database password.
 * It only reads: rooms are recorded by the app.
 */

/** The signed-in editor's Sanity token, which the hosted function checks. Set by the tool. */
let sanityToken: string | undefined;

async function call<T>(payload: Record<string, unknown>): Promise<T> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (sanityToken) headers.set('Authorization', `Bearer ${sanityToken}`);
  const res = await fetch('/rooms-api', { method: 'POST', headers, body: JSON.stringify(payload) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Rooms answered ${res.status}`);
  return data;
}

interface RoomRow {
  code: string;
  title: string;
  host_name: string | null;
  created_at: string;
  session_title: string | null;
  started_at: string | null;
  ended_at: string | null;
  attendees: number;
}

interface Attendee {
  display_name: string;
  joined_at: string;
  left_at: string | null;
  is_host: boolean;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const time = (value: string) => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** "42 min", or null while it is still open. */
function length(from: string, to: string | null): string | null {
  if (!to) return null;
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}

function RoomsTool() {
  const client = useClient({ apiVersion: '2024-01-01' });
  sanityToken = client.config().token;

  const [rooms, setRooms] = React.useState<RoomRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  const [selected, setSelected] = React.useState<string | null>(null);

  const load = React.useCallback(async (before?: string) => {
    setError(null);
    try {
      const { rooms: page } = await call<{ rooms: RoomRow[] }>({ action: 'list', before });
      setRooms((current) => (before && current ? [...current, ...page] : page));
      setMore(page.length === 50);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
      setRooms((current) => current ?? []);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <Flex height="fill" overflow="hidden">
      <Card borderRight flex={1} overflow="auto" style={{ maxWidth: 460 }}>
        <Stack padding={4} gap={4}>
          <Flex align="center" justify="space-between">
            <Heading size={2}>Rooms</Heading>
            <Button icon={RefreshIcon} mode="bleed" text="Refresh" onClick={() => void load()} />
          </Flex>
          <Text size={1} muted>
            Meditation rooms held in the app, newest first. Rooms run live between phones; what’s here is recorded as they open and end.
          </Text>

          {error ? (
            <Card padding={3} radius={2} tone="critical">
              <Text size={1}>{error}</Text>
            </Card>
          ) : null}

          {rooms === null ? (
            <Flex justify="center" padding={4}>
              <Spinner muted />
            </Flex>
          ) : rooms.length === 0 && !error ? (
            <Text size={1} muted>
              No rooms yet.
            </Text>
          ) : (
            <Stack gap={2}>
              {rooms.map((room) => (
                <Card
                  key={room.code}
                  as="button"
                  padding={3}
                  radius={2}
                  tone={selected === room.code ? 'primary' : 'default'}
                  border
                  onClick={() => setSelected(room.code)}
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                >
                  <Stack gap={2}>
                    <Flex align="center" gap={2}>
                      <Box flex={1}>
                        <Text weight="semibold" textOverflow="ellipsis">
                          {room.title}
                        </Text>
                      </Box>
                      <Badge tone={room.ended_at ? 'default' : 'positive'}>{room.ended_at ? 'Ended' : 'Open'}</Badge>
                    </Flex>
                    <Text size={1} muted>
                      {dateTime(room.created_at)} · {room.attendees} {room.attendees === 1 ? 'person' : 'people'}
                      {room.host_name ? ` · hosted by ${room.host_name}` : ''}
                    </Text>
                    {room.session_title ? (
                      <Text size={1} muted>
                        Played {room.session_title}
                      </Text>
                    ) : null}
                  </Stack>
                </Card>
              ))}
              {more && rooms.length > 0 ? (
                <Button mode="ghost" text="Older rooms" onClick={() => void load(rooms[rooms.length - 1].created_at)} />
              ) : null}
            </Stack>
          )}
        </Stack>
      </Card>

      <Box flex={2} overflow="auto">
        {selected ? <RoomDetail code={selected} /> : (
          <Flex height="fill" align="center" justify="center" padding={5}>
            <Text muted>Choose a room to see who attended.</Text>
          </Flex>
        )}
      </Box>
    </Flex>
  );
}

function RoomDetail({ code }: { code: string }) {
  const [data, setData] = React.useState<{ room: RoomRow; attendees: Attendee[] } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    call<{ room: RoomRow; attendees: Attendee[] }>({ action: 'get', code })
      .then((reply) => !cancelled && setData(reply))
      .catch((problem) => !cancelled && setError(problem instanceof Error ? problem.message : String(problem)));
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (error) {
    return (
      <Box padding={4}>
        <Card padding={3} radius={2} tone="critical">
          <Text size={1}>{error}</Text>
        </Card>
      </Box>
    );
  }
  if (!data) {
    return (
      <Flex justify="center" padding={5}>
        <Spinner muted />
      </Flex>
    );
  }

  const { room, attendees } = data;
  const held = length(room.created_at, room.ended_at);
  return (
    <Stack padding={4} gap={4}>
      <Stack gap={3}>
        <Heading size={2}>{room.title}</Heading>
        <Text size={1} muted>
          Code {room.code} · opened {dateTime(room.created_at)}
          {held ? ` · open for ${held}` : ' · not ended'}
        </Text>
        <Text size={1} muted>
          {room.host_name ? `Hosted by ${room.host_name}` : 'Host’s account deleted'}
          {room.session_title ? ` · played ${room.session_title}` : ' · no session played'}
          {room.started_at ? ` at ${time(room.started_at)}` : ''}
        </Text>
      </Stack>

      <Card border radius={2}>
        <Stack>
          <Box padding={3}>
            <Text size={1} weight="semibold">
              {attendees.length} {attendees.length === 1 ? 'person' : 'people'} attended
            </Text>
          </Box>
          {attendees.map((person, index) => (
            <Card key={`${person.display_name}-${index}`} borderTop padding={3}>
              <Flex align="center" gap={3}>
                <Box flex={1}>
                  <Text size={1}>
                    {person.display_name}
                    {person.is_host ? ' (host)' : ''}
                  </Text>
                </Box>
                <Text size={1} muted>
                  {time(person.joined_at)} – {person.left_at ? time(person.left_at) : 'left without saying'}
                  {person.left_at ? ` · ${length(person.joined_at, person.left_at)}` : ''}
                </Text>
              </Flex>
            </Card>
          ))}
        </Stack>
      </Card>
    </Stack>
  );
}

export const roomsTool: Tool = {
  name: 'rooms',
  title: 'Rooms',
  icon: UsersIcon,
  component: RoomsTool,
};
