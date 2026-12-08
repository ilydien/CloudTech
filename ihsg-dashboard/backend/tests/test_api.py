import csv
import io
import json

import pytest
from fastapi.testclient import TestClient

import auth
import main as app_module
from main import app


@pytest.fixture(scope="module")
def client():
    app_module.reset_sumber()
    with TestClient(app) as c:
        yield c


def test_health_ok(client):
    respons = client.get("/api/health")
    assert respons.status_code == 200
    data = respons.json()
    assert data["ok"] is True
    assert data["mode"] == "dummy"
    assert data["storage"]["status"] == "ok"
    assert data["data"]["jumlah_baris"] > 700


def test_ringkasan(client):
    respons = client.get("/api/prediksi/ringkasan")
    assert respons.status_code == 200
    data = respons.json()
    assert 6000 <= data["harga_terakhir"] <= 8000
    assert data["prediksi_berikutnya"] is not None
    assert data["tanggal_terakhir"]
    assert data["prediksi_masa_depan"] is True


def test_series_semua_rentang(client):
    for rentang in ("1M", "3M", "6M", "1Y", "all"):
        respons = client.get("/api/prediksi/series", params={"range": rentang})
        assert respons.status_code == 200, rentang
        data = respons.json()
        assert data["rentang"] in (rentang if rentang != "all" else "all")
        assert len(data["titik"]) > 0
        # Area forecast disertakan terpisah dari histori.
        assert data["ada_forecast"] is True
        assert any(t["masa_depan"] for t in data["titik"])


def test_series_rentang_tidak_valid(client):
    respons = client.get("/api/prediksi/series", params={"range": "5Y"})
    assert respons.status_code == 400
    assert respons.json()["error"]["kode"] == "rentang_tidak_valid"


def test_metrik(client):
    data = client.get("/api/prediksi/metrik").json()
    assert data["sumber"] == "vol_eval"
    assert data["satuan"] == "varians"
    assert data["metrik"]["mae"] is not None
    assert data["metrik"]["rmse"] >= data["metrik"]["mae"]
    assert data["jumlah_observasi"] > 700


def test_evaluasi(client):
    data = client.get("/api/prediksi/evaluasi").json()
    assert data["ok"] is True
    assert data["jumlah"] > 700
    assert data["titik"][0]["tanggal"]
    assert "aktual" in data["titik"][0] and "prediksi" in data["titik"][0]


def test_volatilitas_ringkasan(client):
    data = client.get("/api/prediksi/volatilitas/ringkasan").json()
    assert data["ok"] is True
    assert data["tersedia"] is True
    assert data["varians_h1"] > 0
    assert data["sigma_h1_tahunan"] > 0
    assert data["regime"]
    assert len(data["proyeksi"]) == 14
    assert data["realisasi_terakhir"]["tanggal"]
    assert data["realisasi_terakhir"]["varians"] > 0


def test_volatilitas_series(client):
    for rentang in ("1M", "3M", "6M", "1Y", "all"):
        respons = client.get("/api/prediksi/volatilitas/series", params={"range": rentang})
        assert respons.status_code == 200, rentang
        data = respons.json()
        assert data["ada_historis"] is True
        assert data["ada_forward"] is True
        assert len(data["titik"]) > 0
        forward = [t for t in data["titik"] if t["masa_depan"]]
        assert forward and forward[0]["varians_forward"] > 0
        assert forward[0]["sigma_forward_tahunan"] > 0
        assert any(t["varians_aktual"] is not None for t in data["titik"])

    invalid = client.get("/api/prediksi/volatilitas/series", params={"range": "5Y"})
    assert invalid.status_code == 400
    assert invalid.json()["error"]["kode"] == "rentang_tidak_valid"


def test_volatilitas_horizon(client):
    data = client.get("/api/prediksi/volatilitas/horizon").json()
    assert data["ok"] is True
    assert len(data["horizons"]) == 14
    pertama = data["horizons"][0]
    assert pertama["horizon"] == 1
    assert pertama["varians"] > 0
    assert pertama["sigma_tahunan"] > 0
    assert pertama["qlike_val"] is not None
    assert pertama["qlike_test"] is not None


