# Dashboard Prediksi Volatilitas IHSG

Dashboard web untuk proyek mata kuliah **Teknologi Cloud (Basis Data & Analisis)**.
Aplikasi membaca layer **Gold** hasil arsitektur medallion di Azure Blob Storage dan
menampilkan prediksi **volatilitas** IHSG: varians harian, sigma tahunan, regime
risiko, serta metrik evaluasi model. Proyeksi harga disediakan terpisah karena
merupakan turunan dari model volatilitas.

* **Frontend:** React 18 + Vite + React Router + Recharts + Tailwind CSS
* **Backend:** Python 3.12 + FastAPI + pandas + pyarrow + azure-storage-blob
* **Deploy:** satu container (multi-stage Docker), Azure Container Apps, scale to zero
* **Data:** Azure Blob Storage `saihsgkel3` (container privat), format Parquet di Gold

> Data yang ditampilkan bukan nasihat investasi.

---

## 1. Fitur

### Halaman Prediksi Volatilitas (`/`)

| Bagian | Isi |
| --- | --- |
| Kartu ringkasan | Volatilitas H+1 (sigma tahunan dan harian), varians H+1, QLIKE test/validasi, regime risiko + probabilitas HIGH |
| Grafik utama | Sigma harian atau varians aktual vs prediksi, disambung jalur forward H1–H7; rentang 1M/3M/6M/1Y/Semua |
| Metrik model | MAE, RMSE, MAPE dari evaluasi varians (`vol_eval`), plus QLIKE/RMSE vol dari tabel `metrics` |
| Horizon | Tabel H1–H7: varians, sigma tahunan, QLIKE, dan RMSE per horizon untuk model terpilih |
| Evaluasi regime | Akurasi, presisi, recall, dan matriks konfusi regime HIGH dari `regime_eval` |
| Galat | Rata-rata dan deret galat absolut varians |
| Tabel | Evaluasi volatilitas dengan paginasi server-side dan unduh CSV |

Proyeksi harga tidak ditampilkan di UI; endpoint harga tetap tersedia di API untuk kebutuhan teknis.

### Halaman Informasi Sistem (`/sistem`) — termasuk evaluasi model

* Health check backend, koneksi storage, dan kesegaran data.
* Diagram arsitektur medallion **Bronze → Silver → Gold → Model → Dashboard** (SVG React, bukan gambar).
* Status per container: jumlah blob, total ukuran, waktu modifikasi terakhir dari Blob Storage.
* Informasi model: algoritma, run ID, tanggal pelatihan, periode latih, 48 fitur (dari `champion` + `params` + `metrics`; `mlartifacts` sebagai fallback).
* **Riwayat pelatihan** dari `run_log` lintas partisi `as_of` (tahap silver/latih/prediksi, durasi, run ID, status promosi).
* **Perbandingan kandidat** GRU/HAR/GARCH/EWMA/HIST dengan QLIKE validasi dan test.
* **Metrik per horizon** (H1–H7) untuk QLIKE dan RMSE volatilitas, dengan pilihan split validasi/test.
* **Evaluasi regime** HIGH dan normal: akurasi, presisi, recall, dan matriks konfusi.
* **Kualitas data** dari tabel `_dq` (pemeriksaan kritis/peringatan, jumlah gagal).
* Daftar ringkas teknologi yang dipakai.

Semua teks UI berbahasa Indonesia, mendukung **dark/light mode**, responsif
(sidebar menjadi drawer di mobile), serta menyediakan loading skeleton, empty
state, dan error state yang jelas.

---

## 2. Struktur Proyek

```
ihsg-dashboard/
├── backend/
│   ├── main.py              # FastAPI: API /api/* + menyajikan React build
│   ├── data_source.py       # DummyDataSource & AzureDataSource (schema-agnostic)
│   ├── metrics.py           # MAE/RMSE/MAPE/R² + ekstraksi metrik mlartifacts
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── pytest.ini
│   └── tests/               # pytest: metrik, deteksi kolom, API, Azurite
├── frontend/
│   ├── src/
│   │   ├── api/             # client fetch + hook useApi
│   │   ├── components/      # Layout, kartu, grafik, tabel, diagram, dll.
│   │   ├── lib/             # format angka/tanggal, tema, refresh context
│   │   └── pages/           # PrediksiPage, SistemPage
│   ├── package.json
│   └── vite.config.js
├── Dockerfile               # multi-stage node:20-alpine -> python:3.12-slim
├── .dockerignore
├── .gitignore
├── .env.example
└── README.md
```

