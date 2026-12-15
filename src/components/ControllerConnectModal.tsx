import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Gamepad2,
  Globe,
  Play,
  Power,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ConnectionStatus } from '../hooks/useHostSocket';
import {
  buildControllerUrl,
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
  netInfo: NetworkInfoResponse | null;
  controllers: ConnectedControllerInfo[];
  inMatch?: boolean;
  onStartMatch?: () => void;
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
  netInfo,
  controllers,
  inMatch = false,
  onStartMatch,
  onDisconnectController,
  onClose,
}: ControllerConnectModalProps) {
  const [qrP1Url, setQrP1Url] = useState<string>('');
  const [qrP2Url, setQrP2Url] = useState<string>('');
  const [copiedSlot, setCopiedSlot] = useState<ControllerSlot | null>(null);

  const baseOrigin = resolveControllerBaseUrl(netInfo);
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
    if (!roomCode) return;
    QRCode.toDataURL(urlP1, {
      width: 220,
      margin: 2,
      color: { dark: '#060A15', light: '#FFFFFF' },
    })
      .then((url) => setQrP1Url(url))
      .catch(() => {});

    QRCode.toDataURL(urlP2, {
      width: 220,
      margin: 2,
      color: { dark: '#060A15', light: '#FFFFFF' },
    })
      .then((url) => setQrP2Url(url))
      .catch(() => {});
  }, [roomCode, urlP1, urlP2]);

  const handleCopy = (slot: ControllerSlot, url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedSlot(slot);
    setTimeout(() => setCopiedSlot((prev) => (prev === slot ? null : prev)), 1800);
  };

  const isConnected = connectionStatus === 'CONNECTED';
  const p1 = controllers.find((c) => c.slot === 1) ?? null;
  const p2 = controllers.find((c) => c.slot === 2) ?? null;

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
      teamLabel: 'HOME TEAM · KANDANG',
      accentText: 'text-cyan-300',
      accentBorder: 'border-cyan-400/35',
      qrDataUrl: qrP1Url,
      url: urlP1,
      connected: p1,
    },
    {
      slot: 2,
      title: 'QR CODE PLAYER 2',
      teamLabel: 'AWAY TEAM · TANDANG',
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
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#080E1E]">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                CONTROLLER CONNECTION
              </h2>
              <p className="text-[11px] text-slate-400">
                Laptop sebagai layar utama · Hubungkan hingga 2 HP sebagai stik PlayStation
              </p>
            </div>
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

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Shared Room Code Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#070B16] border border-slate-800 rounded-xl px-5 py-3.5">
            <div className="flex items-center gap-4">
              <div>
                <div className="text-[11px] font-semibold tracking-wider text-slate-400">
                  ROOM CODE (BERSAMA)
                </div>
                <div className="font-mono-tabular text-3xl font-extrabold tracking-[0.2em] text-cyan-300">
                  {roomCode || '------'}
                </div>
              </div>
              <div className="h-10 w-px bg-slate-800 hidden sm:block" />
              <div className="text-xs text-slate-400 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    {transportMode === 'cloud-wss' ? 'Cloud WSS Relay (Internet)' : 'Direct WebSocket'}
                  </span>
                </div>
                <div>
                  Slot Aktif:{' '}
                  <span className="font-mono-tabular text-emerald-400 font-bold">
                    {controllers.length} / 2 HP
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-400 max-w-xs">
              Setiap slot hanya menerima 1 HP pada satu waktu agar kontrol Player 1 & Player 2 tidak bentrok.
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
                      <div className="w-32 h-32 flex items-center justify-center text-slate-900 text-xs font-semibold">
                        Loading QR...
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="bg-[#060A15] border border-slate-800 rounded-xl p-3">
                      <div className="text-[10px] font-semibold text-slate-500 mb-1">
                        PERANGKAT PLAYER {card.slot}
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
                          Scan QR dengan HP Player {card.slot} untuk membuka stik PlayStation.
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(card.slot, card.url)}
                        className="flex-1 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiedSlot === card.slot ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedSlot === card.slot ? 'Tersalin!' : `Salin URL P${card.slot}`}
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

          {/* Bottom Action Bar: DISCONNECT & START MATCH */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="text-xs text-slate-400">
              {controllers.length === 0
                ? 'Belum ada HP terhubung — kamu tetap bisa bermain dengan keyboard atau hubungkan HP kapan saja.'
                : controllers.length === 1
                  ? '1 HP terhubung (1P vs AI) — hubungkan HP Player 2 untuk duel 2 Player!'
                  : '2 HP terhubung! Player 1 (Home) vs Player 2 (Away) siap bertanding.'}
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
