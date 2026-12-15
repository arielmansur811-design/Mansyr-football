#!/usr/bin/env node
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

const VIRTUAL_OR_VPN_RE =
  /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|docker|podman|cni|flannel|kube|^br-|^veth|tailscale|zerotier|wireguard|\bwg\d*\b|tun\d*|tap\d*|utun|npcap|loopback|nordlynx|proton|hamachi|radmin|openvpn|anyconnect|fortinet|teredo|isatap|6to4/i;
const WIFI_ADAPTER_RE = /wi-fi|wifi|wlan|wireless|airport|^wlp|^wlx|802\.11/i;
const ETHERNET_ADAPTER_RE = /ethernet|^eth\d|^enp\d|^eno\d|^ens\d|^em\d|^en\d|\blan\b/i;

export function resolveCompanionPort(overridePort) {
  if (overridePort && Number.isInteger(overridePort) && overridePort > 0 && overridePort <= 65535) {
    return overridePort;
  }
  for (let i = 0; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg.startsWith('--port=')) {
      const p = Number(arg.slice(7));
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    }
    if (arg === '--port' && process.argv[i + 1]) {
      const p = Number(process.argv[i + 1]);
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    }
  }
  const envPort = Number(process.env.COMPANION_PORT || process.env.WIFI_PORT || process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) return envPort;
  return 3456;
}

export function detectAutoWifi(interfacesInput) {
  const interfaces = interfacesInput ?? os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs || VIRTUAL_OR_VPN_RE.test(name)) continue;
    for (const iface of addrs) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      const ip = iface.address;
      if (
        !ip ||
        ip === '0.0.0.0' ||
        ip.startsWith('127.') ||
        ip.startsWith('169.254.') ||
        ip.startsWith('224.') ||
        ip.startsWith('255.')
      ) {
        continue;
      }

      const isWifi = WIFI_ADAPTER_RE.test(name);
      const isEthernet = !isWifi && ETHERNET_ADAPTER_RE.test(name);
      const isPrivate =
        ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);

      let score = 100;
      if (isWifi) score -= 50;
      else if (isEthernet) score -= 20;
      if (ip.startsWith('192.168.')) score -= 15;
      else if (ip.startsWith('10.')) score -= 12;
      else if (isPrivate) score -= 10;
      if (/^wi-?fi$/i.test(name.trim())) score -= 3;

      candidates.push({
        score,
        info: {
          name,
          address: ip,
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

function createWsFrame(opcode, payloadBuffer) {
  const len = payloadBuffer.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuffer]);
}

function attachWsClient(socket) {
  const listeners = { message: [], close: [] };
  let buffer = Buffer.alloc(0);
  let closed = false;
  let readyState = 1; // OPEN
  let fragmentedChunks = [];

  const sendText = (str) => {
    if (readyState !== 1 || socket.destroyed) return;
    socket.write(createWsFrame(0x1, Buffer.from(str, 'utf8')));
  };

  const close = (code = 1000, reason = '') => {
    if (closed) return;
    closed = true;
    readyState = 3;
    try {
      const reasonBuf = Buffer.from(reason, 'utf8');
      const closeBuf = Buffer.alloc(2 + reasonBuf.length);
      closeBuf.writeUInt16BE(code, 0);
      reasonBuf.copy(closeBuf, 2);
      socket.write(createWsFrame(0x8, closeBuf));
    } catch {
      // ignore
    }
    socket.end();
    for (const cb of listeners.close) cb();
  };

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const byte1 = buffer[0];
      const byte2 = buffer[1];
      const fin = (byte1 & 0x80) !== 0;
      const opcode = byte1 & 0x0f;
      const masked = (byte2 & 0x80) !== 0;
      let payloadLen = byte2 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < offset + 2) return;
        payloadLen = buffer.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (buffer.length < offset + 8) return;
        const bigLen = buffer.readBigUInt64BE(offset);
        if (bigLen > 1048576n) {
          close(1009, 'Frame too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset += 8;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      let payload = buffer.subarray(offset + maskLen, offset + maskLen + payloadLen);
      if (masked) {
        const maskKey = buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ maskKey[i & 3];
        }
        payload = unmasked;
      }

      buffer = buffer.subarray(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        close(1000, 'Client closed');
        return;
      }
      if (opcode === 0x9) {
        if (readyState === 1 && !socket.destroyed) {
          socket.write(createWsFrame(0xA, payload));
        }
        continue;
      }
      if (opcode === 0xA) continue;

      if (opcode === 0x1 || opcode === 0x0) {
        fragmentedChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragmentedChunks).toString('utf8');
          fragmentedChunks = [];
          for (const cb of listeners.message) cb(full);
        }
      }
    }
  });

  const handleTerminate = () => {
    if (closed) return;
    closed = true;
    readyState = 3;
    for (const cb of listeners.close) cb();
  };
  socket.on('close', handleTerminate);
  socket.on('error', handleTerminate);

  return {
    get readyState() {
      return readyState;
    },
    sendJson(obj) {
      sendText(JSON.stringify(obj));
    },
    ping() {
      if (readyState === 1 && !socket.destroyed) {
        socket.write(createWsFrame(0x9, Buffer.alloc(0)));
      }
    },
    close,
    onMessage(cb) {
      listeners.message.push(cb);
    },
    onClose(cb) {
      listeners.close.push(cb);
    },
  };
}

