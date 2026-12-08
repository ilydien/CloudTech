"""Buat entri AUTH_USERS (hash password) untuk akun operator.

Contoh:

    python akun.py operator --role operator
    # masukkan password saat diminta, lalu salin JSON yang keluar
    # ke secret AUTH_USERS di Container App.

Alternatif tanpa prompt (untuk otomasi):

    AKUN_PASSWORD=... python akun.py operator --role operator
"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import sys

from auth import buat_hash


def main() -> int:
    parser = argparse.ArgumentParser(description="Buat hash akun operator dashboard.")
    parser.add_argument("username", help="Username akun operator")
    parser.add_argument("--role", default="operator", help="Role akun (default: operator)")
    parser.add_argument(
        "--ringkas",
        action="store_true",
        help="Cetak format username:role:hash (tanpa tanda kutip)",
    )
    args = parser.parse_args()

    password = os.getenv("AKUN_PASSWORD") or getpass.getpass("Password: ")
    if not password:
        print("Password tidak boleh kosong.", file=sys.stderr)
        return 1

    hash_password = buat_hash(password)
    if args.ringkas:
        print(f"{args.username}:{args.role}:{hash_password}")
        return 0

    data = [
        {
            "username": args.username,
            "role": args.role,
            "hash": hash_password,
        }
    ]
    print(json.dumps(data, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
