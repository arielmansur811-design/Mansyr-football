import 'dotenv/config';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createMultiplayerRoom,
  getMultiplayerRoomState,
  joinMultiplayerRoom,
  performRoomAction,
  sanitizeCode,
  verifySocketMember,
} from './server/roomService';
import realtimeAuthHandler from './api/realtime-auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface ControllerClient {
  id: string;
  ws: WebSocket;
  deviceName: string;
  slot: 1 | 2;
}

interface Room {
  code: string;
  hostWs: WebSocket | null;
  controllers: Map<string, ControllerClient>;
  lastMatchState: Record<string, unknown> | null;
  createdAt: number;
}

const rooms = new Map<string, Room>();

interface MpSocketMember {
  ws: WebSocket;
  playerId: string;
  role: 'host' | 'guest';
}
const mpRooms = new Map<string, Map<string, MpSocketMember>>();

function broadcastMpRoom(code: string, payload: unknown, excludePlayerId?: string) {
  const members = mpRooms.get(code);
  if (!members) return;
  for (const [pid, member] of members.entries()) {
    if (excludePlayerId && pid === excludePlayerId) continue;
    safeSend(member.ws, payload);
  }
}

function generateRoomCode(): string {
  for (let i = 0; i < 20; i++) {
    const num = crypto.randomInt(1000, 9999);
    const code = String(num);
    if (!rooms.has(code)) return code;
  }
  return String(crypto.randomInt(10000, 99999));
}