---

## 3. Prasyarat

* **Node.js 20+** dan npm
* **Python 3.11+** (image Docker memakai 3.12)
* **Docker Desktop** (untuk uji image dan Azurite)
* **Azure CLI** (untuk deploy dan mode keyless)
* Akses ke subscription/langganan temanmu: `d8ff199c-c09b-462f-8c8c-8895696b5ff9`
  pada tenant `afa7db66-9cb0-420f-a427-db24a504cc34`

---

## 4. Menjalankan Lokal — Mode Dummy (tanpa Azure)

Mode default `DATA_SOURCE=dummy` menghasilkan data sintetis realistis
(random walk 6.000–8.000, volume acak, prediksi dengan noise kecil, plus 14 hari
forecast), sehingga UI bisa dikembangkan tanpa data asli.

### 4.1 Persiapan

```bash
cd ihsg-dashboard
python -m venv .venv
```

Windows (PowerShell):

```powershell
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements-dev.txt
```

Linux/macOS:

```bash
source .venv/bin/activate
pip install -r backend/requirements-dev.txt
```

Salin konfigurasi:

```powershell
Copy-Item .env.example .env
```

```bash
cp .env.example .env
```

### 4.2 Tanpa Docker (dua terminal, hot reload)

Terminal 1 — backend:

