import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LogOut,
  Maximize2,
  Pause,
  RotateCw,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { MqttWssClient } from '../services/mqttWssClient';
import {
  getSameOriginWsUrl,
  isVercelRuntimeHost,
  NetworkInfoResponse,
  TransportMode,
} from '../services/networkConfig';
import { ControllerInputState, ControllerSlot } from '../types/game';

interface MobileControllerProps {
  initialCode: string;
  initialSession?: string;
  initialMode?: TransportMode;
  initialSlot?: ControllerSlot;
}

interface RemoteMatchBanner {
  homeName?: string;
  awayName?: string;
  homeScore?: number;
  awayScore?: number;
  clock?: string;
  activePlayer?: string;
  p2ActivePlayer?: string;
}

function getOrCreateControllerId(): string {
  try {
    const existing = sessionStorage.getItem('fl26_ctrl_id');
    if (existing && /^[A-Za-z0-9_-]{6,48}$/.test(existing)) {
      return existing;
    }
    const fresh =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
        : `ctrl_${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem('fl26_ctrl_id', fresh);
    return fresh;
  } catch {
    return `ctrl_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function MobileController({
  initialCode,
  initialSession = '',
  initialMode,
  initialSlot,
}: MobileControllerProps) {
  const [roomInput, setRoomInput] = useState(initialCode);
  const [selectedSlot, setSelectedSlot] = useState<ControllerSlot>(initialSlot ?? 1);
  const [deviceName, setDeviceName] = useState(() => {
    if (typeof navigator === 'undefined') return 'Smartphone';
    return /iPhone|iPad/i.test(navigator.userAgent)
      ? 'iPhone Controller'
      : /Android/i.test(navigator.userAgent)
        ? 'Android Controller'
        : 'Mobile Controller';
  });
  const [joinedCode, setJoinedCode] = useState<string | null>(null);
  const [slot, setSlot] = useState<ControllerSlot>(initialSlot ?? 1);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'>(
    initialCode ? 'CONNECTING' : 'DISCONNECTED',
  );
  const [matchBanner, setMatchBanner] = useState<RemoteMatchBanner>({});
  const [isPortrait, setIsPortrait] = useState(false);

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

  const controllerIdRef = useRef<string>(getOrCreateControllerId());
  const requestedSlotRef = useRef<ControllerSlot>(initialSlot ?? 1);
  requestedSlotRef.current = selectedSlot;
  const deviceNameRef = useRef<string>(deviceName);
  deviceNameRef.current = deviceName;

  const wsRef = useRef<WebSocket | null>(null);
  const mqttRef = useRef<MqttWssClient | null>(null);
  const activeModeRef = useRef<TransportMode>(
    initialMode ?? (isVercelRuntimeHost() ? 'cloud-wss' : 'ws'),
  );
  const activeRoomRef = useRef<string>(initialCode);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const manualStopRef = useRef(false);
  const unmountedRef = useRef(false);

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

  const clearTimers = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  };

  const resetInputs = () => {
    stickPointerId.current = null;
    setStickOffset({ x: 0, y: 0 });
    inputRef.current = {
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
    };
    setPressed({ ...inputRef.current.buttons });
  };

  const sendInputNow = useCallback(() => {
    const payload = {
      type: 'input:state',
      controllerId: controllerIdRef.current,
      analog: inputRef.current.analog,
      buttons: inputRef.current.buttons,
    };

    if (activeModeRef.current === 'cloud-wss') {
      const code = activeRoomRef.current;
      if (!code) return;
      mqttRef.current?.publish(`fl26/v1/${code}/to-host`, payload);
      return;
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const stopConnectionCleanly = useCallback((errorMsg?: string) => {
    manualStopRef.current = true;
    clearTimers();
    wsRef.current?.close();
    wsRef.current = null;
    mqttRef.current?.close();
    mqttRef.current = null;
    resetInputs();
    setJoinedCode(null);
    setConnStatus('DISCONNECTED');
    if (errorMsg) {
      setStatusError(errorMsg);
    }
  }, []);

  const handleDisconnectClick = useCallback(() => {
    if (activeModeRef.current === 'cloud-wss' && activeRoomRef.current) {
      mqttRef.current?.publish(`fl26/v1/${activeRoomRef.current}/to-host`, {
        type: 'controller:leave',
        controllerId: controllerIdRef.current,
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'controller:leave' }));
    }
    stopConnectionCleanly();
  }, [stopConnectionCleanly]);

  const connectViaCloudWss = useCallback(
    (cleanCode: string) => {
      if (unmountedRef.current || manualStopRef.current) return;
      clearTimers();
      wsRef.current?.close();
      mqttRef.current?.close();

      activeModeRef.current = 'cloud-wss';
      activeRoomRef.current = cleanCode;
      setConnStatus('CONNECTING');

      const client = new MqttWssClient({
        clientId: `fl26-ctrl-${controllerIdRef.current}`.slice(0, 23),
        onConnect: () => {
          if (unmountedRef.current || manualStopRef.current) return;
          client.subscribe(`fl26/v1/${cleanCode}/to-ctrl`);

          const joinTopic = initialSession
            ? `fl26/v1/${cleanCode}/${initialSession}/to-host`
            : `fl26/v1/${cleanCode}/to-host`;

          client.publish(joinTopic, {
            type: 'controller:join',
            code: cleanCode,
            sessionId: initialSession,
            controllerId: controllerIdRef.current,
            deviceName: deviceNameRef.current,
            requestedSlot: requestedSlotRef.current,
          });

          heartbeatTimerRef.current = window.setInterval(() => {
            if (unmountedRef.current || manualStopRef.current) return;
            client.publish(`fl26/v1/${cleanCode}/to-host`, {
              type: 'controller:heartbeat',
              controllerId: controllerIdRef.current,
              deviceName: deviceNameRef.current,
            });
          }, 3000);
        },
        onMessage: (_topic, payload) => {
          if (unmountedRef.current || manualStopRef.current) return;
          try {
            const msg = JSON.parse(payload);
            if (
              msg.type === 'controller:joined' &&
              msg.controllerId === controllerIdRef.current
            ) {
              const assigned: ControllerSlot = msg.slot === 2 ? 2 : 1;
              setJoinedCode(msg.code || cleanCode);
              setSlot(assigned);
              setSelectedSlot(assigned);
              setConnStatus('CONNECTED');
              setStatusError(null);
              if (msg.matchState) setMatchBanner(msg.matchState);
            } else if (
              msg.type === 'controller:rejected' &&
              msg.targetControllerId === controllerIdRef.current
            ) {
              stopConnectionCleanly(
                msg.message || 'Slot controller penuh atau sedang digunakan perangkat lain.',
              );
            } else if (
              msg.type === 'controller:kicked' &&
              msg.targetControllerId === controllerIdRef.current
            ) {
              stopConnectionCleanly(
                msg.message || 'Koneksi controller diputus oleh Host Laptop.',
              );
            } else if (msg.type === 'host:heartbeat' && msg.code === cleanCode) {
              setJoinedCode((prev) => {
                if (!prev && !manualStopRef.current) {
                  client.publish(`fl26/v1/${cleanCode}/to-host`, {
                    type: 'controller:join',
                    code: cleanCode,
                    sessionId: initialSession,
                    controllerId: controllerIdRef.current,
                    deviceName: deviceNameRef.current,
                    requestedSlot: requestedSlotRef.current,
                  });
                }
                return prev;
              });
            } else if (msg.type === 'match:state' && msg.state) {
              setConnStatus('CONNECTED');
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
        },
        onDisconnect: () => {
          if (unmountedRef.current || manualStopRef.current) return;
          setConnStatus('DISCONNECTED');
          reconnectTimerRef.current = window.setTimeout(() => {
            connectViaCloudWss(cleanCode);
          }, 1600);
        },
      });

      mqttRef.current = client;
      client.connect();
    },
    [initialSession, stopConnectionCleanly],
  );

  const connectViaDirectWs = useCallback(
    (cleanCode: string) => {
      if (unmountedRef.current || manualStopRef.current) return;
      clearTimers();
      wsRef.current?.close();
      mqttRef.current?.close();

      activeModeRef.current = 'ws';
      activeRoomRef.current = cleanCode;
      setConnStatus('CONNECTING');

      const ws = new WebSocket(getSameOriginWsUrl());
      wsRef.current = ws;

      let opened = false;
      const openTimeout = window.setTimeout(() => {
        if (!opened && !unmountedRef.current && !manualStopRef.current) {
          ws.close();
          if (initialMode === 'ws') {
            setConnStatus('DISCONNECTED');
            reconnectTimerRef.current = window.setTimeout(() => {
              connectViaDirectWs(cleanCode);
            }, 1500);
          } else {
            connectViaCloudWss(cleanCode);
          }
        }
      }, 2600);

      ws.onopen = () => {
        opened = true;
        clearTimeout(openTimeout);
        if (unmountedRef.current || manualStopRef.current) return;
        ws.send(
          JSON.stringify({
            type: 'controller:join',
            code: cleanCode,
            controllerId: controllerIdRef.current,
            deviceName: deviceNameRef.current,
            requestedSlot: requestedSlotRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        if (unmountedRef.current || manualStopRef.current) return;
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'controller:joined') {
            const assigned: ControllerSlot = msg.slot === 2 ? 2 : 1;
            setJoinedCode(msg.code);
            setSlot(assigned);
            setSelectedSlot(assigned);
            setConnStatus('CONNECTED');
            setStatusError(null);
            if (msg.matchState) setMatchBanner(msg.matchState);
          } else if (msg.type === 'room:status') {
            if (msg.hostOnline === false) {
              setConnStatus('DISCONNECTED');
            } else if (msg.hostOnline === true) {
              setConnStatus('CONNECTED');
            }
          } else if (msg.type === 'error') {
            if (
              msg.code === 'SLOT_OCCUPIED' ||
              msg.code === 'ROOM_FULL' ||
              msg.code === 'ROOM_NOT_FOUND' ||
              msg.code === 'INVALID_CODE'
            ) {
              stopConnectionCleanly(msg.message || 'Gagal terhubung ke room.');
            } else {
              setStatusError(msg.message || 'Gagal terhubung ke room.');
              setConnStatus('DISCONNECTED');
            }
          } else if (msg.type === 'controller:kicked') {
            stopConnectionCleanly(
              msg.message || 'Koneksi controller diputus oleh Host Laptop.',
            );
          } else if (msg.type === 'controller:network-changed') {
            stopConnectionCleanly(
              msg.message ||
                'Jaringan Wi-Fi laptop berubah. Pindai ulang QR Code baru dari layar laptop untuk reconnect.',
            );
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

      ws.onerror = () => {
        if (!opened && !unmountedRef.current && !manualStopRef.current) {
          clearTimeout(openTimeout);
          ws.close();
          if (initialMode === 'ws') {
            setConnStatus('DISCONNECTED');
            reconnectTimerRef.current = window.setTimeout(() => {
              connectViaDirectWs(cleanCode);
            }, 1500);
          } else {
            connectViaCloudWss(cleanCode);
          }
        }
      };

      ws.onclose = (ev) => {
        clearTimeout(openTimeout);
        if (unmountedRef.current || manualStopRef.current) return;
        if (activeModeRef.current !== 'ws') return;
        if (ev.code === 4001) {
          stopConnectionCleanly(
            'Jaringan Wi-Fi laptop berubah. Pindai ulang QR Code baru dari layar laptop untuk reconnect.',
          );
          return;
        }
        setConnStatus('DISCONNECTED');
        reconnectTimerRef.current = window.setTimeout(() => {
          connectViaDirectWs(cleanCode);
        }, 1600);
      };
    },
    [connectViaCloudWss, initialMode, stopConnectionCleanly],
  );

  const connectToRoom = useCallback(
    async (codeToJoin: string, targetSlot?: ControllerSlot) => {
      const clean = codeToJoin.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!clean) {
        setStatusError('Masukkan Room Code dari layar laptop.');
        setConnStatus('DISCONNECTED');
        return;
      }

      if (targetSlot === 1 || targetSlot === 2) {
        requestedSlotRef.current = targetSlot;
        setSelectedSlot(targetSlot);
      }

      manualStopRef.current = false;
      setStatusError(null);
      setConnStatus('CONNECTING');

      if (initialMode === 'cloud-wss' || isVercelRuntimeHost()) {
        connectViaCloudWss(clean);
        return;
      }

      if (initialMode === 'ws') {
        connectViaDirectWs(clean);
        return;
      }

      try {
        const res = await fetch('/api/network-info');
        if (res.ok) {
          const info: NetworkInfoResponse = await res.json();
          if (info.wsSupported === false) {
            connectViaCloudWss(clean);
            return;
          }
        }
      } catch {
        // fallback below
      }
      connectViaDirectWs(clean);
    },
    [connectViaCloudWss, connectViaDirectWs, initialMode],
  );

  useEffect(() => {
    unmountedRef.current = false;
    if (initialCode) {
      connectToRoom(initialCode, initialSlot);
    }

    const handleBeforeUnload = () => {
      if (activeModeRef.current === 'cloud-wss' && activeRoomRef.current) {
        mqttRef.current?.publish(`fl26/v1/${activeRoomRef.current}/to-host`, {
          type: 'controller:leave',
          controllerId: controllerIdRef.current,
        });
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      handleBeforeUnload();
      clearTimers();
      wsRef.current?.close();
      mqttRef.current?.close();
    };
  }, [initialCode, initialSlot, connectToRoom]);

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

  // Pairing Screen if not yet joined
  if (!joinedCode) {
    return (
      <div className="w-full h-full bg-[#060A15] text-slate-100 flex items-center justify-center p-5 overflow-y-auto">
        <div className="w-full max-w-md bg-[#0C1427] border border-sky-400/20 rounded-2xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Smartphone className="w-6 h-6 text-cyan-400 shrink-0" />
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  FOOTBALL LEGENDS <span className="text-cyan-400">CONTROLLER</span>
                </h1>
                <p className="text-xs text-slate-400">
                  {activeModeRef.current === 'ws' && typeof window !== 'undefined'
                    ? `Local Wi-Fi Server · ${window.location.host}`
                    : 'Masukkan Room Code & pilih slot stik HP'}
                </p>
              </div>
            </div>
            <span
              className={`text-[11px] font-mono-tabular font-bold px-2 py-1 rounded border shrink-0 ${
                connStatus === 'CONNECTED'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                  : connStatus === 'CONNECTING'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-rose-500/15 text-rose-400 border-rose-500/40'
              }`}
            >
              {connStatus}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void connectToRoom(roomInput, selectedSlot);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">ROOM CODE</label>
              <input
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                placeholder="Contoh: BOLA26"
                maxLength={8}
                className="w-full bg-[#070B16] border border-slate-700 rounded-xl px-4 py-3 text-center font-mono-tabular text-3xl font-bold tracking-[0.22em] text-cyan-300 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">PILIH SLOT CONTROLLER</label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedSlot(1)}
                  className={`py-2.5 px-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selectedSlot === 1
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : 'bg-[#070B16] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-display text-base font-bold text-cyan-300">PLAYER 1</div>
                  <div className="text-[11px] text-slate-400">Kontrol Tim Kandang</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSlot(2)}
                  className={`py-2.5 px-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selectedSlot === 2
                      ? 'bg-amber-500/15 border-amber-400 text-white'
                      : 'bg-[#070B16] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-display text-base font-bold text-amber-300">PLAYER 2</div>
                  <div className="text-[11px] text-slate-400">Kontrol Tim Tandang</div>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">NAMA PERANGKAT / PEMAIN</label>
              <input
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                maxLength={24}
                className="w-full bg-[#070B16] border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            {statusError && (
              <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-3 py-2.5">
                {statusError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-[#060A15] font-extrabold rounded-xl cursor-pointer"
            >
              {connStatus === 'CONNECTING'
                ? `Menghubungkan ke Player ${selectedSlot}...`
                : `Connect sebagai Player ${selectedSlot}`}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isP1 = slot === 1;
  const activeControlledLabel =
    slot === 2
      ? matchBanner.p2ActivePlayer || 'Controlling Away Team'
      : matchBanner.activePlayer || 'Controlling Home Team';

  return (
    <div
      className="relative w-full h-full bg-[#070C1A] text-white overflow-hidden touch-none-strict flex flex-col justify-between p-3 sm:p-5"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Portrait Orientation Tip */}
      {isPortrait && (
        <div className="fixed inset-0 z-50 bg-[#060A15]/95 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <RotateCw className="w-12 h-12 text-cyan-400" />
          <h2 className="font-display text-3xl font-bold">PUTAR HP KE LANDSCAPE</h2>
          <p className="text-sm text-slate-400 max-w-xs">
            Stik PlayStation didesain horizontal agar jempol kiri mengontrol analog dan jempol kanan menekan tombol aksi secara bersamaan.
          </p>
          <button
            onClick={requestFullscreen}
            className="px-6 py-3 bg-gradient-to-r from-cyan-400 to-blue-500 text-[#060A15] font-extrabold rounded-xl"
          >
            Aktifkan Layar Penuh
          </button>
        </div>
      )}

      {/* Top Shoulder Row: L1 (Switch) · Match & Slot Telemetry · R1 (Sprint) */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 z-10">
        {/* L1 Shoulder Trigger */}
        <button
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setButtonState('switchPlayer', true);
          }}
          onPointerUp={() => setButtonState('switchPlayer', false)}
          onPointerCancel={() => setButtonState('switchPlayer', false)}
          className={`min-w-[104px] sm:min-w-[122px] h-12 rounded-xl border-2 font-display text-base sm:text-lg font-bold tracking-wider transition-transform cursor-pointer ${
            pressed.switchPlayer
              ? 'bg-sky-400 border-white text-slate-950 scale-95'
              : 'bg-slate-900/90 border-slate-700 text-slate-100'
          }`}
        >
          L1 · SWITCH
        </button>

        {/* Center Match Telemetry & Connection Status Strip */}
        <div className="flex items-center gap-2 sm:gap-3 bg-[#0D1528] border border-sky-400/25 rounded-xl px-3 sm:px-4 py-1.5 overflow-x-auto">
          <span
            className={`px-2 py-0.5 rounded font-mono-tabular text-[11px] font-extrabold border shrink-0 ${
              isP1
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                : 'bg-amber-500/20 border-amber-400/50 text-amber-300'
            }`}
          >
            P{slot} · {isP1 ? 'HOME' : 'AWAY'}
          </span>
          <span className="hidden md:inline-block px-1.5 py-0.5 rounded font-mono-tabular text-[10px] font-bold bg-slate-800 text-slate-300 shrink-0">
            {activeModeRef.current === 'ws' ? 'WIFI' : 'CLOUD'}
          </span>

          {connStatus === 'CONNECTED' ? (
            <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          )}
          <span
            className={`font-mono-tabular text-[11px] font-bold shrink-0 ${
              connStatus === 'CONNECTED' ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {connStatus}
          </span>

          <div className="hidden sm:block font-mono-tabular text-xs font-bold text-slate-200 whitespace-nowrap">
            {matchBanner.homeName
              ? `${matchBanner.homeName} ${matchBanner.homeScore ?? 0}-${matchBanner.awayScore ?? 0} ${matchBanner.awayName} · ${matchBanner.clock ?? '00:00'}`
              : `ROOM ${joinedCode}`}
          </div>

          <button
            onPointerDown={(e) => {
              e.preventDefault();
              setButtonState('pause', true);
            }}
            onPointerUp={() => setButtonState('pause', false)}
            onPointerCancel={() => setButtonState('pause', false)}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-200 active:scale-90 cursor-pointer shrink-0"
            aria-label="Pause"
            title="Pause Match"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={requestFullscreen}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-200 active:scale-90 cursor-pointer shrink-0"
            aria-label="Fullscreen"
            title="Fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleDisconnectClick}
            className="p-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 active:scale-90 cursor-pointer shrink-0"
            aria-label="Disconnect"
            title="Disconnect Controller"
          >
            <LogOut className="w-3.5 h-3.5" />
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
          className={`min-w-[104px] sm:min-w-[122px] h-12 rounded-xl border-2 font-display text-base sm:text-lg font-bold tracking-wider transition-transform cursor-pointer ${
            pressed.sprint
              ? 'bg-amber-400 border-white text-slate-950 scale-95'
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
            className={`relative w-44 h-44 sm:w-48 sm:h-48 rounded-full bg-slate-900/85 border-2 shadow-inner flex items-center justify-center touch-none-strict ${
              isP1 ? 'border-cyan-400/50' : 'border-amber-400/50'
            }`}
          >
            <div className="pointer-events-none absolute inset-4 rounded-full border border-slate-700/60" />
            <div className="pointer-events-none absolute w-full h-[1px] bg-slate-800" />
            <div className="pointer-events-none absolute h-full w-[1px] bg-slate-800" />

            <div
              className={`pointer-events-none w-20 h-20 rounded-full bg-gradient-to-b from-slate-600 to-slate-800 border-2 shadow-xl flex items-center justify-center ${
                isP1 ? 'border-cyan-400' : 'border-amber-400'
              }`}
              style={{
                transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)`,
              }}
            >
              <div className="w-9 h-9 rounded-full bg-slate-900/75 border border-slate-500/40" />
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-300">
            {deviceName} · {activeControlledLabel}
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
