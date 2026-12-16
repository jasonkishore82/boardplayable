import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.local.bot import BOT_ID
from app.main import create_app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCAL_MODE", "true")
    monkeypatch.setenv("LOCAL_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("RESEND_API_KEY", "")
    get_settings.cache_clear()
    with TestClient(create_app()) as c:
        yield c
    get_settings.cache_clear()


def make_user(client, name):
    email = f"{name}@example.com"
    code = client.post("/v1/local/otp/send", json={"email": email, "age_confirmed": True}).json()["dev_code"]
    first = client.post("/v1/local/otp/verify", json={"email": email, "code": code}).json()
    done = client.post(
        "/v1/local/signup/complete",
        json={"username": name, "password": "correct horse"},
        headers={"Authorization": f"Bearer {first['access_token']}"},
    ).json()
    return {"id": done["user"]["id"], "h": {"Authorization": f"Bearer {done['access_token']}"}}


def test_new_users_start_with_the_test_bot_as_a_friend(client):
    ada = make_user(client, "ada")
    lists = client.get("/v1/local/friends", headers=ada["h"]).json()
    assert [f["username"] for f in lists["friends"]] == ["playbot"]
    assert lists["friends"][0]["user_id"] == BOT_ID


def test_bot_replies_to_messages(client):
    ada = make_user(client, "ada")
    sent = client.post(f"/v1/local/messages/{BOT_ID}", json={"body": "hello bot"}, headers=ada["h"])
    assert sent.status_code == 200
    thread = client.get(f"/v1/local/messages/{BOT_ID}", headers=ada["h"]).json()
    assert [m["sender_id"] for m in thread] == [ada["id"], BOT_ID]
    assert thread[0]["body"] == "hello bot"


def test_friend_request_flow_and_chat(client):
    ada, bob = make_user(client, "ada"), make_user(client, "bob")
    assert client.post("/v1/local/friends/request", json={"username": "Bob"}, headers=ada["h"]).status_code == 200

    # Bob sees it, Ada sees it as waiting.
    bob_lists = client.get("/v1/local/friends", headers=bob["h"]).json()
    assert [r["username"] for r in bob_lists["incoming"]] == ["ada"]
    assert [r["username"] for r in client.get("/v1/local/friends", headers=ada["h"]).json()["outgoing"]] == ["bob"]

    # No chatting until accepted.
    assert client.post(f"/v1/local/messages/{bob['id']}", json={"body": "hi"}, headers=ada["h"]).status_code == 403

    fid = bob_lists["incoming"][0]["friendship_id"]
    assert client.post(f"/v1/local/friends/{fid}/respond", json={"accept": True}, headers=bob["h"]).status_code == 200

    assert client.post(f"/v1/local/messages/{bob['id']}", json={"body": "hi bob"}, headers=ada["h"]).status_code == 200
    assert client.post(f"/v1/local/messages/{ada['id']}", json={"body": "hi ada"}, headers=bob["h"]).status_code == 200
    thread = client.get(f"/v1/local/messages/{ada['id']}", headers=bob["h"]).json()
    assert [m["body"] for m in thread] == ["hi bob", "hi ada"]


def test_request_errors(client):
    ada, bob = make_user(client, "ada"), make_user(client, "bob")
    assert client.post("/v1/local/friends/request", json={"username": "nobody"}, headers=ada["h"]).status_code == 404
    assert client.post("/v1/local/friends/request", json={"username": "ada"}, headers=ada["h"]).status_code == 400
    assert client.post("/v1/local/friends/request", json={"username": "bob"}, headers=ada["h"]).status_code == 200
    assert client.post("/v1/local/friends/request", json={"username": "bob"}, headers=ada["h"]).status_code == 409
    # Bob asking Ada back is also a duplicate.
    assert client.post("/v1/local/friends/request", json={"username": "ada"}, headers=bob["h"]).status_code == 409


def test_only_the_recipient_can_answer(client):
    ada, bob = make_user(client, "ada"), make_user(client, "bob")
    client.post("/v1/local/friends/request", json={"username": "bob"}, headers=ada["h"])
    fid = client.get("/v1/local/friends", headers=bob["h"]).json()["incoming"][0]["friendship_id"]
    assert client.post(f"/v1/local/friends/{fid}/respond", json={"accept": True}, headers=ada["h"]).status_code == 404


def test_messages_are_validated_and_private(client):
    ada, bob, eve = make_user(client, "ada"), make_user(client, "bob"), make_user(client, "eve")
    client.post("/v1/local/friends/request", json={"username": "bob"}, headers=ada["h"])
    fid = client.get("/v1/local/friends", headers=bob["h"]).json()["incoming"][0]["friendship_id"]
    client.post(f"/v1/local/friends/{fid}/respond", json={"accept": True}, headers=bob["h"])

    assert client.post(f"/v1/local/messages/{bob['id']}", json={"body": "   "}, headers=ada["h"]).status_code == 400
    assert client.post(f"/v1/local/messages/{bob['id']}", json={"body": "x" * 1001}, headers=ada["h"]).status_code == 400
    # A third person cannot read the conversation.
    assert client.get(f"/v1/local/messages/{bob['id']}", headers=eve["h"]).status_code == 403
    assert client.get(f"/v1/local/messages/{ada['id']}", headers=eve["h"]).status_code == 403


def test_declined_and_removed_friends_cannot_chat(client):
    ada, bob = make_user(client, "ada"), make_user(client, "bob")
    client.post("/v1/local/friends/request", json={"username": "bob"}, headers=ada["h"])
    fid = client.get("/v1/local/friends", headers=bob["h"]).json()["incoming"][0]["friendship_id"]
    client.post(f"/v1/local/friends/{fid}/respond", json={"accept": True}, headers=bob["h"])
    assert client.delete(f"/v1/local/friends/{fid}", headers=ada["h"]).status_code == 200
    assert client.post(f"/v1/local/messages/{bob['id']}", json={"body": "hi"}, headers=ada["h"]).status_code == 403


def test_username_search_matches_as_you_type(client):
    ada = make_user(client, "ada")
    for name in ("bob", "bobby", "jimbob", "carol"):
        make_user(client, name)
    names = lambda q: [u["username"] for u in client.get("/v1/local/users/search", params={"q": q}, headers=ada["h"]).json()]

    # Names starting with the text come first, shortest first; then names containing it.
    assert names("bo") == ["bob", "bobby", "jimbob", "playbot"]
    assert names("BOB") == ["bob", "bobby", "jimbob"]
    assert names("ada") == []  # never yourself
    assert names("") == [] and names("%") == []
    # An underscore matches only an underscore, not any character.
    make_user(client, "a_b")
    make_user(client, "axb")
    assert names("a_") == ["a_b"]


def test_ticks_go_sent_then_delivered_then_read(client):
    ada, bob = make_user(client, "ada"), make_user(client, "bob")
    client.post("/v1/local/friends/request", json={"username": "bob"}, headers=ada["h"])
    fid = client.get("/v1/local/friends", headers=bob["h"]).json()["incoming"][0]["friendship_id"]
    client.post(f"/v1/local/friends/{fid}/respond", json={"accept": True}, headers=bob["h"])

    sent = client.post(f"/v1/local/messages/{bob['id']}", json={"body": "hi bob"}, headers=ada["h"]).json()
    assert sent["delivered_at"] is None and sent["read_at"] is None

    # Bob's app loads his chats: delivered, and the chat row shows it as his one unread message.
    row = next(f for f in client.get("/v1/local/friends", headers=bob["h"]).json()["friends"] if f["username"] == "ada")
    assert row["unread"] == 1 and row["last"]["body"] == "hi bob"
    mine = client.get(f"/v1/local/messages/{bob['id']}", headers=ada["h"]).json()[-1]
    assert mine["delivered_at"] is not None and mine["read_at"] is None

    # Bob opens the chat: read.
    client.get(f"/v1/local/messages/{ada['id']}", headers=bob["h"])
    mine = client.get(f"/v1/local/messages/{bob['id']}", headers=ada["h"]).json()[-1]
    assert mine["read_at"] is not None
    row = next(f for f in client.get("/v1/local/friends", headers=bob["h"]).json()["friends"] if f["username"] == "ada")
    assert row["unread"] == 0
    # Reading your own thread doesn't mark your own messages as read.
    assert client.get(f"/v1/local/messages/{ada['id']}", headers=bob["h"]).json()[-1]["sender_id"] == ada["id"]