```powershell
cd backend
$env:DATA_SOURCE="dummy"
..\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

```bash
cd backend
DATA_SOURCE=dummy ../.venv/bin/python -m uvicorn main:app --reload --port 8000
```

Terminal 2 — frontend (Vite dev server mem-proxy `/api` ke port 8000):

```bash
cd frontend
npm install
npm run dev
```

Buka **http://localhost:5173**.

### 4.3 Seperti produksi, satu port

```bash
cd frontend && npm run build
cd ../backend && ../.venv/bin/python -m uvicorn main:app --port 8000
```

Buka **http://localhost:8000** (FastAPI menyajikan API sekaligus SPA).

### 4.4 Mode dummy dengan Docker

```bash
docker build -t ihsg-dashboard:local .
docker run --rm -p 8000:8000 -e DATA_SOURCE=dummy ihsg-dashboard:local
```

---

## 5. Menjalankan Lokal — Mode Azure

### 5.1 Opsi A: connection string (paling mudah, dipakai juga di produksi)

1. Portal Azure → storage account **saihsgkel3** → **Keamanan + jaringan** → **Kunci akses**
   → salin **Connection string**.
2. Isi `.env` (jangan commit!):

```dotenv
DATA_SOURCE=azure
AZURE_STORAGE_CONNECTION_STRING=DefaultEndpointsProtocol=https;AccountName=saihsgkel3;AccountKey=...;EndpointSuffix=core.windows.net
```

3. Jalankan:

```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn main:app --port 8000
```

Dengan Docker:

```bash
docker run --rm -p 8000:8000 --env-file .env -e DATA_SOURCE=azure ihsg-dashboard:local
```

### 5.2 Opsi B: keyless dengan `az login`

Akunmu sudah memiliki **Storage Blob Data Contributor**, jadi blob bisa dibaca
tanpa kunci:

```bash
az login --tenant afa7db66-9cb0-420f-a427-db24a504cc34
az account set --subscription d8ff199c-c09b-462f-8c8c-8895696b5ff9
```

```dotenv
DATA_SOURCE=azure
AZURE_STORAGE_CONNECTION_STRING=
AZURE_STORAGE_ACCOUNT_URL=https://saihsgkel3.blob.core.windows.net
```

Backend memakai `DefaultAzureCredential` (Azure CLI credential).

> Jika muncul `Issuer validation failed`, sesi CLI masih di tenant lain.
> Login ulang dengan `--tenant` di atas. Bila tetap gagal untuk akun guest,
> gunakan connection string (Opsi A).

### 5.3 Urutan pencarian koneksi di backend

1. `AZURE_STORAGE_CONNECTION_STRING` bila diisi.
2. `AZURE_STORAGE_ACCOUNT_URL` + `DefaultAzureCredential`.
3. **Opsional** `ALLOW_KEY_FALLBACK=true`: ambil kunci akun lewat ARM
   (`AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_STORAGE_ACCOUNT_NAME`).
   Berguna karena role Contributor boleh `listKeys`, tetapi **tidak** memberi
   hak baca data blob.

---

## 6. Konfigurasi Environment

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `DATA_SOURCE` | `dummy` | `dummy` atau `azure` |
| `ENV` | `production` | `development` mengaktifkan CORS untuk Vite |
| `DEBUG` | `false` | `true` membuka `/api/debug/schema` dan `/api/docs` |
| `CACHE_TTL_SECONDS` | `300` | TTL cache memori (detik) |
| `AZURE_STORAGE_CONNECTION_STRING` | — | Kredensial utama (secret) |
| `AZURE_STORAGE_ACCOUNT_URL` | — | Untuk keyless, mis. `https://saihsgkel3.blob.core.windows.net` |
| `AZURE_STORAGE_ACCOUNT_NAME` | — | Nama akun untuk fallback ARM |
| `AZURE_SUBSCRIPTION_ID` | — | Untuk fallback ARM |
| `AZURE_RESOURCE_GROUP` | — | Untuk fallback ARM |
| `ALLOW_KEY_FALLBACK` | `false` | Aktifkan fallback kunci akun via ARM |
| `GOLD_CONTAINER` | `gold` | Nama container Gold |
| `MLARTIFACTS_CONTAINER` | `mlartifacts` | Nama container artefak model |
| `GOLD_SERIES_PREFIX` | `features` | Tabel harga aktual (date, close) |
| `GOLD_FORECAST_PREFIX` | `predictions` | Tabel forecast (target_date, median, band) |
| `GOLD_EVAL_PREFIX` | `vol_eval` | Tabel evaluasi varians |
| `GOLD_MODEL_PREFIX` | `champion` | Tabel model terpilih |
| `GOLD_METRICS_PREFIX` | `metrics` | Tabel metrik per model/horizon |
| `GOLD_RUNLOG_PREFIX` | `run_log` | Riwayat tahap pelatihan/prediksi (semua as_of) |
| `GOLD_CANDIDATES_PREFIX` | `candidates` | Perbandingan kandidat model |
| `GOLD_REGIME_PREFIX` | `regime_eval` | Evaluasi regime HIGH/normal |
| `GOLD_DQ_PREFIX` | `_dq` | Hasil data quality |
| `MAX_GOLD_FILES` | `200` | Batas file Parquet yang dibaca |
| `LAYER_BLOB_LIMIT` | `10000` | Batas blob yang dihitung per layer |
| `COL_DATE` | — | Paksa nama kolom tanggal (mode generik) |
| `COL_ACTUAL` | — | Paksa nama kolom aktual (mode generik) |
| `COL_PRED` | — | Paksa nama kolom prediksi (mode generik) |
| `COL_VOLUME` | — | Paksa nama kolom volume (mode generik) |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | — | Opsional, mengaktifkan telemetri |

Semua nilai ini bisa disimpan di `.env` (lokal) atau sebagai secret/env var
Container App (produksi). **Frontend tidak pernah menerima kredensial**; ia hanya
memanggil `/api/*` di origin yang sama.

---

## 7. Cara Backend Membaca Gold (`data_source.py`)

Backend punya dua jalur pembacaan: **skema terstruktur** (dipakai pipeline saat
ini) lalu **fallback generik** yang schema-agnostic.

### 7.1 Skema terstruktur (pipeline harga + volatilitas)

Gold berisi beberapa tabel Parquet dengan partisi `as_of=YYYY-MM-DD`:

