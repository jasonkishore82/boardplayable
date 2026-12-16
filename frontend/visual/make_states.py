"""Writes states.json: the chess and tic-tac-toe states the visual check shows, made by the server's own rules.

Run it again when the state the server sends changes, from the backend folder:

    .venv\\Scripts\\python ..\\frontend\\visual\\make_states.py
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "backend"))

from app.games.chessgame import Chess  # noqa: E402
from app.games.tictactoe import TicTacToe  # noqa: E402

ME, FRIEND, BOT = "visual-me", "visual-friend", "bot-easy"
# Twelve and a half moves with captures on both sides and castling; Black to move.
MIDGAME = "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d4 e5d4 c3d4 c5b4 c1d2 b4d2 b1d2 d7d5 e4d5 f6d5 d1b3 c6e7 e1g1 e8g8 f1e1 c7c6 c4d5"
CHECK = "e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 f1b5"  # White has just given check
PROMOTING = "a2a4 h7h5 a4a5 h5h4 a5a6 h4h3 a6b7 h3g2"  # White can take on a8 and promote
MATE = "f2f3 e7e5 g2g4 d8h4"


def game(moves="", minutes=5, white=ME, black=FRIEND, ratings=(1486, 1512), clock=None):
    g = Chess()
    g.set_clock(minutes)
    g.start()
    for i, move in enumerate(moves.split()):
        g.apply({"from": move[:2], "to": move[2:4]}, "white" if i % 2 == 0 else "black")
    g.running_since = None  # the clocks stand still, so the picture is always the same
    if clock:
        g.remaining = dict(zip(("white", "black"), clock))
    names = {ME: "sam", FRIEND: "priya", BOT: "Easy Bot"}

    def view(change=None):
        seats = {}
        for seat, who, rating in (("white", white, ratings[0]), ("black", black, ratings[1])):
            seats[seat] = who and {"id": who, "username": names[who], "rating": rating}
        return {**g.view(), "seats": seats, "rating_change": change}

    return g, view


states = {}

g, view = game(black=None)
g.live = False
states["invite"] = view()
states["start"] = game()[1]()
states["midgame"] = game(MIDGAME, clock=(402, 435))[1]()
states["check"] = game(CHECK, white=FRIEND, black=ME, clock=(288, 14.4))[1]()
states["bot"] = game("e2e4 e7e5 g1f3 b8c6", minutes=0, black=BOT, ratings=(1486, None))[1]()
states["promoting"] = game(PROMOTING, clock=(290, 280))[1]()

g, view = game(MIDGAME, white=FRIEND, black=ME, clock=(402, 435))
g.offer_draw("white")
states["draw-offer"] = view()

g, view = game(MATE, white=FRIEND, black=ME, clock=(280, 291))
states["won"] = view({"white": -9, "black": 9})

g, view = game(MIDGAME, clock=(402, 435))
g.resign("white")
g.offer_rematch("black")
states["rematch"] = view({"white": -11, "black": 11})

g, view = game()
g.abort()
states["aborted"] = view()


def tictactoe(*rounds, x=ME, o=FRIEND, rematch=None):
    """Each round is the squares played, 1 to 9, such as "519"."""
    g = TicTacToe()
    for i, cells in enumerate(rounds):
        if i:
            g.rematch()
        for cell in cells:
            g.play(int(cell) - 1, g.turn)
    if rematch:
        g.offer_rematch(rematch)
    names = {ME: "sam", FRIEND: "priya", BOT: "Medium Bot"}
    return {**g.view(), "seats": {m: who and {"id": who, "username": names[who]} for m, who in (("X", x), ("O", o))}}


FIRST_WINS, SECOND_WINS, DRAWN = "14253", "142596", "123546879"  # X goes first in odd rounds, O in even ones
states["ttt-invite"] = tictactoe("", o=None)
states["ttt-start"] = tictactoe("", o=BOT)
states["ttt-midgame"] = tictactoe(FIRST_WINS, FIRST_WINS, DRAWN, "519")
states["ttt-won"] = tictactoe(FIRST_WINS, FIRST_WINS, DRAWN, SECOND_WINS)
states["ttt-lost"] = tictactoe(FIRST_WINS, x=FRIEND, o=ME, rematch="X")
states["ttt-draw"] = tictactoe(DRAWN, o=BOT)

(HERE / "states.json").write_text(json.dumps(states, indent=1) + "\n", encoding="utf-8")
print(f"{len(states)} states written")
