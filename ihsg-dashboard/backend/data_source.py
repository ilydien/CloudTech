"""Abstraksi sumber data dashboard IHSG.

Dua implementasi dipilih lewat env ``DATA_SOURCE``:

* ``dummy``  : data IHSG sintetis (random walk) untuk pengembangan UI.
* ``azure``  : membaca layer Gold (Parquet) dari Azure Blob Storage.

Prinsip penting:

* Kode *schema-agnostic*: nama kolom dideteksi otomatis dan bisa dipaksa
  lewat env ``COL_DATE``, ``COL_ACTUAL``, ``COL_PRED``, ``COL_VOLUME``.
* Semua kegagalan dibungkus :class:`DataSourceError` agar API mengembalikan
  pesan yang ramah pengguna, bukan stack trace.
* Hasil dibaca disimpan di cache memori dengan TTL (default 5 menit).
"""

from __future__ import annotations

import io
import json
import logging
import math
import os
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Iterable

import numpy as np
import pandas as pd

from metrics import ekstrak_info_model, ekstrak_metrik

logger = logging.getLogger("ihsg.data_source")

RENTANG_VALID = ("1M", "3M", "6M", "1Y", "all")
KONTAINER_LAYER = (
    ("bronze", "Bronze"),
    ("silver", "Silver"),
    ("gold", "Gold"),
    ("mlartifacts", "ML Artifacts"),
)

try:  # Azure opsional agar mode dummy tetap jalan tanpa dependensi Azure.
    from azure.identity import DefaultAzureCredential
    from azure.storage.blob import BlobServiceClient

    AZURE_TERSEDIA = True
except Exception:  # pragma: no cover - hanya terjadi jika paket belum terpasang
    AZURE_TERSEDIA = False
    BlobServiceClient = None  # type: ignore[assignment]
    DefaultAzureCredential = None  # type: ignore[assignment]


# ---------------------------------------------------------------------------
# Utilitas umum
# ---------------------------------------------------------------------------


def env(nama: str, bawaan: str | None = None) -> str | None:
    nilai = os.getenv(nama)
    if nilai is None:
        return bawaan
    nilai = nilai.strip()
    return nilai or bawaan


def env_bool(nama: str, bawaan: bool = False) -> bool:
    nilai = env(nama)
    if nilai is None:
        return bawaan
    return nilai.lower() in {"1", "true", "yes", "ya", "on"}


def env_int(nama: str, bawaan: int) -> int:
    try:
        return int(env(nama, str(bawaan)) or bawaan)
    except (TypeError, ValueError):
        return bawaan


class DataSourceError(Exception):
    """Kesalahan yang aman ditampilkan ke pengguna."""

    def __init__(self, pesan: str, detail: str | None = None, kode: str = "sumber_data"):
        super().__init__(pesan)
        self.pesan = pesan
        self.detail = detail
        self.kode = kode


class _SkemaTidakCocok(Exception):
    """Internal: tabel terstruktur tidak ditemukan, pakai loader generik."""


@dataclass
class Dataset:
    frame: pd.DataFrame
    sumber: str
    last_modified: datetime | None = None
    peringatan: list[str] = field(default_factory=list)
    meta: dict[str, Any] = field(default_factory=dict)
    model: dict[str, Any] = field(default_factory=dict)
    layer_status: list[dict[str, Any]] = field(default_factory=list)
    # Evaluasi model (mis. varians aktual vs prediksi). Kolom: date, actual, prediction.
    evaluation: pd.DataFrame | None = None
    evaluation_meta: dict[str, Any] = field(default_factory=dict)
    # Proyeksi volatilitas per horizon (tabel predictions Gold). Kolom: date,
    # varians, varians_kumulatif, sigma_harian, sigma_tahunan, regime,
    # prob_high, median, bawah, atas, horizon.
    vol_forecast: pd.DataFrame | None = None
    # Metadata forecast terbaru (as_of, base_date, regime, run_id, dll.).
    forecast: dict[str, Any] = field(default_factory=dict)
    # Tabel pendukung halaman evaluasi (opsional).
    runs: pd.DataFrame | None = None
    candidates: pd.DataFrame | None = None
    metrics_table: pd.DataFrame | None = None
    regime_eval: pd.DataFrame | None = None
    data_quality: pd.DataFrame | None = None
    dibuat_pada: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


def _sekarang() -> datetime:
    return datetime.now(timezone.utc)


def _iso(nilai: Any) -> str | None:
    if nilai is None:
        return None
    if isinstance(nilai, pd.Timestamp):
        nilai = nilai.to_pydatetime()
    if isinstance(nilai, datetime):
        return nilai.isoformat()
    return str(nilai)


def _angka(nilai: Any) -> float | None:
    """Konversi skalar ke float terbatas, atau None."""
    if nilai is None or isinstance(nilai, bool):
        return None
    try:
        hasil = float(nilai)
    except (TypeError, ValueError):
        return None
    if math.isnan(hasil) or math.isinf(hasil):
        return None
    return hasil


def _int_opsional(nilai: Any) -> int | None:
    angka = _angka(nilai)
    return int(angka) if angka is not None else None


def _teks(nilai: Any) -> str | None:
    """String bersih; NaN/None menjadi None."""
    if nilai is None:
        return None
    try:
        if pd.isna(nilai):
            return None
    except (TypeError, ValueError):
        pass
    teks = str(nilai).strip()
    return teks or None


def _norm(nama: Any) -> str:
    teks = str(nama).strip().lower()
    keluaran = [karakter if karakter.isalnum() else "_" for karakter in teks]
    return re.sub(r"_+", "_", "".join(keluaran)).strip("_")


def _cari_nama(kolom: Iterable[str], kandidat: Iterable[str]) -> str | None:
    """Cari nama kolom dari daftar kandidat (persis dulu, lalu substring)."""
    daftar = list(kolom)
    ternormal = {asli: _norm(asli) for asli in daftar}
    for target in kandidat:
        for asli in daftar:
            if ternormal[asli] == target:
                return asli
    for target in kandidat:
        for asli in daftar:
            if target in ternormal[asli]:
                return asli
    return None


# ---------------------------------------------------------------------------
# Deteksi dan normalisasi kolom
# ---------------------------------------------------------------------------

KOLOM_DATE_EXACT = (
    "date",
    "tanggal",
    "datetime",
    "waktu",
    "time",
    "tgl",
    "ds",
    "trade_date",
    "trading_date",
    "period",
    "periode",
)
KOLOM_DATE_POLA = ("date", "tanggal", "waktu", "time", "tgl", "periode")
KOLOM_DATE_KECUALI = ("update", "candidate", "validate", "estimate")

KOLOM_ACTUAL_EXACT = (
    "close",
    "actual",
    "aktual",
    "penutupan",
    "harga",
    "price",
    "close_price",
    "actual_close",
    "nilai_aktual",
    "y_true",
    "y_actual",
)
KOLOM_ACTUAL_POLA = ("close", "actual", "aktual", "penutupan", "harga", "price")

KOLOM_PRED_EXACT = (
    "prediction",
    "prediksi",
    "pred",
    "forecast",
    "yhat",
    "y_pred",
    "predicted",
    "predicted_close",
    "nilai_prediksi",
    "hasil_prediksi",
)
KOLOM_PRED_POLA = ("pred", "forecast", "yhat", "ramalan")

KOLOM_VOLUME_EXACT = ("volume", "vol", "trading_volume", "volume_perdagangan")
KOLOM_VOLUME_POLA = ("volume",)


def _cari_kolom(
    kolom: Iterable[str],
    exact: tuple[str, ...],
    pola: tuple[str, ...],
    terpakai: set[str],
    kecuali: tuple[str, ...] = (),
) -> str | None:
    """Cari kolom: nama persis dulu, baru pencocokan substring."""
    daftar = list(kolom)
    ternormal = {asli: _norm(asli) for asli in daftar}

    for target in exact:
        for asli in daftar:
            if asli in terpakai:
                continue
            if ternormal[asli] == target:
                return asli

    for asli in daftar:
        if asli in terpakai:
            continue
        nama = ternormal[asli]
        if any(buruk in nama for buruk in kecuali):
            continue
        if any(p in nama for p in pola):
            # "volatility" bukan volume.
            if "vol" in pola and "volatil" in nama:
                continue
            return asli
    return None


