'use client';

import * as React from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { recordRoom } from '@/lib/rooms-api';
import {
  cleanChat,
  fromHost,
  isNewer,
  MAX_CHAT_MESSAGES,
  pausePlayback,
  pickHost,
  resumePlayback,
  startPlayback,
  uniqueMembers,
  type ChatMessage,
  type PlaybackMessage,
  type RoomMember,
  type RoomPlayback,
} from '@/lib/rooms';
import { getSupabase } from '@/lib/supabase/client';

/**
 * One meditation room, live (see lib/rooms): who is here, the session the
 * host is leading, and the chat. Joining is a Supabase Realtime channel named
 * after the code; leaving closes it. Nothing is stored while it runs; each
 * person's arrival and departure is recorded for the Studio's history.
 */

export type RoomStatus = 'connecting' | 'live' | 'unavailable' | 'error' | 'ended';

export interface RoomSession {
  id: string;
  title: string;
  durationSeconds: number;
}

/** How often the host repeats the session, so a phone that missed a message catches up. */
const REPEAT_MS = 15_000;

export function useRoom({
  code,
  userId,
  name,
  creator,
  title,
}: {
  code: string;
  userId: string;
  name: string;
  /** This person opened the room: they lead it while here, and record it. */
  creator: boolean;
  /** The room's name, which only the person who opened it knows. */
  title?: string;
}) {
  const [status, setStatus] = React.useState<RoomStatus>('connecting');
  const [members, setMembers] = React.useState<RoomMember[]>([]);
  const [playback, setPlayback] = React.useState<RoomPlayback | null>(null);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);

  const channelRef = React.useRef<RealtimeChannel | null>(null);
  const playbackRef = React.useRef<RoomPlayback | null>(null);
  /** The latest change seen, including "no session"; never goes back. */
  const versionRef = React.useRef(0);
  const hostRef = React.useRef(false);
  const joinedAtRef = React.useRef<number | null>(null);
  const leftRef = React.useRef(false);

  const hostId = pickHost(members);
  const isHost = hostId === userId;
  hostRef.current = isHost;
  const roomTitle = members.find((member) => member.creator)?.title ?? members.find((member) => member.title)?.title ?? title;

  const applyPlayback = React.useCallback((next: RoomPlayback | null, version: number) => {
    versionRef.current = version;
    playbackRef.current = next;
    setPlayback(next);
  }, []);

  /** The host tells everyone where the session is, on its own clock. */
  const broadcastPlayback = React.useCallback(() => {
    const message: PlaybackMessage = { playback: playbackRef.current, sentAt: Date.now(), version: versionRef.current };
    void channelRef.current?.send({ type: 'broadcast', event: 'playback', payload: message });
  }, []);

  /** Notes this person's arrival or departure in the Studio's history. */
  const recordLeave = React.useCallback(() => {
    if (leftRef.current || joinedAtRef.current === null) return;
    leftRef.current = true;
    void recordRoom({ action: 'attend', code, name, joinedAt: joinedAtRef.current, leftAt: Date.now() }, { keepalive: true });
  }, [code, name]);

  React.useEffect(() => {
    const client = getSupabase();
    if (!client) {
      setStatus('unavailable');
      return undefined;
    }
    leftRef.current = false;
    const channel = client.channel(`room:${code}`, {
      config: { presence: { key: userId }, broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<RoomMember>();
      const all = Object.values(state).flatMap((entries) =>
        entries.map(({ userId: id, name: who, joinedAt, creator: opened, title: named }) => ({
          userId: id,
          name: who,
          joinedAt,
          creator: opened,
          title: named,
        })),
      );
      setMembers(uniqueMembers(all));
    });

    channel.on('broadcast', { event: 'playback' }, ({ payload }) => {
      const message = payload as PlaybackMessage;
      if (!isNewer(message, { version: versionRef.current })) return;
      applyPlayback(fromHost(message, Date.now()), message.version);
    });

    // Someone arrived: the host brings them up to date.
    channel.on('broadcast', { event: 'hello' }, () => {
      if (hostRef.current) broadcastPlayback();
    });

    channel.on('broadcast', { event: 'chat' }, ({ payload }) => {
      const message = payload as ChatMessage;
      const text = typeof message?.text === 'string' ? cleanChat(message.text) : null;
      if (!text) return;
      setMessages((current) => [...current, { ...message, text }].slice(-MAX_CHAT_MESSAGES));
    });

    channel.on('broadcast', { event: 'closed' }, () => {
      recordLeave();
      setStatus('ended');
      void channel.untrack();
    });

    channel.subscribe((state) => {
      if (state === 'SUBSCRIBED') {
        joinedAtRef.current ??= Date.now();
        const me: RoomMember = { userId, name, joinedAt: joinedAtRef.current, creator, ...(creator && title ? { title } : {}) };
        void channel.track(me);
        void channel.send({ type: 'broadcast', event: 'hello', payload: {} });
        setStatus((current) => (current === 'ended' ? current : 'live'));
        void recordRoom({ action: 'attend', code, name, joinedAt: joinedAtRef.current });
      } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
        setStatus((current) => (current === 'ended' ? current : 'error'));
      }
    });

    const onPageHide = () => recordLeave();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      recordLeave();
      void channel.untrack();
      void client.removeChannel(channel);
      channelRef.current = null;
    };
  }, [code, userId, name, creator, title, applyPlayback, broadcastPlayback, recordLeave]);

  // The host repeats the session now and then, for anyone who missed a message.
  React.useEffect(() => {
    if (!isHost || !playback) return undefined;
    const timer = window.setInterval(broadcastPlayback, REPEAT_MS);
    return () => window.clearInterval(timer);
  }, [isHost, playback, broadcastPlayback]);

  /** Host only: changes the session and tells everyone. */
  const change = React.useCallback(
    (next: RoomPlayback | null) => {
      if (!hostRef.current) return;
      // One version for the whole room, "no session" included, so the newest change always wins.
      const version = versionRef.current + 1;
      applyPlayback(next ? { ...next, version } : null, version);
      broadcastPlayback();
    },
    [applyPlayback, broadcastPlayback],
  );

  const start = React.useCallback(
    (session: RoomSession) => {
      const next = startPlayback(session, Date.now(), playbackRef.current);
      change(next);
      if (creator) {
        void recordRoom({ action: 'session', code, sessionId: session.id, sessionTitle: session.title, startedAt: next.startedAt });
      }
    },
    [change, code, creator],
  );
  const pause = React.useCallback(() => {
    if (playbackRef.current) change(pausePlayback(playbackRef.current, Date.now()));
  }, [change]);
  const resume = React.useCallback(() => {
    if (playbackRef.current) change(resumePlayback(playbackRef.current, Date.now()));
  }, [change]);
  const stopSession = React.useCallback(() => change(null), [change]);

  /** Host only: closes the room for everyone. */
  const endRoom = React.useCallback(() => {
    if (!hostRef.current) return;
    void channelRef.current?.send({ type: 'broadcast', event: 'closed', payload: {} });
    if (creator) void recordRoom({ action: 'close', code });
    recordLeave();
    setStatus('ended');
  }, [code, creator, recordLeave]);

  const send = React.useCallback(
    (text: string) => {
      const clean = cleanChat(text);
      if (!clean) return;
      const message: ChatMessage = { id: `${userId}-${Date.now()}`, userId, name, text: clean, at: Date.now() };
      setMessages((current) => [...current, message].slice(-MAX_CHAT_MESSAGES));
      void channelRef.current?.send({ type: 'broadcast', event: 'chat', payload: message });
    },
    [userId, name],
  );

  return {
    status,
    members,
    hostId,
    isHost,
    title: roomTitle,
    playback,
    messages,
    start,
    pause,
    resume,
    stopSession,
    endRoom,
    send,
  };
}
