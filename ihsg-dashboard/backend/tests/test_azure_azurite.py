"""Uji integrasi AzureDataSource memakai Azurite (emulator Blob Storage).

Test ini otomatis dilewati bila Azurite tidak tersedia di 127.0.0.1:10000.
Jalankan emulator:

    docker run -d --rm -p 10000:10000 --name azurite mcr.microsoft.com/azure-storage/azurite
"""

from __future__ import annotations

import io
import json
import os
import uuid
from datetime import datetime, timezone

import pandas as pd
import pytest

AZURITE_CONN = (
    "DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;"
    "AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/"
    "K1SZFPTOtr/KBHBeksoGMGw==;"
    "BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;"
)


def _tersedia() -> bool:
    try:
        from azure.storage.blob import BlobServiceClient

        service = BlobServiceClient.from_connection_string(
            AZURITE_CONN, retry_total=0, connection_timeout=2, read_timeout=2
        )
        list(service.list_containers(results_per_page=1, timeout=2))
        return True
    except Exception:  # noqa: BLE001
        return False


pytestmark = pytest.mark.skipif(not _tersedia(), reason="Azurite tidak berjalan di port 10000")


@pytest.fixture()
def kontainer():
    from azure.storage.blob import BlobServiceClient

    service = BlobServiceClient.from_connection_string(AZURITE_CONN)
    nama = f"gold-{uuid.uuid4().hex[:8]}"
    service.create_container(nama)
    yield service.get_container_client(nama)
    service.delete_container(nama)


def _parquet(baris: int = 6) -> bytes:
    tanggal = pd.bdate_range("2026-11-02", periods=baris)
    frame = pd.DataFrame(
        {
            "Tanggal": tanggal,
            "Close": [7100.0 + i * 3 for i in range(baris)],
            "yhat": [7101.0 + i * 3 for i in range(baris)],
            "Volume": [1_000_000 + i for i in range(baris)],
        }
    )
    buffer = io.BytesIO()
    frame.to_parquet(buffer, index=False)
    return buffer.getvalue()


def _parquet_dari(frame: pd.DataFrame) -> bytes:
    buffer = io.BytesIO()
    frame.to_parquet(buffer, index=False)
    return buffer.getvalue()