| Prefix | Isi | Kolom penting |
| --- | --- | --- |
| `features/` | Deret harga harian + fitur | `date`, `close`, 48 kolom fitur |
| `predictions/` | Proyeksi per horizon | `target_date`, `median_close_price`, `price_interval_low/high`, `base_date`, `last_close` |
| `vol_eval/` | Evaluasi varians | `date`, `actual_var`, `gru_var` |
| `champion/` | Model terpilih | `model_vol`, `run_id`, `trained_as_of`, `val_qlike`, … |
| `metrics/` | Metrik per model/horizon | `model`, `split`, `metric`, `horizon`, `value` |

Cara menggabungkan:

1. Pilih partisi `as_of` terbaru untuk setiap prefix.
2. Harga aktual dari `features` (`date` + `close`); forecast dari `predictions`
   (`target_date` + `median_close_price` + band interval). Baris forecast
   ditambahkan setelah tanggal aktual terakhir.
3. Evaluasi dari `vol_eval`: `actual_var` vs `gru_var` (423 baris).
4. Model dari `champion` + `params` + `metrics`; daftar fitur diambil dari kolom
   `features`. `mlartifacts` tetap dipakai sebagai fallback bila berisi JSON/CSV.
5. **MAE/RMSE/MAPE/R² dihitung pada varians**, bukan level harga, karena pipeline
   tidak menyimpan backtest prediksi harga. Label di UI menjelaskan hal ini.
6. Cache 5 menit + `POST /api/refresh`, sama seperti sebelumnya.

Catatan:

* `MAPE` bisa membesar saat varians aktual mendekati nol. Itu sifat metriknya,
  bukan kesalahan perhitungan.
* Volume tidak ada di Gold saat ini, sehingga grafik volume diganti grafik varians.
* Bila nanti pipeline menulis prediksi harga historis, dashboard bisa menampilkan
  metrik harga tanpa perubahan UI.

### 7.2 Fallback generik

Bila tabel terstruktur tidak ditemukan, loader lama dipakai:

1. **Pemilihan file** — Parquet terbaru berdasarkan `last_modified`, lalu gabung
   seluruh Parquet di root partisi yang sama.
2. **Deteksi kolom** — nama persis (`close`, `actual`, `pred`, `volume`, `date`),
   lalu substring, lalu tipe datetime; bisa dipaksa lewat `COL_*`.
3. **Normalisasi** — angka format Indonesia (`7.123,45`), tanggal duplikat
   digabung, baris kosong dibuang.
4. **Delta Lake** — `_delta_log` memicu peringatan dan pembacaan sebisanya (TODO).
5. **Error** — JSON `{ "ok": false, "error": { ... } }`, bukan stack trace.

### Format Gold generik yang didukung

| Kebutuhan | Contoh nama kolom | Wajib |
| --- | --- | --- |
| Tanggal | `date`, `tanggal`, `datetime` | Ya |
| Aktual | `close`, `actual`, `penutupan`, `price` | Ya |
| Prediksi | `pred`, `prediction`, `yhat`, `forecast` | Tidak* |
| Volume | `volume`, `vol` | Tidak |

\* Tanpa kolom prediksi, grafik prediksi, galat, dan metrik akan kosong (dengan
peringatan). Forecast masa depan tampil bila ada tanggal setelah aktual terakhir.

---

## 8. API

