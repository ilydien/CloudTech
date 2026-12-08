"""API dashboard prediksi volatilitas IHSG.

Satu proses FastAPI menyajikan:

* endpoint JSON di ``/api/*``;
* hasil build React (``frontend/dist``) sebagai static SPA.

Konfigurasi dibaca dari environment variable (lihat ``.env.example``).
"""

from __future__ import annotations

import csv
import io
import logging
import math
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import jobs
import users_store
from auth import (
    AuthError,
    aktif as auth_aktif,
    boleh_daftar,
    boleh_login,
    daftarkan,
    login as auth_login,
    wajib_admin,
    wajib_operator,
    wajib_token,
)
from data_source import (
    RENTANG_VALID,
    DataSourceError,
    _json_aman,
    build_data_source,
    potong_rentang,
)
from metrics import hitung_metrik

BASE_DIR = Path(__file__).resolve().parent
# Lokal: <root>/frontend/dist ; Docker: /app/frontend/dist (di samping main.py).
_KANDIDAT_DIST = [BASE_DIR / "frontend" / "dist", BASE_DIR.parent / "frontend" / "dist"]
DIST_DIR = next(
    (kandidat for kandidat in _KANDIDAT_DIST if (kandidat / "index.html").is_file()),
    _KANDIDAT_DIST[0],
)
VERSI = "1.0.0"

# .env boleh berada di root proyek atau di folder backend.
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s :: %(message)s",
)
# Log SDK Azure sangat verbose pada level INFO (setiap request HTTP).
for _nama_logger in (
    "azure.core.pipeline.policies.http_logging_policy",
    "azure.core.pipeline.policies.retry",
    "azure.identity",
):
    logging.getLogger(_nama_logger).setLevel(logging.WARNING)
logger = logging.getLogger("ihsg.api")

_sumber = None


def sumber():
    """Singleton data source (dibuat malas agar env sudah siap)."""
    global _sumber
    if _sumber is None:
        _sumber = build_data_source()
        logger.info("Data source aktif: %s", _sumber.mode)
    return _sumber


def reset_sumber() -> None:
    """Dipakai oleh test untuk memuat ulang konfigurasi."""
    global _sumber
    _sumber = None


def _env_bool(nama: str, bawaan: bool = False) -> bool:
    nilai = os.getenv(nama)
    if nilai is None:
        return bawaan
    return nilai.strip().lower() in {"1", "true", "yes", "ya", "on"}


DEBUG = _env_bool("DEBUG", False)
LINGKUNGAN = os.getenv("ENV", "production").strip().lower()


def _setup_app_insights() -> None:
    conn = os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING")
    if not conn:
        return
    try:  # pragma: no cover - bergantung pada paket opsional
        from azure.monitor.opentelemetry import configure_azure_monitor

        configure_azure_monitor(connection_string=conn)
        logger.info("Application Insights aktif.")
    except Exception as exc:  # noqa: BLE001
        logger.warning("Application Insights gagal diaktifkan: %s", exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    _setup_app_insights()
    logger.info("Server siap (mode=%s, debug=%s)", os.getenv("DATA_SOURCE", "dummy"), DEBUG)
    yield


app = FastAPI(
    title="API Dashboard Prediksi Volatilitas IHSG",
    version=VERSI,
    lifespan=lifespan,
    docs_url="/api/docs" if DEBUG else None,
    redoc_url=None,
)

# CORS hanya untuk pengembangan lokal; di produksi frontend satu origin.
if LINGKUNGAN in {"development", "dev", "local"} or _env_bool("ALLOW_CORS", False):
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )


# ---------------------------------------------------------------------------
# Utilitas respons
# ---------------------------------------------------------------------------


def _angka(nilai: Any) -> float | None:
    if nilai is None:
        return None
    try:
        hasil = float(nilai)
    except (TypeError, ValueError):
        return None
    if math.isnan(hasil) or math.isinf(hasil):
        return None
    return hasil


def _iso(nilai: Any) -> str | None:
    if nilai is None or nilai is pd.NaT:
        return None
    if isinstance(nilai, pd.Timestamp):
        nilai = nilai.to_pydatetime()
    if isinstance(nilai, datetime):
        return nilai.isoformat()
    return str(nilai)


def _meta_dataset(dataset) -> dict[str, Any]:
    return {
        "mode": dataset.sumber,
        "skema": dataset.meta.get("skema"),
        "terakhir_diperbarui": _iso(dataset.last_modified or dataset.dibuat_pada),
        "dibuat_pada": _iso(dataset.dibuat_pada),
        "jumlah_baris": int(len(dataset.frame)),
        "ada_volume": bool(dataset.meta.get("ada_volume")),
        "ada_forecast": bool(dataset.meta.get("ada_forecast")),
        "ada_band": bool(dataset.meta.get("ada_band")),
        "evaluasi_baris": int(dataset.meta.get("evaluasi_baris") or 0),
        "vol_forecast_baris": int(dataset.meta.get("vol_forecast_baris") or 0),
        "peringatan": dataset.peringatan,
    }


def _galat(pesan: str, kode: str, status: int = 503, detail: str | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"ok": False, "error": {"kode": kode, "pesan": pesan, "detail": detail}},
    )


def _rekor(frame: pd.DataFrame | None) -> list[dict[str, Any]]:
    """DataFrame -> list of dict yang aman untuk JSON."""
    if frame is None or frame.empty:
        return []
    return _json_aman(frame.to_dict(orient="records"))


