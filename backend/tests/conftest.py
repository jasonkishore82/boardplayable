import pytest


@pytest.fixture(autouse=True)
def _no_local_mode_from_dotenv(monkeypatch):
    """Settings also read backend/.env, which may turn LOCAL_MODE on for development. Tests must never write to the
    developer's local.db, so local mode is off unless a test turns it on (the local-mode tests set it, with their
    own temporary database)."""
    monkeypatch.setenv("LOCAL_MODE", "false")


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    """Each test starts with no requests counted against the sign-in rate limits."""
    from app.ratelimit import reset_all

    reset_all()
