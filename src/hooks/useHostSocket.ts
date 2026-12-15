import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectedControllerInfo, ControllerInputState } from '../types/game';

export function useHostSocket(onRemoteInput: (input: ControllerInputState) => void) {
  const [roomCode, setRoomCode] = useState<string>('');
  const [connected, setConnected] = useState(false);
  const [controllers, setControllers] = useState<ConnectedControllerInfo[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCbRef = useRef(onRemoteInput);
  inputCbRef.current = onRemoteInput;
  const roomCodeRef = useRef<string>('');

  useEffect(() => {
    let alive = true;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!alive) return;
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'host:register',
            code: roomCodeRef.current || undefined,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === 'host:registered' && typeof msg.code === 'string') {
            roomCodeRef.current = msg.code;
            setRoomCode(msg.code);
          } else if (msg.type === 'room:status' && Array.isArray(msg.controllers)) {
            setControllers(msg.controllers);
          } else if (msg.type === 'input:state') {
            inputCbRef.current({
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
            });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!alive) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 1800);
      };
    };

    connect();

    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const sendMatchState = useCallback((state: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'host:match-state', state }));
    }
  }, []);

  const sendHaptic = useCallback((event: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'host:haptic', event }));
    }
  }, []);

  return {
    roomCode,
    connected,
    controllers,
    sendMatchState,
    sendHaptic,
  };
}
