import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Gamepad2, Globe, Smartphone, Wifi, WifiOff, X } from 'lucide-react';
import { ConnectionStatus } from '../hooks/useHostSocket';
import {
  buildControllerUrl,
  NetworkInfoResponse,
  resolveControllerBaseUrl,
  TransportMode,
} from '../services/networkConfig';
import { ConnectedControllerInfo } from '../types/game';

interface ControllerConnectModalProps {
  roomCode: string;
  sessionId: string;
  transportMode: TransportMode;
  connectionStatus: ConnectionStatus;
  netInfo: NetworkInfoResponse | null;
  controllers: ConnectedControllerInfo[];
  onClose: () => void;
}

export function ControllerConnectModal({
  roomCode,
  sessionId,
  transportMode,
  connectionStatus,
  netInfo,
  controllers,
  onClose,
}: ControllerConnectModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const baseOrigin = resolveControllerBaseUrl(netInfo);
  const controllerUrl = buildControllerUrl({
    baseOrigin,
    roomCode,
    sessionId,
    transportMode,
  });

  useEffect(() => {
    if (!roomCode || !controllerUrl) return;
    QRCode.toDataURL(controllerUrl, {
      width: 260,
      margin: 2,
      color: {
        dark: '#080B12',
        light: '#FFFFFF',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [controllerUrl, roomCode]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(controllerUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isConnected = connectionStatus === 'CONNECTED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl fl-surface-glow rounded-2xl shadow-2xl overflow-hidden fl-view-enter">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#080E1E]">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              SMARTPHONE CONTROLLER CONNECTION
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono-tabular font-bold px-2.5 py-1 rounded-md border ${
                isConnected
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/40'
              }`}
            >
              {isConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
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

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          {/* Left: QR Code */}
          <div className="flex flex-col items-center justify-center bg-[#080B12] border border-slate-800 rounded-xl p-6">
            <div className="bg-white p-3 rounded-xl shadow-md">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan QR code to open phone controller"
                  className="w-48 h-48 block"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-slate-900 text-sm font-medium">
                  Generating QR...
                </div>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-400 text-center">
              Scan QR Code dengan kamera HP (Android / iPhone) untuk langsung membuka stik PlayStation lewat internet (HTTPS/WSS).
            </p>
          </div>

          {/* Right: Room Code, HTTPS URL, & Connected Devices */}
          <div className="space-y-5">
            <div>
              <div className="text-xs font-medium text-slate-400 mb-1">ROOM ID & SESSION</div>
              <div className="flex items-center gap-4">
                <div className="font-mono-tabular text-3xl font-bold tracking-[0.18em] text-emerald-400 bg-[#080B12] border border-slate-800 px-4 py-3 rounded-lg">
                  {roomCode || '------'}
                </div>
                <div className="text-xs text-slate-400 space-y-1">
                  <div className="flex items-center gap-1.5 text-slate-200 font-medium">
                    <Globe className="w-3.5 h-3.5 text-sky-400" />
                    <span>{transportMode === 'cloud-wss' ? 'Cloud WSS Relay' : 'Direct WebSocket'}</span>
                  </div>
                  <div>
                    Session:{' '}
                    <span className="font-mono-tabular text-slate-200">{sessionId.slice(0, 8)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-1.5">URL CONTROLLER (HTTPS)</div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={controllerUrl}
                  className="flex-1 bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono-tabular text-slate-200 focus:outline-none"
                />
                <button
                  onClick={handleCopy}
                  className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Tersalin!' : 'Salin URL'}
                </button>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-400">PERANGKAT TERHUBUNG</span>
                <span className="font-mono-tabular text-xs text-emerald-400 font-semibold">
                  {controllers.length} aktif
                </span>
              </div>
              {controllers.length === 0 ? (
                <div className="text-xs text-slate-500 bg-[#080B12] border border-slate-800/80 rounded-lg px-3 py-3">
                  Menunggu koneksi HP. Scan QR Code atau salin URL di atas lalu buka di browser HP Anda.
                </div>
              ) : (
                <div className="space-y-2 max-h-28 overflow-y-auto">
                  {controllers.map((ctrl) => (
                    <div
                      key={ctrl.id}
                      className="flex items-center justify-between bg-[#080B12] border border-emerald-500/30 rounded-lg px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <Gamepad2 className="w-4 h-4 text-emerald-400" />
                        <span className="text-sm font-medium text-slate-100">{ctrl.deviceName}</span>
                      </div>
                      <span className="font-mono-tabular text-xs text-emerald-400 font-bold">
                        CONNECTED · P{ctrl.slot}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
