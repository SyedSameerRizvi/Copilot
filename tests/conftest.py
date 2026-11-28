import pytest

from app.bank import SEED_PATH, init_db


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "t.db"
    init_db(path, SEED_PATH)
    return path
