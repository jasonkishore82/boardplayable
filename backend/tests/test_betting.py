"""Bet mode in chess and tic-tac-toe rooms: stakes held from the wallet, paid out once, and the rules for leaving."""

import asyncio

import pytest
from fastapi.testclient import TestClient

import app.realtime.rooms as room_module
from app.betting import BetError, friend_payout, house_profit, parse_stake
from app.bpt import DAY, HOLD_LIMIT, Bpt, SqliteBptStore
from app.config import Settings, get_settings
from app.games.tictactoe import MoveError, TicTacToe
from app.local.db import migrate, now_iso, session
from app.main import create_app
from tests.test_api import SECRET, make_token

FOOLS_MATE = [("f2", "f3"), ("e7", "e5"), ("g2", "g4"), ("d8", "h4")]  # black wins in four moves


@pytest.fixture
def db(tmp_path):
    path = str(tmp_path / "bets.db")
    migrate(path)
    with session(path) as conn:
        for uid, name in (("a", "ada"), ("b", "bob")):
            conn.execute("insert into users (id, email, created_at) values (?, ?, ?)", (uid, f"{uid}@example.com", now_iso()))
            conn.execute(
                "insert into profiles (id, username, created_at, updated_at) values (?, ?, ?, ?)",
                (uid, name, now_iso(), now_iso()),
            )
    return path


@pytest.fixture
def bank(db):
    return Bpt(SqliteBptStore(db), bank_start=10000, loan_limit=5000)


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(room_module, "BOT_DELAY", 0)
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(local_mode=True, local_db_path=db, supabase_jwt_secret=SECRET)
    return TestClient(app)


def run(coro):
    return asyncio.run(coro)


def fill_wallet(bank, uid, amount):
    run(bank.transfer(uid, "withdraw", amount))


def wallet(bank, uid):
    return run(bank.balance(uid))["wallet"]


def connect(client, room, uid, name, **params):
    query = "".join(f"&{k}={v}" for k, v in params.items())
    return client.websocket_connect(f"/v1/rooms/{room}?token={make_token(uid, name)}{query}")


# The test client runs each socket on its own event loop, and a socket already waiting isn't woken by a message sent
# from another loop. So after an action, read the socket of whoever acted first: by the time their answer arrives,
# the other player's copy is already waiting to be read. (The real server runs one loop, where this can't happen.)


def next_of(ws, kind, pred=lambda m: True):
    for _ in range(40):
        message = ws.receive_json()
        if message["type"] == kind and pred(message):
            return message
    raise AssertionError(f"no {kind} message arrived")


def play(white, black, moves):
    """Play the moves, and return the game as it stands after the last one."""
    game = None
    for i, (origin, target) in enumerate(moves):
        mover, other = (white, black) if i % 2 == 0 else (black, white)
        mover.send_json({"type": "move", "from": origin, "to": target})
        for ws in (mover, other):
            game = next_of(ws, "state", lambda m, n=i + 1: len(m["game"]["history"]) == n or m["game"]["winner"])["game"]
    return game


# ---- The rules ----


def test_stakes_must_be_within_the_limits():
    assert parse_stake("") is None and parse_stake("0") is None
    assert parse_stake("250") == 250
    for bad in ("5", "1001", "12.5", "-10", "lots"):
        with pytest.raises(BetError):
            parse_stake(bad)


def test_the_friend_fee_is_five_percent_of_the_pot():
    assert friend_payout(500) == (475, 25)
    assert friend_payout(20) == (19, 1)


def test_bot_odds_follow_the_rating_gap():
    # The table in docs/BETTING_PLAN.md, for a 100 BPT stake and a settled player.
    assert house_profit(100, "bot-maia-1500", 1500, 1200, 50) == 500  # capped at 5x
    assert house_profit(100, "bot-maia-1500", 1500, 1500, 50) == 95
    assert house_profit(100, "bot-maia-1100", 1100, 1500, 50) == 9
    # New players and bots without a rating use the fixed table.
    assert house_profit(100, "bot-maia-1500", 1500, 1200, 3) == 200
    assert house_profit(100, "bot-easy", None, 1500, 50) == 25
    assert house_profit(100, "bot-medium", None, None, 0) == 60


# ---- The bank ----


def test_a_round_is_paid_once(bank):
    fill_wallet(bank, "a", 500)
    run(bank.hold_bet("a", 100, "chess:x#1", "chess"))
    run(bank.hold_bet("a", 100, "chess:x#1", "chess"))  # the same round again takes nothing more
    assert wallet(bank, "a") == 400
    assert run(bank.balance("a"))["in_play"] == 100
    assert run(bank.settle_bet("a", "chess:x#1", 190)) == 190
    assert run(bank.settle_bet("a", "chess:x#1", 190)) is None
    assert wallet(bank, "a") == 590


