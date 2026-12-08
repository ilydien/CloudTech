from __future__ import annotations

import json
import time

import jwt
import pytest

import auth


SECRET = "rahasia-uji-yang-cukup-panjang-untuk-hs256"


def _users():
    return json.dumps(
        [
            {
                "username": "operator",
                "role": "operator",
                "hash": auth.buat_hash("password-uji"),
            },
            {
                "username": "penonton",
                "role": "viewer",
                "hash": auth.buat_hash("password-uji"),
            },
        ]
    )


def test_hash_password():
    hash_tersimpan = auth.buat_hash("rahasia")
    assert hash_tersimpan.startswith("pbkdf2_sha256$")
    assert auth.cek_password("rahasia", hash_tersimpan) is True
    assert auth.cek_password("salah", hash_tersimpan) is False
    assert auth.cek_password("rahasia", None) is False
    assert auth.cek_password("rahasia", "format-ngawur") is False


def test_login_dan_token(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())
    monkeypatch.setenv("AUTH_TOKEN_TTL_HOURS", "24")

    hasil = auth.login("operator", "password-uji")
    payload = auth.baca_token(hasil["token"])
    assert payload["sub"] == "operator"
    assert payload["role"] == "operator"
    assert payload["exp"] - payload["iat"] == 24 * 3600
    assert hasil["pengguna"]["role"] == "operator"

    with pytest.raises(auth.AuthError) as galat:
        auth.login("operator", "password-salah")
    assert galat.value.kode == "login_gagal"


def test_token_kedaluwarsa_ditolak(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())

    sekarang = int(time.time())
    token = jwt.encode(
        {
            "sub": "operator",
            "role": "operator",
            "iat": sekarang - 7200,
            "exp": sekarang - 60,
        },
        SECRET,
        algorithm="HS256",
    )
    with pytest.raises(auth.AuthError) as galat:
        auth.baca_token(token)
    assert galat.value.kode == "token_kedaluwarsa"


def test_role_bukan_operator_ditolak(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())

    hasil = auth.login("penonton", "password-uji")
    with pytest.raises(auth.AuthError) as galat:
        auth.wajib_operator(f"Bearer {hasil['token']}")
    assert galat.value.status == 403
    assert galat.value.kode == "bukan_operator"


def test_tanpa_token(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())

    with pytest.raises(auth.AuthError) as galat:
        auth.wajib_operator(None)
    assert galat.value.kode == "perlu_login"


def test_format_ringkas_tanpa_tanda_kutip(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv(
        "AUTH_USERS",
        f"operator:operator:{auth.buat_hash('password-uji')}",
    )
    hasil = auth.login("operator", "password-uji")
    assert hasil["pengguna"]["role"] == "operator"


def test_ttl_default_12_jam(monkeypatch):
    monkeypatch.delenv("AUTH_TOKEN_TTL_HOURS", raising=False)
    assert auth.ttl_detik() == 12 * 3600


def test_akun_pending_tidak_dapat_token(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())
    monkeypatch.setattr(auth.users_store, "tersedia", lambda: True)
    monkeypatch.setattr(
        auth.users_store,
        "ambil_login",
        lambda username: {
            "username": "pendaftar",
            "role": "operator",
            "status": "pending",
            "hash": auth.buat_hash("password-uji"),
        },
    )
    with pytest.raises(auth.AuthError) as galat:
        auth.login("pendaftar", "password-uji")
    assert galat.value.kode == "menunggu_persetujuan"
    assert galat.value.status == 403


def test_validasi_registrasi(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())

    with pytest.raises(auth.AuthError) as username:
        auth.daftarkan("ab", "password-uji")
    assert username.value.kode == "username_tidak_valid"

    with pytest.raises(auth.AuthError) as sandi:
        auth.daftarkan("pengguna.baru", "pendek")
    assert sandi.value.kode == "password_lemah"


def test_daftar_sukses_pending(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv("AUTH_USERS", _users())
    monkeypatch.setattr(auth.users_store, "tersedia", lambda: True)
    monkeypatch.setattr(
        auth.users_store,
        "buat",
        lambda username, password_hash, role: {
            "username": username,
            "role": role,
            "status": "pending",
        },
    )
    hasil = auth.daftarkan("pengguna.baru", "password-uji")
    assert hasil["status"] == "pending"
    assert hasil["username"] == "pengguna.baru"


def test_admin_dependency(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET", SECRET)
    monkeypatch.setenv(
        "AUTH_USERS",
        f"admin:admin:{auth.buat_hash('password-uji')};"
        f"operator:operator:{auth.buat_hash('password-uji')}",
    )

    admin = auth.login("admin", "password-uji")
    assert auth.wajib_admin(f"Bearer {admin['token']}")["role"] == "admin"

    operator = auth.login("operator", "password-uji")
    with pytest.raises(auth.AuthError) as galat:
        auth.wajib_admin(f"Bearer {operator['token']}")
    assert galat.value.kode == "bukan_admin"