def deteksi_kolom(frame: pd.DataFrame) -> tuple[dict[str, str | None], list[str]]:
    """Petakan kolom sumber ke skema internal (date/actual/prediction/volume)."""
    peringatan: list[str] = []
    kolom = list(frame.columns)

    def pilih(env_nama: str, exact, pola, terpakai, kecuali=()) -> str | None:
        paksaan = env(env_nama)
        if paksaan:
            if paksaan in frame.columns:
                return paksaan
            peringatan.append(
                f"Env {env_nama}={paksaan!r} tidak ditemukan pada file Gold; deteksi otomatis dipakai."
            )
        return _cari_kolom(kolom, exact, pola, terpakai, kecuali)

    terpakai: set[str] = set()
    peta: dict[str, str | None] = {}

    peta["date"] = pilih("COL_DATE", KOLOM_DATE_EXACT, KOLOM_DATE_POLA, terpakai, KOLOM_DATE_KECUALI)
    if peta["date"] is None:
        # Fallback: kolom bertipe datetime.
        for asli in kolom:
            if asli not in terpakai and pd.api.types.is_datetime64_any_dtype(frame[asli]):
                peta["date"] = asli
                break
    if peta["date"]:
        terpakai.add(peta["date"])

    peta["actual"] = pilih("COL_ACTUAL", KOLOM_ACTUAL_EXACT, KOLOM_ACTUAL_POLA, terpakai)
    if peta["actual"]:
        terpakai.add(peta["actual"])

    peta["prediction"] = pilih("COL_PRED", KOLOM_PRED_EXACT, KOLOM_PRED_POLA, terpakai)
    if peta["prediction"]:
        terpakai.add(peta["prediction"])

    peta["volume"] = pilih("COL_VOLUME", KOLOM_VOLUME_EXACT, KOLOM_VOLUME_POLA, terpakai)
    if peta["volume"]:
        terpakai.add(peta["volume"])

    if peta["date"] is None:
        raise DataSourceError(
            "Kolom tanggal tidak ditemukan pada file Gold.",
            detail=(
                "Kolom yang tersedia: "
                + ", ".join(map(str, kolom))
                + ". Set env COL_DATE untuk menunjuk kolom tanggal secara manual."
            ),
            kode="kolom_tanggal",
        )
    if peta["actual"] is None:
        raise DataSourceError(
            "Kolom harga aktual tidak ditemukan pada file Gold.",
            detail=(
                "Kolom yang tersedia: "
                + ", ".join(map(str, kolom))
                + ". Set env COL_ACTUAL untuk menunjuk kolom aktual secara manual."
            ),
            kode="kolom_aktual",
        )
    if peta["prediction"] is None:
        peringatan.append(
            "Kolom prediksi tidak terdeteksi. Grafik prediksi dan metrik model akan kosong; "
            "set env COL_PRED bila nama kolomnya berbeda."
        )
    if peta["volume"] is None:
        peringatan.append("Kolom volume tidak terdeteksi; grafik volume disembunyikan.")

    return peta, peringatan


_POLA_RIBU = re.compile(r"^-?\d{1,3}(\.\d{3})+(,\d+)?$")
_POLA_KOMA = re.compile(r"^-?\d+,\d+$")


def _ke_angka(kolom: pd.Series) -> pd.Series:
    """Konversi kolom ke float, mendukung format Indonesia (1.234,56)."""
    if pd.api.types.is_numeric_dtype(kolom):
        return pd.to_numeric(kolom, errors="coerce")

    teks = kolom.astype(str).str.strip()
    teks = teks.replace({"": None, "nan": None, "None": None, "-": None, "null": None})

    contoh = teks.dropna().head(200)
    if not contoh.empty:
        rasio_ribu = contoh.str.match(_POLA_RIBU).mean()
        rasio_koma = contoh.str.match(_POLA_KOMA).mean()
        if rasio_ribu > 0.5:
            teks = teks.str.replace(".", "", regex=False).str.replace(",", ".", regex=False)
        elif rasio_koma > 0.5:
            teks = teks.str.replace(",", ".", regex=False)
        else:
            teks = teks.str.replace(",", "", regex=False)
    return pd.to_numeric(teks, errors="coerce")


def _ke_datetime(kolom: pd.Series) -> pd.Series:
    hasil = pd.to_datetime(kolom, errors="coerce", utc=True)
    if isinstance(hasil.dtype, pd.DatetimeTZDtype):
        hasil = hasil.dt.tz_convert(None)
    return hasil


def _nilai_terakhir(seri: pd.Series) -> Any:
    bersih = seri.dropna()
    return bersih.iloc[-1] if not bersih.empty else np.nan


def normalisasi_frame(frame: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, str | None], list[str]]:
    """Ubah DataFrame mentah menjadi skema internal yang rapi."""
    if frame is None or frame.empty:
        raise DataSourceError("File Gold terbaca, tetapi tidak memiliki baris data.", kode="data_kosong")

    peta, peringatan = deteksi_kolom(frame)

    hasil = pd.DataFrame(index=frame.index)
    hasil["date"] = _ke_datetime(frame[peta["date"]])
    hasil["actual"] = _ke_angka(frame[peta["actual"]])
    hasil["prediction"] = (
        _ke_angka(frame[peta["prediction"]]) if peta["prediction"] else np.nan
    )
    hasil["volume"] = _ke_angka(frame[peta["volume"]]) if peta["volume"] else np.nan

    jumlah_awal = len(hasil)
    hasil = hasil[hasil["date"].notna()]
    if hasil.empty:
        raise DataSourceError(
            "Tidak ada tanggal valid pada file Gold.",
            detail=f"Kolom {peta['date']!r} tidak bisa diubah menjadi tanggal.",
            kode="tanggal_tidak_valid",
        )

    # Baris tanpa aktual DAN prediksi tidak berguna untuk dashboard.
    hasil = hasil[hasil["actual"].notna() | hasil["prediction"].notna()]
    dibuang = jumlah_awal - len(hasil)
    if dibuang > 0:
        peringatan.append(f"{dibuang} baris tanpa nilai aktual maupun prediksi diabaikan.")

    hasil = hasil.sort_values("date")

    # Tanggal duplikat: ambil nilai valid terakhir per kolom.
    hasil = (
        hasil.groupby("date", as_index=False)
        .agg(
            actual=("actual", _nilai_terakhir),
            prediction=("prediction", _nilai_terakhir),
            volume=("volume", _nilai_terakhir),
        )
        .sort_values("date")
        .reset_index(drop=True)
    )

    if hasil["actual"].notna().sum() == 0:
        raise DataSourceError(
            "Semua nilai aktual kosong setelah konversi angka.",
            detail="Periksa format angka pada kolom aktual atau set COL_ACTUAL.",
            kode="aktual_kosong",
        )

    return hasil, peta, peringatan


def potong_rentang(frame: pd.DataFrame, rentang: str) -> pd.DataFrame:
    """Potong data berdasarkan rentang relatif terhadap tanggal terakhir."""
    if frame.empty or rentang == "all":
        return frame
    bulan = {"1M": 1, "3M": 3, "6M": 6, "1Y": 12}[rentang]
    akhir = frame["date"].max()
    return frame[frame["date"] >= akhir - pd.DateOffset(months=bulan)]


def _frame_volatilitas(mentah: pd.DataFrame, k_tgl: str) -> pd.DataFrame | None:
    """Ambil jalur proyeksi volatilitas dari tabel predictions Gold.

    Kolom yang dikenali mengikuti pipeline saat ini:
    ``forecast_variance_pct2``, ``forecast_volatility_pct``,
    ``cumulative_variance_pct2``, ``annualized_volatility_pct``,
    ``risk_regime``, ``prob_high``, ``median_close_price``, ``horizon_step``.
    Bila kolom turunan tidak ada, nilainya diturunkan dari yang tersedia.
    """
    if mentah is None or mentah.empty or k_tgl not in mentah.columns:
        return None

    def kolom(*kandidat: str) -> str | None:
        return _cari_nama(mentah.columns, list(kandidat))

    k_var = kolom("forecast_variance_pct2", "forecast_variance", "predicted_var")
    k_kum = kolom("cumulative_variance_pct2", "cumulative_variance")
    k_sig = kolom("forecast_volatility_pct", "forecast_volatility", "sigma_harian")
    k_sig_tah = kolom("annualized_volatility_pct", "annualized_volatility")
    k_reg = kolom("risk_regime", "regime")
    k_prob = kolom("prob_high")
    k_med = kolom("median_close_price", "median_close")
    k_bawah = kolom("price_interval_low", "bawah", "lower")
    k_atas = kolom("price_interval_high", "atas", "upper")
    k_horizon = kolom("horizon_step", "horizon")
    k_base = kolom("base_date")

    hasil = pd.DataFrame({"date": _ke_datetime(mentah[k_tgl])})

    def ambil(nama_kolom: str | None) -> pd.Series:
        return _ke_angka(mentah[nama_kolom]) if nama_kolom else pd.Series(np.nan, index=mentah.index)

    varians = ambil(k_var)
    sigma = ambil(k_sig)
    if varians.isna().all() and not sigma.isna().all():
        varians = sigma**2
    if sigma.isna().all() and not varians.isna().all():
        sigma = np.sqrt(varians.clip(lower=0))

    hasil["varians"] = varians
    hasil["sigma_harian"] = sigma
    hasil["sigma_tahunan"] = (
        ambil(k_sig_tah)
        if k_sig_tah
        else np.sqrt(hasil["varians"].clip(lower=0) * 252.0)
    )
    hasil["varians_kumulatif"] = ambil(k_kum) if k_kum else np.nan
    hasil["regime"] = mentah[k_reg].map(_teks) if k_reg else None
    hasil["prob_high"] = ambil(k_prob)
    hasil["median"] = ambil(k_med)
    hasil["bawah"] = ambil(k_bawah)
    hasil["atas"] = ambil(k_atas)
    hasil["horizon"] = ambil(k_horizon)
    hasil["base_date"] = _ke_datetime(mentah[k_base]) if k_base else pd.NaT

    hasil = hasil[hasil["date"].notna()]
    hasil = hasil[hasil["varians"].notna() | hasil["sigma_harian"].notna()]
    if hasil.empty:
        return None

    hasil = hasil.sort_values("date")
    if hasil["varians_kumulatif"].isna().all():
        hasil["varians_kumulatif"] = hasil["varians"].clip(lower=0).cumsum()
    agregat = {
        nama: (nama, _nilai_terakhir)
        for nama in (
            "varians",
            "sigma_harian",
            "sigma_tahunan",
            "varians_kumulatif",
            "regime",
            "prob_high",
            "median",
            "bawah",
            "atas",
            "horizon",
            "base_date",
        )
    }
    return hasil.groupby("date", as_index=False).agg(**agregat).sort_values("date").reset_index(drop=True)