| Metode | Endpoint | Keterangan |
| --- | --- | --- |
| GET | `/api/health` | Status backend, storage, mode, kesegaran data |
| GET | `/api/prediksi/volatilitas/ringkasan` | Varians/sigma H+1, regime, QLIKE, proyeksi H1–H7 |
| GET | `/api/prediksi/volatilitas/series?range=1M\|3M\|6M\|1Y\|all` | Varians aktual/prediksi + jalur forward |
| GET | `/api/prediksi/volatilitas/horizon` | Varians, sigma tahunan, QLIKE/RMSE per horizon |
| GET | `/api/prediksi/ringkasan` | Harga terakhir, forecast berikutnya (median + band), regime |
| GET | `/api/prediksi/series?range=1M\|3M\|6M\|1Y\|all` | Titik harga + forecast + band |
| GET | `/api/prediksi/metrik` | MAE, RMSE, MAPE, R² pada varians + QLIKE/RMSE vol |
| GET | `/api/prediksi/evaluasi` | Titik evaluasi varians per tanggal (423 baris) |
| GET | `/api/prediksi/tabel?page=1&size=10&jenis=harga\|volatilitas` | Tabel berpaginasi |
| GET | `/api/prediksi/unduh?jenis=harga\|volatilitas` | CSV (UTF-8 BOM, siap Excel) |
| GET | `/api/sistem/layers` | Status bronze/silver/gold/mlartifacts |
| GET | `/api/sistem/model` | Metadata model dari mlartifacts |
| GET | `/api/sistem/evaluasi` | Riwayat pelatihan, kandidat, metrik per horizon, regime, kualitas data |
| POST | `/api/auth/login` | Tukar username/password dengan token operator (berlaku 12 jam) |
| POST | `/api/auth/register` | Pendaftaran mandiri; akun berstatus pending |
| GET | `/api/auth/pending` | Daftar akun menunggu persetujuan (admin) |
| POST | `/api/auth/approve/{username}` | Setujui akun (admin) |
| POST | `/api/auth/reject/{username}` | Tolak akun (admin) |
| GET | `/api/auth/saya` | Validasi token: username, role, waktu kedaluwarsa |
| GET | `/api/pipeline/status` | Eksekusi terakhir/berjalan untuk job inferensi dan retrain |
| POST | `/api/pipeline/{inferensi\|retrain}/jalankan` | Trigger manual job (wajib token operator) |
| GET | `/api/debug/schema` | Hanya jika `DEBUG=true`: daftar blob, kolom, 5 baris |
| POST | `/api/refresh` | Paksa cache data + layer dimuat ulang |

### Trigger manual pipeline

Dashboard menyediakan dua tombol: **Inferensi** (`job-ihsg-daily`) dan **Retrain**
(`job-ihsg-weekly`). Tombol selalu tampil; saat diklik, dashboard memeriksa key
operator. Jika key tidak ada atau sudah kedaluwarsa, form login muncul, lalu perintah
yang tadi diklik dilanjutkan otomatis. Key ditandatangani HMAC-SHA256 dan berlaku
maksimal 12 jam (`AUTH_TOKEN_TTL_HOURS=12`).

Registrasi bersifat mandiri tetapi harus disetujui admin. Akun hasil pendaftaran
disimpan di Azure Table Storage (`AUTH_TABLE`, default `dashboardusers`) dengan status
`pending`, `approved`, atau `rejected`. Login hanya berhasil untuk akun `approved`;
admin melihat panel persetujuan di kartu Kontrol Pipeline. Identity Container App
butuh role **Storage Table Data Contributor** pada storage account.

Akun admin di-bootstrap dari environment (bukan registrasi):

```bash
python backend/akun.py admin --role admin --ringkas
```

Isi hasilnya ke secret `AUTH_USERS`, buat `AUTH_SECRET` acak, lalu aktifkan
`ENABLE_MANUAL_TRIGGER=true`. Identity Container App juga butuh role
**Container Apps Jobs Operator** pada scope kedua job (bukan seluruh resource group).

Contoh:

```bash
curl http://localhost:8000/api/health
curl "http://localhost:8000/api/prediksi/series?range=6M"
curl -X POST http://localhost:8000/api/refresh
```

### Debug skema data asli

Set `DEBUG=true`, buka:

```
http://localhost:8000/api/debug/schema
```

Respons memuat daftar blob Gold, file terpilih, nama + tipe kolom, pemetaan
otomatis, dan 5 baris pertama. Ini cara tercepat menyesuaikan `COL_*` bila nama
kolom asli berbeda dari dugaan.

---

## 9. Pengujian

```powershell
# Windows
.\.venv\Scripts\python.exe -m pytest backend -q
.\.venv\Scripts\python.exe -m pytest backend --cov=backend --cov-report=term-missing
```

