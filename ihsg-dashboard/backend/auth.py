"""Autentikasi operator untuk trigger pipeline.

Token ditandatangani HMAC-SHA256 dan berlaku terbatas (default 24 jam).
Tidak ada token yang disimpan di server; masa berlaku dijaga oleh klaim exp.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import Header

import users_store

ALGORITMA = "HS256"
ITERASI_HASH = 260_000
BATAS_LOGIN = 5
BATAS_DAFTAR = 3
JENDELA_LOGIN = 60.0
POLA_USERNAME = re.compile(r"^[a-z0-9._-]{3,32}$")

_percobaan: dict[str, list[float]] = {}
_pendaftaran: dict[str, list[float]] = {}
_lock = threading.Lock()


class AuthError(Exception):
    """Kesalahan autentikasi yang aman ditampilkan ke pengguna."""

    def __init__(self, pesan: str, kode: str = "auth", status: int = 401, detail: str | None = None):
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


def aktif() -> bool:
    """Auth hanya aktif bila secret dan daftar pengguna tersedia."""
    return bool(_env("AUTH_SECRET")) and bool(_env("AUTH_USERS"))


def ttl_detik() -> int:
    try:
        jam = float(_env("AUTH_TOKEN_TTL_HOURS", "12") or 12)
    except ValueError:
        jam = 12.0
    return max(300, int(jam * 3600))


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _dari_b64(teks: str) -> bytes:
    return base64.b64decode(teks.encode("ascii"))


def buat_hash(password: str, iterasi: int = ITERASI_HASH) -> str:
    """Buat hash PBKDF2-SHA256 dengan salt acak, siap dimasukkan ke AUTH_USERS."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterasi)
    return f"pbkdf2_sha256${iterasi}${_b64(salt)}${_b64(digest)}"


def cek_password(password: str, hash_tersimpan: str | None) -> bool:
    if not hash_tersimpan:
        return False
    try:
        algoritma, iterasi, salt_b64, hash_b64 = hash_tersimpan.split("$", 3)
        if algoritma != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            _dari_b64(salt_b64),
            int(iterasi),
        )
        return hmac.compare_digest(digest, _dari_b64(hash_b64))
    except (ValueError, TypeError):
        return False


def daftar_pengguna() -> list[dict[str, Any]]:
    """Parse AUTH_USERS.

    Mendukung JSON (``[{"username":...}]``) dan format ringkas tanpa tanda
    kutip ``username:role:hash`` yang dipisah titik koma. Format ringkas dipakai
    saat nilai harus melewati shell/CLI yang bisa merusak tanda kutip.
    """
    mentah = _env("AUTH_USERS")
    if not mentah:
        return []

    data: list[Any]
    if mentah.lstrip().startswith(("[", "{")):
        try:
            data = json.loads(mentah)
        except json.JSONDecodeError:
            return []
    else:
        data = []
        for entri in mentah.replace("\n", ";").split(";"):
            bagian = entri.strip().split(":")
            if len(bagian) < 3:
                continue
            data.append(
                {
                    "username": bagian[0],
                    "role": bagian[1],
                    "hash": ":".join(bagian[2:]),
                }
            )

    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        return []
    hasil = []
    for item in data:
        if not isinstance(item, dict):
            continue
        username = str(item.get("username") or "").strip()
        if not username:
            continue
        hasil.append(
            {
                "username": username,
                "role": str(item.get("role") or "viewer").strip().lower(),
                "hash": item.get("hash"),
            }
        )
    return hasil


def boleh_login(ip: str) -> bool:
    """Rate limit sederhana per alamat IP (5 percobaan per menit)."""
    sekarang = time.monotonic()
    with _lock:
        riwayat = [t for t in _percobaan.get(ip, []) if sekarang - t < JENDELA_LOGIN]
        if len(riwayat) >= BATAS_LOGIN:
            _percobaan[ip] = riwayat
            return False
        riwayat.append(sekarang)
        _percobaan[ip] = riwayat
        return True


def boleh_daftar(ip: str) -> bool:
    """Batas pendaftaran: 3 akun per menit per alamat IP."""
    sekarang = time.monotonic()
    with _lock:
        riwayat = [t for t in _pendaftaran.get(ip, []) if sekarang - t < JENDELA_LOGIN]
        if len(riwayat) >= BATAS_DAFTAR:
            _pendaftaran[ip] = riwayat
            return False
        riwayat.append(sekarang)
        _pendaftaran[ip] = riwayat
        return True


def _akun_env(username: str) -> dict[str, Any] | None:
    kunci = username.strip().lower()
    return next((item for item in daftar_pengguna() if item["username"].lower() == kunci), None)


