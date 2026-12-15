import { MqttWssClient } from './mqttWssClient';
import {
  getSameOriginWsUrl,
  isLocalHostname,
  isPrivateOrLocalUrl,
  isVercelRuntimeHost,
  NetworkInfoResponse,
} from './networkConfig';
import { Team } from '../types/game';
import {
  CreateRoomResponse,
  JoinRoomResponse,
  OnlineInputPacket,
  OnlineMatchSettings,
  OnlineMatchSnapshot,
  OnlineRole,
  OnlineRoomState,
  PlayerAvatarId,
} from '../types/multiplayer';

export type MpTransportKind = 'ws' | 'cloud-wss' | 'ably';

export interface MpSocketCallbacks {
  onStatusChange: (status: 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED') => void;
  onRoomUpdate: (room: OnlineRoomState, meta?: { deleted?: boolean; kickedPlayerId?: string }) => void;
  onPeerStatus: (connected: boolean) => void;
  onGuestInput: (packet: OnlineInputPacket) => void;
  onHostSnapshot: (snapshot: OnlineMatchSnapshot) => void;
  onError: (message: string) => void;
}

export function buildRoomInviteUrl(code: string): string {
  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (typeof window === 'undefined') return `/?join=${cleanCode}`;
  const isProd = Boolean(import.meta.env.PROD);
  const host = window.location.hostname;
  let origin = window.location.origin.replace(/\/+$/, '');
  if ((isProd || !isLocalHostname(host)) && !isPrivateOrLocalUrl(origin)) {
    origin = origin.replace(/^http:\/\//i, 'https://');
  }
  return `${origin}/?join=${encodeURIComponent(cleanCode)}`;
}

export async function apiCreateRoom(params: {
  playerName: string;
  avatar: PlayerAvatarId;
  homeTeam: Team;
  awayTeam: Team;
  settings: OnlineMatchSettings;
}): Promise<CreateRoomResponse> {
  const res = await fetch('/api/rooms/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as CreateRoomResponse & { error?: string };
  if (!res.ok || !data.room) {
    throw new Error(data.error || 'Gagal membuat room.');
  }
  return data;
}

export async function apiJoinRoom(params: {
  code: string;
  playerName: string;
  avatar: PlayerAvatarId;
}): Promise<JoinRoomResponse> {
  const res = await fetch('/api/rooms/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as JoinRoomResponse & { error?: string };
  if (!res.ok || !data.room) {
    throw new Error(data.error || 'Gagal bergabung ke room.');
  }
  return data;
}

export async function apiFetchRoomState(code: string): Promise<OnlineRoomState> {
  const res = await fetch(`/api/rooms/state?code=${encodeURIComponent(code)}`);
  const data = (await res.json()) as { room?: OnlineRoomState; error?: string };
  if (!res.ok || !data.room) {
    throw new Error(data.error || 'Room tidak ditemukan.');
  }
  return data.room;
}

export async function apiRoomAction(params: {
  code: string;
  playerId: string;
  memberToken: string;
  action: 'ready' | 'select-team' | 'update-settings' | 'kick' | 'start' | 'return-lobby' | 'leave';
  payload?: Record<string, unknown>;
}): Promise<{ room: OnlineRoomState; deleted?: boolean }> {
  const res = await fetch('/api/rooms/action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.memberToken}`,
    },
    body: JSON.stringify({
      code: params.code,
      playerId: params.playerId,
      action: params.action,
      payload: params.payload ?? {},
    }),
  });
  const data = (await res.json()) as { room?: OnlineRoomState; deleted?: boolean; error?: string };
  if (!res.ok || !data.room) {
    throw new Error(data.error || 'Aksi room gagal.');
  }
  return { room: data.room, deleted: data.deleted };
}

interface RealtimeAuthInfo {
  provider: MpTransportKind;
  token?: string;
  clientId?: string;
  brokers?: string[];
}

export class MultiplayerRealtimeSocket {
  private code: string;
  private roomId: string;
  private playerId: string;
  private memberToken: string;
  private role: OnlineRole;
  private callbacks: MpSocketCallbacks;

  private ws: WebSocket | null = null;
  private mqtt: MqttWssClient | null = null;
  private ablyWs: WebSocket | null = null;
  private activeKind: MpTransportKind = 'ws';
  private closed = false;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private lastPeerSeenAt = 0;

  constructor(
    opts: {
      code: string;
      roomId: string;
      playerId: string;
      memberToken: string;
      role: OnlineRole;
    },
    callbacks: MpSocketCallbacks,
  ) {
    this.code = opts.code;
    this.roomId = opts.roomId;
    this.playerId = opts.playerId;
    this.memberToken = opts.memberToken;
    this.role = opts.role;
    this.callbacks = callbacks;
  }

  public async connect() {
    this.closed = false;
    this.callbacks.onStatusChange('CONNECTING');

    try {
      const [netRes, authRes] = await Promise.all([
        fetch('/api/network-info').then((r) => (r.ok ? (r.json() as Promise<NetworkInfoResponse>) : null)).catch(() => null),
        fetch(`/api/realtime-auth?clientId=${encodeURIComponent(this.playerId)}`)
          .then((r) => (r.ok ? (r.json() as Promise<RealtimeAuthInfo>) : null))
          .catch(() => null),
      ]);

      if (this.closed) return;

      if (authRes?.provider === 'ably' && authRes.token) {
        this.startAblyWss(authRes.token, authRes.brokers);
        return;
      }

      if (netRes?.wsSupported === false || isVercelRuntimeHost()) {
        this.startCloudWss(authRes?.brokers);
      } else {
        this.startSameOriginWs(authRes?.brokers);
      }
    } catch {
      if (!this.closed) {
        if (isVercelRuntimeHost()) this.startCloudWss();
        else this.startSameOriginWs();
      }
    }
  }

  private getTopicBase(): string {
    return `fl26/mp/v1/rooms/${this.code}/${this.roomId}`;
  }

  private startAblyWss(token: string, fallbackBrokers?: string[]) {
    if (this.closed) return;
    this.activeKind = 'ably';
    this.cleanupSockets();
    this.callbacks.onStatusChange('CONNECTING');

    const url = `wss://realtime.ably.io/?accessToken=${encodeURIComponent(token)}&format=json&v=1.2`;
    const ws = new WebSocket(url);
    this.ablyWs = ws;

    const channel = `fl26-mp-${this.code}-${this.roomId}`;
    let connected = false;

    const fallbackTimer = window.setTimeout(() => {
      if (!connected && !this.closed) {
        ws.close();
        this.startCloudWss(fallbackBrokers);
      }
    }, 4500);

    ws.onopen = () => {
      // Ably sends action 4 (CONNECTED) then we attach channel
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        // Action 4 = CONNECTED
        if (msg.action === 4) {
          connected = true;
          clearTimeout(fallbackTimer);
          this.callbacks.onStatusChange('CONNECTED');
          ws.send(JSON.stringify({ action: 10, channel })); // ATTACH
          this.startHeartbeatLoop();
        } else if (msg.action === 15 && Array.isArray(msg.messages)) {
          // MESSAGE
          for (const item of msg.messages) {
            if (typeof item.data === 'string') {
              this.handleEnvelope(JSON.parse(item.data));
            } else if (item.data && typeof item.data === 'object') {
              this.handleEnvelope(item.data);
            }
          }
        }
      } catch {
        // ignore
      }
    };

    ws.onclose = () => {
      clearTimeout(fallbackTimer);
      this.stopHeartbeatLoop();
      if (this.closed || this.activeKind !== 'ably') return;
      this.callbacks.onStatusChange('DISCONNECTED');
      this.reconnectTimer = window.setTimeout(() => void this.connect(), 1600);
    };

    ws.onerror = () => {
      // handled in onclose
    };
  }

  private startSameOriginWs(fallbackBrokers?: string[]) {
    if (this.closed) return;
    this.activeKind = 'ws';
    this.cleanupSockets();
    this.callbacks.onStatusChange('CONNECTING');

    const ws = new WebSocket(getSameOriginWsUrl());
    this.ws = ws;
    let opened = false;

    const openTimeout = window.setTimeout(() => {
      if (!opened && !this.closed) {
        ws.close();
        this.startCloudWss(fallbackBrokers);
      }
    }, 2400);

    ws.onopen = () => {
      opened = true;
      clearTimeout(openTimeout);
      if (this.closed) return;
      ws.send(
        JSON.stringify({
          type: 'mp:join',
          code: this.code,
          playerId: this.playerId,
          memberToken: this.memberToken,
        }),
      );
      this.startHeartbeatLoop();
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        if (msg.type === 'mp:joined') {
          this.callbacks.onStatusChange('CONNECTED');
          if (msg.room) this.callbacks.onRoomUpdate(msg.room);
          if (Array.isArray(msg.onlineIds)) {
            const peerOnline = msg.onlineIds.some((id: string) => id !== this.playerId);
            if (peerOnline) this.lastPeerSeenAt = Date.now();
            this.callbacks.onPeerStatus(peerOnline);
          }
        } else if (msg.type === 'mp:room-update' && msg.room) {
          this.callbacks.onRoomUpdate(msg.room, {
            deleted: Boolean(msg.deleted),
            kickedPlayerId: typeof msg.kickedPlayerId === 'string' ? msg.kickedPlayerId : undefined,
          });
        } else if (msg.type === 'mp:peer-status') {
          const onlineIds: string[] = Array.isArray(msg.onlineIds) ? msg.onlineIds : [];
          const peerOnline = onlineIds.some((id) => id !== this.playerId);
          if (peerOnline) this.lastPeerSeenAt = Date.now();
          this.callbacks.onPeerStatus(peerOnline);
        } else if (msg.type === 'mp:input' && msg.packet) {
          this.lastPeerSeenAt = Date.now();
          this.callbacks.onGuestInput(msg.packet as OnlineInputPacket);
        } else if (msg.type === 'mp:snapshot' && msg.snapshot) {
          this.lastPeerSeenAt = Date.now();
          this.callbacks.onHostSnapshot(msg.snapshot as OnlineMatchSnapshot);
        } else if (msg.type === 'mp:error' && typeof msg.message === 'string') {
          this.callbacks.onError(msg.message);
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      if (!opened && !this.closed) {
        clearTimeout(openTimeout);
        ws.close();
        this.startCloudWss(fallbackBrokers);
      }
    };

    ws.onclose = () => {
      clearTimeout(openTimeout);
      this.stopHeartbeatLoop();
      if (this.closed || this.activeKind !== 'ws') return;
      this.callbacks.onStatusChange('DISCONNECTED');
      if (opened) {
        this.reconnectTimer = window.setTimeout(() => this.startSameOriginWs(fallbackBrokers), 1500);
      } else {
        this.startCloudWss(fallbackBrokers);
      }
    };
  }

  private startCloudWss(brokers?: string[]) {
    if (this.closed) return;
    this.activeKind = 'cloud-wss';
    this.cleanupSockets();
    this.callbacks.onStatusChange('CONNECTING');

    const base = this.getTopicBase();
    const suffix = Math.random().toString(36).slice(2, 6);
    const client = new MqttWssClient({
      clientId: `fl26-${this.role[0]}-${this.code}-${suffix}`.slice(0, 23),
      brokers,
      onConnect: () => {
        if (this.closed) return;
        this.callbacks.onStatusChange('CONNECTED');
        client.subscribe(`${base}/lobby`);
        if (this.role === 'host') {
          client.subscribe(`${base}/to-host`);
        } else {
          client.subscribe(`${base}/to-guest`);
        }
        this.publishCloudEnvelope('peer-heartbeat', {
          playerId: this.playerId,
          role: this.role,
          connected: true,
        });
        this.startHeartbeatLoop();
      },
      onMessage: (_topic, payload) => {
        if (this.closed) return;
        try {
          const env = JSON.parse(payload);
          this.handleEnvelope(env);
        } catch {
          // ignore
        }
      },
      onDisconnect: () => {
        this.stopHeartbeatLoop();
        if (this.closed || this.activeKind !== 'cloud-wss') return;
        this.callbacks.onStatusChange('DISCONNECTED');
        this.reconnectTimer = window.setTimeout(() => this.startCloudWss(brokers), 1500);
      },
    });

    this.mqtt = client;
    client.connect();
  }

  private handleEnvelope(env: Record<string, unknown>) {
    if (env.senderId === this.playerId) return;
    const kind = env.kind;
    if (kind === 'peer-heartbeat') {
      const wasOffline = Date.now() - this.lastPeerSeenAt > 7500;
      this.lastPeerSeenAt = Date.now();
      if (wasOffline) this.callbacks.onPeerStatus(true);
    } else if (kind === 'peer-leave') {
      this.lastPeerSeenAt = 0;
      this.callbacks.onPeerStatus(false);
    } else if (kind === 'room-update' && env.room) {
      this.lastPeerSeenAt = Date.now();
      this.callbacks.onPeerStatus(true);
      this.callbacks.onRoomUpdate(env.room as OnlineRoomState, {
        deleted: Boolean(env.deleted),
        kickedPlayerId: typeof env.kickedPlayerId === 'string' ? env.kickedPlayerId : undefined,
      });
    } else if (kind === 'input' && env.packet && this.role === 'host') {
      this.lastPeerSeenAt = Date.now();
      this.callbacks.onGuestInput(env.packet as OnlineInputPacket);
    } else if (kind === 'snapshot' && env.snapshot && this.role === 'guest') {
      this.lastPeerSeenAt = Date.now();
      this.callbacks.onHostSnapshot(env.snapshot as OnlineMatchSnapshot);
    }
  }

  private publishCloudEnvelope(kind: string, data: Record<string, unknown>, target?: 'lobby' | 'to-host' | 'to-guest') {
    const payload = {
      kind,
      senderId: this.playerId,
      role: this.role,
      ...data,
    };

    if (this.activeKind === 'ably' && this.ablyWs && this.ablyWs.readyState === WebSocket.OPEN) {
      const channel = `fl26-mp-${this.code}-${this.roomId}`;
      this.ablyWs.send(
        JSON.stringify({
          action: 15,
          channel,
          messages: [{ name: kind, data: JSON.stringify(payload) }],
        }),
      );
      return;
    }

    if (this.activeKind === 'cloud-wss' && this.mqtt) {
      const topic = `${this.getTopicBase()}/${target ?? 'lobby'}`;
      this.mqtt.publish(topic, payload);
    }
  }

  private startHeartbeatLoop() {
    this.stopHeartbeatLoop();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.closed) return;
      if (this.activeKind === 'ws') {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'mp:ping' }));
        }
      } else {
        this.publishCloudEnvelope('peer-heartbeat', {
          playerId: this.playerId,
          role: this.role,
        });
        if (this.lastPeerSeenAt > 0 && Date.now() - this.lastPeerSeenAt > 8500) {
          this.lastPeerSeenAt = 0;
          this.callbacks.onPeerStatus(false);
        }
      }
    }, 2400);
  }

  private stopHeartbeatLoop() {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public broadcastRoomUpdate(room: OnlineRoomState, meta?: { deleted?: boolean; kickedPlayerId?: string }) {
    if (this.activeKind === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'mp:room-sync',
            room,
            deleted: Boolean(meta?.deleted),
            kickedPlayerId: meta?.kickedPlayerId,
          }),
        );
      }
      return;
    }
    this.publishCloudEnvelope(
      'room-update',
      {
        room,
        deleted: Boolean(meta?.deleted),
        kickedPlayerId: meta?.kickedPlayerId,
      },
      'lobby',
    );
  }

  public sendGuestInput(packet: OnlineInputPacket) {
    if (this.role !== 'guest') return;
    if (this.activeKind === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'mp:input', packet }));
      }
      return;
    }
    this.publishCloudEnvelope('input', { packet }, 'to-host');
  }

  public sendHostSnapshot(snapshot: OnlineMatchSnapshot) {
    if (this.role !== 'host') return;
    if (this.activeKind === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'mp:snapshot', snapshot }));
      }
      return;
    }
    this.publishCloudEnvelope('snapshot', { snapshot }, 'to-guest');
  }

  private cleanupSockets() {
    this.stopHeartbeatLoop();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
    }
    if (this.ablyWs) {
      try {
        this.ablyWs.close();
      } catch {
        // ignore
      }
      this.ablyWs = null;
    }
  }

  public close() {
    this.closed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.activeKind !== 'ws') {
      this.publishCloudEnvelope('peer-leave', { playerId: this.playerId }, 'lobby');
    }
    this.cleanupSockets();
  }
}
