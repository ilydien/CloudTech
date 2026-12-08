import numpy as np
import pandas as pd
import pytest

from metrics import ekstrak_info_model, ekstrak_metrik, hitung_metrik


def _frame(aktual, prediksi):
    return pd.DataFrame(
        {
            "date": pd.date_range("2024-01-01", periods=len(aktual), freq="D"),
            "actual": aktual,
            "prediction": prediksi,
        }
    )


def test_metrik_nilai_sederhana():
    hasil = hitung_metrik(_frame([100.0, 110.0, 120.0], [98.0, 112.0, 118.0]))
    assert hasil["mae"] == pytest.approx(2.0)
    assert hasil["rmse"] == pytest.approx(2.0)
    assert hasil["mape"] == pytest.approx(np.mean([2 / 100, 2 / 110, 2 / 120]) * 100, rel=1e-4)
    # R² = 1 - 12 / 200 = 0.94
    assert hasil["r2"] == pytest.approx(0.94)
    assert hasil["jumlah_observasi"] == 3


def test_metrik_mengabaikan_baris_kosong():
    frame = _frame([100.0, np.nan, 120.0], [99.0, 105.0, np.nan])
    hasil = hitung_metrik(frame)
    assert hasil["jumlah_observasi"] == 1
    assert hasil["mae"] == pytest.approx(1.0)


def test_metrik_kosong_tidak_error():
    hasil = hitung_metrik(pd.DataFrame())
    assert hasil["mae"] is None
    assert hasil["jumlah_observasi"] == 0


def test_metrik_aktual_tanpa_variasi_r2_none():
    hasil = hitung_metrik(_frame([100.0, 100.0], [99.0, 101.0]))
    assert hasil["r2"] is None


def test_ekstrak_metrik_dari_json():
    obj = {"run": {"metrics": {"mae": 12.5, "rmse": "18.2", "MAPE": 0.45, "r2_score": 0.91}}}
    assert ekstrak_metrik(obj) == {"mae": 12.5, "rmse": 18.2, "mape": 0.45, "r2": 0.91}


def test_ekstrak_info_model_dari_json():
    obj = {
        "model": {
            "algorithm": "XGBoost",
            "version": "3",
            "training_date": "2026-11-01",
            "features": ["lag_1", "lag_7"],
            "train_start": "2023-01-01",
            "train_end": "2026-10-01",
        }
    }
    info = ekstrak_info_model(obj)
    assert info["algoritma"] == "XGBoost"
    assert info["versi"] == "3"
    assert info["fitur"] == ["lag_1", "lag_7"]
    assert info["periode_latih"]["mulai"] == "2023-01-01"