```bash
# Linux/macOS
.venv/bin/python -m pytest backend -q
```

Hasil yang diharapkan: **29 test lulus** (+4 test integrasi Azurite; total 33 bila
Azurite berjalan).

Uji integrasi Azure Blob tanpa akun Azure memakai **Azurite**:

```bash
docker run --rm -p 10000:10000 mcr.microsoft.com/azure-storage/azurite
# terminal lain
.venv/bin/python -m pytest backend/tests/test_azure_azurite.py -v
```

Test Azurite memverifikasi: pembacaan Parquet partisi, deteksi kolom, peringatan
`_delta_log`, status layer, dan pembacaan metrik dari container mirip
`mlartifacts`.

Frontend:

```bash
cd frontend
npm test          # Vitest: format angka & tanggal
npm run build     # gate build produksi
```

`docker build` dan `docker run` juga sudah diverifikasi (lihat bagian 13).

---

## 10. Deploy ke Azure Container Apps

> Langkah di bawah dijalankan olehmu (pemilik akses). Project ini tidak
> menyimpan kredensial dan tidak menjalankan perintah `az` otomatis.

### 10.1 Login dan konteks

```bash
az login --tenant afa7db66-9cb0-420f-a427-db24a504cc34
az account set --subscription d8ff199c-c09b-462f-8c8c-8895696b5ff9
az account show --query "{user:user.name, sub:name, tenant:tenantId}" -o table
```

### 10.2 Ekstensi dan resource provider

```bash
az extension add --name containerapp --upgrade
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait
```

Jika muncul error otorisasi saat registrasi provider, minta temanmu (Owner di
resource group) menjalankan dua perintah `az provider register` di atas.

### 10.3 Bangun image di ACR

```bash
az acr build -r acrihsgkel3 -t ihsg-dashboard:v1 .
```

`az acr build` menjalankan build di sisi Azure (tidak perlu Docker lokal).
Bila ACR Tasks tidak tersedia, alternatif memakai kredensial admin registry:

```bash
ACR=acrihsgkel3
ACR_USER=$(az acr credential show -n $ACR --query username -o tsv)
ACR_PASS=$(az acr credential show -n $ACR --query 'passwords[0].value' -o tsv)

docker build -t $ACR.azurecr.io/ihsg-dashboard:v1 .
docker login $ACR.azurecr.io -u "$ACR_USER" -p "$ACR_PASS"
docker push $ACR.azurecr.io/ihsg-dashboard:v1
```

> Jangan menempelkan password ke command yang tersimpan di history; gunakan
> variabel seperti di atas dan hapus variabel setelah selesai.

### 10.4 Log Analytics + environment Container Apps

```bash
RG=Kelompok_3_Project
LOC=eastasia

az monitor log-analytics workspace create -g $RG -n log-ihsg-kel3 -l $LOC

WS_ID=$(az monitor log-analytics workspace show -g $RG -n log-ihsg-kel3 --query customerId -o tsv)
WS_KEY=$(az monitor log-analytics workspace get-shared-keys -g $RG -n log-ihsg-kel3 --query primarySharedKey -o tsv)

az containerapp env create \
  -n env-ihsg-kel3 -g $RG -l $LOC \
  --logs-workspace-id "$WS_ID" \
  --logs-workspace-key "$WS_KEY"
```

Pembuatan environment bisa memakan 5–10 menit.

### 10.5 Buat Container App

Ambil kredensial ACR dulu (kamu tidak bisa membuat role assignment, jadi pakai
admin credentials):

```bash
ACR_USER=$(az acr credential show -n acrihsgkel3 --query username -o tsv)
ACR_PASS=$(az acr credential show -n acrihsgkel3 --query 'passwords[0].value' -o tsv)

az containerapp create \
  -n app-ihsg-kel3 -g $RG \
  --environment env-ihsg-kel3 \
  --image acrihsgkel3.azurecr.io/ihsg-dashboard:v1 \
  --target-port 8000 \
  --ingress external \
  --cpu 0.25 --memory 0.5Gi \
  --min-replicas 0 --max-replicas 1 \
  --registry-server acrihsgkel3.azurecr.io \
  --registry-username "$ACR_USER" \
  --registry-password "$ACR_PASS" \
  --env-vars DATA_SOURCE=azure ENV=production
```

