import 'dotenv/config';
import express from 'express';
import fs from 'fs';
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
import {
  AutoWifiSnapshot,
  detectAutoWifi,
  WifiNetworkMonitor,
} from './server/wifiDetector';
import realtimeAuthHandler from './api/realtime-auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function resolveConfiguredPort(overridePort?: number): number {
  if (overridePort && Number.isInteger(overridePort) && overridePort > 0 && overridePort <= 65535) {
    return overridePort;
  }
  for (let i = 0; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice(7));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
    }
    if (arg === '--port' && process.argv[i + 1]) {
      const parsed = Number(process.argv[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
    }
  }
  const envPort = Number(process.env.WIFI_PORT || process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) return envPort;
  return 3000;
}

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

export function getNetworkAdapters() {
  return detectAutoWifi().adapters.map(({ name, address, type }) => ({ name, address, type }));
}

export function getLocalIPv4Addresses(): string[] {
  return detectAutoWifi().adapters.map((a) => a.address);
}

function isPrivateOrLocalHostHeader(hostHeader: string): boolean {
  const bare = hostHeader.replace(/:\d+$/, '').toLowerCase();
  return (
    bare === 'localhost' ||
    bare === '127.0.0.1' ||
    bare === '0.0.0.0' ||
    bare === '::1' ||
    bare === '[::1]' ||
    bare.startsWith('192.168.') ||
    bare.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(bare)
  );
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

export async function startServer(
  overridePort?: number,
  options?: { interfacesProvider?: () => ReturnType<typeof os.networkInterfaces> },
) {
  const PORT = resolveConfiguredPort(overridePort);
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const hostWsSet = new Set<WebSocket>();
  const wifiMonitor = new WifiNetworkMonitor(options?.interfacesProvider);
  wifiMonitor.start(2000);

  const buildLocalNetworkPayload = (snapshot: AutoWifiSnapshot, originUrl = '') => {
    const localIps = snapshot.adapters.map((a) => a.address);
    const primaryLanIp = snapshot.localIp;
    const lanUrl = primaryLanIp ? `http://${primaryLanIp}:${PORT}` : null;
    return {
      port: PORT,
      listenHost: '0.0.0.0',
      serverStatus: 'RUNNING' as const,
      wifiStatus: snapshot.wifiStatus,
      detectedInterface: snapshot.detectedInterface,
      interfaceType: snapshot.interfaceType,
      localIp: primaryLanIp,
      localIps,
      adapters: snapshot.adapters,
      primaryLanIp,
      lanUrl,
      originUrl,
      preferredControllerBase: lanUrl || '',
      wsSupported: true,
      isLocalServer: true,
      isProduction: false,
      updatedAt: snapshot.updatedAt,
    };
  };

  wifiMonitor.onChange((snapshot) => {
    // 1. Safely disconnect old phone sessions so they reconnect cleanly on new Wi-Fi
    for (const room of rooms.values()) {
      let hadControllers = false;
      for (const [cid, ctrl] of Array.from(room.controllers.entries())) {
        hadControllers = true;
        safeSend(ctrl.ws, {
          type: 'controller:network-changed',
          message: 'Jaringan Wi-Fi laptop berubah. Silakan pindai ulang QR atau hubungkan ulang.',
        });
        try {
          ctrl.ws.close(4001, 'Wi-Fi network changed');
        } catch {
          // ignore
        }
        room.controllers.delete(cid);
      }
      if (hadControllers) {
        broadcastRoomStatus(room);
      }
    }

    // 2. Push fresh IP + interface + Wi-Fi status to Laptop Host UI immediately
    const payload = buildLocalNetworkPayload(snapshot);
    for (const hostWs of hostWsSet) {
      safeSend(hostWs, { type: 'network:changed', network: payload });
    }
  });

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Access-Control-Request-Private-Network',
    );
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverStatus: 'RUNNING', rooms: rooms.size, port: PORT, host: '0.0.0.0' });
  });

  const handleNetworkInfo = (req: express.Request, res: express.Response) => {
    const hostHeader = String((req.headers['x-forwarded-host'] as string) || req.headers.host || '').split(',')[0].trim();
    const isCloudHosted =
      !options?.interfacesProvider &&
      Boolean(process.env.K_SERVICE || process.env.VERCEL || process.env.FLY_APP_NAME);
    const isLocalHost = isPrivateOrLocalHostHeader(hostHeader);
    const isLocalServer = !isCloudHosted && isLocalHost;
    const forwardedProto = String((req.headers['x-forwarded-proto'] as string) || req.protocol || 'http').split(',')[0].trim();
    const proto = isLocalServer ? (forwardedProto === 'https' ? 'https' : 'http') : 'https';
    const originUrl = hostHeader ? `${proto}://${hostHeader}` : '';

    if (!isLocalServer) {
      res.json({
        port: PORT,
        listenHost: '0.0.0.0',
        serverStatus: 'RUNNING',
        wifiStatus: 'DISCONNECTED',
        detectedInterface: null,
        interfaceType: null,
        localIp: null,
        localIps: [],
        adapters: [],
        primaryLanIp: null,
        lanUrl: null,
        originUrl,
        preferredControllerBase: originUrl,
        wsSupported: true,
        isLocalServer: false,
        isProduction: true,
      });
      return;
    }

    const { snapshot } = wifiMonitor.refresh();
    res.json(buildLocalNetworkPayload(snapshot, originUrl));
  };

  app.get('/api/network-info', handleNetworkInfo);
  app.get('/wifi/status', handleNetworkInfo);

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
        hostWsSet.add(ws);
        safeSend(ws, {
          type: 'host:registered',
          code,
          network: buildLocalNetworkPayload(wifiMonitor.getSnapshot()),
        });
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

    ws.on('close', () => {
      hostWsSet.delete(ws);
      clearInterval(interval);
    });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));

  if (!IS_PROD || !hasBuiltDist) {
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('close', () => {
    wifiMonitor.stop();
  });

  return new Promise<http.Server>((resolve) => {
    server.listen(PORT, '0.0.0.0', () => {
      const snap = wifiMonitor.getSnapshot();
      console.log(`FOOTBALL LEGENDS 2026 Server listening on 0.0.0.0:${PORT}`);
      console.log(`Wi-Fi Status      : ${snap.wifiStatus}`);
      console.log(`Network Interface : ${snap.detectedInterface || 'Belum terdeteksi'}`);
      console.log(`Local IPv4        : ${snap.localIp || 'Belum terdeteksi'}`);
      if (snap.localIp) {
        console.log(`Controller P1 URL : http://${snap.localIp}:${PORT}/controller?slot=1`);
        console.log(`Controller P2 URL : http://${snap.localIp}:${PORT}/controller?slot=2`);
      }
      resolve(server);
    });
  });
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectEntry) {
  void startServer();
}
