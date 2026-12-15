import crypto from 'crypto';
import { WebSocket } from 'ws';
import { STADIUMS } from '../src/data/stadiums';
import { INITIAL_TEAMS } from '../src/data/teams';
import { Team } from '../src/types/game';
import {
  OnlineMatchSettings,
  OnlineRoomState,
  PlayerAvatarId,
  RoomPlayer,
} from '../src/types/multiplayer';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REGISTRY_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
const ROOM_TTL_MS = 1000 * 60 * 60 * 4; // 4 hours

const VALID_AVATARS: Set<PlayerAvatarId> = new Set([
  'striker',
  'playmaker',
  'captain',
  'wing',
  'keeper',
  'legend',
]);

// Server-only signing secret (process.env or in-memory random fallback; never exposed to browser)
const SERVER_SECRET =
  process.env.ROOM_SIGNING_SECRET && process.env.ROOM_SIGNING_SECRET.trim().length >= 16
    ? process.env.ROOM_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface StoredRoom {
  state: OnlineRoomState;
  memberHashes: Record<string, string>; // playerId -> sha256(memberToken)
  kickedNames: Set<string>;
}

// Keep across warm serverless invocations / Node runtime
const globalStore = globalThis as unknown as {
  __fl26Rooms?: Map<string, StoredRoom>;
};
if (!globalStore.__fl26Rooms) {
  globalStore.__fl26Rooms = new Map<string, StoredRoom>();
}
const localRooms = globalStore.__fl26Rooms;

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function signTokenPayload(payload: {
  roomId: string;
  code: string;
  playerId: string;
  role: 'host' | 'guest';
  nonce: string;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SERVER_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizePlayerName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[<>]/g, '').slice(0, 20);
  return cleaned || fallback;
}

function sanitizeAvatar(raw: unknown, fallback: PlayerAvatarId): PlayerAvatarId {
  if (typeof raw === 'string' && VALID_AVATARS.has(raw as PlayerAvatarId)) {
    return raw as PlayerAvatarId;
  }
  return fallback;
}

function generateUniqueRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_ALPHABET[crypto.randomInt(0, ROOM_ALPHABET.length)];
    }
    if (!localRooms.has(code)) return code;
  }
  return `FL${crypto.randomInt(1000, 9999)}`;
}

function isTeamShapeValid(raw: unknown): raw is Team {
  if (!raw || typeof raw !== 'object') return false;
  const t = raw as Partial<Team>;
  return (
    typeof t.id === 'string' &&
    typeof t.name === 'string' &&
    typeof t.shortName === 'string' &&
    Array.isArray(t.players) &&
    t.players.length >= 11 &&
    Boolean(t.homeKit) &&
    Boolean(t.awayKit)
  );
}

function sanitizeSettings(raw: unknown, prev: OnlineMatchSettings): OnlineMatchSettings {
  if (!raw || typeof raw !== 'object') return prev;
  const s = raw as Partial<OnlineMatchSettings>;
  const duration = [3, 5, 8, 10].includes(Number(s.durationMinutes))
    ? (Number(s.durationMinutes) as 3 | 5 | 8 | 10)
    : prev.durationMinutes;
  const timeOfDay = s.timeOfDay === 'day' || s.timeOfDay === 'night' ? s.timeOfDay : prev.timeOfDay;
  const difficulty =
    s.difficulty === 'amateur' ||
    s.difficulty === 'regular' ||
    s.difficulty === 'professional' ||
    s.difficulty === 'legend'
      ? s.difficulty
      : prev.difficulty;
  const stadiumId = STADIUMS.some((st) => st.id === s.stadiumId)
    ? String(s.stadiumId)
    : prev.stadiumId;

  return { durationMinutes: duration, timeOfDay, difficulty, stadiumId };
}

// --- Lightweight server-side MQTT WSS retained registry helper for cross-lambda Vercel sync ---
function encodeMqttString(str: string): Buffer {
  const buf = Buffer.from(str, 'utf8');
  const len = Buffer.allocUnsafe(2);
  len.writeUInt16BE(buf.length, 0);
  return Buffer.concat([len, buf]);
}

function encodeRemainingLength(len: number): Buffer {
  const bytes: number[] = [];
  let x = len;
  do {
    let b = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) b |= 128;
    bytes.push(b);
  } while (x > 0);
  return Buffer.from(bytes);
}

