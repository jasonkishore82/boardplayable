import asyncio

import pytest
from fastapi.testclient import TestClient

from app.bpt import DAY, OPEN_FOR, PIN_WAIT, Bpt, BptError, SqliteBptStore
from app.config import get_settings
from app.local.db import migrate, session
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


def guest(client):
    return {"Authorization": f"Bearer {client.post('/v1/local/guest').json()['access_token']}"}


def balances(res):
    body = res.json()
    return body["bank"], body["savings"], body["wallet"]


def test_a_new_player_starts_with_the_bank_full_and_the_wallet_empty(client):
    me = guest(client)
    body = client.get("/v1/bpt", headers=me).json()
    assert body == {"bank": 10000, "wallet": 0, "savings": 0, "has_pin": False, "open": True, "interest_percent": 0.5}


def test_the_bank_page_moves_bpt_between_bank_savings_and_wallet(client):
    me = guest(client)
    assert balances(client.post("/v1/bpt/withdraw", json={"amount": 300}, headers=me)) == (9700, 0, 300)
    assert balances(client.post("/v1/bpt/deposit", json={"amount": 100}, headers=me)) == (9800, 0, 200)
    assert balances(client.post("/v1/bpt/save", json={"amount": 1000}, headers=me)) == (8800, 1000, 200)
    assert balances(client.post("/v1/bpt/unsave", json={"amount": 400}, headers=me)) == (9200, 600, 200)

    def kinds(query=""):
        return [m["kind"] for m in client.get(f"/v1/bpt/moves{query}", headers=me).json()["moves"]]

    assert kinds() == ["unsave", "save", "deposit", "withdraw"]
    assert kinds("?place=wallet") == ["deposit", "withdraw"]
    assert kinds("?place=savings") == ["unsave", "save"]


def test_a_move_needs_a_whole_amount_the_place_holds(client):
    me = guest(client)
    for amount in (0, -5, 2.5, "10", None, True):
        res = client.post("/v1/bpt/withdraw", json={"amount": amount}, headers=me)
        assert res.status_code == 400
        assert res.json()["detail"] == "The amount must be a whole number of BPT."
    res = client.post("/v1/bpt/deposit", json={"amount": 1}, headers=me)
    assert res.json()["detail"] == "Your wallet does not hold that much."
    assert balances(client.get("/v1/bpt", headers=me)) == (10000, 0, 0)


def test_each_player_has_their_own_bank(client):
    ann, bob = guest(client), guest(client)
    client.post("/v1/bpt/withdraw", json={"amount": 50}, headers=ann)
    assert balances(client.get("/v1/bpt", headers=bob)) == (10000, 0, 0)


def test_a_pin_locks_the_bank_page_but_not_the_balances(client):
    me = guest(client)
    assert client.post("/v1/bpt/pin/set", json={"pin": "12a4"}, headers=me).json()["detail"] == "A PIN is 4 digits."
    assert client.post("/v1/bpt/pin/set", json={"pin": "1234"}, headers=me).json()["has_pin"] is True
    assert client.post("/v1/bpt/pin/lock", headers=me).json()["open"] is False

    assert client.post("/v1/bpt/withdraw", json={"amount": 10}, headers=me).status_code == 423
    assert client.get("/v1/bpt/moves", headers=me).status_code == 423
    assert client.get("/v1/bpt/moves?place=bank", headers=me).status_code == 423
    assert client.get("/v1/bpt", headers=me).status_code == 200
    assert client.get("/v1/bpt/moves?place=wallet", headers=me).status_code == 200

    assert client.post("/v1/bpt/pin/unlock", json={"pin": "9999"}, headers=me).json()["detail"] == "Wrong PIN. 2 tries left."
    assert client.post("/v1/bpt/pin/unlock", json={"pin": "1234"}, headers=me).json()["open"] is True
    assert client.post("/v1/bpt/withdraw", json={"amount": 10}, headers=me).status_code == 200

    # Changing or removing the PIN needs the current one.
    assert client.post("/v1/bpt/pin/remove", json={"current": "0000"}, headers=me).status_code == 400
    assert client.post("/v1/bpt/pin/remove", json={"current": "1234"}, headers=me).json()["has_pin"] is False


@pytest.fixture
def bank(tmp_path):
    path = str(tmp_path / "bank.db")
    migrate(path)
    with session(path) as conn:
        conn.execute("insert into users (id, email, created_at) values ('p', 'p@x', 'now')")
    clock = {"now": 1_000_000}
    return Bpt(SqliteBptStore(path), 10000, clock=lambda: clock["now"]), clock


def run(coro):
    return asyncio.run(coro)


def test_savings_earn_interest_for_each_whole_day(bank):
    bpt, clock = bank
    run(bpt.transfer("p", "save", 10000))
    clock["now"] += DAY - 1
    assert run(bpt.balance("p"))["savings"] == 10000
    clock["now"] += 1 + 2 * DAY
    # 0.5% three times, rounded down each day: 10050, 10100, 10150
    assert run(bpt.balance("p"))["savings"] == 10150
    assert run(bpt.moves("p", None, None, None))[0] == {"at": 1_000_000 + 3 * DAY, "kind": "interest", "amount": 150}


def test_three_wrong_pins_shut_out_pins_for_a_while(bank):
    bpt, clock = bank
    run(bpt.set_pin("p", "1234", None))
    run(bpt.lock("p"))
    for _ in range(3):
        with pytest.raises(BptError):
            run(bpt.unlock("p", "0000"))
    with pytest.raises(BptError, match="Too many wrong PINs"):
        run(bpt.unlock("p", "1234"))
    clock["now"] += PIN_WAIT
    assert run(bpt.unlock("p", "1234"))["open"] is True
    clock["now"] += OPEN_FOR
    assert run(bpt.balance("p"))["open"] is False


def test_games_take_from_and_give_to_the_wallet_only(bank):
    bpt, _ = bank
    run(bpt.transfer("p", "withdraw", 100))
    with pytest.raises(BptError, match="wallet does not hold"):
        run(bpt.take("p", 101, "roulette"))
    assert run(bpt.take("p", 60, "roulette"))["wallet"] == 40
    after = run(bpt.give("p", 150, "roulette"))
    assert (after["bank"], after["wallet"]) == (9900, 190)
    assert run(bpt.moves("p", "wallet", None, None))[0] == {"at": 1_000_000, "kind": "give", "amount": 150, "game": "roulette"}


def test_a_change_made_on_an_old_read_is_refused(bank):
    bpt, _ = bank
    store = bpt.store
    first = run(store.load("p", 10000))
    second = run(store.load("p", 10000))
    first.move(0, 100, "bank", "wallet", "withdraw")
    second.move(0, 10000, "bank", "wallet", "withdraw")
    assert run(store.save("p", first)) is True
    assert run(store.save("p", second)) is False
    assert run(bpt.balance("p"))["wallet"] == 100


def test_moves_can_be_read_for_a_stretch_of_time(bank):
    bpt, clock = bank
    for _ in range(3):
        run(bpt.transfer("p", "withdraw", 10))
        clock["now"] += DAY
    start = 1_000_000 + DAY
    assert [m["at"] for m in run(bpt.moves("p", None, start, start + DAY))] == [start]
    assert len(run(bpt.moves("p", "wallet", start, None))) == 2