def daftarkan(username: str, password: str) -> dict[str, Any]:
    """Buat akun operator berstatus pending (butuh approval admin)."""
    if not aktif():
        raise AuthError(
            "Pendaftaran belum aktif di server.",
            "auth_nonaktif",
            503,
        )
    bersih = username.strip().lower()
    if not POLA_USERNAME.match(bersih):
        raise AuthError(
            "Username harus 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip.",
            "username_tidak_valid",
            400,
        )
    if len(password) < 8:
        raise AuthError("Password minimal 8 karakter.", "password_lemah", 400)
    if _akun_env(bersih) is not None:
        raise AuthError("Username sudah dipakai.", "username_dipakai", 409)
    if not users_store.tersedia():
        raise AuthError(
            "Penyimpanan akun belum dikonfigurasi di server.",
            "daftar_nonaktif",
            503,
        )
    try:
        data = users_store.buat(bersih, buat_hash(password), "operator")
    except users_store.DuplicateUser as exc:
        raise AuthError(exc.pesan, exc.kode, exc.status) from exc
    except users_store.StoreError as exc:
        raise AuthError(exc.pesan, exc.kode, exc.status, exc.detail) from exc
    return {
        "username": data["username"],
        "status": data["status"],
        "pesan": "Pendaftaran diterima. Tunggu persetujuan admin sebelum bisa login.",
    }


def login(username: str, password: str) -> dict[str, Any]:
    if not aktif():
        raise AuthError(
            "Autentikasi operator belum dikonfigurasi di server.",
            "auth_nonaktif",
            503,
        )

    pengguna = _akun_env(username)
    status = "approved"
    if pengguna is None and users_store.tersedia():
        try:
            data = users_store.ambil_login(username)
        except users_store.StoreError as exc:
            raise AuthError(exc.pesan, exc.kode, exc.status, exc.detail) from exc
        if data is not None:
            pengguna = {
                "username": data["username"],
                "role": data.get("role") or "operator",
                "hash": data.get("hash"),
            }
            status = str(data.get("status") or "pending")

    # Tetap jalankan verifikasi saat user tidak ada agar waktu respons serupa.
    hash_dipakai = pengguna["hash"] if pengguna else buat_hash("placeholder")
    cocok = cek_password(password, hash_dipakai)
    if pengguna is None or not cocok:
        raise AuthError("Username atau password salah.", "login_gagal", 401)

    if status != "approved":
        if status == "rejected":
            raise AuthError(
                "Pendaftaran akun ini ditolak. Hubungi admin.",
                "akun_ditolak",
                403,
            )
        raise AuthError(
            "Akun masih menunggu persetujuan admin.",
            "menunggu_persetujuan",
            403,
        )

    sekarang = datetime.now(timezone.utc)
    kedaluwarsa = sekarang + timedelta(seconds=ttl_detik())
    payload = {
        "sub": pengguna["username"],
        "role": pengguna["role"],
        "iat": int(sekarang.timestamp()),
        "exp": int(kedaluwarsa.timestamp()),
        "jti": secrets.token_hex(8),
    }
    token = jwt.encode(payload, _env("AUTH_SECRET"), algorithm=ALGORITMA)
    return {
        "token": token,
        "tipe": "Bearer",
        "kedaluwarsa": kedaluwarsa.isoformat(),
        "kedaluwarsa_detik": ttl_detik(),
        "pengguna": {"username": pengguna["username"], "role": pengguna["role"]},
    }


def baca_token(token: str) -> dict[str, Any]:
    if not aktif():
        raise AuthError("Autentikasi operator belum dikonfigurasi.", "auth_nonaktif", 503)
    try:
        payload = jwt.decode(
            token,
            _env("AUTH_SECRET"),
            algorithms=[ALGORITMA],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthError(
            "Key sudah kedaluwarsa. Masuk lagi untuk mendapatkan key baru.",
            "token_kedaluwarsa",
            401,
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise AuthError("Key tidak valid. Silakan masuk lagi.", "token_tidak_valid", 401) from exc
    return payload


def wajib_token(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """Dependency FastAPI: wajib Bearer token valid (tanpa cek role)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthError("Masuk dulu untuk melanjutkan.", "perlu_login", 401)
    return baca_token(authorization.split(" ", 1)[1].strip())


def wajib_operator(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """Dependency FastAPI: wajib Bearer token dengan role operator atau admin."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthError("Masuk dulu untuk menjalankan pipeline.", "perlu_login", 401)
    payload = baca_token(authorization.split(" ", 1)[1].strip())
    if str(payload.get("role") or "").lower() not in {"operator", "admin"}:
        raise AuthError(
            "Akun ini tidak punya izin menjalankan pipeline.",
            "bukan_operator",
            403,
        )
    return payload


def wajib_admin(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """Dependency FastAPI: wajib Bearer token dengan role admin."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthError("Masuk sebagai admin untuk melanjutkan.", "perlu_login", 401)
    payload = baca_token(authorization.split(" ", 1)[1].strip())
    if str(payload.get("role") or "").lower() != "admin":
        raise AuthError("Hanya admin yang bisa menyetujui akun.", "bukan_admin", 403)
    return payload