function buildMqttConnect(clientId: string): Buffer {
  const body = Buffer.concat([
    encodeMqttString('MQTT'),
    Buffer.from([0x04, 0x02, 0x00, 0x0f]),
    encodeMqttString(clientId),
  ]);
  return Buffer.concat([Buffer.from([0x10]), encodeRemainingLength(body.length), body]);
}

function buildMqttSubscribe(packetId: number, topic: string): Buffer {
  const id = Buffer.allocUnsafe(2);
  id.writeUInt16BE(packetId, 0);
  const body = Buffer.concat([id, encodeMqttString(topic), Buffer.from([0x00])]);
  return Buffer.concat([Buffer.from([0x82]), encodeRemainingLength(body.length), body]);
}

function buildMqttPublishRetained(topic: string, payload: string): Buffer {
  const body = Buffer.concat([encodeMqttString(topic), Buffer.from(payload, 'utf8')]);
  // 0x31 = PUBLISH QoS 0 + RETAIN=1
  return Buffer.concat([Buffer.from([0x31]), encodeRemainingLength(body.length), body]);
}

function shouldUseCloudRegistry(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
}

async function mqttRegistryPublish(code: string, stored: StoredRoom | null): Promise<void> {
  if (!shouldUseCloudRegistry()) return;
  const topic = `fl26/mp/v1/registry/${code}`;
  const payload = stored
    ? JSON.stringify({
        state: stored.state,
        memberHashes: stored.memberHashes,
        kickedNames: Array.from(stored.kickedNames),
      })
    : '';

  for (const url of REGISTRY_BROKERS) {
    try {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(url, 'mqtt');
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            ws.terminate();
            reject(new Error('timeout'));
          }
        }, 2500);

        ws.on('open', () => {
          ws.send(buildMqttConnect(`fl26-srv-${crypto.randomInt(1000, 9999)}`));
        });

        ws.on('message', (data) => {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          if (buf.length >= 2 && (buf[0] >> 4) === 2) {
            ws.send(buildMqttPublishRetained(topic, payload));
            setTimeout(() => {
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                ws.close();
                resolve();
              }
            }, 80);
          }
        });

        ws.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
      });
      return;
    } catch {
      // try next broker
    }
  }
}

async function mqttRegistryFetch(code: string): Promise<StoredRoom | null> {
  if (!shouldUseCloudRegistry()) return null;
  const topic = `fl26/mp/v1/registry/${code}`;

  for (const url of REGISTRY_BROKERS) {
    try {
      const result = await new Promise<StoredRoom | null>((resolve, reject) => {
        const ws = new WebSocket(url, 'mqtt');
        let settled = false;
        let rx = Buffer.alloc(0);

        const finish = (val: StoredRoom | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearTimeout(emptyWait);
          try {
            ws.close();
          } catch {
            // ignore
          }
          resolve(val);
        };

        let emptyWait: NodeJS.Timeout;
        const timer = setTimeout(() => finish(null), 2600);
        emptyWait = setTimeout(() => {}, 0);
        clearTimeout(emptyWait);

        ws.on('open', () => {
          ws.send(buildMqttConnect(`fl26-qry-${crypto.randomInt(1000, 9999)}`));
        });

        ws.on('message', (data) => {
          const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          rx = Buffer.concat([rx, chunk]);

          while (rx.length >= 2) {
            const b1 = rx[0];
            const pktType = (b1 >> 4) & 0x0f;
            let mult = 1;
            let remLen = 0;
            let lenBytes = 0;
            let ok = false;
            for (let i = 1; i < rx.length && i <= 4; i++) {
              const enc = rx[i];
              remLen += (enc & 127) * mult;
              lenBytes++;
              if ((enc & 128) === 0) {
                ok = true;
                break;
              }
              mult *= 128;
            }
            if (!ok || rx.length < 1 + lenBytes + remLen) break;
            const body = rx.subarray(1 + lenBytes, 1 + lenBytes + remLen);
            rx = rx.subarray(1 + lenBytes + remLen);

            if (pktType === 2) {
              ws.send(buildMqttSubscribe(1, topic));
            } else if (pktType === 9) {
              // SUBACK received; retained PUBLISH arrives before or right after SUBACK
              emptyWait = setTimeout(() => finish(null), 420);
            } else if (pktType === 3) {
              if (body.length < 2) continue;
              const tLen = body.readUInt16BE(0);
              const qos = (b1 >> 1) & 0x03;
              const pOff = 2 + tLen + (qos > 0 ? 2 : 0);
              const rawPayload = body.subarray(pOff).toString('utf8').trim();
              if (!rawPayload) {
                finish(null);
                return;
              }
              try {
                const parsed = JSON.parse(rawPayload) as {
                  state: OnlineRoomState;
                  memberHashes: Record<string, string>;
                  kickedNames?: string[];
                };
                if (parsed?.state?.roomId) {
                  finish({
                    state: parsed.state,
                    memberHashes: parsed.memberHashes ?? {},
                    kickedNames: new Set(parsed.kickedNames ?? []),
                  });
                  return;
                }
              } catch {
                finish(null);
                return;
              }
            }
          }
        });

        ws.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
      });

      if (result) {
        localRooms.set(code, result);
        return result;
      }
      return null;
    } catch {
      // try next broker
    }
  }
  return null;
}

