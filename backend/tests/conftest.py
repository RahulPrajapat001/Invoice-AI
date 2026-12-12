import os
import sys
import tempfile
from pathlib import Path

import pytest

# Use a throwaway database + storage for every test run, and demo mode (no API key).
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["STORAGE_DIR"] = f"{_tmp}/files"
os.environ["LLM_PROVIDER"] = "demo"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

SAMPLES = Path(__file__).resolve().parents[1] / "samples"
TEST_INVOICES = Path(__file__).resolve().parents[1] / "test_invoices"


@pytest.fixture(autouse=True)
def fresh_db():
    """Every test starts with an empty database."""
    from app.db import Base, engine, init_db

    init_db()
    Base.metadata.drop_all(bind=engine)
    init_db()
    yield
