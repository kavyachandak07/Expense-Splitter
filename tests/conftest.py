"""Runs before the tests: use a throwaway database, never your real one."""
import os
import tempfile

_folder = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", f"sqlite:///{_folder}/test.db")
os.environ.setdefault("SECRET_KEY", "test-secret")
