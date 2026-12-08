import numpy as np
import pandas as pd
import pytest

from data_source import DataSourceError, deteksi_kolom, normalisasi_frame, potong_rentang


def test_deteksi_dan_normalisasi_nama_kolom_umum():
    frame = pd.DataFrame(
        {
            "Tanggal": ["2024-01-02", "2024-01-03", "2024-01-04"],
            "Close": ["7.100,50", "7.120,25", "7.050,00"],
            "yhat": ["7105,10", "7115,00", "7060,75"],
            "Volume": ["12.000.000", "11.500.000", "13.250.000"],
        }
    )
    hasil, peta, peringatan = normalisasi_frame(frame)

    assert peta["date"] == "Tanggal"
    assert peta["actual"] == "Close"
    assert peta["prediction"] == "yhat"
    assert peta["volume"] == "Volume"
    assert hasil["actual"].tolist() == [7100.5, 7120.25, 7050.0]
    assert hasil["volume"].iloc[0] == 12_000_000
    assert not any("tidak terdeteksi" in p for p in peringatan)


def test_override_env_kolom(monkeypatch):
    frame = pd.DataFrame(
        {
            "t": ["2024-01-02", "2024-01-03"],
            "nilai": [10.0, 11.0],
            "ramalan": [10.5, 10.8],
        }
    )
    monkeypatch.setenv("COL_DATE", "t")
    monkeypatch.setenv("COL_ACTUAL", "nilai")
    monkeypatch.setenv("COL_PRED", "ramalan")

    hasil, peta, _ = normalisasi_frame(frame)
    assert peta == {"date": "t", "actual": "nilai", "prediction": "ramalan", "volume": None}
    assert len(hasil) == 2


def test_override_env_tidak_ada_memberi_peringatan(monkeypatch):
    monkeypatch.setenv("COL_ACTUAL", "kolom_hantu")
    frame = pd.DataFrame({"date": ["2024-01-02"], "close": [7000.0]})
    _, peta, peringatan = normalisasi_frame(frame)
    assert peta["actual"] == "close"
    assert any("kolom_hantu" in p for p in peringatan)


def test_tanpa_kolom_aktual_error_jelas():
    frame = pd.DataFrame({"date": ["2024-01-02"], "foo": [1]})
    with pytest.raises(DataSourceError) as info:
        normalisasi_frame(frame)
    assert "aktual" in info.value.pesan.lower()
    assert "COL_ACTUAL" in (info.value.detail or "")


def test_duplikat_tanggal_digabung_nilai_valid_terakhir():
    frame = pd.DataFrame(
        {
            "date": ["2024-01-02", "2024-01-02", "2024-01-03"],
            "close": [7000.0, np.nan, 7010.0],
            "pred": [np.nan, 7005.0, 7012.0],
        }
    )
    hasil, _, _ = normalisasi_frame(frame)
    assert len(hasil) == 2
    baris = hasil[hasil["date"] == pd.Timestamp("2024-01-02")].iloc[0]
    assert baris["actual"] == 7000.0
    assert baris["prediction"] == 7005.0


def test_potong_rentang_relatif_tanggal_terakhir():
    frame = pd.DataFrame(
        {
            "date": pd.date_range("2020-01-01", "2024-01-01", freq="MS"),
            "actual": range(49),
            "prediction": range(49),
        }
    )
    potong = potong_rentang(frame, "1Y")
    assert potong["date"].min() == pd.Timestamp("2023-01-01")
    assert potong_rentang(frame, "all").shape[0] == frame.shape[0]


def test_tanpa_kolom_prediksi_tetap_bisa_dibaca():
    frame = pd.DataFrame({"date": ["2024-01-02", "2024-01-03"], "close": [7000, 7010]})
    hasil, peta, peringatan = normalisasi_frame(frame)
    assert peta["prediction"] is None
    assert hasil["prediction"].isna().all()
    assert any("prediksi" in p.lower() for p in peringatan)


def test_volume_tidak_tertukar_dengan_volatilitas():
    frame = pd.DataFrame(
        {
            "date": ["2024-01-02"],
            "close": [7000],
            "volatility": [0.2],
            "volume": [1000],
        }
    )
    _, peta, _ = normalisasi_frame(frame)
    assert peta["volume"] == "volume"