def test_skema_harga_volatilitas(kontainer, monkeypatch):
    """Pipeline nyata: features + predictions + vol_eval + champion + metrics."""
    from data_source import AzureDataSource

    as_of = "2026-11-27"
    tanggal = pd.bdate_range("2026-11-02", periods=10)
    fitur = pd.DataFrame(
        {
            "date": tanggal,
            "close": [7000.0 + i for i in range(10)],
            "JKSE_ret_lag1": [0.01 * i for i in range(10)],
            "JKSE_rv5_lag1": [0.5 + 0.01 * i for i in range(10)],
        }
    )
    prediksi = pd.DataFrame(
        {
            "base_date": [pd.Timestamp("2026-11-13")] * 3,
            "last_close": [7009.0] * 3,
            "target_date": pd.bdate_range("2026-11-16", periods=3),
            "median_close_price": [7010.0, 7012.0, 7014.0],
            "price_interval_low": [6900.0, 6890.0, 6880.0],
            "price_interval_high": [7120.0, 7130.0, 7140.0],
            "risk_regime": ["NORMAL"] * 3,
            "prob_high": [0.12] * 3,
            "forecast_variance_pct2": [0.8, 0.9, 1.0],
            "forecast_volatility_pct": [0.894, 0.949, 1.0],
            "cumulative_variance_pct2": [0.8, 1.7, 2.7],
            "annualized_volatility_pct": [14.2, 15.1, 15.9],
            "horizon_step": [1, 2, 3],
            "run_id": ["run-1"] * 3,
            "model_vol": ["gru"] * 3,
        }
    )
    evaluasi = pd.DataFrame(
        {
            "date": pd.bdate_range("2026-11-02", periods=6),
            "actual_var": [1.0, 1.2, 0.8, 1.5, 0.9, 1.1],
            "gru_var": [1.1, 1.1, 0.9, 1.4, 1.0, 1.0],
        }
    )
    champion = pd.DataFrame(
        {
            "model_vol": ["gru"],
            "run_id": ["run-1"],
            "trained_as_of": ["2026-11-13"],
            "val_qlike": [0.25],
            "val_r2_oos": [-0.01],
            "n_features": [2],
            "window": [22],
            "horizons": [3],
            "mlflow_version": ["7"],
        }
    )
    metrics = pd.DataFrame(
        {
            "model": ["gru", "gru"],
            "split": ["test", "test"],
            "metric": ["qlike", "rmse_vol"],
            "horizon": [1, 1],
            "value": [0.6, 0.7],
        }
    )
    run_log = pd.DataFrame(
        {
            "as_of": [as_of],
            "run_id": ["run-1"],
            "trigger": ["schedule"],
            "stage": ["train"],
            "status": ["ok"],
            "promoted": [True],
            "val_metric": [0.25],
            "test_metric": [0.6],
            "duration_s": [7.2],
            "git_sha": ["unknown"],
        }
    )
    candidates = pd.DataFrame(
        {
            "as_of": [as_of, as_of],
            "run_id": ["run-1", "run-1"],
            "model": ["gru", "har"],
            "val_qlike": [0.25, 0.3],
            "test_qlike": [0.6, 0.5],
            "h1_var": [1.1, 1.2],
            "selected": [True, False],
        }
    )
    regime_eval = pd.DataFrame(
        {
            "as_of": [as_of] * 4,
            "run_id": ["run-1"] * 4,
            "date": pd.bdate_range("2026-11-02", periods=4),
            "prob_high": [0.1, 0.7, 0.3, 0.8],
            "predicted_high": [False, True, False, True],
            "actual_high": [False, True, True, True],
            "correct": [True, True, False, True],
        }
    )
    data_quality = pd.DataFrame(
        {
            "as_of": [as_of],
            "layer": ["gold"],
            "table": ["gold.features"],
            "check_name": ["completeness"],
            "severity": ["hard"],
            "passed": [True],
            "failed_count": [0],
            "total_count": [10],
            "details": ["ok"],
        }
    )

    kontainer.upload_blob(f"features/as_of={as_of}/data.parquet", _parquet_dari(fitur), overwrite=True)
    kontainer.upload_blob(
        f"predictions/as_of={as_of}/data.parquet", _parquet_dari(prediksi), overwrite=True
    )
    kontainer.upload_blob(f"vol_eval/as_of={as_of}/data.parquet", _parquet_dari(evaluasi), overwrite=True)
    kontainer.upload_blob("champion/data.parquet", _parquet_dari(champion), overwrite=True)
    kontainer.upload_blob(f"metrics/as_of={as_of}/data.parquet", _parquet_dari(metrics), overwrite=True)
    kontainer.upload_blob(
        f"run_log/as_of={as_of}/data.parquet", _parquet_dari(run_log), overwrite=True
    )
    kontainer.upload_blob(
        f"candidates/as_of={as_of}/data.parquet", _parquet_dari(candidates), overwrite=True
    )
    kontainer.upload_blob(
        f"regime_eval/as_of={as_of}/data.parquet", _parquet_dari(regime_eval), overwrite=True
    )
    kontainer.upload_blob(
        f"_dq/as_of={as_of}/data.parquet", _parquet_dari(data_quality), overwrite=True
    )

    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", AZURITE_CONN)
    monkeypatch.setenv("GOLD_CONTAINER", kontainer.container_name)
    for nama in (
        "GOLD_SERIES_PREFIX",
        "GOLD_FORECAST_PREFIX",
        "GOLD_EVAL_PREFIX",
        "GOLD_MODEL_PREFIX",
        "GOLD_METRICS_PREFIX",
    ):
        monkeypatch.delenv(nama, raising=False)

    sumber = AzureDataSource(ttl=1)
    dataset = sumber.get_dataset()

    assert dataset.meta["skema"] == "harga_volatilitas"
    assert len(dataset.frame) == 13  # 10 histori + 3 forecast
    assert dataset.meta["ada_band"] is True
    assert dataset.meta["ada_forecast"] is True
    assert dataset.meta["ada_volume"] is False
    assert len(dataset.evaluation) == 6
    assert dataset.evaluation_meta["model"] == "gru"
    assert dataset.vol_forecast is not None
    assert len(dataset.vol_forecast) == 3
    assert dataset.vol_forecast["varians"].iloc[0] == pytest.approx(0.8)
    assert dataset.vol_forecast["sigma_tahunan"].iloc[0] == pytest.approx(14.2)
    assert dataset.forecast["horizon"] == 3
    assert dataset.model["algoritma"] == "GRU (volatilitas)"
    assert dataset.model["metrik_model"]["qlike_test"] == 0.6
    assert len(dataset.model["fitur"]) == 2
    assert dataset.frame["bawah"].notna().sum() == 3
    assert len(dataset.runs) == 1
    assert len(dataset.candidates) == 2
    assert len(dataset.regime_eval) == 4
    assert len(dataset.data_quality) == 1
    assert dataset.metrics_table is not None


