const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type TransportMode = 'ws' | 'cloud-wss';

export interface NetworkAdapterInfo {
  name: string;
  address: string;
  type?: 'wifi' | 'ethernet';
}

export interface NetworkInfoResponse {
  port?: number;
  listenHost?: string;
  serverStatus?: 'RUNNING' | 'STOPPED';
  wifiStatus?: 'CONNECTED' | 'DISCONNECTED';
  detectedInterface?: string | null;
  interfaceType?: 'wifi' | 'ethernet' | null;
  localIp?: string | null;
  localIps?: string[];
  adapters?: NetworkAdapterInfo[];
  primaryLanIp?: string | null;
  lanUrl?: string | null;
  originUrl?: string;
  preferredControllerBase?: string;
  wsSupported?: boolean;
  isLocalServer?: boolean;
  isCompanion?: boolean;
  isProduction?: boolean;
  updatedAt?: number;
}

export interface CompanionDiscoveryResult {
  httpBaseUrl: string;
  wsUrl: string;
  info: NetworkInfoResponse;
}

export function generateRoomCode(length = 6): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return code;
}

export function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
  }
  return generateRoomCode(10);
}

export function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '[::1]'
  );
}

export function isPrivateLanIp(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

export function isLocalHostname(hostname: string): boolean {
  return isLoopbackHostname(hostname) || isPrivateLanIp(hostname);
}

export function isPrivateOrLocalUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return isLocalHostname(parsed.hostname);
  } catch {
    return /localhost|127\.0\.0\.1|192\.168\.|10\./i.test(urlStr);
  }
}

export function isValidLanIpAddress(value: string): boolean {
  const trimmed = value.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
  }
  if (trimmed.startsWith('127.') || trimmed === '0.0.0.0' || trimmed.startsWith('169.254.')) {
    return false;
  }
  return true;
}

/**
 * Probes the Laptop's Local Companion Node.js server via loopback (`127.0.0.1`),
 * which Chrome/Edge allow even when the main page is loaded from HTTPS Vercel.
 * Never guesses LAN IPs in browser JS — all interface detection comes strictly from Node.js `os.networkInterfaces()`.
 */
export async function probeLocalCompanionServer(
  ports: number[] = [3456, 3000],
): Promise<CompanionDiscoveryResult | null> {
  if (typeof fetch === 'undefined') return null;
  for (const port of ports) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 900) : null;
    try {
      const httpBaseUrl = `http://127.0.0.1:${port}`;
      const res = await fetch(`${httpBaseUrl}/api/network-info`, {
        signal: ctrl?.signal,
      });
      if (timer) clearTimeout(timer);
      if (!res.ok) continue;
      const info: NetworkInfoResponse = await res.json();
      if (info && info.wsSupported && info.isLocalServer) {
        return {
          httpBaseUrl,
          wsUrl: `ws://127.0.0.1:${port}/ws`,
          info,
        };
      }
    } catch {
      if (timer) clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Resolves the QR Code base URL for phones:
 * - In `ws` (Auto Wi-Fi) mode: ALWAYS uses the Node.js-detected Laptop Wi-Fi IPv4 + Port.
 *   Returns `''` if no LAN IP is active so the UI never displays a broken `localhost` or `127.0.0.1` QR.
 * - In `cloud-wss` (Internet / Vercel) mode: ALWAYS uses the deployed HTTPS origin.
 */
export function resolveControllerBaseUrl(
  netInfo?: NetworkInfoResponse | null,
  options?: {
    transportMode?: TransportMode;
    overrideLanIp?: string;
    overridePort?: number;
  },
): string {
  const mode = options?.transportMode;
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const currentPort =
    options?.overridePort ||
    netInfo?.port ||
    (typeof window !== 'undefined' && window.location.port ? Number(window.location.port) : 3000);

  if (mode === 'ws') {
    const detectedIp =
      options?.overrideLanIp?.trim() ||
      netInfo?.localIp ||
      netInfo?.primaryLanIp ||
      '';
    if (detectedIp && isValidLanIpAddress(detectedIp)) {
      return `http://${detectedIp}:${currentPort}`;
    }
    if (currentHost && isPrivateLanIp(currentHost)) {
      return `http://${currentHost}:${currentPort}`;
    }
    return '';
  }

  // Cloud WSS / HTTPS mode
  const isProdBuild = Boolean(import.meta.env.PROD);
  const currentIsLocal = currentHost ? isLocalHostname(currentHost) : false;

  if (isProdBuild || !currentIsLocal) {
    const safeOrigin = currentOrigin.replace(/^http:\/\//i, 'https://').replace(/\/+$/, '');
    if (safeOrigin && !isPrivateOrLocalUrl(safeOrigin)) {
      return safeOrigin;
    }
  }

  const lanIp = netInfo?.localIp || netInfo?.primaryLanIp;
  if (lanIp && isValidLanIpAddress(lanIp)) {
    return `http://${lanIp}:${currentPort}`;
  }

  return isLoopbackHostname(currentHost) ? '' : currentOrigin.replace(/\/+$/, '');
}

export function buildControllerUrl(params: {
  baseOrigin: string;
  roomCode: string;
  sessionId: string;
  transportMode?: TransportMode;
  slot?: 1 | 2;
}): string {
  const cleanBase = params.baseOrigin.replace(/\/+$/, '');
  if (!cleanBase) return '';
  const search = new URLSearchParams();
  if (params.roomCode) search.set('code', params.roomCode);
  if (params.sessionId) search.set('session', params.sessionId);
  if (params.transportMode) search.set('mode', params.transportMode);
  if (params.slot === 1 || params.slot === 2) search.set('slot', String(params.slot));
  return `${cleanBase}/controller?${search.toString()}`;
}

export function getSameOriginWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured && configured.trim()) {
    const trimmed = configured.trim();
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      return trimmed.replace(/^ws:\/\//i, 'wss://');
    }
    return trimmed;
  }

  if (typeof window === 'undefined') return 'ws://127.0.0.1:3000/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function isVercelRuntimeHost(): boolean {
  if (typeof window === 'undefined') return false;
  return /\.vercel\.app$/i.test(window.location.hostname);
}
