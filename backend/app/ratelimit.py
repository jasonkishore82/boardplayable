"""A small per-IP rate limit for the sign-in and sign-up endpoints, so they can't be used to spam inboxes or guess codes
and passwords.

It counts requests in memory, per process. That is enough for the single API process (see the Dockerfile); on a
serverless host each instance counts on its own, so it's a speed bump rather than a wall there. Per-email limits
(a 30-second resend cooldown and 5 tries per code) live in app/otp.py. Supabase limits password sign-ins itself.
Nothing here stores or logs email addresses.
"""

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


class RateLimit:
    def __init__(self, name: str, limit: int, window_seconds: int) -> None:
        self.name = name
        self.limit = limit
        self.window = window_seconds
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def __call__(self, request: Request) -> None:
        # With uvicorn's --proxy-headers this is the visitor's address, not the proxy's.
        key = request.client.host if request.client else "unknown"
        now = time.monotonic()
        hits = self.hits[key]
        while hits and now - hits[0] > self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            raise HTTPException(429, "Too many tries. Wait a few minutes and try again.")
        hits.append(now)
        if len(self.hits) > 10_000:  # don't grow without end: forget addresses with nothing recent
            for k in [k for k, v in self.hits.items() if not v or now - v[-1] > self.window]:
                del self.hits[k]


# Asking for an emailed code (sign-up or password reset).
send_limit = RateLimit("send", limit=10, window_seconds=600)
# Checking a code, or a password.
check_limit = RateLimit("check", limit=30, window_seconds=600)

ALL = (send_limit, check_limit)


def reset_all() -> None:
    """For tests."""
    for limit in ALL:
        limit.hits.clear()