def test_baca_parquet_partisi_dan_deteksi_kolom(kontainer, monkeypatch):
    from data_source import AzureDataSource

    kontainer.upload_blob("ihsg/part-00000.parquet", _parquet(), overwrite=True)
    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", AZURITE_CONN)
    monkeypatch.setenv("GOLD_CONTAINER", kontainer.container_name)
    monkeypatch.setenv("COL_DATE", "Tanggal")
    monkeypatch.setenv("COL_ACTUAL", "Close")
    monkeypatch.setenv("COL_PRED", "yhat")
    monkeypatch.setenv("COL_VOLUME", "Volume")

    sumber = AzureDataSource(ttl=1)
    dataset = sumber.get_dataset()

    assert len(dataset.frame) == 6
    assert dataset.sumber == "azure"
    assert dataset.frame["actual"].iloc[0] == 7100.0
    assert dataset.frame["prediction"].iloc[0] == 7101.0
    assert dataset.frame["volume"].iloc[0] == 1_000_000
    assert dataset.meta["kolom"]["date"] == "Tanggal"
    # Container test tidak punya _delta_log.
    assert dataset.meta["ada_delta"] is False


def test_peringatan_delta_dan_status_layer(kontainer, monkeypatch):
    from data_source import AzureDataSource

    kontainer.upload_blob("ihsg/part-00000.parquet", _parquet(4), overwrite=True)
    kontainer.upload_blob(
        "ihsg/_delta_log/00000000000000000000.json",
        json.dumps({"commitInfo": {"timestamp": datetime.now(timezone.utc).isoformat()}}).encode(),
        overwrite=True,
    )
    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", AZURITE_CONN)
    monkeypatch.setenv("GOLD_CONTAINER", kontainer.container_name)

    sumber = AzureDataSource(ttl=1)
    dataset = sumber.get_dataset()
    assert dataset.meta["ada_delta"] is True
    assert any("Delta" in p for p in dataset.peringatan)

    layer = [item for item in sumber.get_layers() if item["nama"] == "gold"][0]
    assert layer["status"] == "ok"
    assert layer["jumlah_blob"] == 2


def test_mlartifacts_metrik_dibaca(kontainer, monkeypatch):
    from azure.storage.blob import BlobServiceClient

    from data_source import AzureDataSource

    kontainer.upload_blob("ihsg/part-00000.parquet", _parquet(5), overwrite=True)

    service = BlobServiceClient.from_connection_string(AZURITE_CONN)
    # Container mlartifacts harus bernama tetap; pakai nama unik via env.
    nama_ml = f"ml-{uuid.uuid4().hex[:8]}"
    service.create_container(nama_ml)
    ml = service.get_container_client(nama_ml)
    ml.upload_blob(
        "runs/run-1/metrics.json",
        json.dumps(
            {
                "metrics": {"mae": 9.5, "rmse": 12.1, "mape": 0.13, "r2": 0.88},
                "algorithm": "XGBoost",
                "version": "2",
                "features": ["lag_1", "ma_20"],
            }
        ).encode(),
        overwrite=True,
    )

    monkeypatch.setenv("AZURE_STORAGE_CONNECTION_STRING", AZURITE_CONN)
    monkeypatch.setenv("GOLD_CONTAINER", kontainer.container_name)
    monkeypatch.setenv("MLARTIFACTS_CONTAINER", nama_ml)

    # _baca_model memakai nama container "mlartifacts"; sementara data_source
    # membaca env MLARTIFACTS_CONTAINER agar bisa diuji.

    sumber = AzureDataSource(ttl=1)
    dataset = sumber.get_dataset()
    model = dataset.model
    assert model["tersedia"] is True
    assert model["metrik"]["mae"] == 9.5
    assert model["algoritma"] == "XGBoost"

    service.delete_container(nama_ml)