### 10.6 Simpan connection string sebagai secret

Baca connection string dari portal atau CLI tanpa menampilkannya:

```bash
read -rsp "Connection string storage: " STORAGE_CONN; echo
az containerapp secret set \
  -n app-ihsg-kel3 -g $RG \
  --secrets "storage-conn=$STORAGE_CONN"
unset STORAGE_CONN
```

Lalu rujuk lewat `secretref` (bukan nilai mentah):

```bash
az containerapp update \
  -n app-ihsg-kel3 -g $RG \
  --set-env-vars \
    DATA_SOURCE=azure \
    AZURE_STORAGE_CONNECTION_STRING=secretref:storage-conn
```

Opsional, aktifkan Application Insights:

```bash
az containerapp secret set -n app-ihsg-kel3 -g $RG \
  --secrets "appinsights-conn=<connection-string>"
az containerapp update -n app-ihsg-kel3 -g $RG \
  --set-env-vars APPLICATIONINSIGHTS_CONNECTION_STRING=secretref:appinsights-conn
```

### 10.7 Akses aplikasi

```bash
az containerapp show -n app-ihsg-kel3 -g $RG \
  --query properties.configuration.ingress.fqdn -o tsv
```

Buka `https://<fqdn>`.

### 10.8 Memperbarui versi image

```bash
az acr build -r acrihsgkel3 -t ihsg-dashboard:v2 .
az containerapp update -n app-ihsg-kel3 -g $RG \
  --image acrihsgkel3.azurecr.io/ihsg-dashboard:v2
```

Container Apps membuat revision baru otomatis.

### 10.9 Log dan troubleshooting

```bash
az containerapp logs show -n app-ihsg-kel3 -g $RG --follow
az containerapp revision list -n app-ihsg-kel3 -g $RG -o table
```

Buka `/api/health` di URL publik untuk melihat status storage dan data.

---

## 11. Mengambil Connection String dari Portal

1. Portal Azure → **storage account `saihsgkel3`**.
2. Menu **Keamanan + jaringan** → **Kunci akses**
   (Security + networking → Access keys).
3. Salin **Connection string** pada bagian `key1` atau `key2`.
4. Simpan hanya di `.env` lokal atau secret Container App. Jangan commit.

---

## 12. Biaya

| Resource | Perkiraan |
| --- | --- |
| Azure Container Registry Basic (`acrihsgkel3`) | ± US$5/bulan (sudah ada) |
| Container Apps 0.25 vCPU / 0.5 GiB, min 0, max 1 | Mendekati US$0 saat idle; beberapa sen per jam saat aktif |
| Log Analytics | Sangat kecil untuk trafik tugas |
| Blob Storage, Functions, App Insights | Sudah ada untuk pipeline |

Tips hemat:

* `--min-replicas 0` membuat aplikasi berhenti saat tidak ada request.
* `--max-replicas 1` mencegah replika ganda.
* Cold start 10–20 detik karena impor pandas/pyarrow; ini normal.
* Hapus container app + environment setelah tugas selesai (bagian 13).

---

## 13. Menghapus Resource Setelah Tugas

> **Penting:** resource group `Kelompok_3_Project` dipakai bersama. **Jangan
> menghapus resource group**, storage account, ACR, Application Insights, atau
> Function App milik kelompok. Hapus hanya yang kamu buat.

```bash
RG=Kelompok_3_Project

# 1. Aplikasi dan environment
az containerapp delete -n app-ihsg-kel3 -g $RG --yes
az containerapp env delete -n env-ihsg-kel3 -g $RG --yes

# 2. Workspace log yang dibuat untuk environment ini
az monitor log-analytics workspace delete -n log-ihsg-kel3 -g $RG --yes

# 3. Image di ACR (hapus hanya jika tidak dipakai anggota lain)
az acr repository delete -n acrihsgkel3 --repository ihsg-dashboard --yes
```

