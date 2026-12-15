# Panduan AUTO WIFI DETECTION & LOCAL CONTROLLER (Windows 10/11)

Mode **AUTO WIFI DETECTION** di **FOOTBALL LEGENDS 2026** secara otomatis mendeteksi alamat IPv4 Wi-Fi laptop via Node.js `os.networkInterfaces()` (tanpa input IP manual, tanpa API key, dan mengabaikan `127.0.0.1` serta adapter virtual/VPN seperti `vEthernet (WSL)`, `Hyper-V`, `VMware`, `VirtualBox`, `Docker`, `Tailscale`, `WireGuard`).

---

## Cara 1: Website Vercel + Local Companion Server (Rekomendasi jika akses lewat Vercel)

Tetap buka website **FOOTBALL LEGENDS 2026** di domain Vercel pada Chrome/Edge laptop, lalu jalankan Companion Server ringan di laptop:

```bash
npm run companion
```

Atau langsung tanpa npm:

```bash
node companion/local-wifi-companion.mjs --port=3456
```

Yang terjadi secara otomatis:
1. Companion Server mendengarkan pada `0.0.0.0:3456` dan mengecek jaringan Wi-Fi setiap 2 detik.
2. Halaman Vercel di laptop otomatis terhubung ke Companion lokal lewat `127.0.0.1:3456`.
3. Dashboard menampilkan **Wi-Fi Status**, **Network Interface**, **Local IP Address**, **Server Status**, serta **QR Code Player 1** & **QR Code Player 2** berformat `http://<IP_WIFI_LAPTOP>:3456/controller?...`.

---

## Cara 2: Menjalankan Full Server Lokal di Laptop

```bash
npm run wifi
```

Ganti port (opsional):

```bash
npm run wifi -- --port=4000
```

Buka `http://localhost:3000` di Chrome/Edge laptop — QR Code otomatis memakai IP Wi-Fi laptop (`http://192.168.x.x:3000/controller?...`).

---

## Perpindahan Jaringan Wi-Fi Otomatis

Jika laptop berpindah jaringan Wi-Fi:
- Server otomatis mendeteksi IP Wi-Fi baru dan mengirim event `network:changed` ke laptop.
- Koneksi WebSocket HP lama ditutup aman (kode `4001` / `controller:network-changed`).
- **QR Code Player 1 & Player 2** diperbarui otomatis dengan IP Wi-Fi baru agar kedua HP dapat langsung reconnect.

---

## Izinkan Port di Windows 10/11 Firewall

Jika HP belum bisa membuka halaman controller pada Wi-Fi yang sama:
1. Pastikan profil Wi-Fi di Windows diatur ke **Private Network** (bukan Public).
2. Jalankan perintah berikut di **Command Prompt / PowerShell (Run as Administrator)**:

Untuk Local Companion (`3456`):
```bat
netsh advfirewall firewall add rule name="Football Legends 2026 Companion" dir=in action=allow protocol=TCP localport=3456
```

Untuk Full Local Server (`3000`):
```bat
netsh advfirewall firewall add rule name="Football Legends 2026 WiFi" dir=in action=allow protocol=TCP localport=3000
```
