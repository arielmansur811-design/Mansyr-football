const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type TransportMode = 'ws' | 'cloud-wss';

export interface NetworkInfoResponse {
  port?: number;
  localIps?: string[];
  primaryLanIp?: string | null;
  lanUrl?: string | null;
  originUrl?: string;
  preferredControllerBase?: string;
  wsSupported?: boolean;
  isProduction?: boolean;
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

export function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

export function isPrivateOrLocalUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return isLocalHostname(parsed.hostname);
  } catch {
    return /localhost|127\.0\.0\.1|192\.168\.|10\./i.test(urlStr);
  }
}

/**
 * Resolves the safe public HTTPS base URL for the QR Code.
 * In production or on any deployed domain (Vercel / Cloud Run), NEVER returns
 * localhost, 127.0.0.1, or local LAN IPs, and ALWAYS enforces HTTPS.
 */
export function resolveControllerBaseUrl(netInfo?: NetworkInfoResponse | null): string {
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isProdBuild = Boolean(import.meta.env.PROD);
  const currentIsLocal = currentHost ? isLocalHostname(currentHost) : false;

  // Deployed domain (Vercel, Cloud Run, custom domain): ALWAYS use current HTTPS origin
  if (isProdBuild || !currentIsLocal) {
    const safeOrigin = currentOrigin.replace(/^http:\/\//i, 'https://').replace(/\/+$/, '');
    if (safeOrigin && !isPrivateOrLocalUrl(safeOrigin)) {
      return safeOrigin;
    }
  }

  // In local dev ONLY: if server detected a LAN IP for Wi-Fi phone pairing, allow it
  if (!isProdBuild && currentIsLocal && netInfo?.preferredControllerBase) {
    return netInfo.preferredControllerBase.replace(/\/+$/, '');
  }

  return currentOrigin.replace(/\/+$/, '');
}

export function buildControllerUrl(params: {
  baseOrigin: string;
  roomCode: string;
  sessionId: string;
  transportMode?: TransportMode;
  slot?: 1 | 2;
}): string {
  const cleanBase = params.baseOrigin.replace(/\/+$/, '');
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

  if (typeof window === 'undefined') return 'wss://localhost/ws';
  const useSecure =
    window.location.protocol === 'https:' ||
    Boolean(import.meta.env.PROD) ||
    !isLocalHostname(window.location.hostname);
  const proto = useSecure ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function isVercelRuntimeHost(): boolean {
  if (typeof window === 'undefined') return false;
  return /\.vercel\.app$/i.test(window.location.hostname);
}