function purgeExpiredRooms() {
  const cutoff = Date.now() - ROOM_TTL_MS;
  for (const [code, room] of localRooms.entries()) {
    if (room.state.updatedAt < cutoff) {
      localRooms.delete(code);
    }
  }
}

async function resolveRoom(code: string): Promise<StoredRoom | null> {
  purgeExpiredRooms();
  const cached = localRooms.get(code);
  if (cached) {
    if (!shouldUseCloudRegistry()) return cached;
    // Also refresh if cloud registry might have newer state from another lambda
    const remote = await mqttRegistryFetch(code);
    if (remote && remote.state.version >= cached.state.version) {
      return remote;
    }
    return cached;
  }
  return await mqttRegistryFetch(code);
}

async function saveRoom(stored: StoredRoom): Promise<void> {
  stored.state.updatedAt = Date.now();
  stored.state.version += 1;
  localRooms.set(stored.state.code, stored);
  await mqttRegistryPublish(stored.state.code, stored);
}

export async function createMultiplayerRoom(input: {
  playerName?: unknown;
  avatar?: unknown;
  homeTeam?: unknown;
  awayTeam?: unknown;
  settings?: unknown;
}): Promise<{ room: OnlineRoomState; playerId: string; memberToken: string }> {
  purgeExpiredRooms();
  const code = generateUniqueRoomCode();
  const roomId = crypto.randomUUID();
  const hostId = crypto.randomUUID();
  const hostName = sanitizePlayerName(input.playerName, 'Host Player');
  const hostAvatar = sanitizeAvatar(input.avatar, 'captain');

  const homeTeam = isTeamShapeValid(input.homeTeam) ? input.homeTeam : INITIAL_TEAMS[0];
  const awayTeam = isTeamShapeValid(input.awayTeam) ? input.awayTeam : INITIAL_TEAMS[1];
  const defaultSettings: OnlineMatchSettings = {
    durationMinutes: 5,
    timeOfDay: 'night',
    difficulty: 'regular',
    stadiumId: STADIUMS[0].id,
  };
  const settings = sanitizeSettings(input.settings, defaultSettings);

  const memberToken = signTokenPayload({
    roomId,
    code,
    playerId: hostId,
    role: 'host',
    nonce: crypto.randomBytes(12).toString('hex'),
  });

  const hostPlayer: RoomPlayer = {
    id: hostId,
    name: hostName,
    avatar: hostAvatar,
    role: 'host',
    teamSide: 'home',
    connected: true,
    ready: true,
    teamId: homeTeam.id,
  };

  const now = Date.now();
  const state: OnlineRoomState = {
    roomId,
    code,
    mode: '1v1',
    maxPlayers: 2,
    isPrivate: true,
    status: 'lobby',
    hostId,
    players: [hostPlayer],
    homeTeam,
    awayTeam,
    settings,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };

  const stored: StoredRoom = {
    state,
    memberHashes: {
      [hostId]: sha256Hex(memberToken),
    },
    kickedNames: new Set(),
  };

  await saveRoom(stored);
  return { room: state, playerId: hostId, memberToken };
}