function getLocalIPv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: { address: string; priority: number }[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const iface of addrs) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      let priority = 3;
      if (iface.address.startsWith('192.168.')) priority = 1;
      else if (iface.address.startsWith('10.')) priority = 2;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(iface.address)) priority = 2;
      if (/wi-fi|wlan|eth|en0|en1/i.test(name)) priority -= 0.5;
      candidates.push({ address: iface.address, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.map((c) => c.address);
}

function safeSend(ws: WebSocket | null | undefined, payload: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomStatus(room: Room) {
  const controllersList = Array.from(room.controllers.values())
    .filter((c) => c.ws.readyState === WebSocket.OPEN)
    .sort((a, b) => a.slot - b.slot)
    .map((c) => ({
      id: c.id,
      deviceName: c.deviceName,
      slot: c.slot,
    }));

  safeSend(room.hostWs, {
    type: 'room:status',
    code: room.code,
    controllers: controllersList,
  });

  for (const ctrl of room.controllers.values()) {
    safeSend(ctrl.ws, {
      type: 'room:status',
      code: room.code,
      hostOnline: Boolean(room.hostWs && room.hostWs.readyState === WebSocket.OPEN),
      slot: ctrl.slot,
      controllers: controllersList,
    });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/network-info', (req, res) => {
    const hostHeader = String((req.headers['x-forwarded-host'] as string) || req.headers.host || '').split(',')[0].trim();
    const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader);
    const forwardedProto = String((req.headers['x-forwarded-proto'] as string) || req.protocol || 'https').split(',')[0].trim();
    const proto = !isLocalHost || IS_PROD ? 'https' : forwardedProto;
    const originUrl = hostHeader ? `${proto}://${hostHeader}` : '';

    if (IS_PROD || !isLocalHost) {
      res.json({
        port: PORT,
        localIps: [],
        primaryLanIp: null,
        lanUrl: null,
        originUrl,
        preferredControllerBase: originUrl,
        wsSupported: true,
        isProduction: true,
      });
      return;
    }

    const localIps = getLocalIPv4Addresses();
    const primaryLanIp = localIps[0] ?? null;
    const lanUrl = primaryLanIp ? `http://${primaryLanIp}:${PORT}` : null;
    const preferredControllerBase = lanUrl || originUrl;

    res.json({
      port: PORT,
      localIps,
      primaryLanIp,
      lanUrl,
      originUrl,
      preferredControllerBase,
      wsSupported: true,
      isProduction: false,
    });
  });

  app.get('/api/realtime-auth', (req, res) => {
    void realtimeAuthHandler(req, res);
  });

  app.post('/api/rooms/create', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const created = await createMultiplayerRoom(body);
      res.status(200).json(created);
    } catch {
      res.status(500).json({ error: 'Gagal membuat room multiplayer.' });
    }
  });

  app.post('/api/rooms/join', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = await joinMultiplayerRoom(body);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      broadcastMpRoom(result.room.code, {
        type: 'mp:room-update',
        room: result.room,
      });
      res.status(200).json({
        room: result.room,
        playerId: result.playerId,
        memberToken: result.memberToken,
      });
    } catch {
      res.status(500).json({ error: 'Gagal bergabung ke room multiplayer.' });
    }
  });

  app.get('/api/rooms/state', async (req, res) => {
    const rawCode = Array.isArray(req.query?.code) ? req.query.code[0] : req.query?.code;
    const result = await getMultiplayerRoomState(rawCode);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(200).json({ room: result.room });
  });

  app.post('/api/rooms/action', async (req, res) => {
    const authHeader = String(req.headers.authorization ?? '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await performRoomAction({
      code: body.code,
      playerId: body.playerId,
      memberToken: token,
      action: body.action,
      payload: (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    broadcastMpRoom(result.room.code, {
      type: 'mp:room-update',
      room: result.room,
      deleted: Boolean(result.deleted),
      kickedPlayerId:
        body.action === 'kick' && body.payload && typeof body.payload.targetPlayerId === 'string'
          ? body.payload.targetPlayerId
          : undefined,
    });

    res.status(200).json({ room: result.room, deleted: Boolean(result.deleted) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let role: 'host' | 'controller' | 'mp' | null = null;
    let roomCode: string | null = null;
    let controllerId: string | null = null;
    let mpCode: string | null = null;
    let mpPlayerId: string | null = null;
    let mpRole: 'host' | 'guest' | null = null;
    let isAlive = true;

    ws.on('pong', () => {
      isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'host:register') {
        const requested = typeof msg.code === 'string' ? msg.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';
        const code = requested && requested.length >= 4 ? requested : generateRoomCode();

        let room = rooms.get(code);
        if (!room) {
          room = {
            code,
            hostWs: ws,
            controllers: new Map(),
            lastMatchState: null,
            createdAt: Date.now(),
          };
          rooms.set(code, room);
        } else {
          room.hostWs = ws;
        }

        role = 'host';
        roomCode = code;
        safeSend(ws, { type: 'host:registered', code });
        broadcastRoomStatus(room);
        return;
      }

      if (type === 'controller:join') {
        const rawCode = typeof msg.code === 'string' ? msg.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
        if (!rawCode) {
          safeSend(ws, { type: 'error', code: 'INVALID_CODE', message: 'Kode koneksi tidak valid.' });
          return;
        }

        const room = rooms.get(rawCode);
        if (!room || !room.hostWs || room.hostWs.readyState !== WebSocket.OPEN) {
          safeSend(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: `Room ${rawCode} tidak ditemukan atau host belum aktif.` });
          return;
        }

        // Purge stale/closed sockets before slot allocation
        for (const [existingId, entry] of room.controllers.entries()) {
          if (entry.ws.readyState !== WebSocket.OPEN) {
            room.controllers.delete(existingId);
          }
        }

        const requestedId = typeof msg.controllerId === 'string'
          ? msg.controllerId.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
          : '';
        const id = requestedId || crypto.randomUUID();
        const rawName = typeof msg.deviceName === 'string' ? msg.deviceName.trim().slice(0, 28) : 'Smartphone';
        const reqSlotNum = Number(msg.requestedSlot);
        const requestedSlot: 1 | 2 | null = reqSlotNum === 1 ? 1 : reqSlotNum === 2 ? 2 : null;

        const findHolderOfSlot = (s: 1 | 2) => {
          for (const entry of room.controllers.values()) {
            if (entry.slot === s && entry.ws.readyState === WebSocket.OPEN) {
              return entry;
            }
          }
          return null;
        };

        let assignedSlot: 1 | 2 | null = null;
        if (requestedSlot) {
          const holder = findHolderOfSlot(requestedSlot);
          if (holder && holder.id !== id) {
            safeSend(ws, {
              type: 'error',
              code: 'SLOT_OCCUPIED',
              slot: requestedSlot,
              message: `Slot Player ${requestedSlot} sedang dipakai oleh ${holder.deviceName}.`,
            });
            return;
          }
          assignedSlot = requestedSlot;
        } else {
          const existingSelf = room.controllers.get(id);
          if (existingSelf && (existingSelf.slot === 1 || existingSelf.slot === 2)) {
            assignedSlot = existingSelf.slot;
          } else if (!findHolderOfSlot(1)) {
            assignedSlot = 1;
          } else if (!findHolderOfSlot(2)) {
            assignedSlot = 2;
          }
        }

        if (!assignedSlot) {
          safeSend(ws, {
            type: 'error',
            code: 'ROOM_FULL',
            message: 'Maksimal 2 controller (Player 1 & Player 2) sudah terhubung ke room ini.',
          });
          return;
        }

        room.controllers.set(id, {
          id,
          ws,
          deviceName: rawName || 'Smartphone',
          slot: assignedSlot,
        });

        role = 'controller';
        roomCode = rawCode;
        controllerId = id;

        safeSend(ws, {
          type: 'controller:joined',
          code: rawCode,
          controllerId: id,
          slot: assignedSlot,
          matchState: room.lastMatchState,
        });
        broadcastRoomStatus(room);
        return;
      }

      if (type === 'controller:leave' && role === 'controller' && roomCode && controllerId) {
        const room = rooms.get(roomCode);
        if (room && room.controllers.delete(controllerId)) {
          broadcastRoomStatus(room);
        }
        controllerId = null;
        role = null;
        return;
      }

      if (type === 'host:disconnect-controller' && role === 'host' && roomCode) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const targetId = typeof msg.controllerId === 'string' ? msg.controllerId : '';
        const targetSlot = Number(msg.slot) === 1 ? 1 : Number(msg.slot) === 2 ? 2 : null;

        let changed = false;
        for (const [id, ctrl] of Array.from(room.controllers.entries())) {
          const matchAll = !targetId && !targetSlot;
          const matchThis = (targetId && id === targetId) || (targetSlot && ctrl.slot === targetSlot);
          if (matchAll || matchThis) {
            safeSend(ctrl.ws, {
              type: 'controller:kicked',
              slot: ctrl.slot,
              message: 'Koneksi controller diputus oleh Host Laptop.',
            });
            room.controllers.delete(id);
            changed = true;
          }
        }
        if (changed) {
          broadcastRoomStatus(room);
        }
        return;
      }

      if (type === 'input:state' && role === 'controller' && roomCode && controllerId) {
        const room = rooms.get(roomCode);
        if (!room || !room.hostWs) return;
        const ctrl = room.controllers.get(controllerId);
        if (!ctrl) return;

        const rawAnalog = (msg.analog && typeof msg.analog === 'object') ? (msg.analog as Record<string, unknown>) : {};
        const ax = Number(rawAnalog.x);
        const ay = Number(rawAnalog.y);
        const clamp = (n: number) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);

        const rawButtons = (msg.buttons && typeof msg.buttons === 'object') ? (msg.buttons as Record<string, unknown>) : {};

        safeSend(room.hostWs, {
          type: 'input:state',
          controllerId,
          slot: ctrl.slot,
          analog: { x: clamp(ax), y: clamp(ay) },
          buttons: {
            pass: Boolean(rawButtons.pass),
            shoot: Boolean(rawButtons.shoot),
            tackle: Boolean(rawButtons.tackle),
            through: Boolean(rawButtons.through),
            sprint: Boolean(rawButtons.sprint),
            switchPlayer: Boolean(rawButtons.switchPlayer),
            pause: Boolean(rawButtons.pause),
          },
          ts: Date.now(),
        });
        return;
      }

      if (type === 'host:match-state' && role === 'host' && roomCode) {
        const room = rooms.get(roomCode);
        if (!room) return;
        if (msg.state && typeof msg.state === 'object') {
          room.lastMatchState = msg.state as Record<string, unknown>;
          for (const ctrl of room.controllers.values()) {
            safeSend(ctrl.ws, { type: 'match:state', state: room.lastMatchState });
          }
        }
        return;
      }

      if (type === 'host:haptic' && role === 'host' && roomCode) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const eventName = typeof msg.event === 'string' ? msg.event : 'kick';
        for (const ctrl of room.controllers.values()) {
          safeSend(ctrl.ws, { type: 'controller:haptic', event: eventName });
        }
        return;
      }

      // --- Online 1v1 Multiplayer Socket Relay ---
      if (type === 'mp:join') {
        const code = sanitizeCode(msg.code);
        const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const memberToken = typeof msg.memberToken === 'string' ? msg.memberToken : '';

        void verifySocketMember(code, playerId, memberToken).then((auth) => {
          if (!auth.valid || !auth.role || !auth.room) {
            safeSend(ws, { type: 'mp:error', message: 'Autentikasi multiplayer gagal.' });
            return;
          }

          role = 'mp';
          mpCode = code;
          mpPlayerId = playerId;
          mpRole = auth.role;

          let members = mpRooms.get(code);
          if (!members) {
            members = new Map();
            mpRooms.set(code, members);
          }
          members.set(playerId, { ws, playerId, role: auth.role });

          const onlineIds = Array.from(members.keys());
          safeSend(ws, {
            type: 'mp:joined',
            code,
            playerId,
            role: auth.role,
            onlineIds,
            room: auth.room,
          });

          broadcastMpRoom(
            code,
            {
              type: 'mp:peer-status',
              code,
              playerId,
              role: auth.role,
              connected: true,
              onlineIds,
            },
            playerId,
          );
        });
        return;
      }

      if (type === 'mp:room-sync' && role === 'mp' && mpCode && mpPlayerId) {
        if (msg.room && typeof msg.room === 'object') {
          broadcastMpRoom(
            mpCode,
            {
              type: 'mp:room-update',
              room: msg.room,
              deleted: Boolean(msg.deleted),
              kickedPlayerId: typeof msg.kickedPlayerId === 'string' ? msg.kickedPlayerId : undefined,
            },
            mpPlayerId,
          );
        }
        return;
      }

      if (type === 'mp:input' && role === 'mp' && mpCode && mpRole === 'guest') {
        const members = mpRooms.get(mpCode);
        if (!members) return;
        for (const member of members.values()) {
          if (member.role === 'host') {
            safeSend(member.ws, {
              type: 'mp:input',
              packet: msg.packet,
            });
          }
        }
        return;
      }

      if (type === 'mp:snapshot' && role === 'mp' && mpCode && mpRole === 'host') {
        const members = mpRooms.get(mpCode);
        if (!members) return;
        for (const member of members.values()) {
          if (member.role === 'guest') {
            safeSend(member.ws, {
              type: 'mp:snapshot',
              snapshot: msg.snapshot,
            });
          }
        }
        return;
      }

      if (type === 'mp:ping' && role === 'mp' && mpCode && mpPlayerId) {
        safeSend(ws, { type: 'mp:pong', ts: Date.now() });
      }
    });

    ws.on('close', () => {
      if (role === 'mp' && mpCode && mpPlayerId) {
        const members = mpRooms.get(mpCode);
        if (members) {
          const current = members.get(mpPlayerId);
          if (current && current.ws === ws) {
            members.delete(mpPlayerId);
            const onlineIds = Array.from(members.keys());
            broadcastMpRoom(mpCode, {
              type: 'mp:peer-status',
              code: mpCode,
              playerId: mpPlayerId,
              role: mpRole,
              connected: false,
              onlineIds,
            });
            if (members.size === 0) {
              mpRooms.delete(mpCode);
            }
          }
        }
      }

      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;

      if (role === 'controller' && controllerId) {
        room.controllers.delete(controllerId);
        broadcastRoomStatus(room);
      } else if (role === 'host' && room.hostWs === ws) {
        room.hostWs = null;
        broadcastRoomStatus(room);
        if (room.controllers.size === 0) {
          rooms.delete(roomCode);
        }
      }
    });

    const interval = setInterval(() => {
      if (!isAlive) {
        ws.terminate();
        return;
      }
      isAlive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }, 15000);

    ws.on('close', () => clearInterval(interval));
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const ips = getLocalIPv4Addresses();
    console.log(`FOOTBALL LEGENDS 2026 Server running at http://localhost:${PORT}`);
    if (ips.length > 0) {
      console.log(`Local Wi-Fi Controller URL: http://${ips[0]}:${PORT}/controller`);
    }
  });
}

startServer();
