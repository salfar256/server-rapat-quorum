# Quorum — Server Real-time

Server WebSocket + HTTP untuk Quorum. Satu proses menyajikan halaman klien sekaligus menjadi pusat sinkronisasi rapat: **satu orang memegang kendali (editor), sisanya menonton** dan mengikuti layarnya secara langsung. State setiap rapat disimpan ke disk sehingga bertahan saat server di-restart.

## Isi

- `server.js` — server produksi (HTTP + WebSocket, ruang terpisah, penyimpanan, TLS opsional)
- `quorum.html` — aplikasi klien (disajikan otomatis oleh server)
- `package.json` — dependensi (`ws`) dan skrip
- `Dockerfile` — untuk deploy via kontainer
- `Caddyfile.example` — contoh reverse proxy dengan TLS otomatis

## Menjalankan secara lokal

```bash
npm install
npm start
```

Lalu buka `http://localhost:8080` di beberapa tab/perangkat. Karena halaman dan WebSocket berada di origin yang sama, klien **menyambung otomatis**. Satu orang menekan **Ambil kendali** untuk jadi editor; yang lain otomatis menjadi penonton.

## Ruang rapat terpisah

Tambahkan `?room=NAMA` pada alamat untuk memisahkan rapat:

```
http://localhost:8080/?room=tim-produk
http://localhost:8080/?room=rapat-direksi
```

Setiap ruang punya state dan editor sendiri.

## Variabel lingkungan

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `8080` | Port server |
| `HOST` | `0.0.0.0` | Alamat bind |
| `DATA_FILE` | `./data/rooms.json` | Lokasi file penyimpanan state |
| `CLIENT_FILE` | `./quorum.html` | Berkas klien yang disajikan |
| `CERT_PATH` / `KEY_PATH` | — | Jika keduanya diisi, server berjalan sebagai **https/wss** |

## TLS (wss\://)

Browser hanya mengizinkan `wss://` bila halaman dibuka lewat `https`. Dua cara:

**A. TLS langsung di Node** — isi `CERT_PATH` dan `KEY_PATH`:

```bash
CERT_PATH=/etc/ssl/cert.pem KEY_PATH=/etc/ssl/key.pem PORT=8443 npm start
```

**B. Reverse proxy (disarankan)** — biarkan Caddy/Nginx menangani TLS, server tetap `http` di belakangnya. Contoh Caddy (`Caddyfile.example`):

```
meet.contoh.com {
    reverse_proxy localhost:8080
}
```

Caddy mengurus sertifikat otomatis dan meneruskan upgrade WebSocket; cukup `caddy run`.

## Deploy via Docker

```bash
docker build -t quorum .
docker run -p 8080:8080 -v $(pwd)/data:/app/data quorum
```

Volume `data` menjaga state tetap tersimpan di luar kontainer. Di belakang proxy ber-TLS, ini langsung dapat diakses via `https`/`wss`.

## Deploy ke platform (Render / Railway / Fly.io)

Platform-platform ini menyediakan TLS otomatis dan menyetel `PORT` sendiri. Server sudah membaca `process.env.PORT`, jadi cukup:

1. Push repo berisi file-file ini.
2. Set perintah start: `node server.js` (atau `npm start`).
3. Untuk penyimpanan permanen, pasang disk/volume dan arahkan `DATA_FILE` ke sana (mis. `DATA_FILE=/data/rooms.json`).

URL publik yang diberikan (https) akan otomatis dipakai klien sebagai `wss://`.

## Endpoint

- `GET /` dan `GET /quorum.html` → aplikasi klien
- `GET /health` → `{"ok":true,"rooms":N}` untuk health-check

## Catatan

- Penyimpanan menyimpan **state rapat** (isu, keputusan, tindak lanjut), bukan identitas editor — saat restart, kendali kosong sampai ada yang menekan **Ambil kendali**.
- Sinkronisasi memakai pesan WebSocket (dorongan ±300 ms saat ada perubahan) dengan ping berkala untuk membersihkan koneksi mati.
- Untuk skala besar/banyak instance, ganti penyimpanan file dengan Redis (pub/sub + state) — protokol pesannya sudah sederhana untuk dipindahkan.
