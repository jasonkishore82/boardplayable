"""Email one-time codes for sign-up.

The API makes the 6-digit code, stores only a keyed hash of it, and emails it with Resend. The storage is
pluggable: `HttpGateway` keeps codes in Supabase (table `email_otps`, readable by the service role alone), so
it works on serverless hosts such as Vercel. `app.local.gateway.SqliteGateway` keeps them in a local SQLite file.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Protocol
from urllib.parse import quote

import httpx
from fastapi import Depends, HTTPException

from .config import Settings, get_settings
from .emails import code_email, logo_attachment

CODE_TTL_MINUTES = 10
RESEND_COOLDOWN_SECONDS = 30
MAX_ATTEMPTS = 5
BAD_CODE = "That code is wrong or has expired. Request a new one."

# What a code is for. Each kind is stored under its own key, so a sign-up code can't reset a password.
Purpose = Literal["signup", "reset"]


def record_key(email: str, purpose: Purpose) -> str:
    return email if purpose == "signup" else f"{purpose}:{email}"


def new_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_code(email: str, code: str, secret: str) -> str:
    return hmac.new(secret.encode(), f"{email}:{code}".encode(), hashlib.sha256).hexdigest()


def parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


async def deliver_email(resend_key: str, sender: str, email: str, code: str, purpose: Purpose = "signup") -> None:
    """Send the code with Resend. Raises a 502 when Resend refuses."""
    subject, html, text = code_email(code, CODE_TTL_MINUTES, purpose)
    async with httpx.AsyncClient(timeout=15) as client:
        res = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {resend_key}", "User-Agent": "boardplayable-api/1.0"},
            json={
                "from": sender,
                "to": [email],
                "subject": subject,
                "html": html,
                "text": text,
                "attachments": [logo_attachment()],
            },
        )
    if res.status_code >= 400:
        raise HTTPException(502, "We couldn't send the email. Try again in a moment.")


class OtpGateway(Protocol):
    def hash(self, email: str, code: str) -> str: ...
    async def get_record(self, email: str) -> dict[str, Any] | None: ...
    async def save_record(self, email: str, code_hash: str, expires_at: datetime, sent_at: datetime) -> None: ...
    async def set_attempts(self, email: str, attempts: int) -> None: ...
    async def delete_record(self, email: str) -> None: ...
    async def send_email(self, email: str, code: str, purpose: Purpose = "signup") -> None: ...


async def issue_code(gateway: OtpGateway, email: str, purpose: Purpose = "signup") -> str:
    """Make a code, store its hash, and email it. Returns the code (the caller must not expose it in production)."""
    key = record_key(email, purpose)
    now = datetime.now(timezone.utc)
    record = await gateway.get_record(key)
    if record and now - parse_time(record["sent_at"]) < timedelta(seconds=RESEND_COOLDOWN_SECONDS):
        raise HTTPException(429, "Wait a few seconds before asking for another code.")

    code = new_code()
    await gateway.save_record(key, gateway.hash(key, code), now + timedelta(minutes=CODE_TTL_MINUTES), now)
    await gateway.send_email(email, code, purpose)
    return code


async def check_code(gateway: OtpGateway, email: str, code: str, purpose: Purpose = "signup") -> None:
    """Raises unless `code` is the live code for `email` and `purpose`. A good code is used up."""
    key = record_key(email, purpose)
    now = datetime.now(timezone.utc)
    record = await gateway.get_record(key)
    if not record or parse_time(record["expires_at"]) < now:
        raise HTTPException(400, BAD_CODE)

    attempts = int(record["attempts"])
    if attempts >= MAX_ATTEMPTS:
        raise HTTPException(429, "Too many wrong codes. Request a new one.")
    # Count the try before checking it, so a failed request can't be retried for free.
    await gateway.set_attempts(key, attempts + 1)

    if not hmac.compare_digest(record["code_hash"], gateway.hash(key, code)):
        raise HTTPException(400, BAD_CODE)
    await gateway.delete_record(key)


class HttpGateway:
    """Talks to Supabase (storage and user admin) and Resend (email)."""

    def __init__(self, settings: Settings) -> None:
        self.url = settings.supabase_url.rstrip("/")
        self.key = settings.supabase_service_role_key
        self.resend_key = settings.resend_api_key
        self.sender = settings.resend_from_email
        self.secret = settings.otp_secret or self.key

    def hash(self, email: str, code: str) -> str:
        return hash_code(email, code, self.secret)

    @property
    def _headers(self) -> dict[str, str]:
        return {"apikey": self.key, "Authorization": f"Bearer {self.key}"}

    async def _request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        async with httpx.AsyncClient(timeout=15) as client:
            return await client.request(method, url, **kwargs)

    async def get_record(self, email: str) -> dict[str, Any] | None:
        res = await self._request(
            "GET",
            f"{self.url}/rest/v1/email_otps?email=eq.{quote(email, safe='')}&select=*",
            headers=self._headers,
        )
        res.raise_for_status()
        rows = res.json()
        return rows[0] if rows else None

    async def save_record(self, email: str, code_hash: str, expires_at: datetime, sent_at: datetime) -> None:
        res = await self._request(
            "POST",
            f"{self.url}/rest/v1/email_otps?on_conflict=email",
            headers={**self._headers, "Prefer": "resolution=merge-duplicates,return=minimal"},
            json={
                "email": email,
                "code_hash": code_hash,
                "attempts": 0,
                "expires_at": expires_at.isoformat(),
                "sent_at": sent_at.isoformat(),
            },
        )
        res.raise_for_status()

    async def set_attempts(self, email: str, attempts: int) -> None:
        res = await self._request(
            "PATCH",
            f"{self.url}/rest/v1/email_otps?email=eq.{quote(email, safe='')}",
            headers=self._headers,
            json={"attempts": attempts},
        )
        res.raise_for_status()

    async def delete_record(self, email: str) -> None:
        res = await self._request(
            "DELETE", f"{self.url}/rest/v1/email_otps?email=eq.{quote(email, safe='')}", headers=self._headers
        )
        res.raise_for_status()

    async def send_email(self, email: str, code: str, purpose: Purpose = "signup") -> None:
        await deliver_email(self.resend_key, self.sender, email, code, purpose)

    async def find_user_id(self, email: str) -> str | None:
        """The id of the account with this email, or None. Asks for a recovery link, which Supabase only makes for an
        existing user; the link itself is never used or sent."""
        res = await self._request(
            "POST",
            f"{self.url}/auth/v1/admin/generate_link",
            headers=self._headers,
            json={"type": "recovery", "email": email},
        )
        if res.status_code in (400, 404, 422):
            return None
        if res.status_code >= 400:
            raise HTTPException(502, "We couldn't reset your password. Try again in a moment.")
        data = res.json()
        return data.get("id") or (data.get("user") or {}).get("id")

    async def set_password(self, user_id: str, password: str) -> None:
        res = await self._request(
            "PUT",
            f"{self.url}/auth/v1/admin/users/{quote(user_id, safe='')}",
            headers=self._headers,
            json={"password": password, "email_confirm": True},
        )
        if res.status_code == 422:
            # Supabase refused the password itself (too weak for the project's rules).
            raise HTTPException(400, res.json().get("msg") or "Choose a stronger password.")
        if res.status_code >= 400:
            raise HTTPException(502, "We couldn't save your new password. Try again in a moment.")

    async def sign_in_token(self, email: str) -> str:
        """Make sure the user exists (confirmed), then return a one-time token the browser can exchange for a session."""
        created = await self._request(
            "POST",
            f"{self.url}/auth/v1/admin/users",
            headers=self._headers,
            json={"email": email, "email_confirm": True},
        )
        # 422 means the account already exists, which is fine.
        if created.status_code >= 400 and created.status_code != 422:
            raise HTTPException(502, "We couldn't create your account. Try again in a moment.")
        link = await self._request(
            "POST",
            f"{self.url}/auth/v1/admin/generate_link",
            headers=self._headers,
            json={"type": "magiclink", "email": email},
        )
        if link.status_code >= 400:
            raise HTTPException(502, "We couldn't sign you in. Try again in a moment.")
        return link.json()["hashed_token"]


def get_gateway(settings: Settings = Depends(get_settings)) -> HttpGateway:
    if not (settings.supabase_url and settings.supabase_service_role_key and settings.resend_api_key):
        raise HTTPException(503, "Email sign-up isn't configured on the server.")
    return HttpGateway(settings)
