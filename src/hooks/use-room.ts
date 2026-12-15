'use client';

import * as React from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { recordRoom } from '@/lib/rooms-api';
import {
  acceptClosed,
  acceptPlayback,
  chatFromMember,
  chatId,
  cleanChat,
  cleanRoomTitle,
  fromHost,
  honourCreator,
  MAX_CHAT_MESSAGES,
  nextVersion,
  pausePlayback,
  pickHost,
  readMember,
  readPlaybackMessage,
  resumePlayback,
  seenVersion,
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
 *
 * Trust: every phone works out the host from presence and follows session
 * changes and "room closed" only from that host; chat shows the sender's name
 * from presence, and only from people in the room. With
 * NEXT_PUBLIC_ROOMS_PRIVATE=1 the channel is private too, so only signed-in
 * members can reach it at all (supabase/migrations/20261208000006_rooms_realtime.sql).
 */

export type RoomStatus = 'connecting' | 'live' | 'unavailable' | 'error' | 'ended';

export interface RoomSession {
  id: string;
  title: string;
  durationSeconds: number;
}

/** How often the host repeats the session (or "no session"), so a phone that missed a message catches up. */
const REPEAT_MS = 15_000;
/** How long a phone listens for the room's state after connecting, before it may lead. */
const SYNC_MS = 1500;
/** Realtime Authorization: private channels that only signed-in members can join. Off unless set. */
const PRIVATE_CHANNELS = process.env.NEXT_PUBLIC_ROOMS_PRIVATE === '1';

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
  const [status, setStatusState] = React.useState<RoomStatus>('connecting');
  const [members, setMembers] = React.useState<RoomMember[]>([]);
  const [playback, setPlayback] = React.useState<RoomPlayback | null>(null);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  /** Every message shown so far, for the unread count; the list itself keeps only the last 100. */
  const [messageCount, setMessageCount] = React.useState(0);
  /** This phone has caught up with the room since it (re)connected, so it may lead. */
  const [ready, setReadyState] = React.useState(false);

  const channelRef = React.useRef<RealtimeChannel | null>(null);
  /** Leaves the current channel for good (set by the effect that joins it). */
  const teardownRef = React.useRef<(() => void) | null>(null);
  const playbackRef = React.useRef<RoomPlayback | null>(null);
  /** The version of the state this phone follows; -1 before it has any. Never goes back. */
  const appliedRef = React.useRef(-1);
  /** The highest version seen in any message, from anyone, so a new host always goes past it. */
  const maxSeenRef = React.useRef(0);
  /** Holds the room's state (or has waited for it): from then on, only the host is followed. */
  const hasStateRef = React.useRef(false);
  const readyRef = React.useRef(false);
  const syncTimerRef = React.useRef<number | null>(null);
  const answerTimerRef = React.useRef<number | null>(null);
  /** Host changes asked for before this phone had caught up; run once it has. */
  const waitingRef = React.useRef<(() => void)[]>([]);
  const statusRef = React.useRef<RoomStatus>('connecting');
  const membersRef = React.useRef<RoomMember[]>([]);
  const hostIdRef = React.useRef<string | null>(null);
  const hostRef = React.useRef(false);
  /** The first person this phone saw claim to have opened the room (see honourCreator). */
  const trustedCreatorRef = React.useRef<string | null>(creator ? userId : null);
  const joinedAtRef = React.useRef<number | null>(null);
  const leftRef = React.useRef(false);

  const hostId = pickHost(members);
  const isHost = hostId === userId;
  hostRef.current = isHost;
  const roomTitle = members.find((member) => member.creator)?.title ?? (title ? cleanRoomTitle(title) : undefined);

  const setStatus = React.useCallback((next: RoomStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const setReady = React.useCallback((value: boolean) => {
    readyRef.current = value;
    setReadyState(value);
  }, []);

  const applyPlayback = React.useCallback((next: RoomPlayback | null, version: number) => {
    appliedRef.current = Math.max(appliedRef.current, version);
    maxSeenRef.current = Math.max(maxSeenRef.current, version);
    playbackRef.current = next;
    setPlayback(next);
  }, []);

  /** Stops every pending timer and waiting change. */
  const clearPending = React.useCallback(() => {
    if (answerTimerRef.current !== null) window.clearTimeout(answerTimerRef.current);
    answerTimerRef.current = null;
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = null;
    waitingRef.current = [];
  }, []);

  /** Tells everyone the state this phone follows, on its own clock. */
  const broadcastPlayback = React.useCallback(() => {
    if (appliedRef.current < 0 || statusRef.current === 'ended') return;
    const message: PlaybackMessage = {
      playback: playbackRef.current,
      sentAt: Date.now(),
      version: appliedRef.current,
      from: userId,
    };
    void channelRef.current?.send({ type: 'broadcast', event: 'playback', payload: message });
  }, [userId]);

  /** Notes this person's departure in the Studio's history. */
  const recordLeave = React.useCallback(() => {
    if (leftRef.current || joinedAtRef.current === null) return;
    leftRef.current = true;
    void recordRoom({ action: 'attend', code, name, joinedAt: joinedAtRef.current, leftAt: Date.now() }, { keepalive: true });
  }, [code, name]);

  /** Caught up (or waited long enough): from now on only the host is followed, and this phone may lead. */
  const finishSync = React.useCallback(() => {
    syncTimerRef.current = null;
    if (readyRef.current || statusRef.current === 'ended') return;
    hasStateRef.current = true;
    // No one answered: the room has no session yet, at the newest version seen.
    if (appliedRef.current < 0) appliedRef.current = maxSeenRef.current;
    setReady(true);
    const waiting = waitingRef.current;
    waitingRef.current = [];
    for (const run of waiting) run();
  }, [setReady]);

  React.useEffect(() => {
    const client = getSupabase();
    if (!client) {
      setStatus('unavailable');
      return undefined;
    }
    leftRef.current = false;
    trustedCreatorRef.current = creator ? userId : null;
    let removed = false;
    const channel = client.channel(`room:${code}`, {
      config: {
        presence: { key: userId },
        broadcast: { self: false },
        ...(PRIVATE_CHANNELS ? { private: true } : {}),
      },
    });
    channelRef.current = channel;

    /** Leaves the channel for good; safe to call more than once. */
    const teardown = () => {
      if (removed) return;
      removed = true;
      if (channelRef.current === channel) channelRef.current = null;
      void channel
        .untrack()
        .catch(() => undefined)
        .finally(() => void client.removeChannel(channel));
    };
    teardownRef.current = teardown;

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const all = Object.values(state).flatMap((entries) =>
        (entries as unknown[]).map(readMember).filter((member): member is RoomMember => member !== null),
      );
      const { members: honoured, trusted } = honourCreator(uniqueMembers(all), trustedCreatorRef.current);
      trustedCreatorRef.current = trusted;
      membersRef.current = honoured;
      hostIdRef.current = pickHost(honoured);
      setMembers(honoured);
    });

    channel.on('broadcast', { event: 'playback' }, ({ payload }) => {
      if (statusRef.current === 'ended') return;
      maxSeenRef.current = seenVersion(maxSeenRef.current, payload);
      const message = readPlaybackMessage(payload);
      if (!message) return;
      // Someone has answered with state at least as new as ours: ours isn't needed.
      if (message.version >= appliedRef.current && answerTimerRef.current !== null) {
        window.clearTimeout(answerTimerRef.current);
        answerTimerRef.current = null;
      }
      const accepted = acceptPlayback(message, {
        hostId: hostIdRef.current,
        hasState: hasStateRef.current,
        appliedVersion: appliedRef.current,
      });
      if (accepted) applyPlayback(fromHost(message, Date.now()), message.version);
    });

    // Someone arrived (or a new host is catching up): bring them up to date.
    channel.on('broadcast', { event: 'hello' }, () => {
      if (statusRef.current === 'ended' || !readyRef.current) return;
      if (hostRef.current) {
        broadcastPlayback();
        return;
      }
      // The host may be the one asking (the opener coming back knows nothing
      // yet), so anyone holding state answers after a beat, unless someone
      // answers first. The jitter keeps a full room from all answering at once.
      if (appliedRef.current < 0 || answerTimerRef.current !== null) return;
      answerTimerRef.current = window.setTimeout(
        () => {
          answerTimerRef.current = null;
          broadcastPlayback();
        },
        300 + Math.random() * 700,
      );
    });

    channel.on('broadcast', { event: 'chat' }, ({ payload }) => {
      if (statusRef.current === 'ended') return;
      const message = chatFromMember(payload, membersRef.current, Date.now());
      if (!message || message.userId === userId) return;
      setMessages((current) => [...current, message].slice(-MAX_CHAT_MESSAGES));
      setMessageCount((count) => count + 1);
    });

    // Only the host can close the room; the phone then stops and leaves.
    channel.on('broadcast', { event: 'closed' }, ({ payload }) => {
      if (statusRef.current === 'ended' || !acceptClosed(payload, hostIdRef.current)) return;
      clearPending();
      recordLeave();
      setStatus('ended');
      playbackRef.current = null;
      setPlayback(null);
      teardown();
    });

    channel.subscribe((state) => {
      if (statusRef.current === 'ended') return;
      if (state === 'SUBSCRIBED') {
        joinedAtRef.current ??= Date.now();
        const me: RoomMember = {
          userId,
          name,
          joinedAt: joinedAtRef.current,
          creator,
          ...(creator && title ? { title: cleanRoomTitle(title) } : {}),
        };
        void channel.track(me);
        // Catch up before leading: for a moment, take the room's state from whoever answers.
        hasStateRef.current = false;
        setReady(false);
        if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(finishSync, SYNC_MS);
        void channel.send({ type: 'broadcast', event: 'hello', payload: { from: userId } });
        setStatus('live');
        void recordRoom({ action: 'attend', code, name, joinedAt: joinedAtRef.current });
      } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
        setStatus('error');
      }
    });

    const onPageHide = () => recordLeave();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      clearPending();
      recordLeave();
      teardown();
      if (teardownRef.current === teardown) teardownRef.current = null;
    };
  }, [code, userId, name, creator, title, applyPlayback, broadcastPlayback, clearPending, finishSync, recordLeave, setReady, setStatus]);

  // The host repeats the room's state now and then, "no session" included, for anyone who missed a message.
  React.useEffect(() => {
    if (!isHost || !ready || status !== 'live') return undefined;
    const timer = window.setInterval(() => {
      if (hostRef.current && statusRef.current === 'live') broadcastPlayback();
    }, REPEAT_MS);
    return () => window.clearInterval(timer);
  }, [isHost, ready, status, broadcastPlayback]);

  /**
   * Host only: changes the session and tells everyone. `compute` gets the
   * current state and returns the new one (undefined: no change). Asked for
   * before this phone has caught up with the room, it waits until it has.
   */
  const change = React.useCallback(
    (compute: (current: RoomPlayback | null) => RoomPlayback | null | undefined, after?: (next: RoomPlayback | null) => void) => {
      const run = () => {
        if (!hostRef.current || statusRef.current !== 'live') return;
        const next = compute(playbackRef.current);
        if (next === undefined) return;
        // One version for the whole room, "no session" included, past any seen, so the newest change always wins.
        const version = nextVersion(maxSeenRef.current, appliedRef.current);
        const value = next ? { ...next, version } : null;
        applyPlayback(value, version);
        broadcastPlayback();
        after?.(value);
      };
      if (readyRef.current) run();
      else waitingRef.current.push(run);
    },
    [applyPlayback, broadcastPlayback],
  );

  const start = React.useCallback(
    (session: RoomSession) => {
      change(
        (current) => startPlayback(session, Date.now(), current),
        (next) => {
          if (creator && next) {
            void recordRoom({ action: 'session', code, sessionId: session.id, sessionTitle: session.title, startedAt: next.startedAt });
          }
        },
      );
    },
    [change, code, creator],
  );
  const pause = React.useCallback(() => {
    change((current) => (current && current.pausedAt === null ? pausePlayback(current, Date.now()) : undefined));
  }, [change]);
  const resume = React.useCallback(() => {
    change((current) => (current && current.pausedAt !== null ? resumePlayback(current, Date.now()) : undefined));
  }, [change]);
  const stopSession = React.useCallback(() => change(() => null), [change]);

  /** Host only: closes the room for everyone, stops the session here and leaves the channel. */
  const endRoom = React.useCallback(() => {
    if (!hostRef.current || statusRef.current === 'ended') return;
    const channel = channelRef.current;
    clearPending();
    playbackRef.current = null;
    setPlayback(null);
    setStatus('ended');
    if (creator) void recordRoom({ action: 'close', code });
    recordLeave();
    // Say so, then leave: the "closed" message goes out ahead of the leave on the same connection.
    const leave = teardownRef.current;
    channelRef.current = null;
    if (channel) {
      void channel
        .send({ type: 'broadcast', event: 'closed', payload: { from: userId } })
        .catch(() => undefined)
        .finally(() => leave?.());
    } else {
      leave?.();
    }
  }, [clearPending, code, creator, recordLeave, setStatus, userId]);

  /** Sends a chat message; false when it couldn't go (empty, or the room isn't connected). */
  const send = React.useCallback(
    (text: string): boolean => {
      const clean = cleanChat(text);
      if (!clean || statusRef.current !== 'live') return false;
      const at = Date.now();
      const message: ChatMessage = { id: chatId(userId, at), userId, name, text: clean, at };
      setMessages((current) => [...current, message].slice(-MAX_CHAT_MESSAGES));
      setMessageCount((count) => count + 1);
      void channelRef.current?.send({ type: 'broadcast', event: 'chat', payload: message });
      return true;
    },
    [userId, name],
  );

  return {
    status,
    members,
    hostId,
    isHost,
    /** Caught up with the room: a host's changes go out at once (before this, they wait). */
    ready,
    title: roomTitle,
    playback,
    messages,
    /** How many messages have been shown in all, so the unread count keeps counting past 100. */
    messageCount,
    start,
    pause,
    resume,
    stopSession,
    endRoom,
    send,
  };
}