function renderStandaloneControllerHtml() {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover" />
  <title>FOOTBALL LEGENDS 2026 — Wi-Fi Controller</title>
  <style>
    * { box-sizing: border-box; -webkit-user-select: none; user-select: none; touch-action: none; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #070C1A; color: #F8FAFC; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    .app { width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: space-between; padding: 12px 18px; }
    .pair { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 18px; }
    .card { width: 100%; max-width: 400px; background: #0D1528; border: 1px solid rgba(56,189,248,0.28); border-radius: 18px; padding: 20px; }
    .title { font-weight: 800; font-size: 20px; letter-spacing: 0.04em; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #94A3B8; margin: 0 0 14px; }
    label { display: block; font-size: 11px; color: #94A3B8; margin-bottom: 6px; font-weight: 600; }
    input { width: 100%; background: #060A15; border: 1px solid #334155; color: #fff; border-radius: 10px; padding: 10px 12px; font-size: 15px; margin-bottom: 12px; touch-action: auto; }
    .slots { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
    .slot-btn { padding: 10px; border-radius: 10px; border: 1px solid #1E293B; background: #060A15; color: #CBD5E1; font-weight: 700; cursor: pointer; text-align: left; }
    .slot-btn.active1 { border-color: #22D3EE; background: rgba(34,211,238,0.15); color: #fff; }
    .slot-btn.active2 { border-color: #FBBF24; background: rgba(251,191,36,0.15); color: #fff; }
    .btn-connect { width: 100%; padding: 13px; border: 0; border-radius: 12px; font-weight: 800; font-size: 14px; cursor: pointer; background: linear-gradient(90deg, #22D3EE, #3B82F6); color: #060A15; }
    .err { background: rgba(244,63,94,0.15); border: 1px solid rgba(244,63,94,0.45); color: #FDA4AF; font-size: 12px; padding: 10px; border-radius: 10px; margin-bottom: 12px; display: none; }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .shoulder { min-width: 114px; height: 46px; border-radius: 12px; border: 2px solid #334155; background: #0F172A; color: #F1F5F9; font-weight: 800; font-size: 14px; letter-spacing: 0.05em; }
    .shoulder.down { background: #38BDF8; border-color: #fff; color: #060A15; transform: scale(0.95); }
    .shoulder.r1.down { background: #FBBF24; }
    .hud { display: flex; align-items: center; gap: 8px; background: #0D1528; border: 1px solid rgba(56,189,248,0.25); padding: 6px 12px; border-radius: 12px; font-size: 12px; font-weight: 700; }
    .badge { padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 800; }
    .p1 { background: rgba(34,211,238,0.2); color: #67E8F9; border: 1px solid rgba(34,211,238,0.45); }
    .p2 { background: rgba(251,191,36,0.2); color: #FDE68A; border: 1px solid rgba(251,191,36,0.45); }
    .ok { color: #34D399; }
    .off { color: #FB7185; }
    .main { flex: 1; display: flex; align-items: center; justify-content: space-between; padding: 0 20px; }
    .stick-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .stick-zone { position: relative; width: 170px; height: 170px; border-radius: 50%; background: rgba(15,23,42,0.9); border: 2px solid rgba(34,211,238,0.5); display: flex; align-items: center; justify-content: center; }
    .stick-knob { width: 74px; height: 74px; border-radius: 50%; background: linear-gradient(#475569, #1E293B); border: 2px solid #22D3EE; pointer-events: none; }
    .diamond { position: relative; width: 224px; height: 224px; }
    .act { position: absolute; width: 70px; height: 70px; border-radius: 50%; border: 2px solid; background: #0F172A; font-weight: 800; font-size: 10px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; }
    .act span.sym { font-size: 20px; line-height: 1; margin-bottom: 2px; }
    .tri { top: 2px; left: 50%; transform: translateX(-50%); border-color: #34D399; color: #34D399; }
    .sq  { left: 2px; top: 50%; transform: translateY(-50%); border-color: #F472B6; color: #F472B6; }
    .cir { right: 2px; top: 50%; transform: translateY(-50%); border-color: #FB7185; color: #FB7185; }
    .crs { bottom: 2px; left: 50%; transform: translateX(-50%); border-color: #38BDF8; color: #38BDF8; }
    .act.down { background: #38BDF8; color: #060A15; border-color: #fff; }
    .mini-btn { border: 0; background: #1E293B; color: #E2E8F0; border-radius: 8px; padding: 5px 8px; font-size: 11px; font-weight: 700; cursor: pointer; }
    .rotate-tip { position: fixed; inset: 0; background: rgba(6,10,21,0.96); z-index: 99; display: none; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px; }
    @media (orientation: portrait) and (max-width: 760px) { .rotate-tip.active { display: flex; } }
  </style>
</head>
<body>
  <div id="pair" class="pair">
    <div class="card">
      <h1 class="title">FOOTBALL LEGENDS CONTROLLER</h1>
      <p class="sub" id="serverHostLabel">Auto Wi-Fi Controller</p>
      <div id="errBox" class="err"></div>
      <label>ROOM CODE</label>
      <input id="codeInput" maxlength="8" placeholder="BOLA26" style="text-align:center;font-size:24px;font-weight:800;letter-spacing:0.2em;color:#67E8F9" />
      <label>PILIH SLOT PLAYER</label>
      <div class="slots">
        <button type="button" id="pick1" class="slot-btn active1">PLAYER 1<br><small style="color:#94A3B8">Tim Kandang</small></button>
        <button type="button" id="pick2" class="slot-btn">PLAYER 2<br><small style="color:#94A3B8">Tim Tandang</small></button>
      </div>
      <label>NAMA PERANGKAT</label>
      <input id="nameInput" maxlength="24" />
      <button type="button" id="joinBtn" class="btn-connect">HUBUNGKAN CONTROLLER</button>
    </div>
  </div>

  <div id="pad" class="app" style="display:none">
    <div class="rotate-tip active">
      <h2>PUTAR HP KE LANDSCAPE</h2>
      <p style="color:#94A3B8;font-size:13px">Controller PlayStation horizontal untuk jempol kiri & kanan.</p>
      <button class="btn-connect" style="max-width:220px" onclick="document.documentElement.requestFullscreen?.().catch(()=>{})">Aktifkan Layar Penuh</button>
    </div>
    <div class="top">
      <button class="shoulder" data-btn="switchPlayer">L1 · SWITCH</button>
      <div class="hud">
        <span id="slotBadge" class="badge p1">P1 · HOME</span>
        <span id="connBadge" class="ok">CONNECTED</span>
        <span id="scoreText" style="color:#CBD5E1"></span>
        <button class="mini-btn" data-btn="pause">PAUSE</button>
        <button class="mini-btn" onclick="document.documentElement.requestFullscreen?.().catch(()=>{})">FULL</button>
        <button class="mini-btn" id="leaveBtn" style="background:rgba(244,63,94,0.2);color:#FDA4AF">KELUAR</button>
      </div>
      <button class="shoulder r1" data-btn="sprint">R1 · SPRINT</button>
    </div>
    <div class="main">
      <div class="stick-wrap">
        <div id="stickZone" class="stick-zone"><div id="stickKnob" class="stick-knob"></div></div>
        <span id="playerLabel" style="font-size:11px;color:#94A3B8">ANALOG MOVE</span>
      </div>
      <div class="diamond">
        <button class="act tri" data-btn="through"><span class="sym">△</span>THROUGH</button>
        <button class="act sq" data-btn="tackle"><span class="sym">□</span>TACKLE</button>
        <button class="act cir" data-btn="shoot"><span class="sym">○</span>SHOOT</button>
        <button class="act crs" data-btn="pass"><span class="sym">✕</span>PASS</button>
      </div>
    </div>
  </div>

<script>
(() => {
  const params = new URLSearchParams(location.search);
  const codeInput = document.getElementById('codeInput');
  const nameInput = document.getElementById('nameInput');
  const errBox = document.getElementById('errBox');
  const serverHostLabel = document.getElementById('serverHostLabel');
  serverHostLabel.textContent = 'Local Wi-Fi Server · ' + location.host;

  let selectedSlot = params.get('slot') === '2' ? 2 : 1;
  codeInput.value = (params.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  nameInput.value = /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone Controller' : /Android/i.test(navigator.userAgent) ? 'Android Controller' : 'Mobile Controller';

  let ctrlId = sessionStorage.getItem('fl26_ctrl_id');
  if (!ctrlId) {
    ctrlId = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 14) : 'c_' + Math.random().toString(36).slice(2, 10));
    sessionStorage.setItem('fl26_ctrl_id', ctrlId);
  }

  const pick1 = document.getElementById('pick1');
  const pick2 = document.getElementById('pick2');
  const syncPick = () => {
    pick1.className = 'slot-btn' + (selectedSlot === 1 ? ' active1' : '');
    pick2.className = 'slot-btn' + (selectedSlot === 2 ? ' active2' : '');
  };
  syncPick();
  pick1.onclick = () => { selectedSlot = 1; syncPick(); };
  pick2.onclick = () => { selectedSlot = 2; syncPick(); };

  let ws = null;
  let manualStop = false;
  let reconnectTimer = null;
  let activeCode = '';
  const state = {
    analog: { x: 0, y: 0 },
    buttons: { pass: false, shoot: false, tackle: false, through: false, sprint: false, switchPlayer: false, pause: false },
  };

  function showErr(msg) {
    if (!msg) { errBox.style.display = 'none'; return; }
    errBox.textContent = msg;
    errBox.style.display = 'block';
  }

  function sendInput() {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'input:state', controllerId: ctrlId, analog: state.analog, buttons: state.buttons }));
    }
  }

  function connect(code) {
    activeCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!activeCode) { showErr('Masukkan Room Code dari layar laptop.'); return; }
    manualStop = false;
    showErr('');
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (ws) ws.close();

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/ws');
    ws.onopen = () => {
      ws.send(JSON.stringify({
        type: 'controller:join',
        code: activeCode,
        controllerId: ctrlId,
        deviceName: nameInput.value || 'Smartphone',
        requestedSlot: selectedSlot,
      }));
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'controller:joined') {
        selectedSlot = m.slot === 2 ? 2 : 1;
        document.getElementById('pair').style.display = 'none';
        document.getElementById('pad').style.display = 'flex';
        const sb = document.getElementById('slotBadge');
        sb.textContent = 'P' + selectedSlot + ' · ' + (selectedSlot === 1 ? 'HOME' : 'AWAY');
        sb.className = 'badge ' + (selectedSlot === 1 ? 'p1' : 'p2');
        const cb = document.getElementById('connBadge');
        cb.textContent = 'CONNECTED';
        cb.className = 'ok';
      } else if (m.type === 'match:state' && m.state) {
        const s = m.state;
        if (s.homeName) {
          document.getElementById('scoreText').textContent = s.homeName + ' ' + (s.homeScore||0) + '-' + (s.awayScore||0) + ' ' + s.awayName;
        }
        const label = selectedSlot === 2 ? s.p2ActivePlayer : s.activePlayer;
        if (label) document.getElementById('playerLabel').textContent = label;
      } else if (m.type === 'error' || m.type === 'controller:kicked' || m.type === 'controller:network-changed') {
        manualStop = m.type !== 'controller:network-changed';
        document.getElementById('pad').style.display = 'none';
        document.getElementById('pair').style.display = 'flex';
        showErr(m.message || 'Koneksi terputus.');
      }
    };
    ws.onclose = () => {
      const cb = document.getElementById('connBadge');
      cb.textContent = 'DISCONNECTED';
      cb.className = 'off';
      if (!manualStop && activeCode) {
        reconnectTimer = setTimeout(() => connect(activeCode), 1500);
      }
    };
  }

  document.getElementById('joinBtn').onclick = () => connect(codeInput.value);
  document.getElementById('leaveBtn').onclick = () => {
    manualStop = true;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'controller:leave' }));
    ws?.close();
    document.getElementById('pad').style.display = 'none';
    document.getElementById('pair').style.display = 'flex';
  };

  // Multi-touch buttons
  document.querySelectorAll('[data-btn]').forEach((el) => {
    const key = el.getAttribute('data-btn');
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('down');
      state.buttons[key] = true;
      navigator.vibrate?.(12);
      sendInput();
    });
    const up = () => {
      el.classList.remove('down');
      if (state.buttons[key]) { state.buttons[key] = false; sendInput(); }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });

  // Virtual Analog Stick
  const zone = document.getElementById('stickZone');
  const knob = document.getElementById('stickKnob');
  let stickPtr = null;
  let origin = { x: 0, y: 0 };
  let lastSend = 0;
  const maxR = 54;
  function updateStick(cx, cy) {
    const dx = cx - origin.x, dy = cy - origin.y;
    const d = Math.hypot(dx, dy);
    const cd = Math.min(d, maxR);
    const ang = Math.atan2(dy, dx);
    const ox = d > 0.01 ? Math.cos(ang) * cd : 0;
    const oy = d > 0.01 ? Math.sin(ang) * cd : 0;
    knob.style.transform = 'translate(' + ox + 'px,' + oy + 'px)';
    state.analog = { x: Number((ox / maxR).toFixed(3)), y: Number((oy / maxR).toFixed(3)) };
    const now = performance.now();
    if (now - lastSend >= 26) { lastSend = now; sendInput(); }
  }
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (stickPtr !== null) return;
    stickPtr = e.pointerId;
    zone.setPointerCapture?.(e.pointerId);
    const r = zone.getBoundingClientRect();
    origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    updateStick(e.clientX, e.clientY);
  });
  zone.addEventListener('pointermove', (e) => { if (stickPtr === e.pointerId) updateStick(e.clientX, e.clientY); });
  const endStick = (e) => {
    if (stickPtr !== e.pointerId) return;
    stickPtr = null;
    knob.style.transform = 'translate(0px,0px)';
    state.analog = { x: 0, y: 0 };
    sendInput();
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  if (codeInput.value) connect(codeInput.value);
})();
</script>
</body>
</html>`;
}

function tryWindowsFirewallHelper(port) {
  if (process.platform !== 'win32') return;
  const ruleName = `Football Legends 2026 Companion (${port})`;
  try {
    const shown = execFileSync(
      'netsh',
      ['advfirewall', 'firewall', 'show', 'rule', `name=${ruleName}`],
      { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' },
    );
    if (shown.includes(ruleName)) return;
  } catch {
    // not present yet
  }
  try {
    execFileSync(
      'netsh',
      ['advfirewall', 'firewall', 'add', 'rule', `name=${ruleName}`, 'dir=in', 'action=allow', 'protocol=TCP', `localport=${port}`],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    console.log(`[Windows Firewall] Aturan port TCP ${port} aktif.`);
  } catch {
    console.log('[Windows Firewall] Jika HP terblokir Firewall, jalankan CMD Admin:');
    console.log(`  netsh advfirewall firewall add rule name="${ruleName}" dir=in action=allow protocol=TCP localport=${port}`);
  }
}

export async function startCompanionServer(options = {}) {
  const PORT = resolveCompanionPort(options.port);
  const interfacesProvider = options.interfacesProvider;
  let currentNet = detectAutoWifi(interfacesProvider?.());

  const rooms = new Map();
  const hostClients = new Set();

  function safeSend(client, obj) {
    if (client && client.readyState === 1) {
      client.sendJson(obj);
    }
  }

  function broadcastRoomStatus(room) {
    const list = Array.from(room.controllers.values())
      .filter((c) => c.ws.readyState === 1)
      .sort((a, b) => a.slot - b.slot)
      .map((c) => ({ id: c.id, deviceName: c.deviceName, slot: c.slot }));

    safeSend(room.hostWs, { type: 'room:status', code: room.code, controllers: list });
    for (const ctrl of room.controllers.values()) {
      safeSend(ctrl.ws, {
        type: 'room:status',
        code: room.code,
        hostOnline: Boolean(room.hostWs && room.hostWs.readyState === 1),
        slot: ctrl.slot,
        controllers: list,
      });
    }
  }

  function buildNetworkPayload(netSnapshot) {
    const baseUrl = netSnapshot.localIp ? `http://${netSnapshot.localIp}:${PORT}` : null;
    return {
      port: PORT,
      listenHost: '0.0.0.0',
      serverStatus: 'RUNNING',
      isCompanion: true,
      isLocalServer: true,
      wsSupported: true,
      wifiStatus: netSnapshot.wifiStatus,
      detectedInterface: netSnapshot.detectedInterface,
      interfaceType: netSnapshot.interfaceType,
      localIp: netSnapshot.localIp,
      primaryLanIp: netSnapshot.localIp,
      localIps: netSnapshot.adapters.map((a) => a.address),
      adapters: netSnapshot.adapters,
      lanUrl: baseUrl,
      preferredControllerBase: baseUrl || '',
      updatedAt: netSnapshot.updatedAt,
    };
  }

  function refreshNetworkNow() {
    const next = detectAutoWifi(interfacesProvider?.());
    const changed = next.signature !== currentNet.signature;
    currentNet = next;
    if (changed) {
      const netPayload = buildNetworkPayload(next);
      // 1. Safely disconnect old controller sockets so phones reconnect cleanly on new Wi-Fi
      for (const room of rooms.values()) {
        for (const [id, ctrl] of Array.from(room.controllers.entries())) {
          safeSend(ctrl.ws, {
            type: 'controller:network-changed',
            message: 'Jaringan Wi-Fi laptop berubah. Silakan pindai ulang QR atau reconnect.',
          });
          ctrl.ws.close(4001, 'Wi-Fi network changed');
          room.controllers.delete(id);
        }
        broadcastRoomStatus(room);
      }
      // 2. Notify Laptop Host UI to update IP & regenerate QR Code Player 1 + Player 2
      for (const host of hostClients) {
        safeSend(host, { type: 'network:changed', network: netPayload });
      }
    }
    return { changed, snapshot: next };
  }

  const monitorTimer = setInterval(refreshNetworkNow, 2000);
  monitorTimer.unref?.();

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Access-Control-Request-Private-Network');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (reqUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, serverStatus: 'RUNNING', port: PORT, host: '0.0.0.0', rooms: rooms.size }));
      return;
    }

    if (reqUrl.pathname === '/api/network-info' || reqUrl.pathname === '/wifi/status') {
      const { snapshot } = refreshNetworkNow();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(buildNetworkPayload(snapshot)));
      return;
    }

    if (reqUrl.pathname === '/' || reqUrl.pathname.startsWith('/controller')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderStandaloneControllerHtml());
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.on('upgrade', (req, socket) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto
      .createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n'),
    );

    const ws = attachWsClient(socket);
    let role = null;
    let roomCode = null;
    let controllerId = null;

    const pingTimer = setInterval(() => ws.ping(), 15000);
    pingTimer.unref?.();

    ws.onMessage((raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'host:register') {
        const clean =
          typeof msg.code === 'string'
            ? msg.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
            : '';
        const code = clean && clean.length >= 4 ? clean : crypto.randomBytes(3).toString('hex').toUpperCase();
        let room = rooms.get(code);
        if (!room) {
          room = { code, hostWs: ws, controllers: new Map(), lastMatchState: null };
          rooms.set(code, room);
        } else {
          room.hostWs = ws;
        }
        role = 'host';
        roomCode = code;
        hostClients.add(ws);
        safeSend(ws, { type: 'host:registered', code, network: buildNetworkPayload(currentNet) });
        broadcastRoomStatus(room);
        return;
      }

      if (type === 'controller:join') {
        const clean =
          typeof msg.code === 'string'
            ? msg.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
            : '';
        const room = rooms.get(clean);
        if (!room || !room.hostWs || room.hostWs.readyState !== 1) {
          safeSend(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: `Room ${clean || '-'} tidak ditemukan atau host belum aktif.` });
          return;
        }

        for (const [eid, entry] of room.controllers.entries()) {
          if (entry.ws.readyState !== 1) room.controllers.delete(eid);
        }

        const reqId = typeof msg.controllerId === 'string'
          ? msg.controllerId.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48)
          : '';
        const id = reqId || crypto.randomUUID();
        const deviceName =
          typeof msg.deviceName === 'string' && msg.deviceName.trim()
            ? msg.deviceName.trim().slice(0, 28)
            : 'Smartphone';
        const reqSlot = Number(msg.requestedSlot) === 1 ? 1 : Number(msg.requestedSlot) === 2 ? 2 : null;

        const findHolder = (s) => {
          for (const entry of room.controllers.values()) {
            if (entry.slot === s && entry.ws.readyState === 1) return entry;
          }
          return null;
        };

        let assignedSlot = null;
        if (reqSlot) {
          const holder = findHolder(reqSlot);
          if (holder && holder.id !== id) {
            safeSend(ws, {
              type: 'error',
              code: 'SLOT_OCCUPIED',
              slot: reqSlot,
              message: `Slot Player ${reqSlot} sedang dipakai oleh ${holder.deviceName}.`,
            });
            return;
          }
          assignedSlot = reqSlot;
        } else {
          const existing = room.controllers.get(id);
          if (existing) assignedSlot = existing.slot;
          else if (!findHolder(1)) assignedSlot = 1;
          else if (!findHolder(2)) assignedSlot = 2;
        }

        if (!assignedSlot) {
          safeSend(ws, {
            type: 'error',
            code: 'ROOM_FULL',
            message: 'Maksimal 2 controller (Player 1 & Player 2) sudah terhubung.',
          });
          return;
        }

        room.controllers.set(id, { id, ws, deviceName, slot: assignedSlot });
        role = 'controller';
        roomCode = clean;
        controllerId = id;

        safeSend(ws, {
          type: 'controller:joined',
          code: clean,
          controllerId: id,
          slot: assignedSlot,
          matchState: room.lastMatchState,
        });
        broadcastRoomStatus(room);
        return;
      }

      if (type === 'controller:leave' && role === 'controller' && roomCode && controllerId) {
        const room = rooms.get(roomCode);
        if (room && room.controllers.delete(controllerId)) broadcastRoomStatus(room);
        controllerId = null;
        role = null;
        return;
      }

      if (type === 'host:disconnect-controller' && role === 'host' && roomCode) {
        const room = rooms.get(roomCode);
        if (!room) return;
        const targetId = typeof msg.controllerId === 'string' ? msg.controllerId : '';
        const targetSlot = Number(msg.slot) === 1 ? 1 : Number(msg.slot) === 2 ? 2 : null;
        let changed = false;
        for (const [id, ctrl] of Array.from(room.controllers.entries())) {
          if ((!targetId && !targetSlot) || id === targetId || ctrl.slot === targetSlot) {
            safeSend(ctrl.ws, { type: 'controller:kicked', slot: ctrl.slot, message: 'Koneksi controller diputus oleh Host Laptop.' });
            room.controllers.delete(id);
            changed = true;
          }
        }
        if (changed) broadcastRoomStatus(room);
        return;
      }

      if (type === 'input:state' && role === 'controller' && roomCode && controllerId) {
        const room = rooms.get(roomCode);
        if (!room || !room.hostWs) return;
        const ctrl = room.controllers.get(controllerId);
        if (!ctrl) return;
        const clamp = (v) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
        };
        const a = msg.analog && typeof msg.analog === 'object' ? msg.analog : {};
        const b = msg.buttons && typeof msg.buttons === 'object' ? msg.buttons : {};
        safeSend(room.hostWs, {
          type: 'input:state',
          controllerId,
          slot: ctrl.slot,
          analog: { x: clamp(a.x), y: clamp(a.y) },
          buttons: {
            pass: Boolean(b.pass),
            shoot: Boolean(b.shoot),
            tackle: Boolean(b.tackle),
            through: Boolean(b.through),
            sprint: Boolean(b.sprint),
            switchPlayer: Boolean(b.switchPlayer),
            pause: Boolean(b.pause),
          },
          ts: Date.now(),
        });
        return;
      }

      if (type === 'host:match-state' && role === 'host' && roomCode) {
        const room = rooms.get(roomCode);
        if (room && msg.state && typeof msg.state === 'object') {
          room.lastMatchState = msg.state;
          for (const ctrl of room.controllers.values()) {
            safeSend(ctrl.ws, { type: 'match:state', state: room.lastMatchState });
          }
        }
        return;
      }

      if (type === 'host:haptic' && role === 'host' && roomCode) {
        const room = rooms.get(roomCode);
        if (room) {
          for (const ctrl of room.controllers.values()) {
            safeSend(ctrl.ws, { type: 'controller:haptic', event: String(msg.event || 'kick') });
          }
        }
      }
    });

    ws.onClose(() => {
      clearInterval(pingTimer);
      hostClients.delete(ws);
      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      if (role === 'controller' && controllerId) {
        room.controllers.delete(controllerId);
        broadcastRoomStatus(room);
      } else if (role === 'host' && room.hostWs === ws) {
        room.hostWs = null;
        broadcastRoomStatus(room);
        if (room.controllers.size === 0) rooms.delete(roomCode);
      }
    });
  });

  await new Promise((resolve) => server.listen(PORT, '0.0.0.0', resolve));

  return {
    server,
    port: PORT,
    refreshNetworkNow,
    getSnapshot: () => buildNetworkPayload(currentNet),
    close: () =>
      new Promise((resolve) => {
        clearInterval(monitorTimer);
        server.close(() => resolve());
      }),
  };
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === __filename;

if (isDirectEntry) {
  const port = resolveCompanionPort();
  tryWindowsFirewallHelper(port);
  startCompanionServer({ port }).then((inst) => {
    const snap = inst.getSnapshot();
    console.log('\n=== FOOTBALL LEGENDS 2026 — AUTO WIFI COMPANION SERVER ===');
    console.log(`Server Status      : RUNNING (0.0.0.0:${snap.port})`);
    console.log(`Wi-Fi Status       : ${snap.wifiStatus}`);
    console.log(`Network Interface  : ${snap.detectedInterface || 'Belum terdeteksi'}`);
    console.log(`Local IPv4 Address : ${snap.localIp || 'Belum terdeteksi'}`);
    if (snap.localIp) {
      console.log(`QR P1 Base URL     : http://${snap.localIp}:${snap.port}/controller?slot=1`);
      console.log(`QR P2 Base URL     : http://${snap.localIp}:${snap.port}/controller?slot=2`);
    }
    console.log('Buka game di browser laptop (Vercel atau Localhost) -> menu Controller!');
    console.log('==========================================================\n');
  });
}
