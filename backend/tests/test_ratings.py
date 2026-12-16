import asyncio

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app
from app.ratings import START_RATING, expected, new_rating, rate_game
from tests.test_rooms_game import next_of


class MemoryStore:
    def __init__(self, rows=None):
        self.rows = dict(rows or {})

    async def get(self, user_id, game_id):
        return self.rows.get((user_id, game_id), (START_RATING, 0))

    async def save(self, user_id, game_id, rating, rated_games):
        self.rows[(user_id, game_id)] = (rating, rated_games)


def test_equal_players_split_the_points():
    assert expected(1200, 1200) == 0.5
    assert new_rating(1200, 0, 1200, 1) == 1220  # K is 40 for a new player
    assert new_rating(1200, 0, 1200, 0) == 1180
    assert new_rating(1200, 0, 1200, 0.5) == 1200


def test_settled_players_move_less_and_upsets_move_more():
    assert new_rating(1500, 30, 1500, 1) == 1510  # K drops to 20 after 30 games
    upset = new_rating(1200, 30, 1600, 1) - 1200
    expected_win = new_rating(1600, 30, 1200, 1) - 1600
    assert upset > 15 > expected_win > 0


def test_rating_never_drops_below_the_floor():
    assert new_rating(100, 0, 100, 0) == 100


def test_rate_game_saves_people_and_leaves_a_fixed_bot_alone():
    store = MemoryStore()
    result = asyncio.run(rate_game(store, "chess", {"white": "a", "black": "b"}, {}, "white"))
    assert result == {"white": {"rating": 1220, "change": 20}, "black": {"rating": 1180, "change": -20}}
    assert store.rows == {("a", "chess"): (1220, 1), ("b", "chess"): (1180, 1)}

    result = asyncio.run(rate_game(store, "chess", {"white": None, "black": "b"}, {"white": 1500}, "draw"))
    assert result["white"] == {"rating": 1500, "change": 0}
    assert result["black"]["change"] > 0  # a draw against a stronger player gains points
    assert ("bot", "chess") not in store.rows and len(store.rows) == 2


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCAL_MODE", "true")
    monkeypatch.setenv("LOCAL_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("RESEND_API_KEY", "")
    get_settings.cache_clear()
    with TestClient(create_app()) as c:
        yield c
    get_settings.cache_clear()


def test_a_finished_chess_game_updates_both_ratings_once(client):
    ada = client.post("/v1/local/guest").json()
    bo = client.post("/v1/local/guest").json()
    url = "/v1/rooms/chess:r1?token={}"
    with client.websocket_connect(url.format(ada["access_token"])) as a, client.websocket_connect(
        url.format(bo["access_token"])
    ) as b:
        seats = next_of(b, "state")["game"]["seats"]
        assert seats["white"]["rating"] == 1200 and seats["black"]["rating"] == 1200
        a.send_json({"type": "resign"})
        while True:
            game = next_of(a, "state")["game"]
            if game["winner"]:
                break
        assert game["winner"] == "black"
        assert game["rating_change"] == {"white": -20, "black": 20}
        assert game["seats"]["white"]["rating"] == 1180 and game["seats"]["black"]["rating"] == 1220

        # The next round starts fresh: no change shown until it ends.
        a.send_json({"type": "rematch"})
        b.send_json({"type": "rematch"})
        while True:
            game = next_of(a, "state")["game"]
            if not game["winner"]:
                break
        assert game["rating_change"] is None

    def rating(session):
        res = client.get("/v1/local/stats", headers={"Authorization": f"Bearer {session['access_token']}"})
        return res.json()["chess_rating"]

    assert rating(ada) == 1180 and rating(bo) == 1220
    fresh = client.post("/v1/local/guest").json()
    assert rating(fresh) is None


def test_tic_tac_toe_is_not_rated(client):
    ada = client.post("/v1/local/guest").json()
    with client.websocket_connect(f"/v1/rooms/tic-tac-toe:r2?token={ada['access_token']}") as a:
        game = next_of(a, "state")["game"]
        assert "rating" not in game["seats"]["X"] and "rating_change" not in game


def test_a_game_with_a_move_taken_back_is_not_rated(client, monkeypatch):
    from app.games import chessbots
    from tests.test_chess_bots import FirstLegalBot

    bot = FirstLegalBot()
    bot.elo = 1500
    monkeypatch.setattr(chessbots, "make_chess_bot", lambda kind, model_dir="": bot)
    ada = client.post("/v1/local/guest").json()

    def lose(room, take_back):
        with client.websocket_connect(f"/v1/rooms/chess:{room}?token={ada['access_token']}&bot=maia-1500") as ws:
            ws.send_json({"type": "move", "from": "e2", "to": "e4"})
            if take_back:
                ws.send_json({"type": "takeback"})
            ws.send_json({"type": "resign"})
            while True:
                game = next_of(ws, "state")["game"]
                if game["winner"]:
                    return game

    game = lose("t1", take_back=True)
    assert game["unrated"] is True and game["rating_change"] is None and game["seats"]["white"]["rating"] == 1200
    game = lose("t2", take_back=False)
    assert game["unrated"] is False and game["rating_change"]["white"] < 0
