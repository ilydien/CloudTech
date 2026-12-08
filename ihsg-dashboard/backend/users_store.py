"""Penyimpanan akun registrasi mandiri di Azure Table Storage."""

from __future__ import annotations

import os
import threading
from datetime import datetime, timezone
from typing import Any

PARTISI = "user"
_lock = threading.Lock()
_klien: dict[str, Any] = {"tabel": None, "dibuat": False}


class StoreError(Exception):
    def __init__(self, pesan: str, kode: str = "table_gagal", status: int = 503, detail: str | None = None):
        super().__init__(pesan)
        self.pesan = pesan
        self.kode = kode
        self.status = status
        self.detail = detail


class DuplicateUser(StoreError):
    def __init__(self, username: str):
        super().__init__(
            f"Username {username!r} sudah terdaftar.",
            "username_dipakai",
            409,
        )


def _env(nama: str, bawaan: str | None = None) -> str | None:
    nilai = os.getenv(nama)
    if nilai is None:
        return bawaan
    nilai = nilai.strip()
    return nilai or bawaan


def tersedia() -> bool:
    return bool(_env("AZURE_STORAGE_ACCOUNT_URL") or _env("AZURE_STORAGE_ACCOUNT_NAME"))


def _endpoint() -> str:
    url = _env("AZURE_STORAGE_ACCOUNT_URL")
    if url:
        dasar = url.rstrip("/")
        if dasar.endswith(".blob.core.windows.net"):
            return dasar.replace(".blob.core.windows.net", ".table.core.windows.net")
        return f"{dasar}/table"
    akun = _env("AZURE_STORAGE_ACCOUNT_NAME")
    if not akun:
        raise StoreError("Alamat storage belum dikonfigurasi.", "table_tidak_aktif")
    return f"https://{akun}.table.core.windows.net"


def _tabel():
    if _klien["tabel"] is not None:
        return _klien["tabel"]

    with _lock:
        if _klien["tabel"] is not None:
            return _klien["tabel"]
        try:
            from azure.data.tables import TableServiceClient

            conn = _env("AZURE_STORAGE_CONNECTION_STRING")
            if conn:
                # Hanya untuk pengembangan lokal; di produksi memakai identitas terkelola.
                layanan = TableServiceClient.from_connection_string(conn)
            else:
                from azure.identity import DefaultAzureCredential

                layanan = TableServiceClient(
                    endpoint=_endpoint(),
                    credential=DefaultAzureCredential(exclude_interactive_browser_credential=True),
                )
            nama = _env("AUTH_TABLE", "dashboardusers") or "dashboardusers"
            if not _klien["dibuat"]:
                from azure.core.exceptions import ResourceExistsError

                try:
                    layanan.create_table(nama)
                except ResourceExistsError:
                    pass
                _klien["dibuat"] = True
            _klien["tabel"] = layanan.get_table_client(nama)
            return _klien["tabel"]
        except StoreError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise StoreError(
                "Tidak dapat membuka tabel akun di Azure.",
                "table_gagal",
                503,
                f"{type(exc).__name__}: {exc}",
            ) from exc


def _kunci(username: str) -> str:
    return username.strip().lower()


def _rapikan(entity: dict[str, Any]) -> dict[str, Any]:
    return {
        "username": entity.get("username") or entity.get("RowKey"),
        "role": str(entity.get("role") or "operator"),
        "status": str(entity.get("status") or "pending"),
        "dibuat": entity.get("dibuat"),
        "disetujui": entity.get("disetujui"),
        "disetujui_oleh": entity.get("disetujui_oleh"),
    }


def ambil(username: str) -> dict[str, Any] | None:
    from azure.core.exceptions import ResourceNotFoundError

    try:
        entity = _tabel().get_entity(PARTISI, _kunci(username))
    except ResourceNotFoundError:
        return None
    except StoreError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise StoreError(
            "Gagal membaca akun dari tabel.",
            "table_gagal",
            503,
            f"{type(exc).__name__}: {exc}",
        ) from exc
    return _rapikan(entity)


def ambil_hash(username: str) -> str | None:
    data = ambil_login(username)
    return data.get("hash") if data else None


def ambil_login(username: str) -> dict[str, Any] | None:
    """Data akun termasuk hash, hanya dipakai internal proses login."""
    from azure.core.exceptions import ResourceNotFoundError

    try:
        entity = _tabel().get_entity(PARTISI, _kunci(username))
    except ResourceNotFoundError:
        return None
    except StoreError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise StoreError(
            "Gagal membaca akun dari tabel.",
            "table_gagal",
            503,
            f"{type(exc).__name__}: {exc}",
        ) from exc
    hasil = _rapikan(entity)
    hasil["hash"] = entity.get("password_hash")
    return hasil


def buat(username: str, password_hash: str, role: str = "operator") -> dict[str, Any]:
    from azure.core.exceptions import ResourceExistsError

    entity = {
        "PartitionKey": PARTISI,
        "RowKey": _kunci(username),
        "username": username.strip(),
        "password_hash": password_hash,
        "role": role,
        "status": "pending",
        "dibuat": datetime.now(timezone.utc).isoformat(),
    }
    try:
        _tabel().create_entity(entity)
    except ResourceExistsError as exc:
        raise DuplicateUser(username) from exc
    except StoreError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise StoreError(
            "Gagal menyimpan akun baru.",
            "table_gagal",
            503,
            f"{type(exc).__name__}: {exc}",
        ) from exc
    return _rapikan(entity)


def daftar(status: str | None = None) -> list[dict[str, Any]]:
    kueri = f"PartitionKey eq '{PARTISI}'"
    if status:
        kueri += f" and status eq '{status}'"
    try:
        entity = list(_tabel().query_entities(kueri))
    except StoreError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise StoreError(
            "Gagal membaca daftar akun.",
            "table_gagal",
            503,
            f"{type(exc).__name__}: {exc}",
        ) from exc
    hasil = [_rapikan(item) for item in entity]
    hasil.sort(key=lambda item: str(item.get("dibuat") or ""))
    return hasil


def ubah_status(username: str, status: str, oleh: str) -> dict[str, Any]:
    from azure.core.exceptions import ResourceNotFoundError

    try:
        tabel = _tabel()
        entity = tabel.get_entity(PARTISI, _kunci(username))
        entity["status"] = status
        entity["disetujui"] = datetime.now(timezone.utc).isoformat()
        entity["disetujui_oleh"] = oleh
        tabel.update_entity(entity, mode="merge")
    except ResourceNotFoundError as exc:
        raise StoreError(f"Akun {username!r} tidak ditemukan.", "akun_tidak_ada", 404) from exc
    except StoreError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise StoreError(
            "Gagal memperbarui status akun.",
            "table_gagal",
            503,
            f"{type(exc).__name__}: {exc}",
        ) from exc
    return _rapikan(entity)