def test_a_stake_left_behind_is_refunded(bank):
    fill_wallet(bank, "a", 500)
    clock = [bank.clock()]
    bank.clock = lambda: clock[0]
    run(bank.hold_bet("a", 100, "chess:gone#1", "chess"))
    clock[0] += HOLD_LIMIT + 1
    assert wallet(bank, "a") == 500
    assert run(bank.balance("a"))["in_play"] == 0


def test_no_betting_on_borrowed_bpt(bank):
    fill_wallet(bank, "a", 100)
    run(bank.borrow("a", 1000))
    with pytest.raises(Exception, match="owe the bank"):
        run(bank.hold_bet("a", 50, "chess:x#1", "chess"))


def test_winnings_from_bots_stop_at_the_daily_cap(bank):
    fill_wallet(bank, "a", 5000)
    run(bank.hold_bet("a", 1000, "chess:b#1", "chess", house=True))
    assert run(bank.settle_bet("a", "chess:b#1", 1000 + 1900, house_cap=2000)) == 2900
    run(bank.hold_bet("a", 1000, "chess:b#2", "chess", house=True))
    assert run(bank.settle_bet("a", "chess:b#2", 1000 + 1900, house_cap=2000)) == 1100  # only 100 of it left today
    assert run(bank.hold_bet("a", 10, "chess:b#3", "chess", house=True)) == 2000
    bank.clock = lambda: run_clock() + DAY  # the next day starts again
    assert run(bank.hold_bet("a", 10, "chess:b#4", "chess", house=True)) == 0


def run_clock():
    from app.bpt import now_ms

    return now_ms()


# ---- Rooms: against a friend ----


def test_a_friend_bet_starts_once_both_agree_and_pays_the_winner(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 1000)
    with connect(client, "chess:f1", "a", "ada", stake=100) as white:
        next_of(white, "state")
        with connect(client, "chess:f1", "b", "bob") as black:
            game = next_of(black, "state", lambda m: m["game"]["seats"]["black"])["game"]
            assert game["bet"]["stake"] == 100 and game["bet"]["accepted"] == ["white"] and not game["bet"]["held"]
            assert game["bet"]["win"] == 90 and game["bet"]["fee"] == 10
            black.send_json({"type": "bet_accept"})
            game = next_of(black, "state", lambda m: m["game"]["bet"]["held"])["game"]
            assert wallet(bank, "a") == 900 and wallet(bank, "b") == 900
            game = play(white, black, FOOLS_MATE)
            assert game["winner"] == "black"
            assert game["bet"]["result"] == {"white": -100, "black": 90}
    assert wallet(bank, "a") == 900 and wallet(bank, "b") == 1090


def test_nothing_is_played_before_the_stake_is_agreed(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 1000)
    with connect(client, "chess:f2", "a", "ada", stake=100) as white:
        next_of(white, "state")
        with connect(client, "chess:f2", "b", "bob") as black:
            next_of(white, "state", lambda m: m["game"]["seats"]["black"])
            white.send_json({"type": "move", "from": "e2", "to": "e4"})
            assert "agree to the bet" in next_of(white, "error")["message"]
    assert wallet(bank, "a") == 1000 and wallet(bank, "b") == 1000


def test_a_short_wallet_cant_accept(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 50)
    with connect(client, "chess:f3", "a", "ada", stake=100) as white:
        next_of(white, "state")
        with connect(client, "chess:f3", "b", "bob") as black:
            next_of(black, "state", lambda m: m["game"]["seats"]["black"])
            black.send_json({"type": "bet_accept"})
            assert "Your wallet holds 50 BPT" in next_of(black, "error")["message"]
            assert "bob couldn't place the bet" in next_of(white, "error")["message"]
    assert wallet(bank, "a") == 1000 and wallet(bank, "b") == 50


def test_a_draw_gives_the_stakes_back(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 1000)
    with connect(client, "chess:f4", "a", "ada", stake=200) as white:
        next_of(white, "state")
        with connect(client, "chess:f4", "b", "bob") as black:
            next_of(black, "state", lambda m: m["game"]["seats"]["black"])
            black.send_json({"type": "bet_accept"})
            next_of(black, "state", lambda m: m["game"]["bet"]["held"])
            play(white, black, [("e2", "e4"), ("e7", "e5")])
            white.send_json({"type": "draw"})
            next_of(white, "state", lambda m: m["game"]["draw_offer"] == "white")
            black.send_json({"type": "draw"})
            game = next_of(black, "state", lambda m: m["game"]["bet"]["result"])["game"]
            assert game["bet"]["result"] == {"white": 0, "black": 0}
    assert wallet(bank, "a") == 1000 and wallet(bank, "b") == 1000