def test_tabel_volatilitas(client):
    data = client.get("/api/prediksi/tabel", params={"jenis": "volatilitas", "size": 5}).json()
    assert data["jenis"] == "volatilitas"
    assert data["satuan"] == "varians"
    assert len(data["baris"]) == 5

    invalid = client.get("/api/prediksi/tabel", params={"jenis": "ngawur"})
    assert invalid.status_code == 400


def test_tabel_paginasi(client):
    data = client.get("/api/prediksi/tabel", params={"page": 2, "size": 5}).json()
    assert data["halaman"] == 2
    assert len(data["baris"]) == 5
    assert data["total"] > 700
    assert data["total_halaman"] == -(-data["total"] // 5)

    terakhir = client.get("/api/prediksi/tabel", params={"page": 9999, "size": 10}).json()
    assert terakhir["halaman"] == terakhir["total_halaman"]


def test_unduh_csv(client):
    respons = client.get("/api/prediksi/unduh")
    assert respons.status_code == 200
    assert "text/csv" in respons.headers["content-type"]
    assert "attachment" in respons.headers["content-disposition"]
    isi = respons.content.decode("utf-8-sig")
    baris = list(csv.reader(io.StringIO(isi)))
    assert baris[0] == ["tanggal", "aktual", "prediksi", "selisih", "bawah", "atas", "volume"]
    assert len(baris) > 700

    eval_respons = client.get("/api/prediksi/unduh", params={"jenis": "volatilitas"})
    assert eval_respons.status_code == 200
    eval_baris = list(csv.reader(io.StringIO(eval_respons.content.decode("utf-8-sig"))))
    assert eval_baris[0] == ["tanggal", "varians_aktual", "varians_prediksi", "selisih", "galat_abs"]
    assert len(eval_baris) > 700


def test_layers(client):
    data = client.get("/api/sistem/layers").json()
    assert [layer["nama"] for layer in data["layers"]] == ["bronze", "silver", "gold", "mlartifacts"]
    assert all(layer["status"] == "dummy" for layer in data["layers"])


def test_model(client):
    data = client.get("/api/sistem/model").json()
    assert data["model"]["tersedia"] is True
    assert data["model"]["algoritma"]


def test_debug_schema_aktif(client):
    data = client.get("/api/debug/schema").json()
    assert data["ok"] is True
    assert any(kolom["nama"] == "actual" for kolom in data["kolom"])
    assert len(data["contoh"]) == 5


def test_refresh(client):
    data = client.post("/api/refresh").json()
    assert data["ok"] is True
    assert data["jumlah_baris"] > 700


def test_sistem_evaluasi(client):
    data = client.get("/api/sistem/evaluasi").json()
    assert data["ok"] is True
    assert data["as_of"]
    assert len(data["runs"]) >= 1
    assert len(data["candidates"]) == 5
    assert sum(1 for item in data["candidates"] if item["selected"]) == 1
    assert len(data["metrics"]) > 50
    assert data["regime"]["jumlah"] > 0
    assert data["regime"]["akurasi"] is not None
    assert len(data["data_quality"]) == 3
    assert data["model"]["algoritma"]


def test_endpoint_tidak_dikenal_json_404(client):
    respons = client.get("/api/tidak-ada")
    assert respons.status_code == 404
    assert respons.json()["error"]["kode"] == "tidak_ditemukan"


def test_pipeline_status_tanpa_trigger(client, monkeypatch):
    monkeypatch.delenv("ENABLE_MANUAL_TRIGGER", raising=False)
    monkeypatch.setattr(app_module.jobs, "daftar_eksekusi", lambda jenis, batas=5: [])
    data = client.get("/api/pipeline/status").json()
    assert data["ok"] is True
    assert data["aktif"] is False
    assert [job["jenis"] for job in data["jobs"]] == ["inferensi", "retrain"]


def test_login_dan_trigger_manual(client, monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", "rahasia-uji-yang-cukup-panjang")
    monkeypatch.setenv(
        "AUTH_USERS",
        json.dumps(
            [
                {
                    "username": "operator",
                    "role": "operator",
                    "hash": auth.buat_hash("password-uji"),
                }
            ]
        ),
    )
    monkeypatch.setenv("ENABLE_MANUAL_TRIGGER", "true")
    monkeypatch.setenv("AZURE_SUBSCRIPTION_ID", "sub-uji")
    monkeypatch.setenv("AZURE_RESOURCE_GROUP", "rg-uji")
    auth._percobaan.clear()

    monkeypatch.setattr(app_module.jobs, "berjalan", lambda jenis: None)
    monkeypatch.setattr(app_module.jobs, "daftar_eksekusi", lambda jenis, batas=5: [])
    monkeypatch.setattr(
        app_module.jobs,
        "mulai",
        lambda jenis: {
            "nama": f"eksekusi-{jenis}",
            "status": "Running",
            "mulai": None,
            "selesai": None,
            "durasi_detik": None,
            "berjalan": True,
        },
    )

    login = client.post(
        "/api/auth/login",
        json={"username": "operator", "password": "password-uji"},
    )
    assert login.status_code == 200, login.text
    token = login.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    saya = client.get("/api/auth/saya", headers=headers)
    assert saya.status_code == 200
    assert saya.json()["pengguna"]["role"] == "operator"

    jalan = client.post("/api/pipeline/inferensi/jalankan", headers=headers)
    assert jalan.status_code == 200, jalan.text
    assert jalan.json()["eksekusi"]["nama"] == "eksekusi-inferensi"


def test_trigger_tanpa_token(client):
    respons = client.post("/api/pipeline/inferensi/jalankan")
    assert respons.status_code == 401
    assert respons.json()["error"]["kode"] == "perlu_login"


def test_trigger_ditolak_saat_pipeline_sibuk(client, monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", "rahasia-uji-yang-cukup-panjang")
    monkeypatch.setenv(
        "AUTH_USERS",
        json.dumps(
            [
                {
                    "username": "operator",
                    "role": "operator",
                    "hash": auth.buat_hash("password-uji"),
                }
            ]
        ),
    )
    monkeypatch.setenv("ENABLE_MANUAL_TRIGGER", "true")
    monkeypatch.setenv("AZURE_SUBSCRIPTION_ID", "sub-uji")
    monkeypatch.setenv("AZURE_RESOURCE_GROUP", "rg-uji")
    auth._percobaan.clear()

    monkeypatch.setattr(
        app_module.jobs,
        "berjalan",
        lambda jenis: {"nama": "sedang-jalan", "status": "Running"},
    )

    login = client.post(
        "/api/auth/login",
        json={"username": "operator", "password": "password-uji"},
    )
    token = login.json()["token"]
    respons = client.post(
        "/api/pipeline/retrain/jalankan",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert respons.status_code == 409
    assert respons.json()["error"]["kode"] == "pipeline_sibuk"


def test_registrasi_mandiri_dan_persetujuan_admin(client, monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", "rahasia-uji-yang-cukup-panjang")
    monkeypatch.setenv(
        "AUTH_USERS",
        f"admin:admin:{auth.buat_hash('password-uji')}",
    )
    monkeypatch.setattr(app_module.users_store, "tersedia", lambda: True)
    monkeypatch.setattr(
        app_module.users_store,
        "buat",
        lambda username, password_hash, role: {
            "username": username,
            "role": role,
            "status": "pending",
        },
    )
    monkeypatch.setattr(
        app_module.users_store,
        "daftar",
        lambda status=None: [
            {"username": "pengguna.baru", "role": "operator", "status": "pending"}
        ],
    )
    monkeypatch.setattr(
        app_module.users_store,
        "ubah_status",
        lambda username, status, oleh: {
            "username": username,
            "role": "operator",
            "status": status,
        },
    )
    auth._percobaan.clear()
    auth._pendaftaran.clear()

    daftar = client.post(
        "/api/auth/register",
        json={"username": "pengguna.baru", "password": "password-uji"},
    )
    assert daftar.status_code == 201, daftar.text
    assert daftar.json()["status"] == "pending"

    tanpa_token = client.get("/api/auth/pending")
    assert tanpa_token.status_code == 401

    login = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "password-uji"},
    )
    token = login.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    pending = client.get("/api/auth/pending", headers=headers)
    assert pending.status_code == 200
    assert pending.json()["jumlah"] == 1

    setuju = client.post("/api/auth/approve/pengguna.baru", headers=headers)
    assert setuju.status_code == 200
    assert setuju.json()["akun"]["status"] == "approved"
