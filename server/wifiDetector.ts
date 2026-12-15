import os from 'os';

export interface DetectedInterfaceInfo {
  name: string;
  address: string;
  type: 'wifi' | 'ethernet';
  netmask: string;
  cidr: string | null;
}

export interface AutoWifiSnapshot {
  wifiStatus: 'CONNECTED' | 'DISCONNECTED';
  detectedInterface: string | null;
  interfaceType: 'wifi' | 'ethernet' | null;
  localIp: string | null;
  adapters: DetectedInterfaceInfo[];
  signature: string;
  updatedAt: number;
}

const VIRTUAL_OR_VPN_RE =
  /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|docker|podman|cni|flannel|kube|^br-|^veth|tailscale|zerotier|wireguard|\bwg\d*\b|tun\d*|tap\d*|utun|npcap|loopback|nordlynx|proton|hamachi|radmin|openvpn|anyconnect|fortinet|teredo|isatap|6to4/i;

const WIFI_ADAPTER_RE = /wi-fi|wifi|wlan|wireless|airport|^wlp|^wlx|802\.11/i;
const ETHERNET_ADAPTER_RE = /ethernet|^eth\d|^enp\d|^eno\d|^ens\d|^em\d|^en\d|\blan\b/i;

function isPrivateLanIPv4(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  return /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
}

function isInvalidIPv4(ip: string): boolean {
  return (
    !ip ||
    ip === '0.0.0.0' ||
    ip.startsWith('127.') ||
    ip.startsWith('169.254.') || // APIPA link-local
    ip.startsWith('224.') || // multicast
    ip.startsWith('255.')
  );
}

export function detectAutoWifi(
  interfacesInput?: ReturnType<typeof os.networkInterfaces>,
): AutoWifiSnapshot {
  const interfaces = interfacesInput ?? os.networkInterfaces();
  const candidates: { info: DetectedInterfaceInfo; score: number }[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs || VIRTUAL_OR_VPN_RE.test(name)) continue;

    for (const iface of addrs) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      if (isInvalidIPv4(iface.address)) continue;

      const isWifi = WIFI_ADAPTER_RE.test(name);
      const isEthernet = !isWifi && ETHERNET_ADAPTER_RE.test(name);
      const isPrivate = isPrivateLanIPv4(iface.address);

      // Score strictly prioritizes:
      // 1. Active Wi-Fi with private IPv4 (192.168.x.x > 10.x.x.x > 172.16-31.x.x)
      // 2. Physical Ethernet fallback with private IPv4
      let score = 100;
      if (isWifi) score -= 50;
      else if (isEthernet) score -= 20;

      if (iface.address.startsWith('192.168.')) score -= 15;
      else if (iface.address.startsWith('10.')) score -= 12;
      else if (isPrivate) score -= 10;

      // Windows sometimes numbers adapters ("Wi-Fi", "Wi-Fi 2"); prefer primary
      if (/^wi-?fi$/i.test(name.trim())) score -= 3;

      candidates.push({
        score,
        info: {
          name,
          address: iface.address,
          type: isWifi ? 'wifi' : 'ethernet',
          netmask: iface.netmask || '255.255.255.0',
          cidr: iface.cidr ?? null,
        },
      });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  const adapters = candidates.map((c) => c.info);
  const primary = adapters[0] ?? null;

  return {
    wifiStatus: primary ? 'CONNECTED' : 'DISCONNECTED',
    detectedInterface: primary?.name ?? null,
    interfaceType: primary?.type ?? null,
    localIp: primary?.address ?? null,
    adapters,
    signature: primary ? `${primary.address}|${primary.name}` : 'NONE',
    updatedAt: Date.now(),
  };
}

export class WifiNetworkMonitor {
  private current: AutoWifiSnapshot;
  private timer: NodeJS.Timeout | null = null;
  private listeners = new Set<(next: AutoWifiSnapshot, prev: AutoWifiSnapshot) => void>();
  private interfacesProvider?: () => ReturnType<typeof os.networkInterfaces>;

  constructor(interfacesProvider?: () => ReturnType<typeof os.networkInterfaces>) {
    this.interfacesProvider = interfacesProvider;
    this.current = detectAutoWifi(this.interfacesProvider?.());
  }

  public getSnapshot(): AutoWifiSnapshot {
    return this.current;
  }

  public refresh(): { changed: boolean; snapshot: AutoWifiSnapshot; prev: AutoWifiSnapshot } {
    const prev = this.current;
    const next = detectAutoWifi(this.interfacesProvider?.());
    this.current = next;
    const changed = prev.signature !== next.signature;
    if (changed) {
      for (const cb of this.listeners) {
        cb(next, prev);
      }
    }
    return { changed, snapshot: next, prev };
  }

  public start(intervalMs = 2000) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.refresh();
    }, intervalMs);
    this.timer.unref?.();
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public onChange(cb: (next: AutoWifiSnapshot, prev: AutoWifiSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
