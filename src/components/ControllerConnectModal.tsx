import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Gamepad2,
  Globe,
  Laptop,
  Network,
  Play,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
  Terminal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ConnectionStatus } from '../hooks/useHostSocket';
import {
  buildControllerUrl,
  isValidLanIpAddress,
  isVercelRuntimeHost,
  NetworkInfoResponse,
  resolveControllerBaseUrl,
  TransportMode,
} from '../services/networkConfig';
import { ConnectedControllerInfo, ControllerSlot } from '../types/game';

interface ControllerConnectModalProps {
  roomCode: string;
  sessionId: string;
  transportMode: TransportMode;
  connectionStatus: ConnectionStatus;
  serverStatus: 'RUNNING' | 'STOPPED';
  networkChangeNotice: string | null;
  netInfo: NetworkInfoResponse | null;
  controllers: ConnectedControllerInfo[];
  inMatch?: boolean;
  onStartMatch?: () => void;
  onSwitchTransportMode: (mode: TransportMode) => void;
  onRefreshNetworkInfo: () => Promise<NetworkInfoResponse | null>;
  onClearNetworkChangeNotice: () => void;
  onDisconnectController: (target?: {
    slot?: ControllerSlot;
    controllerId?: string;
  }) => void;
  onClose: () => void;
}