def test_a_bet_needs_a_clock(client, bank):
    fill_wallet(bank, "a", 1000)
    with connect(client, "chess:f5", "a", "ada", stake=100, minutes=0) as white:
        game = next_of(white, "state")["game"]
        assert game["clock"] is not None  # no-clock was turned down at the start
        white.send_json({"type": "clock", "minutes": 0})
        assert "always played with a clock" in next_of(white, "error")["message"]


def test_a_stake_outside_the_limits_is_refused(client):
    with connect(client, "chess:f6", "a", "ada", stake=5) as ws:
        message = next_of(ws, "error")
        assert message["fatal"] and "10 to 1,000" in message["message"]


# ---- Rooms: against the computer ----


def test_losing_to_the_bot_keeps_the_stake(client, bank):
    fill_wallet(bank, "a", 1000)
    with connect(client, "chess:h1", "a", "ada", bot="easy", stake=100) as ws:
        game = next_of(ws, "state")["game"]
        assert game["bet"]["house"] and game["bet"]["held"] and game["bet"]["win"] == 25
        assert wallet(bank, "a") == 900
        ws.send_json({"type": "takeback"})
        assert "can't take moves back in a bet" in next_of(ws, "error")["message"]
        ws.send_json({"type": "resign"})
        game = next_of(ws, "state", lambda m: m["game"]["bet"]["result"])["game"]
        assert game["bet"]["result"] == {"white": -100}
    assert wallet(bank, "a") == 900


def test_a_bot_bet_needs_the_bpt_in_the_wallet(client, bank):
    with connect(client, "chess:h2", "a", "ada", bot="easy", stake=100) as ws:
        message = next_of(ws, "error")
        assert message["fatal"] and "Your wallet holds 0 BPT" in message["message"]


def test_leaving_the_bot_before_moving_gives_the_stake_back(client, bank):
    fill_wallet(bank, "a", 1000)
    with connect(client, "chess:h3", "a", "ada", bot="easy", stake=100) as ws:
        next_of(ws, "state")
        assert wallet(bank, "a") == 900
    assert wallet(bank, "a") == 1000


def test_leaving_the_bot_mid_game_loses_the_bet(client, bank):
    fill_wallet(bank, "a", 1000)
    with connect(client, "chess:h4", "a", "ada", bot="easy", stake=100) as ws:
        next_of(ws, "state")
        ws.send_json({"type": "move", "from": "e2", "to": "e4"})
        next_of(ws, "state", lambda m: len(m["game"]["history"]) == 2)  # the bot has replied
    assert wallet(bank, "a") == 900
    assert run(bank.balance("a"))["in_play"] == 0


def test_a_rematch_holds_a_new_stake(client, bank):
    fill_wallet(bank, "a", 1000)
    with connect(client, "chess:h5", "a", "ada", bot="easy", stake=100) as ws:
        next_of(ws, "state")
        ws.send_json({"type": "resign"})
        next_of(ws, "state", lambda m: m["game"]["bet"]["result"])
        ws.send_json({"type": "rematch"})
        game = next_of(ws, "state", lambda m: m["game"]["round"] == 2)["game"]
        assert game["bet"]["held"] and game["bet"]["result"] is None
        assert wallet(bank, "a") == 800


def test_a_friend_leaving_before_moving_calls_the_bet_off(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 1000)
    with connect(client, "chess:f7", "a", "ada", stake=100) as white:
        next_of(white, "state")
        with connect(client, "chess:f7", "b", "bob") as black:
            next_of(black, "state", lambda m: m["game"]["seats"]["black"])
            black.send_json({"type": "bet_accept"})
            next_of(black, "state", lambda m: m["game"]["bet"]["held"])
            assert wallet(bank, "a") == 900 and wallet(bank, "b") == 900
    assert wallet(bank, "a") == 1000 and wallet(bank, "b") == 1000
    assert run(bank.balance("a"))["in_play"] == 0 and run(bank.balance("b"))["in_play"] == 0


# ---- The quote shown before betting ----


def test_the_quote_shows_what_a_bet_pays(client, bank):
    fill_wallet(bank, "a", 300)
    headers = {"Authorization": f"Bearer {make_token('a', 'ada')}"}
    friend = client.get("/v1/bpt/bet-quote?stake=250", headers=headers).json()
    assert friend == {"stake": 250, "win": 225, "fee": 25, "wallet": 300}
    easy = client.get("/v1/bpt/bet-quote?stake=100&bot=easy", headers=headers).json()
    assert easy["win"] == 25 and easy["cap_left"] == 2000
    maia = client.get("/v1/bpt/bet-quote?stake=100&bot=maia-1500", headers=headers).json()
    assert maia["win"] == 200  # a new player: the fixed table
    assert client.get("/v1/bpt/bet-quote?stake=5", headers=headers).status_code == 400
    assert client.get("/v1/bpt/bet-quote?stake=100&bot=nobody", headers=headers).status_code == 400