# ---------------------------------------------------------------------------
# Implementasi dummy
# ---------------------------------------------------------------------------


class DummyDataSource:
    mode = "dummy"

    def __init__(self, ttl: int = 300):
        self.ttl = max(5, ttl)
        self._lock = threading.RLock()
        self._dataset: Dataset | None = None
        self._dataset_at = 0.0

    # -- API publik ---------------------------------------------------------
    def get_dataset(self, force: bool = False) -> Dataset:
        with self._lock:
            if not force and self._dataset and (time.monotonic() - self._dataset_at) < self.ttl:
                return self._dataset
            dataset = self._buat_dataset()
            self._dataset = dataset
            self._dataset_at = time.monotonic()
            return dataset

    def get_layers(self, force: bool = False) -> list[dict[str, Any]]:
        self.get_dataset(force=force)
        sekarang = _sekarang()
        return [
            {
                "nama": "bronze",
                "label": "Bronze",
                "status": "dummy",
                "jumlah_blob": 312,
                "total_ukuran": 48_234_112,
                "terakhir_modifikasi": _iso(sekarang - timedelta(hours=6, minutes=12)),
                "terbatas": False,
                "pesan": "Angka sintetis (mode dummy).",
            },
            {
                "nama": "silver",
                "label": "Silver",
                "status": "dummy",
                "jumlah_blob": 36,
                "total_ukuran": 12_845_004,
                "terakhir_modifikasi": _iso(sekarang - timedelta(hours=5, minutes=40)),
                "terbatas": False,
                "pesan": "Angka sintetis (mode dummy).",
            },
            {
                "nama": "gold",
                "label": "Gold",
                "status": "dummy",
                "jumlah_blob": 4,
                "total_ukuran": 1_284_552,
                "terakhir_modifikasi": _iso(sekarang - timedelta(minutes=35)),
                "terbatas": False,
                "pesan": "Angka sintetis (mode dummy).",
            },
            {
                "nama": "mlartifacts",
                "label": "ML Artifacts",
                "status": "dummy",
                "jumlah_blob": 9,
                "total_ukuran": 6_512_880,
                "terakhir_modifikasi": _iso(sekarang - timedelta(hours=2, minutes=5)),
                "terbatas": False,
                "pesan": "Angka sintetis (mode dummy).",
            },
        ]

    def refresh(self) -> Dataset:
        return self.get_dataset(force=True)

    def cek_storage(self) -> tuple[bool, str | None]:
        return True, "Mode dummy: data sintetis, tanpa koneksi Azure."

    def debug_schema(self) -> dict[str, Any]:
        dataset = self.get_dataset()
        contoh = dataset.frame.head(5).copy()
        contoh["date"] = contoh["date"].dt.strftime("%Y-%m-%d")
        return {
            "mode": self.mode,
            "keterangan": "Mode dummy — skema sintetis, bukan file Gold asli.",
            "file_terpilih": ["dummy://ihsg-sintetis.parquet"],
            "kolom": [{"nama": k, "tipe": str(v)} for k, v in dataset.frame.dtypes.items()],
            "pemetaan": dataset.meta.get("kolom", {}),
            "contoh": _json_aman(contoh.to_dict(orient="records")),
            "peringatan": dataset.peringatan,
            "ada_delta": False,
        }

    # -- Pembuatan data -----------------------------------------------------
    def _buat_dataset(self) -> Dataset:
        rng = np.random.default_rng(20241130)
        akhir = pd.Timestamp.today().normalize() - pd.Timedelta(days=1)
        mulai = akhir - pd.DateOffset(years=3)
        tanggal = pd.bdate_range(mulai, akhir)
        n = len(tanggal)

        level = 6850.0
        harga = np.empty(n)
        for i in range(n):
            guncangan = rng.normal(0.0002, 0.0072)
            # Mean reversion ringan supaya tetap di kisaran 6.000–8.000.
            level *= 1 + guncangan + 0.0015 * (7100.0 - level) / 7100.0
            level = float(np.clip(level, 6050.0, 7950.0))
            harga[i] = level

        aktual = np.round(harga, 2)
        # Prediksi satu langkah ke depan memakai harga kemarin + noise kecil.
        prediksi = np.empty(n)
        prediksi[0] = aktual[0]
        for i in range(1, n):
            prediksi[i] = aktual[i - 1] * (1 + rng.normal(0.0001, 0.0032))
        prediksi = np.round(prediksi, 2)

        volume = np.round(np.clip(rng.lognormal(np.log(1.4e10), 0.45, n), 3.5e9, 6.0e10))

        # 14 hari bursa ke depan untuk area forecast. Band harga dibentuk dari
        # volatilitas harian sintetis agar dashboard volatilitas punya titik
        # forward yang bisa diturunkan (band 95% -> sigma).
        tanggal_depan = pd.bdate_range(akhir + pd.Timedelta(days=1), periods=14)
        level = float(aktual[-1])
        prediksi_depan = []
        for _ in tanggal_depan:
            level *= 1 + rng.normal(0.0004, 0.006)
            prediksi_depan.append(round(level, 2))

        sigma_harian = np.clip(
            0.0065 + 0.0022 * np.sin(np.linspace(0.2, 2.8, len(tanggal_depan)))
            + rng.normal(0, 0.0008, len(tanggal_depan)),
            0.0035,
            0.018,
        )
        bawah_depan = []
        atas_depan = []
        for horizon, (nilai_prediksi, sigma) in enumerate(
            zip(prediksi_depan, sigma_harian), start=1
        ):
            setengah = 1.959963984540054 * sigma * nilai_prediksi * math.sqrt(horizon)
            bawah_depan.append(round(nilai_prediksi - setengah, 2))
            atas_depan.append(round(nilai_prediksi + setengah, 2))

        frame = pd.DataFrame(
            {
                "date": list(tanggal) + list(tanggal_depan),
                "actual": list(aktual) + [np.nan] * len(tanggal_depan),
                "prediction": list(prediksi) + prediksi_depan,
                "volume": list(volume) + [np.nan] * len(tanggal_depan),
                "bawah": [np.nan] * n + bawah_depan,
                "atas": [np.nan] * n + atas_depan,
            }
        )

        vol_forecast = pd.DataFrame(
            {
                "date": list(tanggal_depan),
                "varians": np.round((sigma_harian * 100.0) ** 2, 6),
                "sigma_harian": np.round(sigma_harian * 100.0, 4),
                "sigma_tahunan": np.round(sigma_harian * 100.0 * math.sqrt(252.0), 4),
                "regime": "NORMAL",
                "prob_high": 0.15,
                "median": prediksi_depan,
                "bawah": bawah_depan,
                "atas": atas_depan,
                "horizon": range(1, len(tanggal_depan) + 1),
            }
        )
        vol_forecast["varians_kumulatif"] = vol_forecast["varians"].cumsum().round(6)

        model = {
            "tersedia": True,
            "algoritma": "Random Forest Regressor (dummy)",
            "versi": "1.0.0-dummy",
            "tanggal_training": (akhir - pd.Timedelta(days=2)).isoformat(),
            "periode_latih": {
                "mulai": tanggal[0].date().isoformat(),
                "selesai": (tanggal[-1] - pd.DateOffset(months=1)).date().isoformat(),
            },
            "fitur": [
                "close_lag_1",
                "close_lag_7",
                "ma_20",
                "ma_50",
                "volume_ma_20",
                "rsi_14",
            ],
            "sumber_file": None,
            "metrik": None,
            "catatan": "Metadata model sintetis (mode dummy).",
        }

        # Evaluasi varians sintetis: (return harian)^2 vs prediksi dengan noise.
        histori = frame[frame["actual"].notna()].copy()
        ret = histori["actual"].pct_change() * 100.0
        masker = ret.notna()
        var_aktual = (ret[masker] ** 2).reset_index(drop=True)
        var_pred = (
            var_aktual * (1 + rng.normal(0, 0.25, len(var_aktual)))
        ).clip(lower=0)
        evaluation = pd.DataFrame(
            {
                "date": histori.loc[masker, "date"].reset_index(drop=True),
                "actual": var_aktual,
                "prediction": var_pred,
            }
        ).dropna()

        # Tabel pendukung evaluasi (sintetis, mengikuti skema pipeline).
        as_of = akhir.date().isoformat()
        model_kandidat = {
            "gru": (0.2627, 0.6368, True),
            "har": (0.2775, 0.4876, False),
            "garch": (0.2735, 0.5537, False),
            "ewma": (0.3661, 0.6534, False),
            "hist": (0.3983, 1.0372, False),
        }
        candidates = pd.DataFrame(
            [
                {
                    "as_of": as_of,
                    "run_id": "dummy-run",
                    "model": nama,
                    "val_qlike": val,
                    "test_qlike": test,
                    "h1_var": round(1.2 + i * 0.3, 4),
                    "uncond": 1.121,
                    "persistence": 0.94 if nama == "gru" else 0.0,
                    "selected": dipilih,
                }
                for i, (nama, (val, test, dipilih)) in enumerate(model_kandidat.items())
            ]
        )

        baris_metrik = []
        for nama, (val, test, _) in model_kandidat.items():
            for split, dasar in (("val", val), ("test", test)):
                for horizon in range(1, 8):
                    baris_metrik.append(
                        {
                            "as_of": as_of,
                            "run_id": "dummy-run",
                            "split": split,
                            "model": nama,
                            "metric": "qlike",
                            "horizon": horizon,
                            "value": round(dasar * (1 + 0.02 * horizon), 6),
                        }
                    )
                    baris_metrik.append(
                        {
                            "as_of": as_of,
                            "run_id": "dummy-run",
                            "split": split,
                            "model": nama,
                            "metric": "rmse_vol",
                            "horizon": horizon,
                            "value": round((dasar ** 0.5) * (1 + 0.01 * horizon), 6),
                        }
                    )
        metrics_table = pd.DataFrame(baris_metrik)

        runs = pd.DataFrame(
            [
                {
                    "as_of": as_of,
                    "run_id": "dummy-run",
                    "trigger": "schedule",
                    "stage": "train",
                    "status": "ok",
                    "promoted": True,
                    "val_metric": 0.2627,
                    "test_metric": 0.6368,
                    "duration_s": 7.24,
                    "git_sha": "unknown",
                },
                {
                    "as_of": as_of,
                    "run_id": "dummy-run",
                    "trigger": "schedule",
                    "stage": "predict",
                    "status": "ok",
                    "promoted": False,
                    "val_metric": np.nan,
                    "test_metric": np.nan,
                    "duration_s": 0.2,
                    "git_sha": "unknown",
                },
                {
                    "as_of": (tanggal[-30]).date().isoformat(),
                    "run_id": "dummy-run-lama",
                    "trigger": "schedule",
                    "stage": "train",
                    "status": "ok",
                    "promoted": True,
                    "val_metric": 0.281,
                    "test_metric": 0.671,
                    "duration_s": 6.81,
                    "git_sha": "unknown",
                },
            ]
        )

        tanggal_regime = tanggal[-180:]
        prob_high = rng.uniform(0, 1, len(tanggal_regime))
        pred_high = prob_high > 0.55
        aktual_high = np.where(rng.uniform(0, 1, len(tanggal_regime)) < 0.2, ~pred_high, pred_high)
        regime_eval = pd.DataFrame(
            {
                "as_of": as_of,
                "run_id": "dummy-run",
                "date": tanggal_regime,
                "prob_high": prob_high.round(6),
                "predicted_high": pred_high,
                "actual_high": aktual_high,
                "correct": pred_high == aktual_high,
            }
        )

        data_quality = pd.DataFrame(
            [
                {
                    "as_of": as_of,
                    "layer": "gold",
                    "table": "gold.features",
                    "check_name": "feature_completeness",
                    "severity": "hard",
                    "passed": True,
                    "failed_count": 0,
                    "total_count": len(tanggal),
                    "details": "columns=48",
                },
                {
                    "as_of": as_of,
                    "layer": "gold",
                    "table": "gold.features",
                    "check_name": "target_completeness",
                    "severity": "hard",
                    "passed": True,
                    "failed_count": 0,
                    "total_count": len(tanggal) - 1,
                    "details": "excluded=baris hari-depan",
                },
                {
                    "as_of": as_of,
                    "layer": "gold",
                    "table": "gold.features",
                    "check_name": "rows_dropped_incomplete",
                    "severity": "soft",
                    "passed": False,
                    "failed_count": 36,
                    "total_count": len(tanggal) + 36,
                    "details": "reason=warmup/ffill limit",
                },
            ]
        )

        return Dataset(
            frame=frame,
            sumber="dummy",
            last_modified=_sekarang() - timedelta(minutes=35),
            peringatan=[
                "Mode dummy: seluruh angka merupakan data sintetis, bukan data pasar sebenarnya.",
            ],
            meta={
                "skema": "dummy",
                "file": "dummy://ihsg-sintetis.parquet",
                "kolom": {
                    "date": "date",
                    "actual": "actual",
                    "prediction": "prediction",
                    "volume": "volume",
                },
                "jumlah_baris": int(len(frame)),
                "ada_forecast": True,
                "ada_volume": True,
                "ada_band": True,
                "evaluasi_baris": int(len(evaluation)),
                "vol_forecast_baris": int(len(vol_forecast)),
                "riwayat_baris": int(len(runs)),
            },
            model=model,
            layer_status=[],
            evaluation=evaluation,
            evaluation_meta={
                "model": "dummy",
                "satuan": "varians",
                "label": "Varians (%)",
                "jumlah": int(len(evaluation)),
            },
            vol_forecast=vol_forecast,
            forecast={
                "as_of": akhir.date().isoformat(),
                "model": "dummy",
                "horizon": int(len(tanggal_depan)),
                "regime": "NORMAL",
            },
            runs=runs,
            candidates=candidates,
            metrics_table=metrics_table,
            regime_eval=regime_eval,
            data_quality=data_quality,
        )