export async function joinMultiplayerRoom(input: {
  code?: unknown;
  playerName?: unknown;
  avatar?: unknown;
}): Promise<
  | { ok: true; room: OnlineRoomState; playerId: string; memberToken: string }
  | { ok: false; status: number; error: string }
> {
  const code = sanitizeCode(input.code);
  if (code.length !== 6) {
    return {
      ok: false,
      status: 400,
      error: 'Kode room harus terdiri dari 6 karakter huruf/angka.',
    };
  }

  const stored = await resolveRoom(code);
  if (!stored) {
    return {
      ok: false,
      status: 404,
      error: `Room "${code}" tidak ditemukan atau sudah berakhir.`,
    };
  }

  if (stored.state.status !== 'lobby') {
    return {
      ok: false,
      status: 403,
      error: `Pertandingan di room ${code} sudah dimulai.`,
    };
  }

  if (stored.state.players.length >= stored.state.maxPlayers) {
    return {
      ok: false,
      status: 403,
      error: `Room ${code} sudah penuh (maksimal 2 pemain untuk 1 VS 1).`,
    };
  }

  const playerName = sanitizePlayerName(input.playerName, 'Challenger');
  if (stored.kickedNames.has(playerName.toLowerCase())) {
    return {
      ok: false,
      status: 403,
      error: 'Anda telah dikeluarkan dari room ini oleh Host.',
    };
  }

  const avatar = sanitizeAvatar(input.avatar, 'striker');
  const guestId = crypto.randomUUID();
  const memberToken = signTokenPayload({
    roomId: stored.state.roomId,
    code,
    playerId: guestId,
    role: 'guest',
    nonce: crypto.randomBytes(12).toString('hex'),
  });

  const guestPlayer: RoomPlayer = {
    id: guestId,
    name: playerName,
    avatar,
    role: 'guest',
    teamSide: 'away',
    connected: true,
    ready: false,
    teamId: stored.state.awayTeam.id,
  };

  stored.state.players.push(guestPlayer);
  stored.memberHashes[guestId] = sha256Hex(memberToken);

  await saveRoom(stored);
  return { ok: true, room: stored.state, playerId: guestId, memberToken };
}

export async function getMultiplayerRoomState(
  rawCode: unknown,
): Promise<{ ok: true; room: OnlineRoomState } | { ok: false; status: number; error: string }> {
  const code = sanitizeCode(rawCode);
  if (code.length !== 6) {
    return { ok: false, status: 400, error: 'Kode room tidak valid.' };
  }
  const stored = await resolveRoom(code);
  if (!stored) {
    return { ok: false, status: 404, error: `Room ${code} tidak ditemukan.` };
  }
  return { ok: true, room: stored.state };
}

export async function performRoomAction(input: {
  code?: unknown;
  playerId?: unknown;
  memberToken?: string;
  action?: unknown;
  payload?: Record<string, unknown>;
}): Promise<
  | { ok: true; room: OnlineRoomState; deleted?: boolean }
  | { ok: false; status: number; error: string }
