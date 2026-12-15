import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Gamepad2, Smartphone, Wifi, X } from 'lucide-react';
import { ConnectedControllerInfo } from '../types/game';

interface NetworkInfo {
  port: number;
  localIps: string[];
  primaryLanIp: string | null;
  lanUrl: string | null;
  originUrl: string;
  preferredControllerBase: string;
}

interface ControllerConnectModalProps {
  roomCode: string;
  wsConnected: boolean;
  controllers: ConnectedControllerInfo[];
  onClose: () => void;
}

export function ControllerConnectModal({
  roomCode,
  wsConnected,
  controllers,
  onClose,
}: ControllerConnectModalProps) {
  const [netInfo, setNetInfo] = useState<NetworkInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((data: NetworkInfo) => setNetInfo(data))
      .catch(() => {
        setNetInfo({
          port: 3000,
          localIps: [],
          primaryLanIp: null,
          lanUrl: null,
          originUrl: window.location.origin,
          preferredControllerBase: window.location.origin,
        });
      });
  }, []);

  const controllerUrl = netInfo
    ? `${netInfo.preferredControllerBase}/controller?code=${roomCode}`
    : `${window.location.origin}/controller?code=${roomCode}`;

  useEffect(() => {
    if (!roomCode) return;
    QRCode.toDataURL(controllerUrl, {
      width: 240,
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-3xl bg-[#0E1422] border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              SMARTPHONE CONTROLLER CONNECTION
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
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
              Scan kamera HP (Android / iPhone) pada jaringan Wi-Fi yang sama untuk membuka stik PlayStation langsung di browser.
            </p>
          </div>

          {/* Right: Room Code, LAN IP, & Connected Devices */}
          <div className="space-y-5">
            <div>
              <div className="text-xs font-medium text-slate-400 mb-1">KODE KONEKSI ROOM</div>
              <div className="flex items-center gap-4">
                <div className="font-mono-tabular text-4xl font-bold tracking-[0.22em] text-emerald-400 bg-[#080B12] border border-slate-800 px-5 py-3 rounded-lg">
                  {roomCode || '----'}
                </div>
                <div className="text-xs text-slate-400 space-y-1">
                  <div className="flex items-center gap-1.5 text-slate-200 font-medium">
                    <Wifi className="w-3.5 h-3.5 text-sky-400" />
                    <span>{wsConnected ? 'WebSocket Server Ready' : 'Connecting...'}</span>
                  </div>
                  <div>
                    IP Lokal:{' '}
                    <span className="font-mono-tabular text-slate-200">
                      {netInfo?.primaryLanIp ? `${netInfo.primaryLanIp}:${netInfo.port}` : window.location.host}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-1.5">ALAMAT URL CONTROLLER</div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={controllerUrl}
                  className="flex-1 bg-[#080B12] border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono-tabular text-slate-200 focus:outline-none"
                />
                <button
                  onClick={handleCopy}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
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
                  Belum ada HP terhubung. Scan QR Code atau buka URL di atas pada browser HP Anda.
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
                      <span className="font-mono-tabular text-xs text-emerald-400">P{ctrl.slot}</span>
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
