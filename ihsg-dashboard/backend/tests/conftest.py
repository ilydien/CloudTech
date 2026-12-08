import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

os.environ.setdefault("DATA_SOURCE", "dummy")
os.environ.setdefault("DEBUG", "true")
os.environ.setdefault("CACHE_TTL_SECONDS", "300")
