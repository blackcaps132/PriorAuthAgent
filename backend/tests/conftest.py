import sys
import os

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app.api.deps import get_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def _isolate_db_override(request):
    """Apply each test module's own ``get_db`` override.

    Every test module assigns ``app.dependency_overrides[get_db]`` at import
    time, so without this the last module imported by pytest would win and all
    other modules would end up querying the wrong database.
    """
    module_override = getattr(request.module, "override_get_db", None)
    previous = app.dependency_overrides.get(get_db)

    if module_override is not None:
        app.dependency_overrides[get_db] = module_override

    yield

    if previous is not None:
        app.dependency_overrides[get_db] = previous
    else:
        app.dependency_overrides.pop(get_db, None)
