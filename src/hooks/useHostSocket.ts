import { useCallback, useEffect, useRef, useState } from 'react';
import { MqttWssClient } from '../services/mqttWssClient';
import {
  generateRoomCode,
  generateSessionId,
  getSameOriginWsUrl,
  isLocalHostname,
  isVercelRuntimeHost,
  NetworkInfoResponse,
  probeLocalCompanionServer,
  TransportMode,
} from '../services/networkConfig';
import {
  ConnectedControllerInfo,
  ControllerInputState,
  ControllerSlot,
} from '../types/game';

export type ConnectionStatus = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';

interface CloudControllerEntry extends ConnectedControllerInfo {
  lastSeen: number;
}

export function useHostSocket(
  onRemoteInput: (input: ControllerInputState, slot: ControllerSlot) => void,
) {
  const [roomCode, setRoomCode] = useState<string>(() => generateRoomCode(6));
  const [sessionId] = useState<string>(() => generateSessionId());
  const [preferredMode, setPreferredMode] = useState<'auto' | TransportMode>('auto');
  const [transportMode, setTransportMode] = useState<TransportMode>(() =>
    isVercelRuntimeHost() ? 'cloud-wss' : 'ws',
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('CONNECTING');
  const [serverStatus, setServerStatus] = useState<'RUNNING' | 'STOPPED'>('STOPPED');
  const [networkChangeNotice, setNetworkChangeNotice] = useState<string | null>(null);
  const [controllers, setControllers] = useState<ConnectedControllerInfo[]>([]);
  const [netInfo, setNetInfo] = useState<NetworkInfoResponse | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mqttRef = useRef<MqttWssClient | null>(null);
  const cloudControllersRef = useRef<Map<string, CloudControllerEntry>>(new Map());
  const lastMatchStateRef = useRef<Record<string, unknown> | null>(null);
  const companionBaseRef = useRef<string | null>(null);

  const inputCbRef = useRef(onRemoteInput);
  inputCbRef.current = onRemoteInput;
  const roomCodeRef = useRef<string>(roomCode);
  roomCodeRef.current = roomCode;

  const refreshNetworkInfo = useCallback(async (): Promise<NetworkInfoResponse | null> => {
    // 1. If connected to a Local Companion server (e.g., from Vercel), query it directly
    if (companionBaseRef.current) {
      try {
        const res = await fetch(`${companionBaseRef.current}/api/network-info`);
        if (res.ok) {
          const info: NetworkInfoResponse = await res.json();
          setNetInfo(info);
          setServerStatus(info.serverStatus ?? 'RUNNING');
          return info;
        }
      } catch {
        companionBaseRef.current = null;
        setServerStatus('STOPPED');
      }
    }

    // 2. Check same-origin /api/network-info (works when served by server.ts locally)
    try {
      const res = await fetch('/api/network-info');
      if (res.ok) {
        const info: NetworkInfoResponse = await res.json();
        if (info.isLocalServer && info.wsSupported) {
          setNetInfo(info);
          setServerStatus('RUNNING');
          return info;
        }
        // Running on Vercel or cloud container -> check if Laptop Local Companion is running on 127.0.0.1
        const companion = await probeLocalCompanionServer([3456, 3000]);
        if (companion) {
          companionBaseRef.current = companion.httpBaseUrl;
          setNetInfo(companion.info);
          setServerStatus('RUNNING');
          return companion.info;
        }
        setNetInfo(info);
        setServerStatus(info.wsSupported ? 'RUNNING' : 'STOPPED');
        return info;
      }
    } catch {
      // Static host or offline -> still check Local Companion
      const companion = await probeLocalCompanionServer([3456, 3000]);
      if (companion) {
        companionBaseRef.current = companion.httpBaseUrl;
        setNetInfo(companion.info);
        setServerStatus('RUNNING');
        return companion.info;
      }
    }

    setServerStatus('STOPPED');
    return null;
  }, []);

  useEffect(() => {
    let alive = true;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let pollTimer: number | null = null;
    let activeMode: TransportMode = isVercelRuntimeHost() ? 'cloud-wss' : 'ws';

    const syncCloudControllersList = (broadcast = false) => {
      const list = Array.from(cloudControllersRef.current.values())
        .sort((a, b) => a.slot - b.slot)
        .map(({ id, deviceName, slot }) => ({ id, deviceName, slot }));
      setControllers(list);
      if (broadcast && mqttRef.current) {
        mqttRef.current.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
          type: 'room:status',
          code: roomCodeRef.current,
          hostOnline: true,
          controllers: list,
        });
      }
    };

    const purgeExpiredCloudControllers = () => {
      const cutoff = Date.now() - 12000;
      let removed = false;
      for (const [id, entry] of cloudControllersRef.current.entries()) {
        if (entry.lastSeen < cutoff) {
          cloudControllersRef.current.delete(id);
          removed = true;
        }
      }
      if (removed) syncCloudControllersList(true);
    };

    const startCloudWss = () => {
      if (!alive) return;
      activeMode = 'cloud-wss';
      setTransportMode('cloud-wss');
      setConnectionStatus('CONNECTING');

      wsRef.current?.close();
      wsRef.current = null;
      mqttRef.current?.close();

      const client = new MqttWssClient({
        clientId: `fl26-host-${roomCodeRef.current}-${sessionId}`.slice(0, 23),
        onConnect: () => {
          if (!alive) return;
          setConnectionStatus('CONNECTED');
          setServerStatus('RUNNING');
          client.subscribe(`fl26/v1/${roomCodeRef.current}/to-host`);
          client.subscribe(`fl26/v1/${roomCodeRef.current}/${sessionId}/to-host`);
          client.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
            type: 'host:heartbeat',
            code: roomCodeRef.current,
            sessionId,
          });
        },
        onMessage: (_topic, payload) => {
          if (!alive) return;
          try {
            const msg = JSON.parse(payload);
            if (msg.type === 'controller:join' && typeof msg.controllerId === 'string') {
              purgeExpiredCloudControllers();

              const ctrlId = msg.controllerId.trim().slice(0, 48);
              if (!ctrlId) return;

              const reqSlotNum = Number(msg.requestedSlot);
              const requestedSlot: ControllerSlot | null =
                reqSlotNum === 1 ? 1 : reqSlotNum === 2 ? 2 : null;

              const findHolderOfSlot = (s: ControllerSlot) => {
                for (const entry of cloudControllersRef.current.values()) {
                  if (entry.slot === s) return entry;
                }
                return null;
              };

              let assignedSlot: ControllerSlot | null = null;
              if (requestedSlot) {
                const holder = findHolderOfSlot(requestedSlot);
                if (holder && holder.id !== ctrlId) {
                  client.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
                    type: 'controller:rejected',
                    code: 'SLOT_OCCUPIED',
                    targetControllerId: ctrlId,
                    slot: requestedSlot,
                    message: `Slot Player ${requestedSlot} sedang dipakai oleh ${holder.deviceName}.`,
                  });
                  return;
                }
                assignedSlot = requestedSlot;
              } else {
                const existing = cloudControllersRef.current.get(ctrlId);
                if (existing && (existing.slot === 1 || existing.slot === 2)) {
                  assignedSlot = existing.slot;
                } else if (!findHolderOfSlot(1)) {
                  assignedSlot = 1;
                } else if (!findHolderOfSlot(2)) {
                  assignedSlot = 2;
                }
              }

              if (!assignedSlot) {
                client.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
                  type: 'controller:rejected',
                  code: 'ROOM_FULL',
                  targetControllerId: ctrlId,
                  message:
                    'Maksimal 2 controller (Player 1 & Player 2) sudah terhubung ke room ini.',
                });
                return;
              }

              const deviceName =
                typeof msg.deviceName === 'string' && msg.deviceName.trim()
                  ? msg.deviceName.trim().slice(0, 28)
                  : 'Smartphone';

              cloudControllersRef.current.set(ctrlId, {
                id: ctrlId,
                deviceName,
                slot: assignedSlot,
                lastSeen: Date.now(),
              });
              syncCloudControllersList(true);

              client.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
                type: 'controller:joined',
                code: roomCodeRef.current,
                sessionId,
                controllerId: ctrlId,
                slot: assignedSlot,
                matchState: lastMatchStateRef.current,
              });
            } else if (msg.type === 'controller:heartbeat' && typeof msg.controllerId === 'string') {
              const entry = cloudControllersRef.current.get(msg.controllerId);
              if (entry) {
                entry.lastSeen = Date.now();
              }
            } else if (msg.type === 'controller:leave' && typeof msg.controllerId === 'string') {
              if (cloudControllersRef.current.delete(msg.controllerId)) {
                syncCloudControllersList(true);
              }
            } else if (msg.type === 'input:state' && typeof msg.controllerId === 'string') {
              const entry = cloudControllersRef.current.get(msg.controllerId);
              if (!entry) return;
              entry.lastSeen = Date.now();

              const rawAnalog = msg.analog ?? {};
              const clamp = (n: unknown) => {
                const v = Number(n);
                return Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
              };
              const rawButtons = msg.buttons ?? {};
              inputCbRef.current(
                {
                  analog: { x: clamp(rawAnalog.x), y: clamp(rawAnalog.y) },
                  buttons: {
                    pass: Boolean(rawButtons.pass),
                    shoot: Boolean(rawButtons.shoot),
                    tackle: Boolean(rawButtons.tackle),
                    through: Boolean(rawButtons.through),
                    sprint: Boolean(rawButtons.sprint),
                    switchPlayer: Boolean(rawButtons.switchPlayer),
                    pause: Boolean(rawButtons.pause),
                  },
                },
                entry.slot,
              );
            }
          } catch {
            // ignore malformed JSON
          }
        },
        onDisconnect: () => {
          if (!alive) return;
          setConnectionStatus('DISCONNECTED');
          reconnectTimer = window.setTimeout(startCloudWss, 1600);
        },
      });

      mqttRef.current = client;
      client.connect();

      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = window.setInterval(() => {
        if (!alive) return;
        client.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
          type: 'host:heartbeat',
          code: roomCodeRef.current,
          sessionId,
        });
        purgeExpiredCloudControllers();
      }, 3000);
    };

    const startLocalWs = (wsUrl: string, strictLocalWifi = false) => {
      if (!alive) return;
      activeMode = 'ws';
      setTransportMode('ws');
      setConnectionStatus('CONNECTING');

      mqttRef.current?.close();
      mqttRef.current = null;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let opened = false;
      const openTimeout = window.setTimeout(() => {
        if (!opened && alive) {
          ws.close();
          if (strictLocalWifi) {
            setConnectionStatus('DISCONNECTED');
            setServerStatus('STOPPED');
            reconnectTimer = window.setTimeout(() => startLocalWs(wsUrl, true), 2000);
          } else {
            startCloudWss();
          }
        }
      }, 2400);

      ws.onopen = () => {
        opened = true;
        clearTimeout(openTimeout);
        if (!alive) return;
        setConnectionStatus('CONNECTED');
        setServerStatus('RUNNING');
        ws.send(
          JSON.stringify({
            type: 'host:register',
            code: roomCodeRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'host:registered' && typeof msg.code === 'string') {
            roomCodeRef.current = msg.code;
            setRoomCode(msg.code);
            if (msg.network) {
              setNetInfo(msg.network);
              setServerStatus('RUNNING');
            }
          } else if (msg.type === 'network:changed' && msg.network) {
            const nextNet: NetworkInfoResponse = msg.network;
            setNetInfo(nextNet);
            setControllers([]);
            if (nextNet.localIp) {
              setNetworkChangeNotice(
                `Jaringan Wi-Fi berubah (${nextNet.detectedInterface ?? 'Wi-Fi'} · ${nextNet.localIp}). QR Code baru dibuat otomatis — kedua HP dapat reconnect.`,
              );
            } else {
              setNetworkChangeNotice(
                'Koneksi Wi-Fi terputus. Menunggu laptop tersambung kembali ke Wi-Fi...',
              );
            }
          } else if (msg.type === 'room:status' && Array.isArray(msg.controllers)) {
            const cleaned: ConnectedControllerInfo[] = msg.controllers
              .filter((c: { slot?: unknown }) => c && (c.slot === 1 || c.slot === 2))
              .slice(0, 2);
            setControllers(cleaned);
          } else if (msg.type === 'input:state') {
            const slot: ControllerSlot = msg.slot === 2 ? 2 : 1;
            inputCbRef.current(
              {
                analog: msg.analog ?? { x: 0, y: 0 },
                buttons: msg.buttons ?? {
                  pass: false,
                  shoot: false,
                  tackle: false,
                  through: false,
                  sprint: false,
                  switchPlayer: false,
                  pause: false,
                },
              },
              slot,
            );
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (!opened && alive) {
          clearTimeout(openTimeout);
          ws.close();
          if (strictLocalWifi) {
            setConnectionStatus('DISCONNECTED');
            setServerStatus('STOPPED');
          } else {
            startCloudWss();
          }
        }
      };

      ws.onclose = () => {
        clearTimeout(openTimeout);
        if (!alive) return;
        if (activeMode !== 'ws') return;
        setConnectionStatus('DISCONNECTED');
        if (opened || strictLocalWifi) {
          if (!opened) setServerStatus('STOPPED');
          reconnectTimer = window.setTimeout(() => startLocalWs(wsUrl, strictLocalWifi), 2000);
        } else {
          startCloudWss();
        }
      };
    };

    const boot = async () => {
      setControllers([]);
      cloudControllersRef.current.clear();

      const info = await refreshNetworkInfo();
      if (!alive) return;

      const resolvedWsUrl = companionBaseRef.current
        ? `${companionBaseRef.current.replace(/^http/i, 'ws')}/ws`
        : getSameOriginWsUrl();

      if (preferredMode === 'cloud-wss') {
        startCloudWss();
        return;
      }

      if (preferredMode === 'ws') {
        if (!info?.isLocalServer && !companionBaseRef.current && (info?.wsSupported === false || isVercelRuntimeHost())) {
          setTransportMode('ws');
          setConnectionStatus('DISCONNECTED');
          setServerStatus('STOPPED');
          // Keep polling for Local Companion to come online automatically
          pollTimer = window.setInterval(async () => {
            const found = await probeLocalCompanionServer([3456, 3000]);
            if (found && alive) {
              if (pollTimer) clearInterval(pollTimer);
              companionBaseRef.current = found.httpBaseUrl;
              setNetInfo(found.info);
              setServerStatus('RUNNING');
              startLocalWs(found.wsUrl, true);
            }
          }, 3000);
          return;
        }
        startLocalWs(resolvedWsUrl, true);
        return;
      }

      // Auto mode: prefer Local Companion / Local Server WebSocket whenever detected
      const runningOnLocalOrigin =
        typeof window !== 'undefined' && isLocalHostname(window.location.hostname);

      if (companionBaseRef.current || info?.isLocalServer || runningOnLocalOrigin) {
        startLocalWs(resolvedWsUrl, Boolean(companionBaseRef.current));
      } else if (info?.wsSupported && !isVercelRuntimeHost()) {
        startLocalWs(resolvedWsUrl, false);
      } else {
        startCloudWss();
      }
    };

    void boot();

    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (pollTimer) clearInterval(pollTimer);
      wsRef.current?.close();
      mqttRef.current?.close();
    };
  }, [preferredMode, refreshNetworkInfo, sessionId]);

  const switchTransportMode = useCallback((mode: TransportMode) => {
    setNetworkChangeNotice(null);
    setPreferredMode(mode);
  }, []);

  const clearNetworkChangeNotice = useCallback(() => {
    setNetworkChangeNotice(null);
  }, []);

  const sendMatchState = useCallback(
    (state: Record<string, unknown>) => {
      lastMatchStateRef.current = state;
      if (transportMode === 'cloud-wss') {
        mqttRef.current?.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
          type: 'match:state',
          state,
        });
        return;
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'host:match-state', state }));
      }
    },
    [transportMode],
  );

  const sendHaptic = useCallback(
    (event: string) => {
      if (transportMode === 'cloud-wss') {
        mqttRef.current?.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
          type: 'controller:haptic',
          event,
        });
        return;
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'host:haptic', event }));
      }
    },
    [transportMode],
  );

  const disconnectController = useCallback(
    (target?: { slot?: ControllerSlot; controllerId?: string }) => {
      if (transportMode === 'cloud-wss') {
        let removed = false;
        for (const [id, entry] of Array.from(cloudControllersRef.current.entries())) {
          const matchAll = !target?.slot && !target?.controllerId;
          const matchThis =
            (target?.controllerId && id === target.controllerId) ||
            (target?.slot && entry.slot === target.slot);
          if (matchAll || matchThis) {
            mqttRef.current?.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
              type: 'controller:kicked',
              targetControllerId: id,
              slot: entry.slot,
              message: 'Koneksi controller diputus oleh Host Laptop.',
            });
            cloudControllersRef.current.delete(id);
            removed = true;
          }
        }
        if (removed) {
          const list = Array.from(cloudControllersRef.current.values())
            .sort((a, b) => a.slot - b.slot)
            .map(({ id, deviceName, slot }) => ({ id, deviceName, slot }));
          setControllers(list);
          mqttRef.current?.publish(`fl26/v1/${roomCodeRef.current}/to-ctrl`, {
            type: 'room:status',
            code: roomCodeRef.current,
            hostOnline: true,
            controllers: list,
          });
        }
        return;
      }

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'host:disconnect-controller',
            slot: target?.slot,
            controllerId: target?.controllerId,
          }),
        );
      }
    },
    [transportMode],
  );

  return {
    roomCode,
    sessionId,
    transportMode,
    connectionStatus,
    serverStatus,
    networkChangeNotice,
    clearNetworkChangeNotice,
    connected: connectionStatus === 'CONNECTED',
    controllers,
    netInfo,
    switchTransportMode,
    refreshNetworkInfo,
    sendMatchState,
    sendHaptic,
    disconnectController,
  };
}