Cek sisa resource:

```bash
az resource list -g $RG -o table
```

---

## 14. TODO yang Perlu Kamu Isi

1. **Verifikasi skema Gold.** Sudah dipetakan ke pipeline saat ini
   (`features`/`predictions`/`vol_eval`/`champion`/`metrics`). Set `DEBUG=true`
   dan buka `/api/debug/schema` untuk melihat kolom tiap tabel.
2. **Backtest harga (opsional).** Pipeline belum menyimpan prediksi harga
   historis, sehingga MAE/RMSE/MAPE/R² dihitung pada varians. Bila temanmu
   menambahkan tabel `price_backtest` (tanggal, aktual, prediksi), dashboard bisa
   menampilkan metrik harga.
3. **Delta Lake penuh.** Saat ini `_delta_log` hanya memicu peringatan dan
   Parquet dibaca sebisanya. Untuk konsistensi transaksi, tambahkan `deltalake`
   (delta-rs) di `data_source.py`.
4. **Mode keyless di produksi (opsional).** Buat managed identity untuk Container
   App, lalu minta temanmu (Owner/User Access Administrator) memberi
   **Storage Blob Data Contributor** dan **AcrPull**. Setelah itu kredensial admin
   ACR dan connection string bisa dihapus.
5. **Application Insights.** Isi `APPLICATIONINSIGHTS_CONNECTION_STRING` bila
   ingin telemetri request/error.
6. **Jalankan perintah deploy.** Semua perintah `az` di README belum dieksekusi
   oleh asisten karena tidak ada akses ke subscription.

---

## 15. Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| `Issuer validation failed` saat baca blob | Sesi `az` di tenant berbeda. `az login --tenant afa7db66-...` lalu `az account set`; jika tetap gagal, pakai connection string. |
| `403 This request is not authorized` | Akun belum punya Storage Blob Data Contributor, atau memakai tenant salah. Connection string mengatasi ini. |
| `Tidak dapat terhubung ke Azure Blob Storage` | Cek `AZURE_STORAGE_CONNECTION_STRING` / `AZURE_STORAGE_ACCOUNT_URL`, lalu `az login`. Detail ada di `/api/health` dan log container. |
| `Tidak ada file .parquet` | Container Gold masih kosong atau pipeline menulis format lain. Cek `/api/debug/schema`. |
| Grafik prediksi kosong | Kolom prediksi tidak terdeteksi. Set `COL_PRED`; cek peringatan di halaman Prediksi. |
| Container App gagal pull image | Kredensial registry salah. `az containerapp registry set -n app-ihsg-kel3 -g $RG --server acrihsgkel3.azurecr.io --username ... --password ...`. |
| Halaman 503 dengan pesan jelas | Backend hidup tetapi data gagal dibaca. Lihat `error.detail` dan log. |
| Request pertama lambat | Scale to zero + impor pandas. Normal 10–20 detik. |
| CORS error saat `npm run dev` | Pastikan `ENV=development` di backend; Vite juga mem-proxy `/api`. |

---

## 16. Keamanan

* Tidak ada kredensial di source code maupun build frontend.
* `.env` di-`.gitignore` dan `.dockerignore`; hanya `.env.example` yang dibagikan.
* Container Azure bersifat privat; akses hanya lewat backend.
* Produksi memakai `secretref` Container App, bukan env var mentah.
* CORS hanya aktif di `ENV=development`.
* Container berjalan sebagai user non-root.
* Kredensial admin ACR dipakai karena keterbatasan role assignment; ini trade-off
  yang didokumentasikan, bukan praktik ideal jangka panjang.

---

## 17. Perintah Singkat

```bash
# uji backend + frontend
.venv/bin/python -m pytest backend -q
cd frontend && npm test && npm run build

# image lokal
docker build -t ihsg-dashboard:local .

# deploy
az acr build -r acrihsgkel3 -t ihsg-dashboard:v1 .
az containerapp update -n app-ihsg-kel3 -g Kelompok_3_Project \
  --image acrihsgkel3.azurecr.io/ihsg-dashboard:v1
```