def _ringkas_regime(frame: pd.DataFrame | None) -> dict[str, Any] | None:
    if frame is None or frame.empty:
        return None
    if not {"predicted_high", "actual_high"}.issubset(frame.columns):
        return None

    prediksi = frame["predicted_high"].astype(bool)
    aktual = frame["actual_high"].astype(bool)
    tp = int((prediksi & aktual).sum())
    fp = int((prediksi & ~aktual).sum())
    fn = int((~prediksi & aktual).sum())
    tn = int((~prediksi & ~aktual).sum())
    total = tp + fp + fn + tn
    benar = tp + tn

    periode = None
    if "date" in frame.columns and not frame["date"].dropna().empty:
        tanggal = pd.to_datetime(frame["date"], errors="coerce").dropna()
        if not tanggal.empty:
            periode = {
                "mulai": tanggal.min().date().isoformat(),
                "selesai": tanggal.max().date().isoformat(),
            }

    return {
        "jumlah": total,
        "benar": benar,
        "salah": total - benar,
        "akurasi": round(benar / total * 100, 2) if total else None,
        "presisi": round(tp / (tp + fp) * 100, 2) if (tp + fp) else None,
        "recall": round(tp / (tp + fn) * 100, 2) if (tp + fn) else None,
        "confusion": {"tp": tp, "fp": fp, "fn": fn, "tn": tn},
        "periode": periode,
    }


def _as_of(frame: pd.DataFrame | None) -> str | None:
    if frame is None or frame.empty or "as_of" not in frame.columns:
        return None
    nilai = frame["as_of"].dropna().astype(str)
    return nilai.max() if not nilai.empty else None


# ---------------------------------------------------------------------------
# Utilitas volatilitas
# ---------------------------------------------------------------------------

HARI_BURSA = 252


def _sigma_harian(varians: float | None) -> float | None:
    if varians is None or varians < 0:
        return None
    return math.sqrt(varians)


def _sigma_tahunan(sigma_harian: float | None) -> float | None:
    if sigma_harian is None:
        return None
    return sigma_harian * math.sqrt(HARI_BURSA)


def _kandidat_terpilih(dataset) -> dict[str, Any] | None:
    """Baris kandidat model terpilih (atau QLIKE validasi terbaik)."""
    frame = dataset.candidates
    if frame is None or frame.empty:
        return None
    data = frame.copy()
    if "selected" in data.columns:
        dipilih = data[data["selected"].fillna(False).astype(bool)]
        if not dipilih.empty:
            return _json_aman(dipilih.iloc[0].to_dict())
    if "val_qlike" in data.columns:
        data = data.sort_values("val_qlike", ascending=True)
    return _json_aman(data.iloc[0].to_dict())


def _model_metrik(dataset, kandidat: dict[str, Any] | None = None) -> str | None:
    """Nama model yang benar-benar ada di tabel metrics Gold."""
    kandidat = kandidat or {}
    nama = (dataset.forecast or {}).get("model") or dataset.evaluation_meta.get("model")
    metrik = dataset.metrics_table
    if metrik is not None and not metrik.empty and "model" in metrik.columns:
        tersedia = {str(nilai).lower() for nilai in metrik["model"].dropna().unique()}
        for calon in (nama, kandidat.get("model")):
            if calon and str(calon).lower() in tersedia:
                return str(calon)
        return str(metrik["model"].dropna().iloc[0]) if tersedia else None
    return str(nama) if nama else (str(kandidat["model"]) if kandidat.get("model") else None)


def _validasi_rentang(nilai: str) -> tuple[str | None, JSONResponse | None]:
    rentang = (nilai or "").strip()
    if rentang.lower() == "all":
        return "all", None
    if rentang.upper() in RENTANG_VALID:
        return rentang.upper(), None
    return None, _galat(
        f"Rentang {nilai!r} tidak dikenal.",
        "rentang_tidak_valid",
        400,
        "Gunakan salah satu: 1M, 3M, 6M, 1Y, all.",
    )


@app.exception_handler(DataSourceError)
async def _handler_sumber(_: Request, exc: DataSourceError) -> JSONResponse:
    return _galat(exc.pesan, exc.kode, 503, exc.detail)


@app.exception_handler(AuthError)
async def _handler_auth(_: Request, exc: AuthError) -> JSONResponse:
    return _galat(exc.pesan, exc.kode, exc.status, exc.detail)


@app.exception_handler(jobs.JobError)
async def _handler_job(_: Request, exc: jobs.JobError) -> JSONResponse:
    return _galat(exc.pesan, exc.kode, exc.status, exc.detail)


