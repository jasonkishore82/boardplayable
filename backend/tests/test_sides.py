"""Choosing white or black in chess: when joining, and by asking to trade places before the first move."""

from tests.test_rooms_bot import client, next_of  # noqa: F401  (client is a fixture)
from tests.test_api import make_token


def connect(client, room, uid="a", name="ada", bot="", seat="", minutes=""):
    extra = (f"&bot={bot}" if bot else "") + (f"&seat={seat}" if seat else "")
    extra += f"&minutes={minutes}" if minutes else ""
    return client.websocket_connect(f"/v1/rooms/{room}?token={make_token(uid, name)}{extra}")


def test_the_first_player_is_white_unless_they_ask_for_black(client):
    with connect(client, "chess:s1") as ws:
        seats = next_of(ws, "state")["game"]["seats"]
        assert seats["white"]["username"] == "ada" and seats["black"] is None
    with connect(client, "chess:s2", seat="black") as ws:
        seats = next_of(ws, "state")["game"]["seats"]
        assert seats["black"]["username"] == "ada" and seats["white"] is None


def test_asking_for_black_against_a_bot_makes_the_bot_white_and_it_moves_first(client):
    with connect(client, "chess:s3", bot="easy", seat="black") as ws:
        game = next_of(ws, "state")["game"]
        assert game["seats"]["black"]["username"] == "ada"
        assert game["seats"]["white"]["username"] == "Easy Bot"
        assert game["live"] is True  # nobody has to press anything against a bot
        game = next_of(ws, "state", lambda m: m["game"]["history"])["game"]
        assert len(game["history"]) == 1 and game["turn"] == "black"


def test_a_taken_side_falls_back_to_the_free_one(client):
    with connect(client, "chess:s4") as ada, connect(client, "chess:s4", "b", "bo", seat="white") as bo:
        next_of(ada, "state")
        seats = next_of(bo, "state")["game"]["seats"]
        assert seats["white"]["username"] == "ada" and seats["black"]["username"] == "bo"


def test_a_player_can_trade_places_before_the_first_move(client):
    with connect(client, "chess:s5") as ada, connect(client, "chess:s5", "b", "bo") as bo:
        next_of(bo, "state", lambda m: m["game"]["seats"]["black"])
        bo.send_json({"type": "seat", "seat": "white"})
        seats = next_of(bo, "state", lambda m: m["game"]["seats"]["white"]["username"] == "bo")["game"]["seats"]
        assert seats["black"]["username"] == "ada"
        # White moves first, and white is now bo.
        bo.send_json({"type": "move", "from": "e2", "to": "e4"})
        assert next_of(bo, "state", lambda m: m["game"]["history"])["game"]["history"] == ["e4"]


def test_a_lone_player_can_move_to_the_empty_side(client):
    with connect(client, "chess:s6") as ws:
        next_of(ws, "state")
        ws.send_json({"type": "seat", "seat": "black"})
        seats = next_of(ws, "state", lambda m: m["game"]["seats"]["black"])["game"]["seats"]
        assert seats["black"]["username"] == "ada" and seats["white"] is None


def test_sides_are_locked_once_a_move_is_played(client):
    with connect(client, "chess:s7") as ada, connect(client, "chess:s7", "b", "bo") as bo:
        next_of(bo, "state", lambda m: m["game"]["seats"]["black"])
        ada.send_json({"type": "move", "from": "e2", "to": "e4"})
        next_of(bo, "state", lambda m: m["game"]["history"])
        bo.send_json({"type": "seat", "seat": "white"})
        assert "locked" in next_of(bo, "error")["message"]


def test_tic_tac_toe_lets_the_player_take_o(client):
    with connect(client, "tic-tac-toe:s8", seat="O") as ws:
        assert next_of(ws, "state")["game"]["seats"]["O"]["username"] == "ada"
        with connect(client, "tic-tac-toe:s8", "b", "bo") as bo:
            assert next_of(bo, "state")["game"]["seats"]["X"]["username"] == "bo"


