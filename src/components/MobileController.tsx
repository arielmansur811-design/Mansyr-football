import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Pause, RotateCw, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { ControllerInputState } from '../types/game';

interface MobileControllerProps {
  initialCode: string;
}

interface RemoteMatchBanner {
  homeName?: string;
  awayName?: string;
  homeScore?: number;
  awayScore?: number;
  clock?: string;
  activePlayer?: string;
}

export function MobileController({ initialCode }: MobileControllerProps) {
  const [roomInput, setRoomInput] = useState(initialCode);
  const [deviceName, setDeviceName] = useState(() => {
    if (typeof navigator === 'undefined') return 'Smartphone';
    return /iPhone|iPad/i.test(navigator.userAgent)
      ? 'iPhone Controller'
      : /Android/i.test(navigator.userAgent)
        ? 'Android Controller'
        : 'Mobile Controller';
  });
  const [joinedCode, setJoinedCode] = useState<string | null>(null);
  const [slot, setSlot] = useState<number>(1);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [wsOpen, setWsOpen] = useState(false);
  const [matchBanner, setMatchBanner] = useState<RemoteMatchBanner>({});
  const [isPortrait, setIsPortrait] = useState(false);

  // Analog & button visual states
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [pressed, setPressed] = useState<ControllerInputState['buttons']>({
    pass: false,
    shoot: false,
    tackle: false,
    through: false,
    sprint: false,
    switchPlayer: false,
    pause: false,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const inputRef = useRef<ControllerInputState>({
    analog: { x: 0, y: 0 },
    buttons: {
      pass: false,
      shoot: false,
      tackle: false,
      through: false,
      sprint: false,
      switchPlayer: false,
      pause: false,
    },
  });
  const lastAnalogSendRef = useRef(0);
  const stickZoneRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const stickOrigin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const checkOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 768);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  const sendInputNow = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'input:state',
          analog: inputRef.current.analog,
          buttons: inputRef.current.buttons,
        }),
      );
    }
  }, []);

  const connectToRoom = useCallback((codeToJoin: string) => {
    const clean = codeToJoin.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) {
      setStatusError('Masukkan kode room dari layar laptop.');
      return;
    }

    setStatusError(null);
    wsRef.current?.close();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsOpen(true);
      ws.send(
        JSON.stringify({
          type: 'controller:join',
          code: clean,
          deviceName,
        }),
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'controller:joined') {
          setJoinedCode(msg.code);
          setSlot(msg.slot ?? 1);
          if (msg.matchState) setMatchBanner(msg.matchState);
        } else if (msg.type === 'error') {
          setStatusError(msg.message || 'Gagal terhubung ke room.');
          setJoinedCode(null);
        } else if (msg.type === 'match:state' && msg.state) {
          setMatchBanner(msg.state);
        } else if (msg.type === 'controller:haptic') {
          if (navigator.vibrate) {
            if (msg.event === 'goal') navigator.vibrate([80, 40, 120]);
            else if (msg.event === 'foul') navigator.vibrate([120]);
            else navigator.vibrate(25);
          }
        }
      } catch {
        // ignore
      }
    };

    ws.onclose = () => {
      setWsOpen(false);
    };
  }, [deviceName]);

  useEffect(() => {
    if (initialCode) {
      connectToRoom(initialCode);
    }
    return () => {
      wsRef.current?.close();
    };
  }, [initialCode, connectToRoom]);

  // Virtual Analog Stick Pointer Handlers
  const maxRadius = 56;

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const dx = clientX - stickOrigin.current.x;
    const dy = clientY - stickOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    const ox = dist > 0.01 ? Math.cos(angle) * clampedDist : 0;
    const oy = dist > 0.01 ? Math.sin(angle) * clampedDist : 0;

    setStickOffset({ x: ox, y: oy });
    inputRef.current.analog = {
      x: Number((ox / maxRadius).toFixed(3)),
      y: Number((oy / maxRadius).toFixed(3)),
    };

    const now = performance.now();
    if (now - lastAnalogSendRef.current >= 28) {
      lastAnalogSendRef.current = now;
      sendInputNow();
    }
  };

  const onStickPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (stickPointerId.current !== null) return;
    stickPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    const rect = e.currentTarget.getBoundingClientRect();
    stickOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const onStickPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const onStickPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    stickPointerId.current = null;
    setStickOffset({ x: 0, y: 0 });
    inputRef.current.analog = { x: 0, y: 0 };
    sendInputNow();
  };

  // Multi-touch Action Button Helpers
  const setButtonState = (
    key: keyof ControllerInputState['buttons'],
    down: boolean,
  ) => {
    if (inputRef.current.buttons[key] === down) return;
    inputRef.current.buttons[key] = down;
    setPressed((prev) => ({ ...prev, [key]: down }));
    if (down && navigator.vibrate) {
      navigator.vibrate(14);
    }
    sendInputNow();
  };

  const requestFullscreen = () => {
    const el = document.documentElement;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
    const scr = screen as Screen & { orientation?: { lock?: (o: string) => Promise<void> } };
    scr.orientation?.lock?.('landscape').catch(() => {});
  };

  // Pairing Screen if not connected yet
  if (!joinedCode) {
    return (
      <div className="w-full h-full bg-[#080B12] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-[#0E1422] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <Smartphone className="w-6 h-6 text-emerald-400" />
            <div>
              <h1 className="font-display text-2xl font-bold text-white">FOOTBALL LEGENDS CONTROLLER</h1>
              <p className="text-xs text-slate-400">Masukkan kode room dari layar laptop</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              connectToRoom(roomInput);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">KODE ROOM</label>
              <input
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="Contoh: 4829"
                maxLength={6}
                className="w-full bg-[#080B12] border border-slate-700 rounded-xl px-4 py-3 text-center font-mono-tabular text-3xl font-bold tracking-[0.25em] text-emerald-400 focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">NAMA PERANGKAT</label>
              <input
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                maxLength={24}
                className="w-full bg-[#080B12] border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </div>

            {statusError && (
              <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                {statusError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl cursor-pointer"
            >
              Connect Gamepad
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full bg-[#090E1A] text-white overflow-hidden touch-none-strict flex flex-col justify-between p-3 sm:p-5"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Portrait Orientation Tip */}
      {isPortrait && (
        <div className="fixed inset-0 z-50 bg-[#080B12]/95 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <RotateCw className="w-12 h-12 text-emerald-400" />
          <h2 className="font-display text-3xl font-bold">PUTAR HP KE LANDSCAPE</h2>
          <p className="text-sm text-slate-400 max-w-xs">
            Controller dirancang horizontal seperti stik PlayStation agar jempol kiri & kanan nyaman bermain.
          </p>
          <button
            onClick={requestFullscreen}
            className="px-6 py-3 bg-emerald-500 text-slate-950 font-bold rounded-xl"
          >
            Aktifkan Layar Penuh
          </button>
        </div>
      )}

      {/* Top Shoulder Row: L1 (Switch) · Match Status · R1 (Sprint) */}
      <div className="flex items-center justify-between gap-4 z-10">
        {/* L1 Shoulder Trigger */}
        <button
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setButtonState('switchPlayer', true);
          }}
          onPointerUp={() => setButtonState('switchPlayer', false)}
          onPointerCancel={() => setButtonState('switchPlayer', false)}
          className={`min-w-[116px] h-12 rounded-xl border-2 font-display text-lg font-bold tracking-wider transition-transform cursor-pointer ${
            pressed.switchPlayer
              ? 'bg-sky-500 border-sky-300 text-slate-950 scale-95'
              : 'bg-slate-900/90 border-slate-700 text-slate-100'
          }`}
        >
          L1 · SWITCH
        </button>

        {/* Center Match Telemetry Strip */}
        <div className="flex items-center gap-3 bg-[#0E1422] border border-slate-800 rounded-xl px-4 py-1.5">
          {wsOpen ? (
            <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <div className="font-mono-tabular text-xs font-bold text-slate-200 whitespace-nowrap">
            {matchBanner.homeName
              ? `${matchBanner.homeName} ${matchBanner.homeScore ?? 0}-${matchBanner.awayScore ?? 0} ${matchBanner.awayName} · ${matchBanner.clock ?? '00:00'}`
              : `ROOM ${joinedCode} · P${slot}`}
          </div>
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              setButtonState('pause', true);
            }}
            onPointerUp={() => setButtonState('pause', false)}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-200 active:scale-90"
            aria-label="Pause"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={requestFullscreen}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-200 active:scale-90"
            aria-label="Fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* R1 Shoulder Trigger */}
        <button
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setButtonState('sprint', true);
          }}
          onPointerUp={() => setButtonState('sprint', false)}
          onPointerCancel={() => setButtonState('sprint', false)}
          className={`min-w-[116px] h-12 rounded-xl border-2 font-display text-lg font-bold tracking-wider transition-transform cursor-pointer ${
            pressed.sprint
              ? 'bg-amber-400 border-amber-200 text-slate-950 scale-95'
              : 'bg-slate-900/90 border-slate-700 text-slate-100'
          }`}
        >
          R1 · SPRINT
        </button>
      </div>

      {/* Main Dual-Thumb Area */}
      <div className="flex-1 flex items-center justify-between px-4 sm:px-10 py-2">
        {/* Left: Virtual Analog Stick */}
        <div className="flex flex-col items-center gap-2">
          <div
            ref={stickZoneRef}
            onPointerDown={onStickPointerDown}
            onPointerMove={onStickPointerMove}
            onPointerUp={onStickPointerUp}
            onPointerCancel={onStickPointerUp}
            className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-full bg-slate-900/80 border-2 border-slate-700 shadow-inner flex items-center justify-center touch-none-strict"
          >
            {/* Crosshair guide */}
            <div className="pointer-events-none absolute inset-4 rounded-full border border-slate-700/60" />
            <div className="pointer-events-none absolute w-full h-[1px] bg-slate-800" />
            <div className="pointer-events-none absolute h-full w-[1px] bg-slate-800" />

            {/* Movable Thumb Knob */}
            <div
              className="pointer-events-none w-20 h-20 rounded-full bg-gradient-to-b from-slate-600 to-slate-800 border-2 border-sky-400/80 shadow-xl flex items-center justify-center"
              style={{
                transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)`,
              }}
            >
              <div className="w-9 h-9 rounded-full bg-slate-900/70 border border-slate-500/40" />
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            {matchBanner.activePlayer ? `Controlling: ${matchBanner.activePlayer}` : 'ANALOG MOVE'}
          </span>
        </div>

        {/* Right: PlayStation Action Diamond (Triangle, Square, Circle, Cross) */}
        <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
          {/* Top: Triangle (Through Pass / Umpan Terobosan) */}
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setButtonState('through', true);
            }}
            onPointerUp={() => setButtonState('through', false)}
            onPointerCancel={() => setButtonState('through', false)}
            className={`absolute top-1 left-1/2 -translate-x-1/2 w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full border-2 flex flex-col items-center justify-center transition-transform ${
              pressed.through
                ? 'bg-emerald-400 border-white text-slate-950 scale-90'
                : 'bg-slate-900/95 border-emerald-400/70 text-emerald-400'
            }`}
          >
            <svg width="26" height="24" viewBox="0 0 24 22" fill="none">
              <polygon points="12,2 22,20 2,20" stroke="currentColor" strokeWidth="2.6" />
            </svg>
            <span className="text-[9px] font-bold mt-0.5 text-slate-200">THROUGH</span>
          </button>

          {/* Left: Square (Sliding Tackle) */}
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setButtonState('tackle', true);
            }}
            onPointerUp={() => setButtonState('tackle', false)}
            onPointerCancel={() => setButtonState('tackle', false)}
            className={`absolute left-1 top-1/2 -translate-y-1/2 w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full border-2 flex flex-col items-center justify-center transition-transform ${
              pressed.tackle
                ? 'bg-pink-500 border-white text-white scale-90'
                : 'bg-slate-900/95 border-pink-400/70 text-pink-400'
            }`}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
              <rect x="3" y="3" width="16" height="16" stroke="currentColor" strokeWidth="2.6" />
            </svg>
            <span className="text-[9px] font-bold mt-0.5 text-slate-200">TACKLE</span>
          </button>

          {/* Right: Circle (Shoot / Tendangan) */}
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setButtonState('shoot', true);
            }}
            onPointerUp={() => setButtonState('shoot', false)}
            onPointerCancel={() => setButtonState('shoot', false)}
            className={`absolute right-1 top-1/2 -translate-y-1/2 w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full border-2 flex flex-col items-center justify-center transition-transform ${
              pressed.shoot
                ? 'bg-rose-500 border-white text-white scale-90'
                : 'bg-slate-900/95 border-rose-400/80 text-rose-400'
            }`}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.6" />
            </svg>
            <span className="text-[9px] font-bold mt-0.5 text-slate-200">SHOOT</span>
          </button>

          {/* Bottom: Cross (Pass / Operan) */}
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setButtonState('pass', true);
            }}
            onPointerUp={() => setButtonState('pass', false)}
            onPointerCancel={() => setButtonState('pass', false)}
            className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full border-2 flex flex-col items-center justify-center transition-transform ${
              pressed.pass
                ? 'bg-sky-400 border-white text-slate-950 scale-90'
                : 'bg-slate-900/95 border-sky-400/80 text-sky-400'
            }`}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
              <line x1="4" y1="4" x2="18" y2="18" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
              <line x1="18" y1="4" x2="4" y2="18" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
            </svg>
            <span className="text-[9px] font-bold mt-0.5 text-slate-200">PASS</span>
          </button>
        </div>
      </div>
    </div>
  );
}
