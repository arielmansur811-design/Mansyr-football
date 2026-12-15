import { execFileSync } from 'node:child_process';
import { resolveConfiguredPort, startServer } from '../server';
import { detectAutoWifi } from '../server/wifiDetector';

function ensureWindowsFirewallNotice(port: number) {
  if (process.platform !== 'win32') return;
  const ruleName = `Football Legends 2026 WiFi (${port})`;
  const cmdHint = `netsh advfirewall firewall add rule name="${ruleName}" dir=in action=allow protocol=TCP localport=${port}`;

  try {
    const out = execFileSync(
      'netsh',
      ['advfirewall', 'firewall', 'show', 'rule', `name=${ruleName}`],
      { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' },
    );
    if (out.includes(ruleName)) {
      console.log(`[Windows Firewall] Aturan aktif ditemukan untuk TCP port ${port}.`);
      return;
    }
  } catch {
    // Rule not yet present or netsh unavailable; try creating if elevated
  }

  try {
    execFileSync(
      'netsh',
      [
        'advfirewall',
        'firewall',
        'add',
        'rule',
        `name=${ruleName}`,
        'dir=in',
        'action=allow',
        'protocol=TCP',
        `localport=${port}`,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    console.log(`[Windows Firewall] Berhasil mengizinkan koneksi masuk TCP port ${port}.`);
  } catch {
    console.log('[Windows Firewall] Jika HP gagal terhubung, jalankan CMD/PowerShell (Run as Administrator):');
    console.log(`  ${cmdHint}`);
  }
}

async function main() {
  const port = resolveConfiguredPort();
  console.log('\n=== FOOTBALL LEGENDS 2026 — AUTO WIFI SERVER ===');
  ensureWindowsFirewallNotice(port);

  await startServer(port);

  const snap = detectAutoWifi();
  console.log('--------------------------------------------------');
  console.log(`Server Status      : RUNNING (0.0.0.0:${port})`);
  console.log(`Wi-Fi Status       : ${snap.wifiStatus}`);
  console.log(`Detected Interface : ${snap.detectedInterface || 'Tidak terdeteksi'} (${snap.interfaceType || '-'})`);
  console.log(`Local IP Address   : ${snap.localIp || 'Tidak terdeteksi'}`);
  console.log(`Layar Laptop       : http://localhost:${port}`);
  if (snap.localIp) {
    console.log(`Controller P1 URL  : http://${snap.localIp}:${port}/controller?slot=1`);
    console.log(`Controller P2 URL  : http://${snap.localIp}:${port}/controller?slot=2`);
  } else {
    console.log('Pastikan Laptop terhubung ke Wi-Fi (otomatis terdeteksi begitu aktif).');
  }
  console.log('Pastikan Laptop & kedua HP terhubung ke jaringan Wi-Fi yang sama.');
  console.log('==================================================\n');
}

main().catch((err) => {
  console.error('Gagal menjalankan Local Wi-Fi Server:', err);
  process.exit(1);
});
