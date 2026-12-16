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
    assert body == {
        "bank": 10000,
        "wallet": 0,
        "savings": 0,
        "has_pin": False,
        "open": True,
        "interest_percent": 0.5,
        "loan": 0,
        "loan_limit": 5000,
        "loan_interest_percent": 1.0,
        "in_play": 0,
        "friend_loans": [],
    }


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
        conn.execute("insert into users (id, email, created_at) values ('p', 'p@x', 'now'), ('q', 'q@x', 'now')")
    clock = {"now": 1_000_000}
    return Bpt(SqliteBptStore(path), 10000, 5000, clock=lambda: clock["now"]), clock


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


def test_the_bank_lends_up_to_its_limit_and_is_repaid_from_the_bank(client):
    me = guest(client)
    body = client.post("/v1/bpt/loan/borrow", json={"amount": 4000}, headers=me).json()
    assert (body["bank"], body["loan"]) == (14000, 4000)
    res = client.post("/v1/bpt/loan/borrow", json={"amount": 1001}, headers=me)
    assert res.json()["detail"] == "The bank lends up to 5,000 BPT in all. You can borrow 1,000 more."
    assert client.post("/v1/bpt/loan/repay", json={"amount": 4001}, headers=me).json()["detail"] == "You owe the bank 4,000 BPT."
    body = client.post("/v1/bpt/loan/repay", json={"amount": 4000}, headers=me).json()
    assert (body["bank"], body["loan"]) == (10000, 0)
    kinds = [m["kind"] for m in client.get("/v1/bpt/moves?place=loan", headers=me).json()["moves"]]
    assert kinds == ["repay", "borrow"]


def test_a_bank_loan_grows_by_a_rounded_up_percent_each_whole_day(bank):
    bpt, clock = bank
    run(bpt.borrow("p", 150))
    clock["now"] += DAY - 1
    assert run(bpt.balance("p"))["loan"] == 150
    clock["now"] += 1 + DAY
    # 150 -> 152 (1.5 rounded up) -> 154 (1.52 rounded up)
    assert run(bpt.balance("p"))["loan"] == 154
    assert run(bpt.moves("p", "loan", None, None))[0] == {"at": 1_000_000 + 2 * DAY, "kind": "loan_interest", "amount": 4}


def befriend(client):
    a, b = client.post("/v1/local/guest").json(), client.post("/v1/local/guest").json()
    ha, hb = ({"Authorization": f"Bearer {p['access_token']}"} for p in (a, b))
    client.post("/v1/local/friends/request", json={"username": b["user"]["username"]}, headers=ha)
    request = client.get("/v1/local/friends", headers=hb).json()["incoming"][0]
    client.post(f"/v1/local/friends/{request['friendship_id']}/respond", json={"accept": True}, headers=hb)
    return (a["user"], ha), (b["user"], hb)


def test_a_friend_lends_only_once_they_agree_and_is_repaid_into_their_bank(client):
    (a, ha), (b, hb) = befriend(client)
    body = client.post("/v1/bpt/friend-loans", json={"friend_id": b["id"], "amount": 3000}, headers=ha).json()
    assert body["bank"] == 10000
    asked = body["friend_loans"][0]
    assert (asked["status"], asked["role"], asked["name"]) == ("asked", "borrower", b["username"])
    again = client.post("/v1/bpt/friend-loans", json={"friend_id": b["id"], "amount": 10}, headers=ha)
    assert again.status_code == 400

    # The borrower cannot agree to their own request.
    assert client.post(f"/v1/bpt/friend-loans/{asked['id']}/answer", json={"lend": True}, headers=ha).status_code == 400

    body = client.post(f"/v1/bpt/friend-loans/{asked['id']}/answer", json={"lend": True}, headers=hb).json()
    assert body["bank"] == 7000
    assert (body["friend_loans"][0]["status"], body["friend_loans"][0]["owed"]) == ("open", 3000)
    assert client.get("/v1/bpt", headers=ha).json()["bank"] == 13000

    repay = f"/v1/bpt/friend-loans/{asked['id']}/repay"
    assert client.post(repay, json={"amount": 3001}, headers=ha).status_code == 400
    assert client.post(repay, json={"amount": 1000}, headers=ha).json()["friend_loans"][0]["owed"] == 2000
    body = client.post(repay, json={"amount": 2000}, headers=ha).json()
    assert (body["bank"], body["friend_loans"][0]["status"]) == (10000, "repaid")
    lender = client.get("/v1/bpt", headers=hb).json()
    assert (lender["bank"], lender["friend_loans"][0]["status"]) == (10000, "repaid")
    kinds = [m["kind"] for m in client.get("/v1/bpt/moves?place=loan", headers=hb).json()["moves"]]
    assert kinds == ["friend_repaid", "friend_repaid", "friend_lend"]


def test_a_friend_loan_can_be_declined_or_cancelled_and_needs_a_friend(client):
    (a, ha), (b, hb) = befriend(client)
    stranger = guest(client)
    res = client.post("/v1/bpt/friend-loans", json={"friend_id": a["id"], "amount": 10}, headers=stranger)
    assert res.json()["detail"] == "You can only ask your friends for a loan."

    first = client.post("/v1/bpt/friend-loans", json={"friend_id": b["id"], "amount": 10}, headers=ha).json()["friend_loans"][0]
    body = client.post(f"/v1/bpt/friend-loans/{first['id']}/answer", json={"lend": False}, headers=hb).json()
    assert body["friend_loans"][0]["status"] == "declined"

    second = client.post("/v1/bpt/friend-loans", json={"friend_id": b["id"], "amount": 10}, headers=ha).json()["friend_loans"][0]
    assert client.post(f"/v1/bpt/friend-loans/{second['id']}/cancel", headers=hb).status_code == 400
    body = client.post(f"/v1/bpt/friend-loans/{second['id']}/cancel", headers=ha).json()
    assert body["friend_loans"][0]["status"] == "cancelled"
    lend = client.post(f"/v1/bpt/friend-loans/{second['id']}/answer", json={"lend": True}, headers=hb)
    assert lend.json()["detail"] == "This loan has already been answered."


def test_a_joint_write_lands_whole_or_not_at_all(bank):
    bpt, _ = bank
    store = bpt.store
    p, q = run(store.load("p", 10000)), run(store.load("q", 10000))
    stale_q = run(store.load("q", 10000))
    q.bank = 1
    assert run(store.save("q", q)) is True
    p.bank = 0
    stale_q.bank = 20000
    assert run(store.save_many([("p", p), ("q", stale_q)])) is False
    assert (run(store.load("p", 10000)).bank, run(store.load("q", 10000)).bank) == (10000, 1)