export function ControllerConnectModal({
  roomCode,
  sessionId,
  transportMode,
  connectionStatus,
  serverStatus,
  networkChangeNotice,
  netInfo,
  controllers,
  inMatch = false,
  onStartMatch,
  onSwitchTransportMode,
  onRefreshNetworkInfo,
  onClearNetworkChangeNotice,
  onDisconnectController,
  onClose,
}: ControllerConnectModalProps) {
  const [selectedAdapterIp, setSelectedAdapterIp] = useState<string>('');
  const [showWifiGuide, setShowWifiGuide] = useState(false);
  const [refreshingIp, setRefreshingIp] = useState(false);

  const [qrP1Url, setQrP1Url] = useState<string>('');
  const [qrP2Url, setQrP2Url] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const adapters = netInfo?.adapters ?? [];
  const activePort =
    netInfo?.port ||
    (typeof window !== 'undefined' && window.location.port ? Number(window.location.port) : 3000);

  // Use Node.js os.networkInterfaces() detected IP (never manual input, never localhost)
  const validSelectedAdapter =
    selectedAdapterIp &&
    adapters.some((a) => a.address === selectedAdapterIp) &&
    isValidLanIpAddress(selectedAdapterIp)
      ? selectedAdapterIp
      : '';

  const detectedLanIp = validSelectedAdapter || netInfo?.localIp || netInfo?.primaryLanIp || '';
  const detectedInterfaceLabel =
    adapters.find((a) => a.address === detectedLanIp)?.name ||
    netInfo?.detectedInterface ||
    null;

  const baseOrigin = resolveControllerBaseUrl(netInfo, {
    transportMode,
    overrideLanIp: detectedLanIp,
    overridePort: activePort,
  });

  const urlP1 = buildControllerUrl({
    baseOrigin,
    roomCode,
    sessionId,
    transportMode,
    slot: 1,
  });
  const urlP2 = buildControllerUrl({
    baseOrigin,
    roomCode,
    sessionId,
    transportMode,
    slot: 2,
  });

  useEffect(() => {
    if (!roomCode || !urlP1 || !urlP2) {
      setQrP1Url('');
      setQrP2Url('');
      return;
    }

    QRCode.toDataURL(urlP1, {
      width: 220,
      margin: 2,
      color: { dark: '#060A15', light: '#FFFFFF' },
    })
      .then((url) => setQrP1Url(url))
      .catch(() => setQrP1Url(''));

    QRCode.toDataURL(urlP2, {
      width: 220,
      margin: 2,
      color: { dark: '#060A15', light: '#FFFFFF' },
    })
      .then((url) => setQrP2Url(url))
      .catch(() => setQrP2Url(''));
  }, [roomCode, urlP1, urlP2]);

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleRefreshIp = async () => {
    setRefreshingIp(true);
    setSelectedAdapterIp('');
    await onRefreshNetworkInfo();
    setRefreshingIp(false);
  };

  const isLocalMode = transportMode === 'ws';
  const isHostedCloud = isVercelRuntimeHost() || netInfo?.isLocalServer === false;
  const isServerRunning = serverStatus === 'RUNNING';
  const wifiConnected =
    netInfo?.wifiStatus === 'CONNECTED' || Boolean(detectedLanIp && isValidLanIpAddress(detectedLanIp));

  const p1 = controllers.find((c) => c.slot === 1) ?? null;
  const p2 = controllers.find((c) => c.slot === 2) ?? null;

  const companionCmd = 'npm run companion';
  const wifiServerCmd = activePort === 3000 ? 'npm run wifi' : `npm run wifi -- --port=${activePort}`;
  const firewallPort = netInfo?.isCompanion ? activePort : 3000;
  const firewallCmd = `netsh advfirewall firewall add rule name="Football Legends 2026 WiFi" dir=in action=allow protocol=TCP localport=${firewallPort}`;

  const slotCards: {
    slot: ControllerSlot;
    title: string;
    teamLabel: string;
    accentText: string;
    accentBorder: string;
    qrDataUrl: string;
    url: string;
    connected: ConnectedControllerInfo | null;
  }[] = [
    {
      slot: 1,
      title: 'QR CODE PLAYER 1',
      teamLabel: 'HOME TEAM · TIM KANDANG',
      accentText: 'text-cyan-300',
      accentBorder: 'border-cyan-400/35',
      qrDataUrl: qrP1Url,
      url: urlP1,
      connected: p1,
    },
    {
      slot: 2,
      title: 'QR CODE PLAYER 2',
      teamLabel: 'AWAY TEAM · TIM TANDANG',
      accentText: 'text-amber-300',
      accentBorder: 'border-amber-400/35',
      qrDataUrl: qrP2Url,
      url: urlP2,
      connected: p2,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl fl-surface-glow rounded-2xl shadow-2xl overflow-hidden fl-view-enter my-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-800 bg-[#080E1E]">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                AUTO WIFI CONTROLLER
              </h2>
              <p className="text-[11px] text-slate-400">
                Deteksi IP Wi-Fi Laptop otomatis · QR Code otomatis · 2 HP Stik PlayStation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Mode Switcher: LOCAL WIFI vs CLOUD INTERNET */}
            <div className="flex items-center bg-[#060A15] border border-slate-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => onSwitchTransportMode('ws')}
                className={`px-3 py-1.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isLocalMode
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                LOCAL WIFI
              </button>
              <button
                type="button"
                onClick={() => onSwitchTransportMode('cloud-wss')}
                className={`px-3 py-1.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  !isLocalMode
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                CLOUD INTERNET
              </button>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono-tabular font-bold px-2.5 py-1.5 rounded-md border ${
                connectionStatus === 'CONNECTED'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/40'
              }`}
            >
              {connectionStatus === 'CONNECTED' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              {connectionStatus}
            </span>

            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Network Change Toast Banner */}
          {networkChangeNotice && (
            <div className="bg-cyan-500/10 border border-cyan-400/40 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-cyan-100">
                <RefreshCw className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{networkChangeNotice}</span>
              </div>
              <button
                type="button"
                onClick={onClearNetworkChangeNotice}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Vercel / Cloud notice when Local Companion is not yet running */}
          {isLocalMode && isHostedCloud && !netInfo?.isCompanion && (
            <div className="bg-amber-500/10 border border-amber-400/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-100 space-y-1">
                  <div className="font-bold text-amber-300">
                    Website berjalan di Cloud/Vercel · Companion Lokal Wi-Fi Belum Aktif
                  </div>
                  <p className="text-amber-100/85">
                    Untuk tetap memakai halaman Vercel sambil menghubungkan 2 HP lewat Wi-Fi lokal otomatis (tanpa API key), jalankan Companion Server di laptop:{' '}
                    <code className="px-1.5 py-0.5 rounded bg-black/50 font-mono-tabular text-cyan-300">
                      npm run companion
                    </code>{' '}
                    lalu Chrome/Edge akan terhubung otomatis. Atau gunakan mode <strong>CLOUD INTERNET</strong>.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRefreshIp()}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  Cek Companion
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchTransportMode('cloud-wss')}
                  className="px-3 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  Cloud Internet
                </button>
              </div>
            </div>
          )}

          {/* 4-Card Auto Wi-Fi Telemetry Dashboard */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Wi-Fi Status */}
            <div className="bg-[#070B16] border border-slate-800 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                <span>WI-FI STATUS</span>
                {wifiConnected ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-rose-400" />
                )}
              </div>
              <div
                className={`font-mono-tabular text-sm font-extrabold mt-1 ${
                  wifiConnected ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {wifiConnected ? 'CONNECTED' : 'DISCONNECTED'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {netInfo?.isCompanion ? 'Companion Bridge' : 'Auto OS Detection'}
              </div>
            </div>

            {/* 2. Detected Network Interface */}
            <div className="bg-[#070B16] border border-slate-800 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                <span>NETWORK INTERFACE</span>
                <Network className="w-3.5 h-3.5 text-cyan-400" />
              </div>
              <div className="font-mono-tabular text-sm font-extrabold text-white mt-1 truncate">
                {detectedInterfaceLabel || 'Tidak Terdeteksi'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {netInfo?.interfaceType === 'wifi'
                  ? 'Prioritas Wi-Fi Aktif'
                  : netInfo?.interfaceType === 'ethernet'
                    ? 'Kabel LAN / Ethernet'
                    : 'Virtual/VPN Diabaikan'}
              </div>
            </div>

            {/* 3. Local IP Address */}
            <div className="bg-[#070B16] border border-slate-800 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                <span>LOCAL IP ADDRESS</span>
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="font-mono-tabular text-sm font-extrabold text-emerald-400 mt-1 truncate">
                {detectedLanIp ? `${detectedLanIp}:${activePort}` : 'Menunggu Wi-Fi'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Tanpa input manual IP
              </div>
            </div>

            {/* 4. Server Status */}
            <div className="bg-[#070B16] border border-slate-800 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                <span>SERVER STATUS</span>
                <Server className={`w-3.5 h-3.5 ${isServerRunning ? 'text-emerald-400' : 'text-rose-400'}`} />
              </div>
              <div
                className={`font-mono-tabular text-sm font-extrabold mt-1 ${
                  isServerRunning ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {serverStatus}
              </div>
              <div className="text-[10px] font-mono-tabular text-slate-500 mt-0.5">
                {isServerRunning ? `0.0.0.0:${activePort}` : 'Server belum berjalan'}
              </div>
            </div>
          </div>

          {/* Room Code + Multi-Interface Selector (if >1 non-virtual NIC exists) */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#070B16] border border-slate-800 rounded-xl p-4">
            <div>
              <div className="text-[11px] font-semibold tracking-wider text-slate-400">
                ROOM CODE (3 PERANGKAT)
              </div>
              <div className="flex items-baseline gap-3 mt-0.5">
                <span className="font-mono-tabular text-3xl font-extrabold tracking-[0.2em] text-cyan-300">
                  {roomCode || '------'}
                </span>
                <span className="text-xs text-slate-400">
                  HP Terhubung:{' '}
                  <strong className="font-mono-tabular text-emerald-400">
                    {controllers.length} / 2
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isLocalMode && adapters.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-400 mr-1">Interface Aktif:</span>
                  {adapters.map((a) => {
                    const selected = detectedLanIp === a.address;
                    return (
                      <button
                        key={`${a.name}-${a.address}`}
                        type="button"
                        onClick={() => setSelectedAdapterIp(a.address)}
                        className={`px-2 py-1 rounded border font-mono-tabular cursor-pointer ${
                          selected
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {a.name}: {a.address}
                      </button>
                    );
                  })}
                </div>
              )}

              {isLocalMode && (
                <button
                  type="button"
                  onClick={() => void handleRefreshIp()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingIp ? 'animate-spin' : ''}`} />
                  Deteksi Ulang Wi-Fi
                </button>
              )}
            </div>
          </div>

          {/* Two QR Cards: Player 1 & Player 2 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {slotCards.map((card) => (
              <div
                key={card.slot}
                className={`bg-[#080E1D] border rounded-2xl p-5 flex flex-col gap-4 ${
                  card.connected ? 'border-emerald-500/45' : card.accentBorder
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className={`font-display text-xl font-bold ${card.accentText}`}>
                      {card.title}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-400">{card.teamLabel}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono-tabular font-bold border ${
                      card.connected
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {card.connected ? 'CONNECTED' : 'WAITING'}
                  </span>
                </div>

                {/* QR + Connected Device Status */}
                <div className="flex items-center gap-4">
                  <div className="bg-white p-2.5 rounded-xl shrink-0">
                    {card.qrDataUrl ? (
                      <img
                        src={card.qrDataUrl}
                        alt={`QR Code Player ${card.slot}`}
                        className="w-32 h-32 block"
                      />
                    ) : (
                      <div className="w-32 h-32 flex items-center justify-center text-center text-slate-700 text-[11px] font-semibold p-2">
                        {isLocalMode
                          ? 'Menunggu IP Wi-Fi Laptop terdeteksi...'
                          : 'Membuat QR...'}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="bg-[#060A15] border border-slate-800 rounded-xl p-3">
                      <div className="text-[10px] font-semibold text-slate-500 mb-1">
                        PLAYER {card.slot} CONNECTION STATUS
                      </div>
                      {card.connected ? (
                        <div className="flex items-center gap-2">
                          <Gamepad2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="text-sm font-bold text-white truncate">
                            {card.connected.deviceName}
                          </span>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">
                          {card.url
                            ? `Scan QR dengan HP Player ${card.slot} (Wi-Fi yang sama).`
                            : 'Pastikan Wi-Fi laptop aktif atau jalankan Local Companion Server.'}
                        </div>
                      )}
                    </div>

                    {card.url && (
                      <div className="text-[10px] font-mono-tabular text-slate-400 truncate bg-[#060A15] border border-slate-800/80 rounded px-2 py-1">
                        {card.url}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!card.url}
                        onClick={() => card.url && copyText(`p${card.slot}`, card.url)}
                        className="flex-1 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiedKey === `p${card.slot}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === `p${card.slot}` ? 'Tersalin!' : `Salin URL P${card.slot}`}
                      </button>

                      {card.connected && (
                        <button
                          type="button"
                          onClick={() => onDisconnectController({ slot: card.slot })}
                          className="py-2 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-bold text-rose-300 flex items-center gap-1 cursor-pointer"
                          title={`Putuskan Player ${card.slot}`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>DISCONNECT</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Collapsible 1-Command Windows Server, Companion & Firewall Guide */}
          <div className="bg-[#070B16] border border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowWifiGuide((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-200 hover:bg-slate-900/60 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" />
                Panduan Windows 10/11: Auto Wi-Fi Server, Vercel Companion & Firewall
              </span>
              {showWifiGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showWifiGuide && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3 text-xs text-slate-300">
                <div>
                  <div className="text-[11px] font-bold text-cyan-300 mb-1">
                    Opsi A — Saat membuka website di Vercel (Local Companion Server, port 3456):
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-black/50 border border-slate-800 rounded-lg px-3 py-2 font-mono-tabular text-emerald-300">
                      {companionCmd}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText('cmd-comp', companionCmd)}
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'cmd-comp' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Salin
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-cyan-300 mb-1">
                    Opsi B — Menjalankan full server lokal langsung di laptop (port {activePort}):
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-black/50 border border-slate-800 rounded-lg px-3 py-2 font-mono-tabular text-emerald-300">
                      {wifiServerCmd}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText('cmd-wifi', wifiServerCmd)}
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'cmd-wifi' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Salin
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2 text-slate-400 pt-1">
                  <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <span>
                    Jika Windows 10/11 Firewall memblokir akses HP, jalankan perintah ini di{' '}
                    <strong>PowerShell / CMD (Run as Administrator)</strong> dan atur Wi-Fi sebagai{' '}
                    <strong>Private Network</strong>:
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-black/50 border border-slate-800 rounded-lg px-3 py-2 font-mono-tabular text-[11px] text-cyan-300 overflow-x-auto">
                    {firewallCmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('cmd-fw', firewallCmd)}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedKey === 'cmd-fw' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Salin
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Action Bar: DISCONNECT & START MATCH */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="text-xs text-slate-400">
              {controllers.length === 0
                ? 'Belum ada HP terhubung — pindai QR Code Player 1 & Player 2 dari browser HP pada Wi-Fi yang sama.'
                : controllers.length === 1
                  ? '1 HP terhubung (Player 1 Home vs AI) — pindai QR Player 2 untuk duel 2 Player.'
                  : '2 HP terhubung! Player 1 (Tim Kandang) vs Player 2 (Tim Tandang) siap bertanding.'}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {controllers.length > 0 && (
                <button
                  type="button"
                  onClick={() => onDisconnectController()}
                  className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  DISCONNECT ALL
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (!inMatch) onStartMatch?.();
                }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-[#060A15]" />
                {inMatch ? 'LANJUTKAN MATCH' : 'START MATCH'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