> {
  const code = sanitizeCode(input.code);
  const playerId = typeof input.playerId === 'string' ? input.playerId : '';
  const action = typeof input.action === 'string' ? input.action : '';
  const bearer = typeof input.memberToken === 'string' ? input.memberToken.trim() : '';

  if (!code || !playerId || !bearer || !action) {
    return { ok: false, status: 400, error: 'Parameter aksi room tidak lengkap.' };
  }

  const stored = await resolveRoom(code);
  if (!stored) {
    return { ok: false, status: 404, error: `Room ${code} tidak ditemukan.` };
  }

  // Verify caller membership token hash on server
  const expectedHash = stored.memberHashes[playerId];
  const providedHash = sha256Hex(bearer);
  if (
    !expectedHash ||
    expectedHash.length !== providedHash.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(providedHash, 'hex'))
  ) {
    return { ok: false, status: 401, error: 'Autentikasi pemain tidak valid.' };
  }

  const caller = stored.state.players.find((p) => p.id === playerId);
  if (!caller) {
    return { ok: false, status: 403, error: 'Anda bukan anggota aktif room ini.' };
  }

  const isHost = caller.id === stored.state.hostId && caller.role === 'host';
  const payload = input.payload ?? {};

  switch (action) {
    case 'ready': {
      const nextReady = typeof payload.ready === 'boolean' ? payload.ready : !caller.ready;
      caller.ready = nextReady;
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    case 'select-team': {
      const targetSide =
        isHost && (payload.side === 'home' || payload.side === 'away')
          ? payload.side
          : caller.teamSide;
      if (!isTeamShapeValid(payload.team)) {
        return { ok: false, status: 400, error: 'Data tim tidak valid.' };
      }
      if (targetSide === 'home') {
        stored.state.homeTeam = payload.team;
        const homeP = stored.state.players.find((p) => p.teamSide === 'home');
        if (homeP) homeP.teamId = payload.team.id;
      } else {
        stored.state.awayTeam = payload.team;
        const awayP = stored.state.players.find((p) => p.teamSide === 'away');
        if (awayP) awayP.teamId = payload.team.id;
      }
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    case 'update-settings': {
      if (!isHost) {
        return { ok: false, status: 403, error: 'Hanya Host yang dapat mengubah pengaturan pertandingan.' };
      }
      stored.state.settings = sanitizeSettings(payload.settings, stored.state.settings);
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    case 'kick': {
      if (!isHost) {
        return { ok: false, status: 403, error: 'Hanya Host yang dapat mengeluarkan pemain.' };
      }
      const targetId = typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
      if (!targetId || targetId === stored.state.hostId) {
        return { ok: false, status: 400, error: 'Target pemain tidak valid.' };
      }
      const targetIdx = stored.state.players.findIndex((p) => p.id === targetId);
      if (targetIdx === -1) {
        return { ok: false, status: 404, error: 'Pemain tidak ada di dalam room.' };
      }
      const [removed] = stored.state.players.splice(targetIdx, 1);
      delete stored.memberHashes[targetId];
      if (removed) {
        stored.kickedNames.add(removed.name.toLowerCase());
      }
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    case 'start': {
      if (!isHost) {
        return { ok: false, status: 403, error: 'Hanya Host yang dapat memulai pertandingan.' };
      }
      if (stored.state.players.length < 2) {
        return { ok: false, status: 400, error: 'Menunggu pemain kedua bergabung ke room.' };
      }
      const guest = stored.state.players.find((p) => p.role === 'guest');
      if (!guest || !guest.ready) {
        return { ok: false, status: 400, error: 'Pemain kedua belum menekan READY.' };
      }
      caller.ready = true;
      stored.state.status = 'playing';
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    case 'return-lobby': {
      if (!isHost) {
        return { ok: false, status: 403, error: 'Hanya Host yang dapat mengembalikan room ke lobby.' };
      }
      stored.state.status = 'lobby';
      for (const p of stored.state.players) {
        p.ready = p.role === 'host';
      }
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    case 'leave': {
      if (isHost) {
        localRooms.delete(code);
        await mqttRegistryPublish(code, null);
        return { ok: true, room: stored.state, deleted: true };
      }
      stored.state.players = stored.state.players.filter((p) => p.id !== playerId);
      delete stored.memberHashes[playerId];
      await saveRoom(stored);
      return { ok: true, room: stored.state };
    }

    default:
      return { ok: false, status: 400, error: 'Aksi room tidak dikenali.' };
  }
}

/**
 * Helper used by WebSocket server (/ws) to verify a room member token for ws relay messages
 */
export async function verifySocketMember(
  codeRaw: unknown,
  playerIdRaw: unknown,
  tokenRaw: unknown,
): Promise<{ valid: boolean; role?: 'host' | 'guest'; room?: OnlineRoomState }> {
  const code = sanitizeCode(codeRaw);
  const playerId = typeof playerIdRaw === 'string' ? playerIdRaw : '';
  const token = typeof tokenRaw === 'string' ? tokenRaw : '';
  if (!code || !playerId || !token) return { valid: false };

  const stored = await resolveRoom(code);
  if (!stored) return { valid: false };

  const expectedHash = stored.memberHashes[playerId];
  const providedHash = sha256Hex(token);
  if (
    !expectedHash ||
    expectedHash.length !== providedHash.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedHash, 'hex'), Buffer.from(providedHash, 'hex'))
  ) {
    return { valid: false };
  }

  const player = stored.state.players.find((p) => p.id === playerId);
  if (!player) return { valid: false };
  return { valid: true, role: player.role, room: stored.state };
}
