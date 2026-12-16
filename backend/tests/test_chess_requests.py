"""Draw offers, aborting, taking a move back and agreeing a rematch in chess."""

import pytest

import app.realtime.rooms as room_module
from app.games.chessgame import Chess
from app.games.tictactoe import MoveError
from tests.test_rooms_bot import client, next_of  # noqa: F401  (client is a fixture)
from tests.test_sides import connect


def playing(*moves, minutes=0):
    g = Chess()
    g.set_clock(minutes)
    g.start()
    for i, (origin, target) in enumerate(moves):
        g.apply({"from": origin, "to": target}, "white" if i % 2 == 0 else "black")
    return g


OPENING = (("e2", "e4"), ("e7", "e5"))


def test_a_draw_needs_both_players():
    g = playing(*OPENING)
    g.offer_draw("white")
    assert g.view()["draw_offer"] == "white" and g.winner is None
    g.offer_draw("white")  # asking twice changes nothing
    assert g.winner is None
    g.offer_draw("black")
    assert (g.winner, g.reason, g.draw_offer) == ("draw", "agreement", None)
    assert g.scores["draw"] == 1


def test_an_offer_ends_when_it_is_declined_or_the_other_side_plays_on():
    g = playing(*OPENING)
    g.offer_draw("white")
    g.decline_draw("white")  # not theirs to decline
    assert g.draw_offer == "white"
    g.apply({"from": "g1", "to": "f3"}, "white")  # the one who offered may move; the offer stands
    assert g.draw_offer == "white"
    g.apply({"from": "b8", "to": "c6"}, "black")
    assert g.draw_offer is None


def test_draw_offers_cannot_be_spammed():
    g = playing(*OPENING)
    g.offer_draw("white")
    g.decline_draw("black")
    with pytest.raises(MoveError, match="next move"):
        g.offer_draw("white")
    g.apply({"from": "g1", "to": "f3"}, "white")
    g.apply({"from": "b8", "to": "c6"}, "black")
    g.offer_draw("white")
    assert g.draw_offer == "white"


def test_abort_is_only_for_the_start_and_scores_nothing():
    with pytest.raises(MoveError, match="both sides"):
        playing(("e2", "e4")).offer_draw("white")
    g = playing(("e2", "e4"))
    g.abort()
    assert g.winner == "aborted" and g.scores == {"white": 0, "black": 0, "draw": 0}
    with pytest.raises(MoveError, match="too late"):
        playing(*OPENING).abort()


def test_take_back_undoes_the_reply_too():
    g = playing(*OPENING, ("g1", "f3"), ("b8", "c6"), minutes=5)
    g.take_back("white")
    view = g.view()
    assert view["history"] == ["e4", "e5"] and view["path"] == ["e2e4", "e7e5"]
    assert view["turn"] == "white" and view["last"] == ["e7", "e5"] and view["unrated"] is True
    assert view["clock"]["running"] == "white"
    # While the other side is still thinking there is only one move to undo.
    g.apply({"from": "g1", "to": "f3"}, "white")
    g.take_back("white")
    assert g.view()["history"] == ["e4", "e5"]


def test_take_back_to_the_start_and_no_further():
    g = playing(("e2", "e4"), minutes=5)
    g.take_back("white")
    view = g.view()
    assert view["last"] is None and view["clock"]["running"] is None and view["history"] == []
    with pytest.raises(MoveError, match="no move"):
        g.take_back("white")
    # Black has made no move of their own yet.
    with pytest.raises(MoveError, match="no move"):
        playing(("e2", "e4")).take_back("black")


def ended(ws):
    return next_of(ws, "state", lambda m: m["game"]["winner"])["game"]


def test_a_rematch_starts_when_both_agree(client):  # noqa: F811
    with connect(client, "chess:q1") as ada, connect(client, "chess:q1", "b", "bo") as bo:
        ada.send_json({"type": "abort"})
        assert ended(bo)["winner"] == "aborted"
        ada.send_json({"type": "rematch"})
        game = next_of(bo, "state", lambda m: m["game"]["rematch_offer"])["game"]
        assert game["rematch_offer"] == "white" and game["round"] == 1
        bo.send_json({"type": "rematch"})
        game = next_of(ada, "state", lambda m: m["game"]["round"] == 2)["game"]
        assert game["rematch_offer"] is None and game["winner"] is None
        assert game["seats"]["white"]["username"] == "bo"


def test_a_rematch_offer_goes_when_its_player_leaves(client):  # noqa: F811
    with connect(client, "chess:q2") as ada:
        with connect(client, "chess:q2", "b", "bo") as bo:
            bo.send_json({"type": "resign"})
            ended(ada)
            bo.send_json({"type": "rematch"})
            next_of(ada, "state", lambda m: m["game"]["rematch_offer"] == "black")
        next_of(ada, "state", lambda m: m["game"]["rematch_offer"] is None)


def test_draw_by_agreement_in_a_room(client):  # noqa: F811
    with connect(client, "chess:q3") as ada, connect(client, "chess:q3", "b", "bo") as bo:
        ada.send_json({"type": "takeback"})
        assert "computer" in next_of(ada, "error")["message"]
        ada.send_json({"type": "move", "from": "e2", "to": "e4"})
        next_of(bo, "state", lambda m: m["game"]["turn"] == "black")
        bo.send_json({"type": "move", "from": "e7", "to": "e5"})
        next_of(ada, "state", lambda m: len(m["game"]["history"]) == 2)
        ada.send_json({"type": "draw"})
        next_of(bo, "state", lambda m: m["game"]["draw_offer"] == "white")
        bo.send_json({"type": "decline_draw"})
        next_of(ada, "state", lambda m: m["game"]["draw_offer"] is None)
        bo.send_json({"type": "draw"})
        next_of(ada, "state", lambda m: m["game"]["draw_offer"] == "black")
        ada.send_json({"type": "draw"})
        game = ended(bo)
        assert game["winner"] == "draw" and game["reason"] == "agreement"


def test_taking_back_while_the_bot_thinks_drops_its_move(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(room_module, "BOT_DELAY", 0.3)
    with connect(client, "chess:q4", bot="easy", seat="white") as ws:
        next_of(ws, "state")
        ws.send_json({"type": "draw"})
        assert "computer" in next_of(ws, "error")["message"]
        ws.send_json({"type": "move", "from": "e2", "to": "e4"})
        next_of(ws, "state", lambda m: m["game"]["turn"] == "black")
        ws.send_json({"type": "takeback"})
        next_of(ws, "state", lambda m: m["game"]["history"] == [])
        ws.send_json({"type": "move", "from": "d2", "to": "d4"})
        game = next_of(ws, "state", lambda m: len(m["game"]["history"]) == 2)["game"]
        assert game["history"][0] == "d4" and game["turn"] == "white"


def test_other_games_refuse_chess_requests(client):  # noqa: F811
    with connect(client, "tic-tac-toe:q5") as ada:
        ada.send_json({"type": "draw"})
        assert "can't" in next_of(ada, "error")["message"]
