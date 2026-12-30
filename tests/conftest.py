import os
import shutil
import tempfile

_TEMP_DIR = None


def pytest_configure(config):
    global _TEMP_DIR
    _TEMP_DIR = tempfile.mkdtemp(prefix="splitup_test_")
    os.environ["SPLITUP_DB_PATH"] = os.path.join(_TEMP_DIR, "test_splitup.db")
    os.environ.setdefault("APP_ENV", "test")
    os.environ.setdefault(
        "JWT_SECRET_KEY",
        "test-only-jwt-secret-key-at-least-32-bytes-long",
    )


def pytest_sessionfinish(session, exitstatus):
    if _TEMP_DIR and os.path.isdir(_TEMP_DIR):
        shutil.rmtree(_TEMP_DIR, ignore_errors=True)
