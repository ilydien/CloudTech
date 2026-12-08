"""Perhitungan metrik evaluasi dan ekstraksi metrik dari artefak model.

Modul ini sengaja tidak bergantung pada Azure supaya mudah diuji.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

# Alias nama kolom/key JSON yang lazim dipakai untuk tiap metrik.
ALIAS_METRIK: dict[str, tuple[str, ...]] = {
    "mae": ("mae", "mean_absolute_error", "mean_abs_error", "meanabsoluteerror"),
    "rmse": ("rmse", "root_mean_squared_error", "root_mean_square_error", "meansquarederror"),
    "mape": ("mape", "mean_absolute_percentage_error", "mean_abs_percentage_error"),
    "r2": ("r2", "r2_score", "r2score", "r_squared", "rsquared", "koefisien_determinasi"),
}

ALIAS_INFO_MODEL: dict[str, tuple[str, ...]] = {
    "algoritma": ("algorithm", "algoritma", "model_type", "model", "estimator", "model_name"),
    "versi": ("version", "model_version", "versi", "run_version"),
    "tanggal_training": ("trained_at", "training_date", "train_date", "created_at", "tanggal_training"),
    "fitur": ("features", "feature_names", "fitur", "used_features", "input_features"),
    "periode_mulai": ("train_start", "training_start", "period_start", "start_date", "periode_mulai"),
    "periode_selesai": ("train_end", "training_end", "period_end", "end_date", "periode_selesai"),
}


def _normalisasi(nama: Any) -> str:
    teks = str(nama).strip().lower()
    keluaran = []
    for karakter in teks:
        if karakter.isalnum():
            keluaran.append(karakter)
        else:
            keluaran.append("_")
    return "".join(keluaran).strip("_")


def _angka(value: Any) -> float | None:
    """Konversi nilai apa pun menjadi float terbatas, atau None."""
    if value is None or isinstance(value, bool):
        return None
    try:
        hasil = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(hasil) or math.isinf(hasil):
        return None
    return hasil


def hitung_metrik(frame: pd.DataFrame) -> dict[str, Any]:
    """Hitung MAE, RMSE, MAPE, dan R² dari kolom aktual vs prediksi.

    Hanya baris yang memiliki kedua nilai yang dipakai. Nilai yang tidak
    dapat dihitung (mis. pembagi nol) dikembalikan sebagai ``None``.
    """
    kosong = {
        "mae": None,
        "rmse": None,
        "mape": None,
        "r2": None,
        "jumlah_observasi": 0,
        "periode": None,
    }
    if frame is None or frame.empty:
        return kosong

    kolom_wajib = {"date", "actual", "prediction"}
    if not kolom_wajib.issubset(frame.columns):
        return kosong

    data = frame.dropna(subset=["actual", "prediction"])
    if data.empty:
        return kosong

    aktual = data["actual"].to_numpy(dtype=float)
    prediksi = data["prediction"].to_numpy(dtype=float)
    selisih = aktual - prediksi

    mae = float(np.mean(np.abs(selisih)))
    rmse = float(np.sqrt(np.mean(np.square(selisih))))

    # MAPE hanya valid untuk nilai aktual yang tidak nol.
    masker = aktual != 0
    mape = float(np.mean(np.abs(selisih[masker] / aktual[masker])) * 100.0) if masker.any() else None

    # R² butuh variasi pada data aktual.
    ss_res = float(np.sum(np.square(selisih)))
    ss_tot = float(np.sum(np.square(aktual - np.mean(aktual))))
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 0 else None

    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "mape": round(mape, 4) if mape is not None else None,
        "r2": round(r2, 4) if r2 is not None else None,
        "jumlah_observasi": int(len(data)),
        "periode": {
            "mulai": data["date"].min().date().isoformat(),
            "selesai": data["date"].max().date().isoformat(),
        },
    }


def _telusuri(obj: Any, hasil: dict[str, Any], kedalaman: int = 0) -> None:
    """Telusuri struktur JSON secara rekursif dan kumpulkan nilai yang cocok."""
    if kedalaman > 8:
        return
    if isinstance(obj, dict):
        for key, value in obj.items():
            kunci = _normalisasi(key)
            for nama_metrik, alias in ALIAS_METRIK.items():
                if nama_metrik in hasil:
                    continue
                if kunci in alias:
                    angka = _angka(value)
                    if angka is not None:
                        hasil[nama_metrik] = angka
            for nama_info, alias in ALIAS_INFO_MODEL.items():
                if nama_info in hasil:
                    continue
                if kunci not in alias:
                    continue
                # "fitur" boleh berupa list; field lain hanya skalar.
                if isinstance(value, dict):
                    continue
                if isinstance(value, (list, tuple)) and nama_info != "fitur":
                    continue
                hasil[nama_info] = value
            _telusuri(value, hasil, kedalaman + 1)
    elif isinstance(obj, (list, tuple)):
        for item in obj[:50]:
            _telusuri(item, hasil, kedalaman + 1)


def ekstrak_metrik(obj: Any) -> dict[str, float]:
    """Ambil metrik (mae/rmse/mape/r2) dari JSON/CSV yang sudah di-parse."""
    hasil: dict[str, Any] = {}
    _telusuri(obj, hasil)
    return {k: hasil[k] for k in ("mae", "rmse", "mape", "r2") if _angka(hasil.get(k)) is not None}


def ekstrak_info_model(obj: Any) -> dict[str, Any]:
    """Ambil metadata model (algoritma, versi, periode latih, fitur)."""
    hasil: dict[str, Any] = {}
    _telusuri(obj, hasil)

    info: dict[str, Any] = {}
    if isinstance(hasil.get("algoritma"), str):
        info["algoritma"] = hasil["algoritma"]
    for kunci in ("versi", "tanggal_training"):
        nilai = hasil.get(kunci)
        if isinstance(nilai, (str, int, float)):
            info[kunci] = str(nilai)

    fitur = hasil.get("fitur")
    if isinstance(fitur, (list, tuple)):
        info["fitur"] = [str(item) for item in fitur][:50]
    elif isinstance(fitur, str):
        info["fitur"] = [bagian.strip() for bagian in fitur.split(",") if bagian.strip()][:50]

    if hasil.get("periode_mulai") or hasil.get("periode_selesai"):
        info["periode_latih"] = {
            "mulai": str(hasil.get("periode_mulai") or "") or None,
            "selesai": str(hasil.get("periode_selesai") or "") or None,
        }
    return info