# ---------------------------------------------------------------------------
# Implementasi Azure Blob Storage
# ---------------------------------------------------------------------------


class AzureDataSource:
    mode = "azure"

    def __init__(self, ttl: int = 300):
        self.ttl = max(5, ttl)
        self.gold = env("GOLD_CONTAINER", "gold") or "gold"
        self.mlartifacts = env("MLARTIFACTS_CONTAINER", "mlartifacts") or "mlartifacts"
        # Tabel terstruktur pipeline (fitur, forecast harga, evaluasi varians, model).
        self.prefix_seri = env("GOLD_SERIES_PREFIX", "features") or "features"
        self.prefix_forecast = env("GOLD_FORECAST_PREFIX", "predictions") or "predictions"
        self.prefix_eval = env("GOLD_EVAL_PREFIX", "vol_eval") or "vol_eval"
        self.prefix_model = env("GOLD_MODEL_PREFIX", "champion") or "champion"
        self.prefix_metrics = env("GOLD_METRICS_PREFIX", "metrics") or "metrics"
        self.prefix_runlog = env("GOLD_RUNLOG_PREFIX", "run_log") or "run_log"
        self.prefix_candidates = env("GOLD_CANDIDATES_PREFIX", "candidates") or "candidates"
        self.prefix_regime = env("GOLD_REGIME_PREFIX", "regime_eval") or "regime_eval"
        self.prefix_dq = env("GOLD_DQ_PREFIX", "_dq") or "_dq"
        self.batas_blob = env_int("MAX_GOLD_FILES", 200)
        self.batas_scan_layer = env_int("LAYER_BLOB_LIMIT", 10000)
        self._lock = threading.RLock()
        self._dataset: Dataset | None = None
        self._dataset_at = 0.0
        self._layers: list[dict[str, Any]] | None = None
        self._layers_at = 0.0
        self._service = None
        self._service_mode: str | None = None
        self._credential = None

    # -- Koneksi ------------------------------------------------------------
    def _kredensial(self):
        if not AZURE_TERSEDIA:
            raise DataSourceError(
                "Paket Azure belum terpasang.",
                detail="Jalankan: pip install -r backend/requirements.txt",
                kode="azure_tidak_tersedia",
            )
        if self._credential is None:
            self._credential = DefaultAzureCredential(exclude_interactive_browser_credential=True)
        return self._credential

    def _koneksi_arm(self):
        """Fallback terakhir: ambil kunci akun lewat ARM (butuh role Contributor)."""
        if not env_bool("ALLOW_KEY_FALLBACK", False):
            raise DataSourceError("Fallback kunci akun dinonaktifkan.")
        langganan = env("AZURE_SUBSCRIPTION_ID")
        grup = env("AZURE_RESOURCE_GROUP")
        akun = env("AZURE_STORAGE_ACCOUNT_NAME") or self._akun_dari_url()
        if not (langganan and grup and akun):
            raise DataSourceError(
                "Fallback kunci akun butuh AZURE_SUBSCRIPTION_ID, AZURE_RESOURCE_GROUP, dan AZURE_STORAGE_ACCOUNT_NAME."
            )

        import httpx

        token = self._kredensial().get_token("https://management.azure.com/.default").token
        url = (
            f"https://management.azure.com/subscriptions/{langganan}/resourceGroups/{grup}"
            f"/providers/Microsoft.Storage/storageAccounts/{akun}/listKeys?api-version=2023-01-01"
        )
        respons = httpx.post(url, headers={"Authorization": f"Bearer {token}"}, timeout=30)
        respons.raise_for_status()
        kunci = respons.json()["keys"][0]["value"]
        conn = (
            f"DefaultEndpointsProtocol=https;AccountName={akun};AccountKey={kunci};"
            "EndpointSuffix=core.windows.net"
        )
        return BlobServiceClient.from_connection_string(conn)

    def _akun_dari_url(self) -> str | None:
        url = env("AZURE_STORAGE_ACCOUNT_URL")
        if not url:
            return None
        cocok = re.match(r"https?://([^.]+)\.blob\.", url)
        return cocok.group(1) if cocok else None

    def _kandidat_koneksi(self) -> list[tuple[str, Callable[[], Any]]]:
        kandidat: list[tuple[str, Callable[[], Any]]] = []
        conn = env("AZURE_STORAGE_CONNECTION_STRING")
        if conn:
            kandidat.append(
                ("connection-string", lambda: BlobServiceClient.from_connection_string(conn))
            )

        url = env("AZURE_STORAGE_ACCOUNT_URL")
        if url:
            kandidat.append(
                ("default-azure-credential", lambda: BlobServiceClient(account_url=url, credential=self._kredensial()))
            )

        kandidat.append(("arm-key", self._koneksi_arm))
        return kandidat

    def _layanan(self):
        """Pilih koneksi pertama yang benar-benar bisa membaca container Gold."""
        if self._service is not None:
            return self._service

        galat: list[str] = []
        for label, buat in self._kandidat_koneksi():
            try:
                layanan = buat()
                # Validasi ringan: pastikan container bisa diakses.
                kontainer = layanan.get_container_client(self.gold)
                next(iter(kontainer.list_blobs(results_per_page=1)), None)
                self._service = layanan
                self._service_mode = label
                logger.info("Terhubung ke Azure Blob Storage via %s", label)
                return layanan
            except DataSourceError as exc:
                galat.append(f"{label}: {exc.pesan}")
            except Exception as exc:  # noqa: BLE001 - pesan asli diteruskan sebagai detail
                galat.append(f"{label}: {type(exc).__name__}: {exc}")

        raise DataSourceError(
            "Tidak dapat terhubung ke Azure Blob Storage.",
            detail=(
                "Semua metode koneksi gagal. "
                + " | ".join(galat)[:1200]
                + " Periksa AZURE_STORAGE_CONNECTION_STRING atau login `az login` dengan tenant yang benar."
            ),
            kode="koneksi_gagal",
        )

    def _kontainer(self, nama: str):
        return self._layanan().get_container_client(nama)

    # -- Daftar blob --------------------------------------------------------
    @staticmethod
    def _daftar_blob(kontainer, batas: int) -> tuple[list[dict[str, Any]], bool]:
        hasil: list[dict[str, Any]] = []
        terbatas = False
        for blob in kontainer.list_blobs():
            hasil.append(
                {
                    "name": blob.name,
                    "size": int(blob.size or 0),
                    "last_modified": blob.last_modified,
                }
            )
            if len(hasil) >= batas:
                terbatas = True
                break
        return hasil, terbatas

    @staticmethod
    def _akar_dataset(nama: str) -> str:
        """Root logis dataset: sebelum segmen partisi pertama (``key=value``)."""
        bagian = nama.split("/")
        for indeks, segmen in enumerate(bagian[:-1]):
            if "=" in segmen:
                return "/".join(bagian[:indeks]) + "/" if indeks > 0 else ""
        induk = "/".join(bagian[:-1])
        return f"{induk}/" if induk else ""

    def _siapkan(self) -> dict[str, Any]:
        kontainer = self._kontainer(self.gold)
        try:
            semua_blob, terbatas = self._daftar_blob(kontainer, self.batas_scan_layer)
        except Exception as exc:  # noqa: BLE001
            raise DataSourceError(
                f"Gagal membaca container {self.gold!r}.",
                detail=f"{type(exc).__name__}: {exc}",
                kode="gagal_baca_container",
            ) from exc

        if not semua_blob:
            raise DataSourceError(
                f"Container {self.gold!r} kosong.",
                detail="Pipeline belum menulis file Parquet ke layer Gold.",
                kode="gold_kosong",
            )

        peringatan: list[str] = []
        if terbatas:
            peringatan.append(
                f"Daftar blob dibatasi {self.batas_scan_layer} file; file lain tidak dipindai."
            )

        parquet = [b for b in semua_blob if b["name"].lower().endswith(".parquet")]
        if not parquet:
            raise DataSourceError(
                f"Tidak ada file .parquet di container {self.gold!r}.",
                detail=(
                    "File yang ditemukan: "
                    + ", ".join(b["name"] for b in semua_blob[:10])
                    + ". Jika data berformat Delta, tabel Delta tetap memakai file Parquet di dalamnya."
                ),
                kode="parquet_tidak_ada",
            )

        def waktu(blob: dict[str, Any]) -> datetime:
            nilai = blob.get("last_modified")
            if isinstance(nilai, datetime):
                return nilai
            return datetime.min.replace(tzinfo=timezone.utc)

        terbaru = max(parquet, key=waktu)
        akar = self._akar_dataset(terbaru["name"])
        terpilih = [b for b in parquet if b["name"] == terbaru["name"] or (akar and b["name"].startswith(akar))]
        if len(terpilih) < 1:
            terpilih = [terbaru]
        terpilih.sort(key=lambda b: b["name"])

        if len(terpilih) > self.batas_blob:
            peringatan.append(
                f"Folder partisi berisi {len(terpilih)} file Parquet; hanya {self.batas_blob} terbaru dibaca."
            )
            terpilih = sorted(terpilih, key=waktu, reverse=True)[: self.batas_blob]
            terpilih.sort(key=lambda b: b["name"])

        ada_delta = any("_delta_log" in b["name"] for b in semua_blob)
        if ada_delta:
            peringatan.append(
                "Terdeteksi folder _delta_log: data Gold berformat Delta Lake. "
                "Pembacaan Parquet dilakukan sebisanya tanpa resolusi transaksi Delta. "
                "TODO: gunakan delta-rs/deltalake untuk konsistensi penuh."
            )

        return {
            "kontainer": kontainer,
            "semua_blob": semua_blob,
            "terpilih": terpilih,
            "akar": akar,
            "terbaru": terbaru,
            "peringatan": peringatan,
            "ada_delta": ada_delta,
        }

    def _baca_parquet(self, kontainer, nama: str) -> pd.DataFrame:
        try:
            unduhan = kontainer.get_blob_client(nama).download_blob(max_concurrency=1)
            data = unduhan.readall()
            return pd.read_parquet(io.BytesIO(data))
        except Exception as exc:  # noqa: BLE001
            raise DataSourceError(
                f"Gagal membaca file Parquet {nama!r}.",
                detail=f"{type(exc).__name__}: {exc}",
                kode="parquet_rusak",
            ) from exc

    # -- Pemuatan data ------------------------------------------------------
    def _muat(self) -> Dataset:
        """Utamakan skema terstruktur; fallback ke loader generik."""
        try:
            return self._muat_terstruktur()
        except _SkemaTidakCocok as exc:
            logger.info("Skema terstruktur tidak dipakai: %s", exc)
        return self._muat_generik()

    def _pilih_prefix(self, blobs: list[dict[str, Any]], prefix: str) -> list[dict[str, Any]]:
        """Pilih file Parquet pada partisi ``as_of`` terbaru untuk satu tabel."""
        if not prefix:
            return []
        awalan = f"{prefix.rstrip('/')}/"
        kandidat = [
            b
            for b in blobs
            if b["name"].startswith(awalan) and b["name"].lower().endswith(".parquet")
        ]
        if not kandidat:
            kandidat = [
                b
                for b in blobs
                if b["name"].split("/")[0] == prefix and b["name"].lower().endswith(".parquet")
            ]
        if not kandidat:
            return []

        def as_of(blob: dict[str, Any]) -> str:
            cocok = re.search(r"as_of=(\d{4}-\d{2}-\d{2})", blob["name"])
            return cocok.group(1) if cocok else ""

        terbaru = max(as_of(blob) for blob in kandidat)
        if terbaru:
            kandidat = [b for b in kandidat if as_of(b) == terbaru]
        else:
            kandidat = [
                max(
                    kandidat,
                    key=lambda b: b["last_modified"]
                    or datetime.min.replace(tzinfo=timezone.utc),
                )
            ]
        return sorted(kandidat, key=lambda b: b["name"])

    def _baca_banyak(self, kontainer, blobs: list[dict[str, Any]]) -> pd.DataFrame:
        bagian = [self._baca_parquet(kontainer, b["name"]) for b in blobs]
        if not bagian:
            return pd.DataFrame()
        return pd.concat(bagian, ignore_index=True)

    def _pilih_semua_as_of(
        self, blobs: list[dict[str, Any]], prefix: str, batas: int = 20
    ) -> list[dict[str, Any]]:
        """Semua file Parquet pada ``batas`` partisi as_of terbaru (untuk run_log)."""
        awalan = f"{prefix.rstrip('/')}/"
        kandidat = [
            b
            for b in blobs
            if b["name"].startswith(awalan) and b["name"].lower().endswith(".parquet")
        ]
        if not kandidat:
            return []

        def as_of(blob: dict[str, Any]) -> str:
            cocok = re.search(r"as_of=(\d{4}-\d{2}-\d{2})", blob["name"])
            return cocok.group(1) if cocok else ""

        daftar_as_of = sorted({as_of(b) for b in kandidat if as_of(b)}, reverse=True)[:batas]
        if daftar_as_of:
            return [b for b in kandidat if as_of(b) in daftar_as_of]
        return sorted(
            kandidat,
            key=lambda b: b["last_modified"] or datetime.min.replace(tzinfo=timezone.utc),
        )[-batas:]

    def _baca_prefix(
        self,
        kontainer,
        blobs: list[dict[str, Any]],
        prefix: str,
        semua_as_of: bool = False,
    ) -> pd.DataFrame | None:
        pilih = (
            self._pilih_semua_as_of(blobs, prefix)
            if semua_as_of
            else self._pilih_prefix(blobs, prefix)
        )
        if not pilih:
            return None
        data = self._baca_banyak(kontainer, pilih)
        return data if not data.empty else None

    def _muat_terstruktur(self) -> Dataset:
        """Baca pipeline harga+volatilitas: features, predictions, vol_eval."""
        kontainer = self._kontainer(self.gold)
        try:
            semua_blob, terbatas = self._daftar_blob(kontainer, self.batas_scan_layer)
        except Exception as exc:  # noqa: BLE001
            raise DataSourceError(
                f"Gagal membaca container {self.gold!r}.",
                detail=f"{type(exc).__name__}: {exc}",
                kode="gagal_baca_container",
            ) from exc

        if not semua_blob:
            raise DataSourceError(
                f"Container {self.gold!r} kosong.",
                detail="Pipeline belum menulis file Parquet ke layer Gold.",
                kode="gold_kosong",
            )

        seri_blob = self._pilih_prefix(semua_blob, self.prefix_seri)
        if not seri_blob:
            raise _SkemaTidakCocok(f"tabel {self.prefix_seri!r} tidak ditemukan")

        mentah_seri = self._baca_banyak(kontainer, seri_blob)
        k_date = _cari_nama(mentah_seri.columns, ["date", "tanggal", "datetime"])
        k_close = _cari_nama(
            mentah_seri.columns, ["close", "last_close", "harga", "penutupan", "price"]
        )
        if not (k_date and k_close):
            raise _SkemaTidakCocok("kolom tanggal/harga tidak ditemukan di tabel seri")
        k_volume = _cari_nama(
            mentah_seri.columns, ["volume", "trading_volume", "volume_perdagangan"]
        )

        harga = pd.DataFrame(
            {
                "date": _ke_datetime(mentah_seri[k_date]),
                "actual": _ke_angka(mentah_seri[k_close]),
                "volume": _ke_angka(mentah_seri[k_volume]) if k_volume else np.nan,
            }
        )
        harga = harga[harga["date"].notna()].sort_values("date")
        harga = (
            harga.groupby("date", as_index=False)
            .agg(
                actual=("actual", _nilai_terakhir),
                volume=("volume", _nilai_terakhir),
            )
            .sort_values("date")
        )
        harga = harga[harga["actual"].notna()].reset_index(drop=True)
        if harga.empty:
            raise _SkemaTidakCocok("tabel seri tidak memiliki harga valid")

        for kolom in ("prediction", "bawah", "atas"):
            harga[kolom] = np.nan
        harga["masa_depan"] = False

        fc_blob = self._pilih_prefix(semua_blob, self.prefix_forecast)
        fc = pd.DataFrame(columns=["date", "prediction", "bawah", "atas"])
        fc_meta: dict[str, Any] = {}
        vol_forecast: pd.DataFrame | None = None
        k_pred_nama: str | None = None

        if fc_blob:
            mentah_fc = self._baca_banyak(kontainer, fc_blob)
            k_tgl = _cari_nama(mentah_fc.columns, ["target_date", "date", "tanggal"])
            k_pred = _cari_nama(
                mentah_fc.columns,
                ["median_close_price", "predicted_close", "prediction", "prediksi", "yhat"],
            )
            k_bawah = _cari_nama(
                mentah_fc.columns, ["price_interval_low", "bawah", "lower"]
            )
            k_atas = _cari_nama(
                mentah_fc.columns, ["price_interval_high", "atas", "upper"]
            )
            if k_tgl and k_pred:
                k_pred_nama = k_pred
                fc = pd.DataFrame(
                    {
                        "date": _ke_datetime(mentah_fc[k_tgl]),
                        "prediction": _ke_angka(mentah_fc[k_pred]),
                        "bawah": _ke_angka(mentah_fc[k_bawah]) if k_bawah else np.nan,
                        "atas": _ke_angka(mentah_fc[k_atas]) if k_atas else np.nan,
                    }
                )
                fc = fc[fc["date"].notna() & fc["prediction"].notna()].sort_values("date")
                fc = fc.groupby("date", as_index=False).agg(
                    prediction=("prediction", _nilai_terakhir),
                    bawah=("bawah", _nilai_terakhir),
                    atas=("atas", _nilai_terakhir),
                )

                contoh = mentah_fc.iloc[-1].to_dict()
                cocok_as_of = re.search(r"as_of=(\d{4}-\d{2}-\d{2})", fc_blob[0]["name"])
                fc_meta = {
                    "as_of": cocok_as_of.group(1) if cocok_as_of else _teks(contoh.get("as_of")),
                    "base_date": _iso(contoh.get("base_date")),
                    "last_close": _angka(contoh.get("last_close")),
                    "regime": _teks(contoh.get("risk_regime")) or _teks(contoh.get("regime")),
                    "prob_high": _angka(contoh.get("prob_high")),
                    "run_id": _teks(contoh.get("run_id")),
                    "model": _teks(contoh.get("model_vol")) or _teks(contoh.get("model")),
                    "horizon": int(len(fc)),
                }

                vol_forecast = _frame_volatilitas(mentah_fc, k_tgl)
                if vol_forecast is not None and vol_forecast.empty:
                    vol_forecast = None

        fc_extra = fc[~fc["date"].isin(harga["date"])].copy()
        if not fc_extra.empty:
            fc_extra["actual"] = np.nan
            fc_extra["volume"] = np.nan
            fc_extra["masa_depan"] = True
        else:
            fc_extra = pd.DataFrame(columns=harga.columns)

        frame = (
            pd.concat([harga, fc_extra], ignore_index=True)
            .sort_values("date")
            .reset_index(drop=True)
        )

        # Bila tanggal forecast sudah lewat dan ada aktualnya, lengkapi baris itu.
        tumpang = fc[fc["date"].isin(harga["date"])]
        if not tumpang.empty:
            peta_fc = tumpang.drop_duplicates("date").set_index("date")
            mask = frame["date"].isin(peta_fc.index)
            for kolom in ("prediction", "bawah", "atas"):
                frame.loc[mask, kolom] = frame.loc[mask, "date"].map(peta_fc[kolom])

        frame["masa_depan"] = frame["actual"].isna() & frame["prediction"].notna()

        eval_blob = self._pilih_prefix(semua_blob, self.prefix_eval)
        evaluation: pd.DataFrame | None = None
        eval_meta: dict[str, Any] = {}
        if eval_blob:
            mentah_eval = self._baca_banyak(kontainer, eval_blob)
            k_e_date = _cari_nama(mentah_eval.columns, ["date", "tanggal"])
            k_e_act = _cari_nama(
                mentah_eval.columns, ["actual_var", "actual", "realized_var"]
            )
            nama_model = (fc_meta.get("model") or "gru") if fc_meta else "gru"
            k_e_pred = _cari_nama(
                mentah_eval.columns,
                [f"{nama_model}_var", "pred_var", "prediction", "prediksi"],
            )
            if k_e_date and k_e_act and k_e_pred:
                evaluation = pd.DataFrame(
                    {
                        "date": _ke_datetime(mentah_eval[k_e_date]),
                        "actual": _ke_angka(mentah_eval[k_e_act]),
                        "prediction": _ke_angka(mentah_eval[k_e_pred]),
                    }
                )
                evaluation = evaluation.dropna(subset=["date", "actual", "prediction"])
                evaluation = (
                    evaluation.sort_values("date")
                    .groupby("date", as_index=False)
                    .agg(
                        actual=("actual", _nilai_terakhir),
                        prediction=("prediction", _nilai_terakhir),
                    )
                    .sort_values("date")
                    .reset_index(drop=True)
                )
                eval_meta = {
                    "model": nama_model,
                    "satuan": "varians",
                    "label": "Varians (%)",
                    "jumlah": int(len(evaluation)),
                }
                if evaluation.empty:
                    evaluation = None

        model = self._baca_model_gold(kontainer, semua_blob, mentah_seri, fc_meta)
        if model is None:
            model = self._baca_model()

        # Tabel pendukung halaman evaluasi. run_log dibaca lintas as_of agar
        # riwayat training tidak hilang saat partisi baru muncul.
        runs = self._baca_prefix(kontainer, semua_blob, self.prefix_runlog, semua_as_of=True)
        candidates = self._baca_prefix(kontainer, semua_blob, self.prefix_candidates)
        metrics_table = self._baca_prefix(kontainer, semua_blob, self.prefix_metrics)
        regime_eval = self._baca_prefix(kontainer, semua_blob, self.prefix_regime)
        data_quality = self._baca_prefix(kontainer, semua_blob, self.prefix_dq)

        peringatan: list[str] = []
        if terbatas:
            peringatan.append(
                f"Daftar blob dibatasi {self.batas_scan_layer} file; file lain tidak dipindai."
            )
        if any("_delta_log" in b["name"] for b in semua_blob):
            peringatan.append(
                "Terdeteksi folder _delta_log: data Gold berformat Delta Lake. "
                "Parquet dibaca sebisanya tanpa resolusi transaksi Delta. "
                "TODO: gunakan delta-rs/deltalake untuk konsistensi penuh."
            )
        if fc.empty:
            peringatan.append(
                "Tabel prediksi belum berisi baris valid; grafik forecast dan kartu prediksi akan kosong."
            )
        elif not bool(frame["masa_depan"].any()):
            peringatan.append(
                "Prediksi tersedia, tetapi tidak ada tanggal setelah harga aktual terakhir."
            )
        if evaluation is None:
            peringatan.append(
                "Tabel vol_eval tidak ditemukan; metrik MAE/RMSE/MAPE/R² tidak dapat dihitung."
            )
        if not model.get("tersedia"):
            peringatan.append(
                model.get("catatan")
                or "Metadata model tidak tersedia di champion maupun mlartifacts."
            )

        try:
            layer_status = self.get_layers()
        except Exception:  # noqa: BLE001
            layer_status = []

        dipakai = seri_blob + fc_blob + eval_blob
        terakhir_modifikasi = max(
            (
                b["last_modified"]
                for b in dipakai
                if isinstance(b["last_modified"], datetime)
            ),
            default=None,
        )

        return Dataset(
            frame=frame,
            sumber="azure",
            last_modified=terakhir_modifikasi,
            peringatan=peringatan,
            meta={
                "skema": "harga_volatilitas",
                "file": [b["name"] for b in dipakai],
                "kolom": {
                    "date": k_date,
                    "actual": k_close,
                    "prediction": k_pred_nama,
                    "volume": k_volume,
                },
                "jumlah_baris": int(len(frame)),
                "ada_forecast": bool(frame["masa_depan"].any()),
                "ada_volume": bool(frame["volume"].notna().any()),
                "ada_band": bool(frame["bawah"].notna().any()),
                "evaluasi_baris": int(len(evaluation)) if evaluation is not None else 0,
                "vol_forecast_baris": int(len(vol_forecast)) if vol_forecast is not None else 0,
                "riwayat_baris": int(len(runs)) if runs is not None else 0,
                "ada_delta": any("_delta_log" in b["name"] for b in semua_blob),
                "koneksi": self._service_mode,
                "total_blob_gold": len(semua_blob),
            },
            model=model,
            layer_status=layer_status,
            evaluation=evaluation,
            evaluation_meta=eval_meta,
            vol_forecast=vol_forecast,
            forecast=fc_meta,
            runs=runs,
            candidates=candidates,
            metrics_table=metrics_table,
            regime_eval=regime_eval,
            data_quality=data_quality,
        )

    def _baca_model_gold(
        self,
        kontainer,
        blobs: list[dict[str, Any]],
        seri_mentah: pd.DataFrame,
        fc_meta: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Metadata model dari tabel champion/params/metrics di Gold."""
        champ_blob = self._pilih_prefix(blobs, self.prefix_model)
        if not champ_blob:
            return None
        champ_df = self._baca_banyak(kontainer, champ_blob)
        if champ_df.empty:
            return None

        champ = champ_df.iloc[-1].to_dict()
        nama = (
            _teks(champ.get("model_vol"))
            or _teks(champ.get("model"))
            or _teks(fc_meta.get("model"))
            or "model"
        )

        params: dict[str, Any] = {}
        p_blob = self._pilih_prefix(blobs, "params")
        if p_blob:
            try:
                p_df = self._baca_banyak(kontainer, p_blob)
                if not p_df.empty:
                    params = p_df.iloc[-1].to_dict()
            except DataSourceError:
                pass

        metrik_model: dict[str, Any] = {}
        for kunci in ("val_qlike", "val_r2_oos"):
            nilai = _angka(champ.get(kunci))
            if nilai is not None:
                metrik_model[kunci] = nilai

        m_blob: list[dict[str, Any]] = []
        m_blob = self._pilih_prefix(blobs, self.prefix_metrics)
        if m_blob:
            try:
                m_df = self._baca_banyak(kontainer, m_blob)
                if {"model", "metric", "value"}.issubset(m_df.columns):
                    m_df = m_df[
                        m_df["model"].astype(str).str.lower() == str(nama).lower()
                    ]
                    if "horizon" in m_df.columns:
                        m_df = m_df[
                            pd.to_numeric(m_df["horizon"], errors="coerce") == 1
                        ]
                    if "split" in m_df.columns:
                        for split in ("test", "val"):
                            sub = m_df[m_df["split"] == split]
                            if sub.empty:
                                continue
                            for metrik in ("qlike", "rmse_vol"):
                                baris = sub[sub["metric"] == metrik]["value"]
                                if not baris.empty:
                                    nilai = _angka(baris.iloc[-1])
                                    if nilai is not None:
                                        metrik_model[f"{metrik}_{split}"] = nilai
                            break
            except DataSourceError:
                pass

        periode = None
        k_date = _cari_nama(seri_mentah.columns, ["date", "tanggal", "datetime"])
        if k_date:
            tanggal = _ke_datetime(seri_mentah[k_date]).dropna().sort_values()
            if not tanggal.empty:
                n_train = _angka(params.get("n_train"))
                indeks = (
                    int(n_train) - 1
                    if n_train and n_train > 0
                    else int(len(tanggal) * 0.8) - 1
                )
                indeks = max(0, min(indeks, len(tanggal) - 1))
                periode = {
                    "mulai": tanggal.iloc[0].date().isoformat(),
                    "selesai": tanggal.iloc[indeks].date().isoformat(),
                }

        dikecualikan = {"date", "close", "prev_close", "ret", "park"}
        fitur = [
            str(kolom)
            for kolom in seri_mentah.columns
            if _norm(kolom) not in dikecualikan
        ][:100]

        return {
            "tersedia": True,
            "algoritma": f"{nama.upper()} (volatilitas)",
            "versi": _teks(champ.get("mlflow_version")) or _teks(champ.get("run_id")),
            "tanggal_training": _teks(champ.get("trained_as_of")),
            "periode_latih": periode,
            "fitur": fitur,
            "sumber_file": [b["name"] for b in champ_blob]
            + [b["name"] for b in m_blob[:2]],
            "metrik": None,
            "metrik_model": metrik_model or None,
            "run_id": _teks(champ.get("run_id")),
            "model": nama,
            "n_features": _int_opsional(champ.get("n_features")) or len(fitur),
            "window": _int_opsional(champ.get("window")),
            "horizons": _int_opsional(champ.get("horizons")),
            "catatan": (
                "Model memprediksi varians/volatilitas. Harga median adalah turunan "
                "(random-walk dengan interval ketidakpastian), sehingga MAE/RMSE/MAPE/R² "
                "dihitung pada varians (tabel vol_eval), bukan pada level harga."
            ),
        }

    # -- Pemuatan data generik (fallback) -----------------------------------
    def _muat_generik(self) -> Dataset:
        info = self._siapkan()
        peringatan = list(info["peringatan"])
        bagian: list[pd.DataFrame] = []
        gagal: list[str] = []

        for blob in info["terpilih"]:
            try:
                bagian.append(self._baca_parquet(info["kontainer"], blob["name"]))
            except DataSourceError as exc:
                gagal.append(f"{blob['name']}: {exc.pesan}")

        if not bagian:
            raise DataSourceError(
                "Tidak ada file Parquet Gold yang berhasil dibaca.",
                detail=" | ".join(gagal)[:1200],
                kode="parquet_gagal_semua",
            )
        if gagal:
            peringatan.append(f"{len(gagal)} file gagal dibaca: " + "; ".join(gagal[:3]))

        mentah = pd.concat(bagian, ignore_index=True)
        frame, peta, peringatan_kolom = normalisasi_frame(mentah)
        peringatan.extend(peringatan_kolom)

        model = self._baca_model()
        if model.get("catatan"):
            peringatan.append(model["catatan"])

        # Status layer bersifat informatif: kegagalan di sini tidak boleh
        # menggagalkan pembacaan data Gold.
        try:
            layer_status = self.get_layers()
        except Exception:  # noqa: BLE001
            layer_status = []

        terakhir_modifikasi = max(
            (b["last_modified"] for b in info["terpilih"] if isinstance(b["last_modified"], datetime)),
            default=None,
        )

        return Dataset(
            frame=frame,
            sumber="azure",
            last_modified=terakhir_modifikasi,
            peringatan=peringatan,
            meta={
                "skema": "generik",
                "file": [b["name"] for b in info["terpilih"]],
                "akar": info["akar"],
                "kolom": peta,
                "jumlah_baris": int(len(frame)),
                "ada_forecast": bool(
                    (frame["prediction"].notna() & frame["actual"].isna()).any()
                ),
                "ada_volume": bool(frame["volume"].notna().any()),
                "ada_delta": info["ada_delta"],
                "koneksi": self._service_mode,
                "total_blob_gold": len(info["semua_blob"]),
            },
            model=model,
            layer_status=layer_status,
        )

    def _baca_model(self) -> dict[str, Any]:
        """Cari metrik/metadata model di container mlartifacts (heuristik)."""
        catatan_dasar = (
            "TODO: lengkapi metadata model di container mlartifacts "
            "(mis. model.json dengan algorithm, version, training_date, features)."
        )
        try:
            kontainer = self._kontainer(self.mlartifacts)
            blob, _ = self._daftar_blob(kontainer, 2000)
        except Exception as exc:  # noqa: BLE001
            return {
                "tersedia": False,
                "catatan": f"Container mlartifacts tidak dapat dibaca ({type(exc).__name__}). " + catatan_dasar,
                "sumber_file": [],
            }

        kandidat = [
            b
            for b in blob
            if b["name"].lower().endswith((".json", ".csv")) and b["size"] <= 2_000_000
        ]
        if not kandidat:
            return {
                "tersedia": False,
                "catatan": "Tidak ada file JSON/CSV di mlartifacts. " + catatan_dasar,
                "sumber_file": [],
            }

        kandidat.sort(
            key=lambda b: (
                "metric" in b["name"].lower(),
                b["last_modified"] or datetime.min.replace(tzinfo=timezone.utc),
            ),
            reverse=True,
        )

        metrik: dict[str, Any] = {}
        info: dict[str, Any] = {}
        sumber: list[str] = []

        for berkas in kandidat[:20]:
            nama = berkas["name"]
            try:
                data = (
                    kontainer.get_blob_client(nama).download_blob(max_concurrency=1).readall()
                )
            except Exception:  # noqa: BLE001
                continue

            obj: Any = None
            isi_teks = ""
            try:
                isi_teks = data.decode("utf-8", errors="ignore")
                if nama.lower().endswith(".json"):
                    obj = json.loads(isi_teks)
                else:
                    tabel = pd.read_csv(io.BytesIO(data))
                    obj = {"kolom": list(tabel.columns), "baris": tabel.to_dict(orient="records")}
            except Exception:  # noqa: BLE001
                continue

            kandidat_metrik = ekstrak_metrik(obj)
            kandidat_info = ekstrak_info_model(obj)

            # Sesuai spesifikasi: utamakan berkas yang menyebut "metric".
            menyebut_metric = "metric" in nama.lower() or "metric" in isi_teks.lower()
            if not kandidat_metrik and not kandidat_info:
                continue
            if kandidat_info and not (menyebut_metric or kandidat_metrik):
                # Info model tanpa kata metric tetap dipakai, tapi prioritas rendah.
                pass

            sumber.append(nama)
            for k, v in kandidat_metrik.items():
                metrik.setdefault(k, v)
            for k, v in kandidat_info.items():
                info.setdefault(k, v)
            if metrik and info.get("algoritma"):
                break

        if not metrik and not info:
            return {
                "tersedia": False,
                "catatan": "File di mlartifacts tidak memuat metrik/metadata yang dikenali. "
                + catatan_dasar,
                "sumber_file": [],
            }

        hasil: dict[str, Any] = {
            "tersedia": True,
            "sumber_file": sumber,
            "metrik": metrik or None,
            **info,
        }
        if "algoritma" not in hasil:
            hasil["catatan"] = (
                "Metrik ditemukan, tetapi nama algoritma tidak terdeteksi di mlartifacts. "
                + catatan_dasar
            )
        return hasil

    # -- Status layer -------------------------------------------------------
    def _scan_layers(self) -> list[dict[str, Any]]:
        hasil: list[dict[str, Any]] = []
        for nama, label in KONTAINER_LAYER:
            # Hormati override nama container (berguna untuk test/Azurite).
            nama_kontainer = (
                self.gold
                if nama == "gold"
                else self.mlartifacts
                if nama == "mlartifacts"
                else nama
            )
            try:
                kontainer = self._kontainer(nama_kontainer)
                blob, terbatas = self._daftar_blob(kontainer, self.batas_scan_layer)
                total = sum(b["size"] for b in blob)
                terakhir = max(
                    (b["last_modified"] for b in blob if isinstance(b["last_modified"], datetime)),
                    default=None,
                )
                hasil.append(
                    {
                        "nama": nama,
                        "label": label,
                        "status": "ok" if blob else "kosong",
                        "jumlah_blob": len(blob),
                        "total_ukuran": total,
                        "terakhir_modifikasi": _iso(terakhir),
                        "terbatas": terbatas,
                        "pesan": (
                            f"Dihitung maksimal {self.batas_scan_layer} blob."
                            if terbatas
                            else None
                        ),
                    }
                )
            except Exception as exc:  # noqa: BLE001
                hasil.append(
                    {
                        "nama": nama,
                        "label": label,
                        "status": "error",
                        "jumlah_blob": None,
                        "total_ukuran": None,
                        "terakhir_modifikasi": None,
                        "terbatas": False,
                        "pesan": f"{type(exc).__name__}: {exc}",
                    }
                )
        return hasil

    def get_layers(self, force: bool = False) -> list[dict[str, Any]]:
        with self._lock:
            if not force and self._layers is not None and (time.monotonic() - self._layers_at) < self.ttl:
                return self._layers
            try:
                layers = self._scan_layers()
                self._layers = layers
                self._layers_at = time.monotonic()
                return layers
            except DataSourceError:
                raise
            except Exception as exc:  # noqa: BLE001
                raise DataSourceError(
                    "Gagal membaca status container.",
                    detail=f"{type(exc).__name__}: {exc}",
                    kode="status_layer",
                ) from exc

    # -- API publik ---------------------------------------------------------
    def get_dataset(self, force: bool = False) -> Dataset:
        with self._lock:
            if not force and self._dataset and (time.monotonic() - self._dataset_at) < self.ttl:
                return self._dataset
            dataset = self._muat()
            self._dataset = dataset
            self._dataset_at = time.monotonic()
            return dataset

    def refresh(self) -> Dataset:
        return self.get_dataset(force=True)

    def cek_storage(self) -> tuple[bool, str | None]:
        try:
            kontainer = self._kontainer(self.gold)
            next(iter(kontainer.list_blobs(results_per_page=1)), None)
            return True, f"Terhubung via {self._service_mode}."
        except Exception as exc:  # noqa: BLE001
            return False, f"{type(exc).__name__}: {exc}"

    def debug_schema(self) -> dict[str, Any]:
        kontainer = self._kontainer(self.gold)
        semua_blob, _ = self._daftar_blob(kontainer, self.batas_scan_layer)

        tabel: dict[str, Any] = {}
        file_terpilih: list[str] = []
        kolom_seri: list[dict[str, Any]] = []
        contoh_seri: list[dict[str, Any]] = []
        peta_seri: dict[str, str | None] = {}

        for prefix in (
            self.prefix_seri,
            self.prefix_forecast,
            self.prefix_eval,
            self.prefix_model,
            self.prefix_metrics,
            "params",
        ):
            blobs = self._pilih_prefix(semua_blob, prefix)
            if not blobs:
                continue
            mentah = self._baca_banyak(kontainer, blobs)
            tabel[prefix] = {
                "file": [b["name"] for b in blobs],
                "baris": int(len(mentah)),
                "kolom": [{"nama": k, "tipe": str(v)} for k, v in mentah.dtypes.items()],
                "contoh": _json_aman(mentah.head(3).to_dict(orient="records")),
            }
            file_terpilih.extend(b["name"] for b in blobs)
            if prefix == self.prefix_seri and not mentah.empty:
                kolom_seri = [
                    {"nama": k, "tipe": str(v)} for k, v in mentah.dtypes.items()
                ]
                contoh_seri = _json_aman(mentah.head(5).to_dict(orient="records"))
                try:
                    peta_seri, _ = deteksi_kolom(mentah)
                except DataSourceError:
                    peta_seri = {}

        if not tabel:
            # Fallback: perilaku lama untuk Gold yang tidak terstruktur.
            info = self._siapkan()
            mentah = []
            for blob in info["terpilih"]:
                mentah.append(self._baca_parquet(info["kontainer"], blob["name"]))
            gabungan = pd.concat(mentah, ignore_index=True) if mentah else pd.DataFrame()
            if not gabungan.empty:
                peta_seri, _ = deteksi_kolom(gabungan)
                contoh_seri = _json_aman(gabungan.head(5).to_dict(orient="records"))
                kolom_seri = [
                    {"nama": k, "tipe": str(v)} for k, v in gabungan.dtypes.items()
                ]
            file_terpilih = [b["name"] for b in info["terpilih"]]

        return {
            "mode": self.mode,
            "koneksi": self._service_mode,
            "container": self.gold,
            "skema": "harga_volatilitas" if tabel else "generik",
            "total_blob": len(semua_blob),
            "daftar_blob": [
                {
                    "nama": b["name"],
                    "ukuran": b["size"],
                    "terakhir_modifikasi": _iso(b["last_modified"]),
                }
                for b in semua_blob[:200]
            ],
            "tabel": tabel,
            "file_terpilih": file_terpilih,
            "akar_dataset": "",
            "kolom": kolom_seri,
            "pemetaan": peta_seri,
            "contoh": contoh_seri,
            "peringatan": [],
            "ada_delta": any("_delta_log" in b["name"] for b in semua_blob),
        }


def _json_aman(nilai: Any) -> Any:
    """Ubah numpy/pandas/NaN menjadi tipe JSON yang valid."""
    if isinstance(nilai, dict):
        return {str(k): _json_aman(v) for k, v in nilai.items()}
    if isinstance(nilai, (list, tuple)):
        return [_json_aman(v) for v in nilai]
    if isinstance(nilai, (np.integer,)):
        return int(nilai)
    if isinstance(nilai, (np.bool_,)):
        return bool(nilai)
    if isinstance(nilai, (np.floating, float)):
        return None if math.isnan(float(nilai)) or math.isinf(float(nilai)) else float(nilai)
    if isinstance(nilai, (pd.Timestamp, datetime)):
        return _iso(nilai)
    if nilai is pd.NaT or nilai is pd.NA:
        return None
    return nilai


def build_data_source() -> DummyDataSource | AzureDataSource:
    mode = (env("DATA_SOURCE", "dummy") or "dummy").lower()
    ttl = env_int("CACHE_TTL_SECONDS", 300)
    if mode == "azure":
        return AzureDataSource(ttl=ttl)
    if mode != "dummy":
        logger.warning("DATA_SOURCE=%r tidak dikenal, memakai dummy.", mode)
    return DummyDataSource(ttl=ttl)
