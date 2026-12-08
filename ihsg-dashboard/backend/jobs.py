"""Mulai dan pantau eksekusi Azure Container Apps Job lewat ARM.

Semua panggilan memakai kredensial managed identity (atau `az login` saat lokal),
dengan role minimum "Container Apps Jobs Operator" pada scope job.
"""

from __future__ import annotations

import os
import threading
import time
from datetime import datetime
from typing import Any
from urllib.parse import quote

import httpx
from azure.identity import DefaultAzureCredential

ARM = "https://management.azure.com"
API_VERSION = "2024-03-01"
CAKUPAN = "https://management.azure.com/.default"

STATUS_BERJALAN = {"running", "processing", "pending", "starting", "queued"}

_token_cache: dict[str, Any] = {"nilai": None, "kedaluwarsa": 0.0}
_lock = threading.Lock()


class JobError(Exception):
    def __init__(self, pesan: str, kode: str = "arm_gagal", status: int = 502, detail: str | None = None):
        super().__init__(pesan)
        self.pesan = pesan
        self.kode = kode
        self.status = status
        self.detail = detail


def _env(nama: str, bawaan: str | None = None) -> str | None:
    nilai = os.getenv(nama)
    if nilai is None:
        return bawaan
    nilai = nilai.strip()
    return nilai or bawaan


def konfigurasi() -> dict[str, str | None]:
    return {
        "subscription": _env("AZURE_SUBSCRIPTION_ID"),
        "resource_group": _env("AZURE_RESOURCE_GROUP"),
        "inferensi": _env("AZURE_JOB_INFERENSI", "job-ihsg-daily"),
        "retrain": _env("AZURE_JOB_RETRAIN", "job-ihsg-weekly"),
    }


def siap() -> bool:
    cfg = konfigurasi()
    return bool(cfg["subscription"] and cfg["resource_group"] and cfg["inferensi"] and cfg["retrain"])


def nama_job(jenis: str) -> str:
    cfg = konfigurasi()
    if jenis == "inferensi":
        return str(cfg["inferensi"])
    if jenis == "retrain":
        return str(cfg["retrain"])
    raise JobError(f"Jenis pipeline {jenis!r} tidak dikenal.", "jenis_tidak_valid", 400)


def _token() -> str:
    with _lock:
        sekarang = time.time()
        if _token_cache["nilai"] and _token_cache["kedaluwarsa"] - sekarang > 120:
            return str(_token_cache["nilai"])
        try:
            kredensial = DefaultAzureCredential(exclude_interactive_browser_credential=True)
            hasil = kredensial.get_token(CAKUPAN)
        except Exception as exc:  # noqa: BLE001
            raise JobError(
                "Gagal mendapatkan kredensial Azure untuk menjalankan job.",
                "kredensial_gagal",
                503,
                f"{type(exc).__name__}: {exc}",
            ) from exc
        _token_cache["nilai"] = hasil.token
        _token_cache["kedaluwarsa"] = float(hasil.expires_on)
        return str(hasil.token)


def _panggil(method: str, url: str) -> dict[str, Any]:
    try:
        respons = httpx.request(
            method,
            url,
            headers={"Authorization": f"Bearer {_token()}", "Accept": "application/json"},
            timeout=30.0,
        )
    except JobError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise JobError(
            "Tidak dapat menghubungi Azure Resource Manager.",
            "arm_tidak_terjangkau",
            502,
            f"{type(exc).__name__}: {exc}",
        ) from exc

    if respons.status_code == 403:
        raise JobError(
            "Identity dashboard tidak punya izin menjalankan job ini.",
            "arm_terlarang",
            403,
            respons.text[:600],
        )
    if respons.status_code >= 400:
        raise JobError(
            f"Azure menolak permintaan (HTTP {respons.status_code}).",
            "arm_gagal",
            502,
            respons.text[:600],
        )
    if not respons.content:
        return {}
    try:
        return respons.json()
    except ValueError:
        return {}


def _url_job(job: str, aksi: str = "") -> str:
    cfg = konfigurasi()
    dasar = (
        f"{ARM}/subscriptions/{cfg['subscription']}/resourceGroups/{cfg['resource_group']}"
        f"/providers/Microsoft.App/jobs/{quote(job, safe='')}"
    )
    return f"{dasar}{aksi}?api-version={API_VERSION}"


def _detik(teks: Any) -> float | None:
    if not teks:
        return None
    try:
        nilai = str(teks).replace("Z", "+00:00")
        return datetime.fromisoformat(nilai).timestamp()
    except ValueError:
        return None


def _normalisasi(item: dict[str, Any]) -> dict[str, Any]:
    properti = item.get("properties") or {}
    mulai = properti.get("startTime")
    selesai = properti.get("endTime")
    awal = _detik(mulai)
    akhir = _detik(selesai)
    durasi = round(akhir - awal, 1) if awal is not None and akhir is not None else None
    return {
        "nama": item.get("name"),
        "status": properti.get("status"),
        "mulai": mulai,
        "selesai": selesai,
        "durasi_detik": durasi,
        "berjalan": str(properti.get("status") or "").lower() in STATUS_BERJALAN,
    }


def mulai(jenis: str) -> dict[str, Any]:
    job = nama_job(jenis)
    data = _panggil("POST", _url_job(job, "/start"))
    hasil = _normalisasi(data) if data else {
        "nama": None,
        "status": None,
        "mulai": None,
        "selesai": None,
        "durasi_detik": None,
        "berjalan": True,
    }
    if not hasil.get("status"):
        hasil["status"] = "Running"
    if hasil.get("selesai") is None:
        hasil["berjalan"] = True
    return hasil


def daftar_eksekusi(jenis: str, batas: int = 5) -> list[dict[str, Any]]:
    job = nama_job(jenis)
    data = _panggil("GET", _url_job(job, "/executions"))
    nilai = data.get("value") if isinstance(data, dict) else None
    if not isinstance(nilai, list):
        return []
    hasil = [_normalisasi(item) for item in nilai if isinstance(item, dict)]
    hasil.sort(key=lambda item: _detik(item.get("mulai")) or 0.0, reverse=True)
    return hasil[:batas]


def berjalan(jenis: str) -> dict[str, Any] | None:
    return next((item for item in daftar_eksekusi(jenis) if item["berjalan"]), None)
