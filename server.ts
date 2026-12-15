import 'dotenv/config';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface ControllerClient {
  id: string;
  ws: WebSocket;
  deviceName: string;
  slot: number;
}

interface Room {
  code: string;
  hostWs: WebSocket | null;
  controllers: Map<string, ControllerClient>;
  lastMatchState: Record<string, unknown> | null;
  createdAt: number;
}

const rooms = new Map<string, Room>();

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
  const controllersList = Array.from(room.controllers.values()).map((c) => ({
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

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let role: 'host' | 'controller' | null = null;
    let roomCode: string | null = null;
    let controllerId: string | null = null;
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
          safeSend(ws, { type: 'error', message: 'Kode koneksi tidak valid.' });
          return;
        }

        const room = rooms.get(rawCode);
        if (!room || !room.hostWs || room.hostWs.readyState !== WebSocket.OPEN) {
          safeSend(ws, { type: 'error', message: `Room ${rawCode} tidak ditemukan atau host belum aktif.` });
          return;
        }

        const rawName = typeof msg.deviceName === 'string' ? msg.deviceName.trim().slice(0, 28) : 'Smartphone';
        const id = crypto.randomUUID();
        const slot = room.controllers.size + 1;

        room.controllers.set(id, {
          id,
          ws,
          deviceName: rawName || 'Smartphone',
          slot,
        });

        role = 'controller';
        roomCode = rawCode;
        controllerId = id;

        safeSend(ws, {
          type: 'controller:joined',
          code: rawCode,
          controllerId: id,
          slot,
          matchState: room.lastMatchState,
        });
        broadcastRoomStatus(room);
        return;
      }

      if (type === 'input:state' && role === 'controller' && roomCode && controllerId) {
        const room = rooms.get(roomCode);
        if (!room || !room.hostWs) return;

        const rawAnalog = (msg.analog && typeof msg.analog === 'object') ? (msg.analog as Record<string, unknown>) : {};
        const ax = Number(rawAnalog.x);
        const ay = Number(rawAnalog.y);
        const clamp = (n: number) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);

        const rawButtons = (msg.buttons && typeof msg.buttons === 'object') ? (msg.buttons as Record<string, unknown>) : {};

        safeSend(room.hostWs, {
          type: 'input:state',
          controllerId,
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
      }
    });

    ws.on('close', () => {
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