@app.exception_handler(Exception)
async def _handler_umum(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Kesalahan tak terduga")
    return _galat(
        "Terjadi kesalahan internal pada server.",
        "internal",
        500,
        f"{type(exc).__name__}: {exc}",
    )


# ---------------------------------------------------------------------------
# Health & refresh
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health() -> dict[str, Any]:
    ds = sumber()
    try:
        dataset = ds.get_dataset()
    except DataSourceError as exc:
        dataset = None
        data_info = {"status": "error", "pesan": exc.pesan, "detail": exc.detail}
    except Exception as exc:  # noqa: BLE001
        dataset = None
        data_info = {"status": "error", "pesan": "Gagal memuat data.", "detail": str(exc)}
    else:
        data_info = {
            "status": "ok",
            "skema": dataset.meta.get("skema"),
            "jumlah_baris": int(len(dataset.frame)),
            "terakhir_diperbarui": _iso(dataset.last_modified or dataset.dibuat_pada),
            "tanggal_data_terakhir": _iso(dataset.frame["date"].max()),
            "umur_cache_detik": int((datetime.now(timezone.utc) - dataset.dibuat_pada).total_seconds()),
        }

    storage_ok, storage_pesan = ds.cek_storage()
    status = "ok" if storage_ok and dataset is not None else "degraded"
    return {
        "ok": True,
        "status": status,
        "waktu_server": _iso(datetime.now(timezone.utc)),
        "versi": VERSI,
        "mode": ds.mode,
        "debug": DEBUG,
        "cache_ttl_detik": getattr(ds, "ttl", None),
        "storage": {"status": "ok" if storage_ok else "error", "pesan": storage_pesan},
        "data": data_info,
    }


@app.post("/api/refresh")
def refresh() -> dict[str, Any]:
    ds = sumber()
    dataset = ds.refresh()
    if hasattr(ds, "get_layers"):
        try:
            ds.get_layers(force=True)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Refresh layer gagal: %s", exc)
    return {
        "ok": True,
        "pesan": "Cache dimuat ulang.",
        "mode": ds.mode,
        "jumlah_baris": int(len(dataset.frame)),
        "terakhir_diperbarui": _iso(dataset.last_modified or dataset.dibuat_pada),
        "waktu": _iso(datetime.now(timezone.utc)),
        "peringatan": dataset.peringatan,
    }


# ---------------------------------------------------------------------------
# Autentikasi operator & trigger pipeline
# ---------------------------------------------------------------------------


class LoginBody(BaseModel):
    username: str
    password: str


class RegisterBody(BaseModel):
    username: str
    password: str


JENIS_PIPELINE = ("inferensi", "retrain")
DESKRIPSI_PIPELINE = {
    "inferensi": "Prediksi volatilitas H1–H7 dan regime risiko",
    "retrain": "Latih kandidat model dan pilih champion",
}


def _ip_klien(request: Request) -> str:
    teruskan = request.headers.get("x-forwarded-for")
    if teruskan:
        return teruskan.split(",")[0].strip()
    return request.client.host if request.client else "tidak-diketahui"


def _env_int(nama: str, bawaan: int) -> int:
    try:
        return int(os.getenv(nama, str(bawaan)) or bawaan)
    except (TypeError, ValueError):
        return bawaan


def _cooldown(jenis: str) -> int:
    nama = "TRIGGER_COOLDOWN_INFERENSI" if jenis == "inferensi" else "TRIGGER_COOLDOWN_RETRAIN"
    return max(0, _env_int(nama, 60 if jenis == "inferensi" else 600))


def _trigger_aktif() -> bool:
    return _env_bool("ENABLE_MANUAL_TRIGGER", False) and auth_aktif() and jobs.siap()


def _detik_iso(nilai: Any) -> float | None:
    if not nilai:
        return None
    try:
        return datetime.fromisoformat(str(nilai).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


@app.post("/api/auth/login")
def auth_login_endpoint(body: LoginBody, request: Request) -> Any:
    ip = _ip_klien(request)
    if not boleh_login(ip):
        return _galat(
            "Terlalu banyak percobaan login. Coba lagi sebentar.",
            "login_dibatasi",
            429,
        )
    try:
        hasil = auth_login(body.username.strip(), body.password)
    except AuthError as exc:
        return _galat(exc.pesan, exc.kode, exc.status, exc.detail)
    logger.info("Login operator %s dari %s", body.username, ip)
    return {"ok": True, **hasil}


@app.get("/api/auth/saya")
def auth_saya(pengguna: dict[str, Any] = Depends(wajib_token)) -> dict[str, Any]:
    return {
        "ok": True,
        "pengguna": {"username": pengguna.get("sub"), "role": pengguna.get("role")},
        "kedaluwarsa": pengguna.get("exp"),
    }


@app.post("/api/auth/register", status_code=201)
def auth_register_endpoint(body: RegisterBody, request: Request) -> Any:
    ip = _ip_klien(request)
    if not boleh_daftar(ip):
        return _galat(
            "Terlalu banyak pendaftaran. Coba lagi sebentar.",
            "daftar_dibatasi",
            429,
        )
    try:
        hasil = daftarkan(body.username, body.password)
    except AuthError as exc:
        return _galat(exc.pesan, exc.kode, exc.status, exc.detail)
    logger.info("Pendaftaran akun %s dari %s", body.username, ip)
    return {"ok": True, **hasil}


@app.get("/api/auth/pending")
def auth_pending(_: dict[str, Any] = Depends(wajib_admin)) -> Any:
    if not users_store.tersedia():
        return _galat(
            "Penyimpanan akun belum dikonfigurasi.",
            "daftar_nonaktif",
            503,
        )
    try:
        akun = users_store.daftar("pending")
    except users_store.StoreError as exc:
        return _galat(exc.pesan, exc.kode, exc.status, exc.detail)
    return {"ok": True, "jumlah": len(akun), "akun": akun}


def _ubah_status_akun(username: str, status: str, admin: dict[str, Any]) -> Any:
    if not users_store.tersedia():
        return _galat(
            "Penyimpanan akun belum dikonfigurasi.",
            "daftar_nonaktif",
            503,
        )
    try:
        akun = users_store.ubah_status(username, status, str(admin.get("sub") or "admin"))
    except users_store.StoreError as exc:
        return _galat(exc.pesan, exc.kode, exc.status, exc.detail)
    logger.info(
        "Akun %s di-%s oleh %s",
        username,
        status,
        admin.get("sub"),
    )
    return {"ok": True, "akun": akun}


@app.post("/api/auth/approve/{username}")
def auth_approve(
    username: str,
    admin: dict[str, Any] = Depends(wajib_admin),
) -> Any:
    return _ubah_status_akun(username, "approved", admin)


@app.post("/api/auth/reject/{username}")
def auth_reject(
    username: str,
    admin: dict[str, Any] = Depends(wajib_admin),
) -> Any:
    return _ubah_status_akun(username, "rejected", admin)


@app.get("/api/pipeline/status")
def pipeline_status() -> dict[str, Any]:
    aktif = _trigger_aktif()
    daftar: list[dict[str, Any]] = []
    sibuk = None

    for jenis in JENIS_PIPELINE:
        info: dict[str, Any] = {
            "jenis": jenis,
            "nama": jobs.nama_job(jenis),
            "deskripsi": DESKRIPSI_PIPELINE[jenis],
            "cooldown": _cooldown(jenis),
            "sisa_cooldown": 0,
            "berjalan": None,
            "terakhir": None,
            "galat": None,
        }
        try:
            eksekusi = jobs.daftar_eksekusi(jenis)
        except jobs.JobError as exc:
            info["galat"] = exc.pesan
            eksekusi = []

        if eksekusi:
            info["terakhir"] = eksekusi[0]
        berjalan = next((item for item in eksekusi if item["berjalan"]), None)
        if berjalan:
            info["berjalan"] = berjalan
            sibuk = sibuk or jenis
        else:
            awal = _detik_iso((info["terakhir"] or {}).get("mulai"))
            if awal is not None:
                info["sisa_cooldown"] = max(0, int(info["cooldown"] - (time.time() - awal)))

        daftar.append(info)

    for info in daftar:
        info["boleh_trigger"] = bool(
            aktif
            and not sibuk
            and not info["berjalan"]
            and info["sisa_cooldown"] == 0
            and not info["galat"]
        )

    return {
        "ok": True,
        "aktif": aktif,
        "sibuk": sibuk,
        "jobs": daftar,
        "waktu": _iso(datetime.now(timezone.utc)),
    }


@app.post("/api/pipeline/{jenis}/jalankan")
def pipeline_jalankan(
    jenis: str,
    request: Request,
    pengguna: dict[str, Any] = Depends(wajib_operator),
) -> Any:
    if jenis not in JENIS_PIPELINE:
        return _galat(
            f"Jenis pipeline {jenis!r} tidak dikenal.",
            "jenis_tidak_valid",
            400,
            "Gunakan inferensi atau retrain.",
        )
    if not _trigger_aktif():
        return _galat(
            "Trigger manual belum diaktifkan di server.",
            "trigger_nonaktif",
            503,
            "Aktifkan ENABLE_MANUAL_TRIGGER, AUTH_SECRET, AUTH_USERS, serta konfigurasi job Azure.",
        )

    for lain in JENIS_PIPELINE:
        try:
            jalan = jobs.berjalan(lain)
        except jobs.JobError as exc:
            return _galat(exc.pesan, exc.kode, exc.status, exc.detail)
        if jalan:
            return _galat(
                f"Pipeline {lain} sedang berjalan ({jalan.get('nama') or 'tanpa nama'}). "
                "Tunggu sampai selesai.",
                "pipeline_sibuk",
                409,
                jalan.get("nama"),
            )

    try:
        terakhir = jobs.daftar_eksekusi(jenis, batas=1)
    except jobs.JobError as exc:
        return _galat(exc.pesan, exc.kode, exc.status, exc.detail)

    if terakhir:
        awal = _detik_iso(terakhir[0].get("mulai"))
        if awal is not None:
            sisa = max(0, int(_cooldown(jenis) - (time.time() - awal)))
            if sisa > 0:
                return _galat(
                    f"Cooldown {jenis}: tunggu {sisa} detik lagi.",
                    "cooldown",
                    429,
                    str(sisa),
                )

    try:
        eksekusi = jobs.mulai(jenis)
    except jobs.JobError as exc:
        return _galat(exc.pesan, exc.kode, exc.status, exc.detail)

    logger.info(
        "Trigger %s oleh %s dari %s: %s",
        jenis,
        pengguna.get("sub"),
        _ip_klien(request),
        eksekusi.get("nama"),
    )
    return {
        "ok": True,
        "jenis": jenis,
        "eksekusi": eksekusi,
        "waktu": _iso(datetime.now(timezone.utc)),
    }


# ---------------------------------------------------------------------------
# Halaman Prediksi
# ---------------------------------------------------------------------------


@app.get("/api/prediksi/ringkasan")
def ringkasan() -> dict[str, Any]:
    ds = sumber()
    dataset = ds.get_dataset()
    frame = dataset.frame

    aktual = frame[frame["actual"].notna()].sort_values("date")
    if aktual.empty:
        return _galat("Belum ada nilai aktual pada data Gold.", "aktual_kosong", 404)

    terakhir = aktual.iloc[-1]
    sebelumnya = aktual.iloc[-2] if len(aktual) >= 2 else None

    masa_depan = frame[(frame["date"] > terakhir["date"]) & frame["prediction"].notna()].sort_values("date")
    if not masa_depan.empty:
        berikut = masa_depan.iloc[0]
        berikut_masa_depan = True
    else:
        tersedia = frame[frame["prediction"].notna()].sort_values("date")
        berikut = tersedia.iloc[-1] if not tersedia.empty else None
        berikut_masa_depan = False

    prediksi = _angka(berikut["prediction"]) if berikut is not None else None
    if berikut is not None and prediksi is None:
        berikut = None

    bawah = _angka(berikut["bawah"]) if berikut is not None and "bawah" in berikut.index else None
    atas = _angka(berikut["atas"]) if berikut is not None and "atas" in berikut.index else None

    perubahan_persen = None
    perubahan_poin = None
    if berikut is not None and prediksi is not None:
        aktual_terakhir = float(terakhir["actual"])
        perubahan_poin = prediksi - aktual_terakhir
        perubahan_persen = (perubahan_poin / aktual_terakhir * 100.0) if aktual_terakhir else None

    harian_persen = None
    harian_poin = None
    if sebelumnya is not None:
        sebelum = float(sebelumnya["actual"])
        harian_poin = float(terakhir["actual"]) - sebelum
        harian_persen = (harian_poin / sebelum * 100.0) if sebelum else None

    info_forecast = dataset.forecast or {}

    return {
        "ok": True,
        "harga_terakhir": _angka(terakhir["actual"]),
        "tanggal_terakhir": _iso(terakhir["date"]),
        "prediksi_berikutnya": prediksi,
        "tanggal_prediksi": _iso(berikut["date"]) if berikut is not None else None,
        "prediksi_masa_depan": berikut_masa_depan,
        "bawah": bawah,
        "atas": atas,
        "perubahan_persen": _angka(perubahan_persen),
        "perubahan_poin": _angka(perubahan_poin),
        "perubahan_harian_persen": _angka(harian_persen),
        "perubahan_harian_poin": _angka(harian_poin),
        "regime": info_forecast.get("regime"),
        "prob_high": _angka(info_forecast.get("prob_high")),
        "model_forecast": info_forecast.get("model"),
        "horizon_forecast": info_forecast.get("horizon"),
        "jumlah_observasi": int(len(aktual)),
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/series")
def series(range: str = Query("1Y", description="1M | 3M | 6M | 1Y | all")) -> Any:
    rentang = range.strip()
    if rentang.lower() == "all":
        rentang = "all"
    elif rentang.upper() in RENTANG_VALID:
        rentang = rentang.upper()
    else:
        return _galat(
            f"Rentang {range!r} tidak dikenal.",
            "rentang_tidak_valid",
            400,
            "Gunakan salah satu: 1M, 3M, 6M, 1Y, all.",
        )

    ds = sumber()
    dataset = ds.get_dataset()
    frame = dataset.frame
    aktual = frame[frame["actual"].notna()]
    if aktual.empty:
        return _galat("Belum ada nilai aktual pada data Gold.", "aktual_kosong", 404)

    terakhir_aktual = aktual["date"].max()
    histori = potong_rentang(frame[frame["date"] <= terakhir_aktual], rentang)

    # Area forecast selalu disertakan (maks 90 titik) agar chart bisa
    # menampilkan proyeksi walau rentang histori pendek.
    masa_depan = frame[(frame["date"] > terakhir_aktual) & frame["prediction"].notna()].sort_values("date")
    masa_depan = masa_depan.head(90)

    gabungan = pd.concat([histori, masa_depan]).drop_duplicates(subset=["date"]).sort_values("date")

    titik: list[dict[str, Any]] = []
    for _, baris in gabungan.iterrows():
        aktual_nilai = _angka(baris["actual"])
        prediksi_nilai = _angka(baris["prediction"])
        volume_nilai = _angka(baris["volume"])
        bawah_nilai = _angka(baris["bawah"]) if "bawah" in baris.index else None
        atas_nilai = _angka(baris["atas"]) if "atas" in baris.index else None
        band = (
            atas_nilai - bawah_nilai
            if atas_nilai is not None and bawah_nilai is not None
            else None
        )
        selisih = (
            aktual_nilai - prediksi_nilai
            if aktual_nilai is not None and prediksi_nilai is not None
            else None
        )
        masa = bool(pd.notna(baris["date"]) and baris["date"] > terakhir_aktual)
        titik.append(
            {
                "tanggal": _iso(baris["date"]),
                "aktual": aktual_nilai,
                "prediksi": prediksi_nilai,
                "forecast": prediksi_nilai if masa else None,
                "bawah": bawah_nilai,
                "atas": atas_nilai,
                "band": band,
                "selisih": selisih,
                "galat_abs": abs(selisih) if selisih is not None else None,
                "volume": volume_nilai,
                "masa_depan": masa,
            }
        )

    return {
        "ok": True,
        "rentang": rentang,
        "mulai": titik[0]["tanggal"] if titik else None,
        "selesai": titik[-1]["tanggal"] if titik else None,
        "tanggal_aktual_terakhir": _iso(terakhir_aktual),
        "ada_forecast": bool(not masa_depan.empty),
        "ada_volume": bool(dataset.meta.get("ada_volume")),
        "ada_band": bool(dataset.meta.get("ada_band")),
        "titik": titik,
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/volatilitas/ringkasan")
def volatilitas_ringkasan() -> dict[str, Any]:
    """KPI volatilitas H+1, regime risiko, dan QLIKE model terpilih."""
    ds = sumber()
    dataset = ds.get_dataset()

    proyeksi = _rekor(dataset.vol_forecast)
    pertama = proyeksi[0] if proyeksi else None
    kandidat = _kandidat_terpilih(dataset) or {}

    varians_h1 = _angka(kandidat.get("h1_var"))
    if varians_h1 is None:
        varians_h1 = _angka(pertama.get("varians")) if pertama else None

    sigma_h1_harian = _angka(pertama.get("sigma_harian")) if pertama else None
    if sigma_h1_harian is None:
        sigma_h1_harian = _sigma_harian(varians_h1)
    sigma_h1_tahunan = _angka(pertama.get("sigma_tahunan")) if pertama else None
    if sigma_h1_tahunan is None:
        sigma_h1_tahunan = _sigma_tahunan(sigma_h1_harian)

    forecast = dataset.forecast or {}
    regime = (pertama or {}).get("regime") or forecast.get("regime")
    prob_high = _angka((pertama or {}).get("prob_high"))
    if prob_high is None:
        prob_high = _angka(forecast.get("prob_high"))
    model = (
        forecast.get("model")
        or dataset.evaluation_meta.get("model")
        or kandidat.get("model")
    )

    evaluasi = dataset.evaluation
    aktual_terakhir = None
    if evaluasi is not None and not evaluasi.empty:
        urut = evaluasi.sort_values("date")
        aktual_terakhir = urut.iloc[-1]

    realisasi = None
    if aktual_terakhir is not None:
        varians_aktual = _angka(aktual_terakhir["actual"])
        varians_prediksi = _angka(aktual_terakhir["prediction"])
        selisih = (
            varians_aktual - varians_prediksi
            if varians_aktual is not None and varians_prediksi is not None
            else None
        )
        realisasi = {
            "tanggal": _iso(aktual_terakhir["date"]),
            "varians": varians_aktual,
            "prediksi": varians_prediksi,
            "selisih": selisih,
            "galat_abs": abs(selisih) if selisih is not None else None,
            "sigma_harian": _sigma_harian(varians_aktual),
        }

    return {
        "ok": True,
        "tersedia": bool(proyeksi) or realisasi is not None,
        "model": model,
        "regime": regime,
        "prob_high": prob_high,
        "varians_h1": varians_h1,
        "sigma_h1_harian": sigma_h1_harian,
        "sigma_h1_tahunan": sigma_h1_tahunan,
        "qlike_val": _angka(kandidat.get("val_qlike")),
        "qlike_test": _angka(kandidat.get("test_qlike")),
        "persistence": _angka(kandidat.get("persistence")),
        "tanggal_prediksi": pertama.get("date") if pertama else None,
        "horizon": len(proyeksi) or forecast.get("horizon"),
        "realisasi_terakhir": realisasi,
        "proyeksi": proyeksi,
        "regime_evaluasi": _ringkas_regime(dataset.regime_eval),
        "satuan": {
            "varians": "pct2_harian",
            "sigma_harian": "persen",
            "sigma_tahunan": "persen",
        },
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/volatilitas/series")
def volatilitas_series(range: str = Query("1Y", description="1M | 3M | 6M | 1Y | all")) -> Any:
    """Varians aktual vs prediksi (historis) dan jalur volatilitas forward."""
    rentang, galat = _validasi_rentang(range)
    if galat is not None:
        return galat

    ds = sumber()
    dataset = ds.get_dataset()

    titik: list[dict[str, Any]] = []
    terakhir_realisasi = None
    evaluasi = dataset.evaluation
    if evaluasi is not None and not evaluasi.empty:
        urut = evaluasi.sort_values("date")
        terakhir_realisasi = urut["date"].max()
        for _, item in potong_rentang(urut, rentang).iterrows():
            aktual = _angka(item["actual"])
            prediksi = _angka(item["prediction"])
            selisih = (
                aktual - prediksi
                if aktual is not None and prediksi is not None
                else None
            )
            titik.append(
                {
                    "tanggal": _iso(item["date"]),
                    "varians_aktual": aktual,
                    "varians_prediksi": prediksi,
                    "sigma_aktual": _sigma_harian(aktual),
                    "sigma_prediksi": _sigma_harian(prediksi),
                    "selisih": selisih,
                    "galat_abs": abs(selisih) if selisih is not None else None,
                    "masa_depan": False,
                }
            )

    forward = _rekor(dataset.vol_forecast)
    if terakhir_realisasi is not None:
        batas = pd.Timestamp(terakhir_realisasi)
        forward = [
            item for item in forward
            if item.get("date") and pd.Timestamp(item["date"]) > batas
        ]

    for item in forward:
        sigma_harian = _angka(item.get("sigma_harian"))
        sigma_tahunan = _angka(item.get("sigma_tahunan"))
        titik.append(
            {
                "tanggal": item.get("date"),
                "varians_aktual": None,
                "varians_prediksi": None,
                "varians_forward": _angka(item.get("varians")),
                "varians_kumulatif": _angka(item.get("varians_kumulatif")),
                "sigma_forward_harian": sigma_harian,
                "sigma_forward_tahunan": sigma_tahunan,
                "regime": item.get("regime"),
                "prob_high": _angka(item.get("prob_high")),
                "median_harga": _angka(item.get("median")),
                "bawah": _angka(item.get("bawah")),
                "atas": _angka(item.get("atas")),
                "horizon": item.get("horizon"),
                "selisih": None,
                "galat_abs": None,
                "masa_depan": True,
            }
        )

    titik.sort(key=lambda item: str(item["tanggal"]))

    return {
        "ok": True,
        "rentang": rentang,
        "mulai": titik[0]["tanggal"] if titik else None,
        "selesai": titik[-1]["tanggal"] if titik else None,
        "tanggal_aktual_terakhir": _iso(terakhir_realisasi),
        "ada_historis": evaluasi is not None and not evaluasi.empty,
        "ada_forward": bool(forward),
        "model": (dataset.forecast or {}).get("model")
        or dataset.evaluation_meta.get("model"),
        "satuan": "varians",
        "label": "Varians harian (%²)",
        "titik": titik,
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/volatilitas/horizon")
def volatilitas_horizon() -> dict[str, Any]:
    """Varians, sigma tahunan, QLIKE, dan RMSE per horizon H1-H7."""
    ds = sumber()
    dataset = ds.get_dataset()

    proyeksi = _rekor(dataset.vol_forecast)
    kandidat = _kandidat_terpilih(dataset) or {}
    model = _model_metrik(dataset, kandidat)

    hasil: dict[int, dict[str, Any]] = {}
    for item in proyeksi:
        horizon = _angka(item.get("horizon"))
        if horizon is None:
            continue
        baris = hasil.setdefault(int(horizon), {"horizon": int(horizon)})
        baris["varians"] = _angka(item.get("varians"))
        baris["sigma_tahunan"] = _angka(item.get("sigma_tahunan"))
        baris["tanggal"] = item.get("date")
        baris["regime"] = item.get("regime")

    metrik = dataset.metrics_table
    if metrik is not None and not metrik.empty and model:
        data = metrik[
            metrik["model"].astype(str).str.lower() == str(model).lower()
        ]
        for _, item in data.iterrows():
            horizon = _angka(item.get("horizon"))
            if horizon is None:
                continue
            baris = hasil.setdefault(int(horizon), {"horizon": int(horizon)})
            split = str(item.get("split") or "").lower()
            nama_metrik = str(item.get("metric") or "").lower()
            if split and nama_metrik:
                baris[f"{nama_metrik}_{split}"] = _angka(item.get("value"))

    return {
        "ok": True,
        "model": model,
        "as_of": (dataset.forecast or {}).get("as_of"),
        "horizons": [hasil[kunci] for kunci in sorted(hasil)],
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/metrik")
def metrik() -> dict[str, Any]:
    ds = sumber()
    dataset = ds.get_dataset()

    artefak = (dataset.model or {}).get("metrik") or {}
    artefak = {k: v for k, v in artefak.items() if _angka(v) is not None}

    evaluation = dataset.evaluation
    if evaluation is not None and not evaluation.empty:
        dihitung = hitung_metrik(evaluation)
        nilai = {
            "mae": dihitung["mae"],
            "rmse": dihitung["rmse"],
            "mape": dihitung["mape"],
            "r2": dihitung["r2"],
        }
        sumber_metrik = "vol_eval"
        satuan = dataset.evaluation_meta.get("satuan", "varians")
        label = dataset.evaluation_meta.get("label", "Varians (%)")
        model_vol = dataset.evaluation_meta.get("model")
        catatan = (
            "Metrik dihitung dari evaluasi model di Gold (varians aktual vs prediksi), "
            "bukan galat level harga. Harga median adalah turunan dari model volatilitas."
        )
    else:
        dihitung = hitung_metrik(dataset.frame)
        if artefak:
            nilai = {
                "mae": _angka(artefak.get("mae")),
                "rmse": _angka(artefak.get("rmse")),
                "mape": _angka(artefak.get("mape")),
                "r2": _angka(artefak.get("r2")),
            }
            sumber_metrik = "mlartifacts"
            catatan = "Metrik dibaca dari artefak model di container mlartifacts."
        else:
            nilai = {
                "mae": dihitung["mae"],
                "rmse": dihitung["rmse"],
                "mape": dihitung["mape"],
                "r2": dihitung["r2"],
            }
            sumber_metrik = "dihitung" if dihitung["jumlah_observasi"] else "tidak_tersedia"
            catatan = (
                "Metrik dihitung dari kolom aktual vs prediksi Gold."
                if dihitung["jumlah_observasi"]
                else "Metrik belum bisa dihitung: kolom aktual/prediksi belum lengkap."
            )
        satuan = "poin"
        label = "Harga (poin)"
        model_vol = None

    return {
        "ok": True,
        "metrik": nilai,
        "sumber": sumber_metrik,
        "satuan": satuan,
        "label": label,
        "model_volatilitas": model_vol,
        "catatan": catatan,
        "jumlah_observasi": dihitung["jumlah_observasi"],
        "periode": dihitung["periode"],
        "metrik_dihitung": {
            "mae": dihitung["mae"],
            "rmse": dihitung["rmse"],
            "mape": dihitung["mape"],
            "r2": dihitung["r2"],
        },
        "metrik_model": (dataset.model or {}).get("metrik_model"),
        "metrik_mlartifacts": artefak or None,
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/evaluasi")
def evaluasi() -> Any:
    """Evaluasi model per tanggal (mis. varians aktual vs prediksi)."""
    ds = sumber()
    dataset = ds.get_dataset()
    data_eval = dataset.evaluation
    if data_eval is None or data_eval.empty:
        return _galat(
            "Evaluasi model belum tersedia.",
            "evaluasi_kosong",
            404,
            "Tabel vol_eval tidak ditemukan atau belum berisi pasangan aktual/prediksi.",
        )

    titik: list[dict[str, Any]] = []
    for _, item in data_eval.iterrows():
        aktual_nilai = _angka(item["actual"])
        prediksi_nilai = _angka(item["prediction"])
        selisih = (
            aktual_nilai - prediksi_nilai
            if aktual_nilai is not None and prediksi_nilai is not None
            else None
        )
        titik.append(
            {
                "tanggal": _iso(item["date"]),
                "aktual": aktual_nilai,
                "prediksi": prediksi_nilai,
                "selisih": selisih,
                "galat_abs": abs(selisih) if selisih is not None else None,
            }
        )

    return {
        "ok": True,
        "satuan": dataset.evaluation_meta.get("satuan", "varians"),
        "label": dataset.evaluation_meta.get("label", "Varians (%)"),
        "model": dataset.evaluation_meta.get("model"),
        "jumlah": len(titik),
        "titik": titik,
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/tabel")
def tabel(
    page: int = Query(1, ge=1),
    size: int = Query(10, ge=1, le=100),
    jenis: str = Query("harga", description="harga | volatilitas"),
) -> Any:
    jenis = jenis.strip().lower()
    if jenis not in {"harga", "volatilitas"}:
        return _galat(
            f"Jenis tabel {jenis!r} tidak dikenal.",
            "jenis_tidak_valid",
            400,
            "Gunakan harga atau volatilitas.",
        )

    ds = sumber()
    dataset = ds.get_dataset()

    if jenis == "volatilitas":
        frame = dataset.evaluation
        if frame is None or frame.empty:
            return _galat("Evaluasi volatilitas belum tersedia.", "evaluasi_kosong", 404)
        satuan = dataset.evaluation_meta.get("satuan", "varians")
        label = dataset.evaluation_meta.get("label", "Varians (%)")
    else:
        frame = dataset.frame
        # Tabel harga menampilkan baris dengan aktual; forecast ada di kartunya sendiri.
        frame = frame[frame["actual"].notna()]
        satuan = "poin"
        label = "Harga (poin)"

    frame = frame.sort_values("date", ascending=False).reset_index(drop=True)

    total = int(len(frame))
    total_halaman = max(1, math.ceil(total / size))
    halaman = min(page, total_halaman)
    mulai = (halaman - 1) * size
    potongan = frame.iloc[mulai : mulai + size]

    baris = []
    for _, item in potongan.iterrows():
        aktual_nilai = _angka(item["actual"])
        prediksi_nilai = _angka(item["prediction"])
        selisih = (
            aktual_nilai - prediksi_nilai
            if aktual_nilai is not None and prediksi_nilai is not None
            else None
        )
        baris.append(
            {
                "tanggal": _iso(item["date"]),
                "aktual": aktual_nilai,
                "prediksi": prediksi_nilai,
                "selisih": selisih,
                "galat_abs": abs(selisih) if selisih is not None else None,
                "volume": _angka(item["volume"]) if "volume" in item.index else None,
                "bawah": _angka(item["bawah"]) if "bawah" in item.index else None,
                "atas": _angka(item["atas"]) if "atas" in item.index else None,
            }
        )

    return {
        "ok": True,
        "jenis": jenis,
        "satuan": satuan,
        "label": label,
        "halaman": halaman,
        "ukuran": size,
        "total": total,
        "total_halaman": total_halaman,
        "ada_volume": bool(dataset.meta.get("ada_volume")),
        "baris": baris,
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/prediksi/unduh")
def unduh(jenis: str = Query("harga", description="harga | volatilitas")) -> Response:
    jenis = jenis.strip().lower()
    if jenis not in {"harga", "volatilitas"}:
        return _galat(
            f"Jenis unduhan {jenis!r} tidak dikenal.",
            "jenis_tidak_valid",
            400,
            "Gunakan harga atau volatilitas.",
        )

    ds = sumber()
    dataset = ds.get_dataset()
    buffer = io.StringIO()
    penulis = csv.writer(buffer, lineterminator="\n")

    if jenis == "volatilitas":
        frame = dataset.evaluation
        if frame is None or frame.empty:
            return _galat("Evaluasi volatilitas belum tersedia.", "evaluasi_kosong", 404)
        penulis.writerow(["tanggal", "varians_aktual", "varians_prediksi", "selisih", "galat_abs"])
        for _, item in frame.sort_values("date", ascending=False).iterrows():
            aktual_nilai = _angka(item["actual"])
            prediksi_nilai = _angka(item["prediction"])
            selisih = (
                round(aktual_nilai - prediksi_nilai, 4)
                if aktual_nilai is not None and prediksi_nilai is not None
                else ""
            )
            penulis.writerow(
                [
                    item["date"].date().isoformat(),
                    f"{aktual_nilai:.4f}" if aktual_nilai is not None else "",
                    f"{prediksi_nilai:.4f}" if prediksi_nilai is not None else "",
                    selisih,
                    f"{abs(selisih):.4f}" if selisih != "" else "",
                ]
            )
        nama = f"evaluasi-volatilitas-{datetime.now(timezone.utc).date().isoformat()}.csv"
    else:
        frame = dataset.frame.copy()
        frame = frame[frame["actual"].notna() | frame["prediction"].notna()]
        frame = frame.sort_values("date", ascending=False)
        penulis.writerow(
            ["tanggal", "aktual", "prediksi", "selisih", "bawah", "atas", "volume"]
        )
        for _, item in frame.iterrows():
            aktual_nilai = _angka(item["actual"])
            prediksi_nilai = _angka(item["prediction"])
            selisih = (
                round(aktual_nilai - prediksi_nilai, 4)
                if aktual_nilai is not None and prediksi_nilai is not None
                else ""
            )
            penulis.writerow(
                [
                    item["date"].date().isoformat(),
                    f"{aktual_nilai:.2f}" if aktual_nilai is not None else "",
                    f"{prediksi_nilai:.2f}" if prediksi_nilai is not None else "",
                    selisih,
                    f"{_angka(item['bawah']):.2f}"
                    if "bawah" in item.index and _angka(item["bawah"]) is not None
                    else "",
                    f"{_angka(item['atas']):.2f}"
                    if "atas" in item.index and _angka(item["atas"]) is not None
                    else "",
                    f"{_angka(item['volume']):.0f}" if _angka(item["volume"]) is not None else "",
                ]
            )
        nama = f"prediksi-ihsg-{datetime.now(timezone.utc).date().isoformat()}.csv"

    isi = "\ufeff" + buffer.getvalue()  # BOM agar Excel membaca UTF-8 dengan benar.
    return StreamingResponse(
        iter([isi]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{nama}"'},
    )


# ---------------------------------------------------------------------------
# Halaman Sistem
# ---------------------------------------------------------------------------


@app.get("/api/sistem/layers")
def layers() -> Any:
    ds = sumber()
    try:
        status = ds.get_layers()
    except DataSourceError as exc:
        return _galat(exc.pesan, exc.kode, 503, exc.detail)
    return {
        "ok": True,
        "mode": ds.mode,
        "layers": status,
        "meta": _meta_dataset(ds.get_dataset()) if ds.mode == "dummy" else None,
        "waktu": _iso(datetime.now(timezone.utc)),
    }


@app.get("/api/sistem/model")
def model() -> dict[str, Any]:
    ds = sumber()
    dataset = ds.get_dataset()
    info = dataset.model or {
        "tersedia": False,
        "catatan": "Metadata model tidak tersedia. TODO: tulis model.json ke container mlartifacts.",
    }
    return {
        "ok": True,
        "mode": ds.mode,
        "model": info,
        "meta": _meta_dataset(dataset),
    }


@app.get("/api/sistem/evaluasi")
def evaluasi_model() -> dict[str, Any]:
    """Riwayat training, kandidat model, metrik per horizon, regime, dan data quality."""
    ds = sumber()
    dataset = ds.get_dataset()

    runs = dataset.runs
    if runs is not None and not runs.empty:
        runs = runs.copy()
        if "as_of" in runs.columns:
            runs["as_of"] = runs["as_of"].astype(str)
        kunci = [k for k in ("as_of", "stage") if k in runs.columns]
        if kunci:
            runs = runs.sort_values(
                kunci, ascending=[False] + [True] * (len(kunci) - 1)
            )

    candidates = dataset.candidates
    if candidates is not None and not candidates.empty:
        candidates = candidates.copy()
        urut = []
        naik = []
        if "selected" in candidates.columns:
            candidates["_selected"] = candidates["selected"].fillna(False).astype(bool)
            urut.append("_selected")
            naik.append(False)
        if "val_qlike" in candidates.columns:
            urut.append("val_qlike")
            naik.append(True)
        if urut:
            candidates = candidates.sort_values(urut, ascending=naik)
        candidates = candidates.drop(columns=["_selected"], errors="ignore")

    return {
        "ok": True,
        "as_of": _as_of(candidates) or _as_of(runs),
        "model": dataset.model,
        "runs": _rekor(runs),
        "candidates": _rekor(candidates),
        "metrics": _rekor(dataset.metrics_table),
        "regime": _ringkas_regime(dataset.regime_eval),
        "data_quality": _rekor(dataset.data_quality),
        "meta": _meta_dataset(dataset),
    }


# ---------------------------------------------------------------------------
# Debug
# ---------------------------------------------------------------------------


@app.get("/api/debug/schema")
def debug_schema() -> Any:
    if not DEBUG:
        return _galat(
            "Endpoint debug tidak aktif.",
            "debug_nonaktif",
            404,
            "Set env DEBUG=true untuk mengaktifkan /api/debug/schema.",
        )
    ds = sumber()
    try:
        return {"ok": True, **ds.debug_schema()}
    except DataSourceError as exc:
        return _galat(exc.pesan, exc.kode, 503, exc.detail)


# ---------------------------------------------------------------------------
# Static frontend (SPA)
# ---------------------------------------------------------------------------


if (DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"), name="assets")


@app.get("/", include_in_schema=False)
def index() -> Any:
    if (DIST_DIR / "index.html").is_file():
        return FileResponse(DIST_DIR / "index.html")
    return JSONResponse(
        {
            "ok": True,
            "pesan": "Backend berjalan. Build frontend belum ada — jalankan `npm run build` di folder frontend atau akses Vite dev server di port 5173.",
            "docs": "/api/docs" if DEBUG else None,
        }
    )


@app.get("/{jalur:path}", include_in_schema=False)
def spa(jalur: str) -> Any:
    if jalur.startswith("api/"):
        return _galat("Endpoint tidak ditemukan.", "tidak_ditemukan", 404)
    berkas = (DIST_DIR / jalur).resolve()
    if DIST_DIR in berkas.parents and berkas.is_file():
        return FileResponse(berkas)
    if (DIST_DIR / "index.html").is_file():
        return FileResponse(DIST_DIR / "index.html")
    return _galat("Halaman tidak ditemukan.", "tidak_ditemukan", 404)