def test_sides_cannot_be_chosen_in_cricket(client):
    with connect(client, "cricket:s10") as ws:
        next_of(ws, "state")
        ws.send_json({"type": "seat", "seat": "away"})
        assert "can't choose sides" in next_of(ws, "error")["message"]


def test_the_game_begins_when_the_second_player_joins(client):
    with connect(client, "chess:s9") as ada:
        assert next_of(ada, "state")["game"]["live"] is False
        ada.send_json({"type": "move", "from": "e2", "to": "e4"})
        assert "opponent" in next_of(ada, "error")["message"]
        with connect(client, "chess:s9", "b", "bo"):
            assert next_of(ada, "state", lambda m: m["game"]["seats"]["black"])["game"]["live"] is True
        # Bo left before a move was played, so the seat is free and the game waits again...
        assert next_of(ada, "state", lambda m: not m["game"]["seats"]["black"])["game"]["live"] is False
        with connect(client, "chess:s9", "c", "cy"):
            # ...until someone else takes it.
            game = next_of(ada, "state", lambda m: m["game"]["seats"]["black"])["game"]
            assert game["live"] is True and game["seats"]["black"]["username"] == "cy"


def test_whoever_opens_the_room_sets_the_clock(client):
    with connect(client, "chess:m1", minutes="3") as ada:
        assert next_of(ada, "state")["game"]["clock"]["control"] == 180
        with connect(client, "chess:m1", "b", "bo", minutes="30") as bo:
            assert next_of(bo, "state")["game"]["clock"]["control"] == 180
    with connect(client, "chess:m2", minutes="0") as ws:
        assert next_of(ws, "state")["game"]["clock"] is None
    for i, bad in enumerate(("7", "-1", "ten")):  # not on offer: the usual ten minutes
        with connect(client, f"chess:bad{i}", minutes=bad) as ws:
            assert next_of(ws, "state")["game"]["clock"]["control"] == 600
    with connect(client, "tic-tac-toe:m3", minutes="3") as ws:  # no clock to set
        assert next_of(ws, "state")["game"]["seats"]["X"]["username"] == "ada"


def test_an_empty_room_keeps_the_hosts_time_and_side_for_whoever_types_the_code(client):
    with connect(client, "chess:i1", minutes="3", seat="white") as ada:
        next_of(ada, "state")
    # Ada's phone dropped out. Bo arrives with just the code.
    with connect(client, "chess:i1", "b", "bo") as bo:
        game = next_of(bo, "state")["game"]
        assert game["clock"]["control"] == 180
        assert game["seats"]["black"]["username"] == "bo" and game["seats"]["white"] is None
        with connect(client, "chess:i1", minutes="3", seat="white"):
            game = next_of(bo, "state", lambda m: m["game"]["seats"]["white"])["game"]
            assert game["live"] is True and game["seats"]["white"]["username"] == "ada"


def test_an_old_invite_is_forgotten(client, monkeypatch):
    monkeypatch.setattr("app.realtime.rooms.INVITE_SECONDS", 0)
    with connect(client, "chess:i2", minutes="3", seat="white") as ada:
        next_of(ada, "state")
    with connect(client, "chess:i2", "b", "bo") as bo:
        game = next_of(bo, "state")["game"]
        assert game["clock"]["control"] == 600 and game["seats"]["white"]["username"] == "bo"


def test_the_chat_says_which_game_has_started(client):
    with connect(client, "chess:s11") as ada, connect(client, "chess:s11", "b", "bo") as bo:
        note = next_of(ada, "chat", lambda m: m.get("system"))
        assert note["text"] == "Game 1 started" and note["from"] == "system" and note["at"]
        ada.send_json({"type": "resign"})
        next_of(ada, "state", lambda m: m["game"]["winner"])
        ada.send_json({"type": "rematch"})
        bo.send_json({"type": "rematch"})
        note = next_of(ada, "chat", lambda m: m.get("system"))
        assert note["text"] == "Game 2 started"
