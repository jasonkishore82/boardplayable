from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.otp import MAX_ATTEMPTS, get_gateway, hash_code


class FakeGateway:
    def __init__(self):
        self.records = {}
        self.sent = []
        self.created = []
        self.users = {"ada@example.com": "user-ada"}
        self.passwords = {}
        self.reset_sent = []

    def hash(self, email, code):
        return hash_code(email, code, "test-secret")

    async def get_record(self, email):
        return self.records.get(email)

    async def save_record(self, email, code_hash, expires_at, sent_at):
        self.records[email] = {
            "email": email,
            "code_hash": code_hash,
            "attempts": 0,
            "expires_at": expires_at.isoformat(),
            "sent_at": sent_at.isoformat(),
        }

    async def set_attempts(self, email, attempts):
        self.records[email]["attempts"] = attempts

    async def delete_record(self, email):
        self.records.pop(email, None)

    async def send_email(self, email, code, purpose="signup"):
        (self.sent if purpose == "signup" else self.reset_sent).append((email, code))

    async def find_user_id(self, email):
        return self.users.get(email)

    async def set_password(self, user_id, password):
        self.passwords[user_id] = password

    async def sign_in_token(self, email):
        self.created.append(email)
        return "token-hash-123"


@pytest.fixture
def gateway():
    return FakeGateway()


@pytest.fixture
def client(gateway):
    app = create_app()
    app.dependency_overrides[get_gateway] = lambda: gateway
    return TestClient(app)


def send(client, email="Ada@Example.com"):
    return client.post("/v1/otp/send", json={"email": email, "age_confirmed": True})


def test_send_emails_a_six_digit_code(client, gateway):
    assert send(client).json() == {"sent": True}
    email, code = gateway.sent[0]
    assert email == "ada@example.com"
    assert len(code) == 6 and code.isdigit()
    # Only a hash is stored, never the code itself.
    assert code not in str(gateway.records["ada@example.com"])


def test_send_rejects_bad_email(client):
    assert send(client, "nope").status_code == 400


def test_send_has_a_cooldown(client):
    assert send(client).status_code == 200
    assert send(client).status_code == 429


def test_verify_with_the_right_code(client, gateway):
    send(client)
    _, code = gateway.sent[0]
    res = client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": code})
    assert res.status_code == 200
    assert res.json() == {"token_hash": "token-hash-123"}
    assert gateway.created == ["ada@example.com"]
    # A code works once.
    again = client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": code})
    assert again.status_code == 400


def test_verify_rejects_a_wrong_code(client, gateway):
    send(client)
    _, code = gateway.sent[0]
    wrong = "000000" if code != "000000" else "111111"
    res = client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": wrong})
    assert res.status_code == 400
    assert gateway.records["ada@example.com"]["attempts"] == 1
    assert gateway.created == []


def test_verify_locks_after_too_many_tries(client, gateway):
    send(client)
    _, code = gateway.sent[0]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(MAX_ATTEMPTS):
        client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": wrong})
    # Even the right code is refused now.
    res = client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": code})
    assert res.status_code == 429


def test_verify_rejects_an_expired_code(client, gateway):
    send(client)
    _, code = gateway.sent[0]
    gateway.records["ada@example.com"]["expires_at"] = (
        datetime.now(timezone.utc) - timedelta(minutes=1)
    ).isoformat()
    res = client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": code})
    assert res.status_code == 400


def test_verify_without_a_request(client):
    assert client.post("/v1/otp/verify", json={"email": "ghost@example.com", "code": "123456"}).status_code == 400


def test_verify_needs_six_digits(client):
    assert client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": "12ab"}).status_code == 422


# ---- Forgot password ----


def reset_send(client, email="Ada@Example.com"):
    return client.post("/v1/otp/reset/send", json={"email": email})


def reset_confirm(client, code, password="new-password-1", email="ada@example.com"):
    return client.post("/v1/otp/reset/confirm", json={"email": email, "code": code, "password": password})


def test_reset_emails_a_code_to_an_existing_account(client, gateway):
    assert reset_send(client).json() == {"sent": True}
    email, code = gateway.reset_sent[0]
    assert email == "ada@example.com" and len(code) == 6
    assert gateway.sent == []  # not a sign-up email


def test_reset_for_an_unknown_email_looks_the_same_but_sends_nothing(client, gateway):
    res = reset_send(client, "nobody@example.com")
    assert res.status_code == 200 and res.json() == {"sent": True}
    assert gateway.reset_sent == []


def test_reset_with_the_right_code_saves_the_password_once(client, gateway):
    reset_send(client)
    _, code = gateway.reset_sent[0]
    assert reset_confirm(client, code).json() == {"reset": True}
    assert gateway.passwords == {"user-ada": "new-password-1"}
    assert reset_confirm(client, code, "another-password").status_code == 400


def test_reset_rejects_a_wrong_code(client, gateway):
    reset_send(client)
    _, code = gateway.reset_sent[0]
    wrong = "000000" if code != "000000" else "111111"
    assert reset_confirm(client, wrong).status_code == 400
    assert gateway.passwords == {}


def test_reset_needs_a_long_enough_password(client, gateway):
    reset_send(client)
    _, code = gateway.reset_sent[0]
    assert reset_confirm(client, code, "short").status_code == 422
    assert gateway.passwords == {}


def test_sign_up_and_reset_codes_are_separate(client, gateway):
    send(client)
    _, signup_code = gateway.sent[0]
    # A sign-up code can't reset a password...
    assert reset_confirm(client, signup_code).status_code == 400
    reset_send(client)
    _, reset_code = gateway.reset_sent[0]
    # ...and a reset code can't sign anyone in.
    assert client.post("/v1/otp/verify", json={"email": "ada@example.com", "code": reset_code}).status_code == 400


def test_sign_up_code_needs_the_age_check(client, gateway):
    res = client.post("/v1/otp/send", json={"email": "kid@example.com"})
    assert res.status_code == 400
    assert gateway.sent == [] and gateway.records == {}
    assert client.post("/v1/otp/send", json={"email": "kid@example.com", "age_confirmed": False}).status_code == 400


def test_code_requests_are_rate_limited_per_address(client, gateway):
    for i in range(10):
        assert send(client, f"user{i}@example.com").status_code == 200
    assert send(client, "one-more@example.com").status_code == 429
    assert len(gateway.sent) == 10
