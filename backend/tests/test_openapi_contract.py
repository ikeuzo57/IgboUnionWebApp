import json
from pathlib import Path

import pytest

from app.main import app

CONTRACT = Path(__file__).parents[2] / "frontend" / "src" / "api" / "openapi.json"


def test_frontend_contract_file_is_current() -> None:
    if not CONTRACT.exists():
        pytest.skip("frontend contract file is not part of this checkout")

    assert json.loads(CONTRACT.read_text(encoding="utf-8")) == app.openapi(), (
        "The API changed. Regenerate the frontend contract from backend/: "
        "uv run python scripts/export_openapi.py ../frontend/src/api/openapi.json"
    )
