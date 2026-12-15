/**
 * Lightweight, zero-dependency MQTT 3.1.1 over Secure WebSocket (WSS) client.
 * Enables real-time low-latency browser-to-browser WebSocket communication
 * on static/serverless deployments such as Vercel over HTTPS/WSS.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const CLOUD_WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

function encodeRemainingLength(len: number): number[] {
  const bytes: number[] = [];
  let x = len;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 128;
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
}

function encodeString(str: string): Uint8Array {
  const utf8 = textEncoder.encode(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const buffer = new ArrayBuffer(total);
  const out = new Uint8Array(buffer);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildConnectPacket(clientId: string, keepAliveSec = 20): Uint8Array<ArrayBuffer> {
  const protoName = encodeString('MQTT');
  const protoLevel = new Uint8Array([0x04]); // MQTT 3.1.1
  const connectFlags = new Uint8Array([0x02]); // Clean session
  const keepAlive = new Uint8Array([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]);
  const clientBytes = encodeString(clientId);

  const variableAndPayload = concatBytes([
    protoName,
    protoLevel,
    connectFlags,
    keepAlive,
    clientBytes,
  ]);
  const header = new Uint8Array([0x10, ...encodeRemainingLength(variableAndPayload.length)]);
  return concatBytes([header, variableAndPayload]);
}

function buildSubscribePacket(packetId: number, topic: string): Uint8Array<ArrayBuffer> {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeString(topic);
  const qosByte = new Uint8Array([0x00]); // QoS 0
  const body = concatBytes([idBytes, topicBytes, qosByte]);
  const header = new Uint8Array([0x82, ...encodeRemainingLength(body.length)]);
  return concatBytes([header, body]);
}

function buildPublishPacket(topic: string, payload: string): Uint8Array<ArrayBuffer> {
  const topicBytes = encodeString(topic);
  const payloadBytes = textEncoder.encode(payload);
  const body = concatBytes([topicBytes, payloadBytes]);
  const header = new Uint8Array([0x30, ...encodeRemainingLength(body.length)]);
  return concatBytes([header, body]);
}

export interface MqttWssOptions {
  clientId: string;
  brokers?: string[];
  onConnect: () => void;
  onMessage: (topic: string, payload: string) => void;
  onDisconnect: (reason?: string) => void;
}

export class MqttWssClient {
  private opts: MqttWssOptions;
  private brokers: string[];
  private brokerIndex = 0;
  private ws: WebSocket | null = null;
  private packetId = 1;
  private rxBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
  private pingTimer: number | null = null;
  private connectTimeout: number | null = null;
  private closedByUser = false;
  private isConnected = false;
  private pendingTopics = new Set<string>();

  constructor(opts: MqttWssOptions) {
    this.opts = opts;
    this.brokers = opts.brokers && opts.brokers.length > 0 ? opts.brokers : CLOUD_WSS_BROKERS;
  }

  public connect() {
    this.closedByUser = false;
    this.openSocket();
  }

  private openSocket() {
    if (this.closedByUser) return;
    this.cleanupTimers();

    const url = this.brokers[this.brokerIndex % this.brokers.length];
    const ws = new WebSocket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.rxBuffer = new Uint8Array(new ArrayBuffer(0));
    this.isConnected = false;

    this.connectTimeout = window.setTimeout(() => {
      if (!this.isConnected && !this.closedByUser) {
        this.brokerIndex++;
        ws.close();
      }
    }, 5000);

    ws.onopen = () => {
      if (this.closedByUser) {
        ws.close();
        return;
      }
      ws.send(buildConnectPacket(this.opts.clientId, 20));
    };

    ws.onmessage = (evt) => {
      if (!(evt.data instanceof ArrayBuffer)) return;
      this.handleChunk(new Uint8Array(evt.data));
    };

    ws.onerror = () => {
      // handled in onclose
    };

    ws.onclose = () => {
      this.cleanupTimers();
      const wasConnected = this.isConnected;
      this.isConnected = false;
      if (!this.closedByUser) {
        this.brokerIndex++;
        this.opts.onDisconnect(wasConnected ? 'connection_lost' : 'connect_failed');
      }
    };
  }

  private handleChunk(chunk: Uint8Array) {
    this.rxBuffer = concatBytes([this.rxBuffer, chunk]);

    while (this.rxBuffer.length >= 2) {
      const byte1 = this.rxBuffer[0];
      const packetType = (byte1 >> 4) & 0x0f;

      let multiplier = 1;
      let remainingLen = 0;
      let lenBytes = 0;
      let completeHeader = false;

      for (let i = 1; i < this.rxBuffer.length && i <= 4; i++) {
        const encoded = this.rxBuffer[i];
        remainingLen += (encoded & 127) * multiplier;
        lenBytes++;
        if ((encoded & 128) === 0) {
          completeHeader = true;
          break;
        }
        multiplier *= 128;
      }

      if (!completeHeader) break;
      const totalPacketLen = 1 + lenBytes + remainingLen;
      if (this.rxBuffer.length < totalPacketLen) break;

      const body = this.rxBuffer.slice(1 + lenBytes, totalPacketLen);
      this.rxBuffer = this.rxBuffer.slice(totalPacketLen);

      if (packetType === 2) {
        // CONNACK
        const returnCode = body.length >= 2 ? body[1] : 1;
        if (returnCode === 0) {
          this.isConnected = true;
          this.cleanupConnectTimeout();
          this.startPing();
          for (const topic of this.pendingTopics) {
            this.ws?.send(buildSubscribePacket(this.nextId(), topic));
          }
          this.opts.onConnect();
        } else {
          this.ws?.close();
        }
      } else if (packetType === 3) {
        // PUBLISH
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        if (body.length < 2 + topicLen) continue;
        const topic = textDecoder.decode(body.slice(2, 2 + topicLen));
        const qos = (byte1 >> 1) & 0x03;
        const payloadOffset = 2 + topicLen + (qos > 0 ? 2 : 0);
        const payload = textDecoder.decode(body.slice(payloadOffset));
        this.opts.onMessage(topic, payload);
      }
    }
  }

  private nextId(): number {
    this.packetId = (this.packetId % 65000) + 1;
    return this.packetId;
  }

  private startPing() {
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isConnected) {
        this.ws.send(new Uint8Array([0xc0, 0x00]));
      }
    }, 14000);
  }

  private cleanupConnectTimeout() {
    if (this.connectTimeout !== null) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private cleanupTimers() {
    this.cleanupConnectTimeout();
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public subscribe(topic: string) {
    this.pendingTopics.add(topic);
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isConnected) {
      this.ws.send(buildSubscribePacket(this.nextId(), topic));
    }
  }

  public publish(topic: string, data: unknown) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isConnected) return;
    this.ws.send(buildPublishPacket(topic, JSON.stringify(data)));
  }

  public close() {
    this.closedByUser = true;
    this.cleanupTimers();
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN && this.isConnected) {
        try {
          this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
        } catch {
          // ignore
        }
      }
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  }
}