# ---- Tic-tac-toe: friend bets only, with a time limit on each move ----

X_WINS = [0, 3, 1, 4, 2]  # X takes the top row
DRAWN = [0, 4, 8, 1, 7, 6, 2, 5, 3]  # a full board with no line


def play_cells(x, o, cells):
    """Play the squares in turn, X first, and return the game as it stands after the last one."""
    game = None
    for i, cell in enumerate(cells):
        mover, other = (x, o) if i % 2 == 0 else (o, x)
        mover.send_json({"type": "move", "cell": cell})
        for ws in (mover, other):
            game = next_of(ws, "state", lambda m, n=i + 1: len(m["game"]["history"]) == n or m["game"]["winner"])["game"]
    return game


def test_a_tic_tac_toe_bet_pays_the_winner(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 1000)
    with connect(client, "tic-tac-toe:t1", "a", "ada", stake=100) as x:
        next_of(x, "state")
        with connect(client, "tic-tac-toe:t1", "b", "bob") as o:
            game = next_of(o, "state", lambda m: m["game"]["seats"]["O"])["game"]
            assert game["bet"]["accepted"] == ["X"] and not game["bet"]["held"]
            o.send_json({"type": "move", "cell": 4})
            assert "agree to the bet" in next_of(o, "error")["message"]
            o.send_json({"type": "bet_accept"})
            next_of(o, "state", lambda m: m["game"]["bet"]["held"])
            assert wallet(bank, "a") == 900 and wallet(bank, "b") == 900
            game = play_cells(x, o, X_WINS)
            assert game["winner"] == "X"
            assert game["bet"]["result"] == {"X": 90, "O": -100}
    assert wallet(bank, "a") == 1090 and wallet(bank, "b") == 900


def test_a_tic_tac_toe_draw_gives_the_stakes_back(client, bank):
    fill_wallet(bank, "a", 1000)
    fill_wallet(bank, "b", 1000)
    with connect(client, "tic-tac-toe:t2", "a", "ada", stake=100) as x:
        next_of(x, "state")
        with connect(client, "tic-tac-toe:t2", "b", "bob") as o:
            next_of(o, "state", lambda m: m["game"]["seats"]["O"])
            o.send_json({"type": "bet_accept"})
            next_of(o, "state", lambda m: m["game"]["bet"]["held"])
            game = play_cells(x, o, DRAWN)
            assert game["winner"] == "draw" and game["bet"]["result"] == {"X": 0, "O": 0}
            # Another round at the same stake, once both ask for it.
            x.send_json({"type": "rematch"})
            next_of(x, "state", lambda m: m["game"]["rematch_offer"] == "X")
            o.send_json({"type": "rematch"})
            game = next_of(o, "state", lambda m: m["game"]["round"] == 2)["game"]
            assert game["bet"]["held"] and wallet(bank, "a") == 900 and wallet(bank, "b") == 900
    assert wallet(bank, "a") == 1000 and wallet(bank, "b") == 1000  # left before moving: called off


def test_tic_tac_toe_cant_be_bet_against_the_computer(client, bank):
    fill_wallet(bank, "a", 1000)
    with connect(client, "tic-tac-toe:t3", "a", "ada", bot="easy", stake=100) as ws:
        message = next_of(ws, "error")
        assert message["fatal"] and "against a friend" in message["message"]
    assert wallet(bank, "a") == 1000
    headers = {"Authorization": f"Bearer {make_token('a', 'ada')}"}
    assert client.get("/v1/bpt/bet-quote?stake=100&game=tic-tac-toe", headers=headers).json()["win"] == 90
    assert client.get("/v1/bpt/bet-quote?stake=100&game=tic-tac-toe&bot=easy", headers=headers).status_code == 400


def test_a_tic_tac_toe_bet_times_each_move():
    clock = [0.0]
    game = TicTacToe(live=False, move_limit=30, now=lambda: clock[0])
    with pytest.raises(MoveError):
        game.play(0, "X")  # nothing until the stakes are held
    game.start()
    game.play(0, "X")
    assert game.time_left() == 30
    clock[0] = 29
    game.play(4, "O")
    clock[0] = 29 + 31
    assert game.check_time()
    assert game.winner == "O" and game.reason == "time" and game.scores["O"] == 1
    game.rematch()
    assert game.time_left() is None and game.reason is None


def test_a_tic_tac_toe_round_can_be_called_off_only_at_the_start():
    game = TicTacToe()
    game.play(0, "X")
    game.abort()
    assert game.winner == "aborted" and game.scores == {"X": 0, "O": 0, "draw": 0}
    game = TicTacToe()
    game.play(0, "X")
    game.play(4, "O")
    with pytest.raises(MoveError):
        game.abort()
    game.forfeit("X")
    assert game.winner == "O" and game.reason == "abandonment"
