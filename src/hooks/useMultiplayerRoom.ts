import { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiCreateRoom,
  apiFetchRoomState,
  apiJoinRoom,
  apiRoomAction,
  MultiplayerRealtimeSocket,
} from '../services/multiplayerClient';
import { Team } from '../types/game';
import {
  OnlineInputPacket,
  OnlineMatchSettings,
  OnlineMatchSnapshot,
  OnlineRole,
  OnlineRoomState,
  PlayerAvatarId,
} from '../types/multiplayer';

export interface OnlineSession {
  room: OnlineRoomState;
  playerId: string;
  memberToken: string;
  role: OnlineRole;
}

export function useMultiplayerRoom() {
  const [session, setSession] = useState<OnlineSession | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'>('DISCONNECTED');
  const [opponentConnected, setOpponentConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const socketRef = useRef<MultiplayerRealtimeSocket | null>(null);
  const guestInputListenerRef = useRef<((pkt: OnlineInputPacket) => void) | null>(null);
  const hostSnapshotListenerRef = useRef<((snap: OnlineMatchSnapshot) => void) | null>(null);

  const roomCode = session?.room.code ?? null;
  const roomId = session?.room.roomId ?? null;
  const playerId = session?.playerId ?? null;
  const memberToken = session?.memberToken ?? null;
  const role = session?.role ?? null;

  useEffect(() => {
    if (!roomCode || !roomId || !playerId || !memberToken || !role) {
      socketRef.current?.close();
      socketRef.current = null;
      setConnectionStatus('DISCONNECTED');
      setOpponentConnected(false);
      return;
    }

    const sock = new MultiplayerRealtimeSocket(
      { code: roomCode, roomId, playerId, memberToken, role },
      {
        onStatusChange: setConnectionStatus,
        onRoomUpdate: (nextRoom, meta) => {
          if (meta?.deleted) {
            setNotice('Host menutup room pertandingan.');
            setSession(null);
            return;
          }
          if (meta?.kickedPlayerId && meta.kickedPlayerId === playerId) {
            setNotice('Anda telah dikeluarkan dari room oleh Host.');
            setSession(null);
            return;
          }
          setSession((prev) =>
            prev && prev.room.roomId === nextRoom.roomId ? { ...prev, room: nextRoom } : prev,
          );
          if (nextRoom.players.length < 2) {
            setOpponentConnected(false);
          }
        },
        onPeerStatus: setOpponentConnected,
        onGuestInput: (pkt) => guestInputListenerRef.current?.(pkt),
        onHostSnapshot: (snap) => hostSnapshotListenerRef.current?.(snap),
        onError: (msg) => setError(msg),
      },
    );

    socketRef.current = sock;
    void sock.connect();

    // Gentle safety sync in lobby on Vercel serverless so missed publishes always reconcile
    const poll = window.setInterval(() => {
      apiFetchRoomState(roomCode)
        .then((latest) => {
          setSession((prev) => {
            if (!prev || prev.room.roomId !== latest.roomId) return prev;
            const stillMember = latest.players.some((p) => p.id === prev.playerId);
            if (!stillMember) {
              setNotice('Anda telah dikeluarkan dari room oleh Host.');
              return null;
            }
            if (latest.version > prev.room.version) {
              return { ...prev, room: latest };
            }
            return prev;
          });
        })
        .catch(() => {
          // ignore transient poll errors
        });
    }, 3500);

    return () => {
      clearInterval(poll);
      sock.close();
      if (socketRef.current === sock) socketRef.current = null;
    };
  }, [roomCode, roomId, playerId, memberToken, role]);

  const createRoom = useCallback(
    async (params: {
      playerName: string;
      avatar: PlayerAvatarId;
      homeTeam: Team;
      awayTeam: Team;
      settings: OnlineMatchSettings;
    }) => {
      setLoading(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiCreateRoom(params);
        setSession({
          room: res.room,
          playerId: res.playerId,
          memberToken: res.memberToken,
          role: 'host',
        });
        return res.room;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membuat room.';
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const joinRoom = useCallback(
    async (params: { code: string; playerName: string; avatar: PlayerAvatarId }) => {
      setLoading(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiJoinRoom(params);
        setSession({
          room: res.room,
          playerId: res.playerId,
          memberToken: res.memberToken,
          role: 'guest',
        });
        // Broadcast join after socket attaches slightly later
        setTimeout(() => {
          socketRef.current?.broadcastRoomUpdate(res.room);
        }, 500);
        return res.room;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal bergabung ke room.';
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const runAction = useCallback(
    async (
      action: 'ready' | 'select-team' | 'update-settings' | 'kick' | 'start' | 'return-lobby' | 'leave',
      payload?: Record<string, unknown>,
    ) => {
      if (!session) return;
      setError(null);
      try {
        const res = await apiRoomAction({
          code: session.room.code,
          playerId: session.playerId,
          memberToken: session.memberToken,
          action,
          payload,
        });
        const kickedId =
          action === 'kick' && typeof payload?.targetPlayerId === 'string'
            ? payload.targetPlayerId
            : undefined;
        socketRef.current?.broadcastRoomUpdate(res.room, {
          deleted: res.deleted,
          kickedPlayerId: kickedId,
        });
        if (action === 'leave' || res.deleted) {
          setSession(null);
        } else {
          setSession((prev) => (prev ? { ...prev, room: res.room } : null));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Aksi gagal.';
        setError(msg);
      }
    },
    [session],
  );

  const registerGuestInputListener = useCallback(
    (cb: ((pkt: OnlineInputPacket) => void) | null) => {
      guestInputListenerRef.current = cb;
    },
    [],
  );

  const registerHostSnapshotListener = useCallback(
    (cb: ((snap: OnlineMatchSnapshot) => void) | null) => {
      hostSnapshotListenerRef.current = cb;
    },
    [],
  );

  const sendGuestInput = useCallback((pkt: OnlineInputPacket) => {
    socketRef.current?.sendGuestInput(pkt);
  }, []);

  const sendHostSnapshot = useCallback((snap: OnlineMatchSnapshot) => {
    socketRef.current?.sendHostSnapshot(snap);
  }, []);

  const clearAlerts = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  return {
    session,
    connectionStatus,
    opponentConnected,
    loading,
    error,
    notice,
    clearAlerts,
    createRoom,
    joinRoom,
    toggleReady: (ready: boolean) => runAction('ready', { ready }),
    selectTeam: (team: Team, side?: 'home' | 'away') => runAction('select-team', { team, side }),
    updateSettings: (settings: OnlineMatchSettings) => runAction('update-settings', { settings }),
    kickPlayer: (targetPlayerId: string) => runAction('kick', { targetPlayerId }),
    startMatch: () => runAction('start'),
    returnToLobby: () => runAction('return-lobby'),
    leaveRoom: () => runAction('leave'),
    registerGuestInputListener,
    registerHostSnapshotListener,
    sendGuestInput,
    sendHostSnapshot,
  };
}
