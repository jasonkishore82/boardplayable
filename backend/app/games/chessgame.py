"""Chess rules for a live room. The python-chess library referees every move (check, castling, en passant,
promotion, mate and draws); this class only adds seats, scores, rematches and the clock around it.

The clock: each side gets the same number of minutes for the whole game (or there is no clock). It does not run
for White's first move; from then on the side to move uses up its time. A side whose time runs out loses, unless
the other side has too little left to ever checkmate, which makes it a draw. The room calls `check_time` when the
time of the side to move should be up, so a player can lose on time without anyone moving.
"""

import time
from typing import Any

import chess

from .tictactoe import MoveError

SQUARES = {chess.square_name(s) for s in chess.SQUARES}
REASONS = {
    chess.Termination.CHECKMATE: "checkmate",
    chess.Termination.STALEMATE: "stalemate",
    chess.Termination.INSUFFICIENT_MATERIAL: "insufficient material",
    chess.Termination.SEVENTYFIVE_MOVES: "the 75-move rule",
    chess.Termination.FIVEFOLD_REPETITION: "fivefold repetition",
}


CLOCK_MINUTES = (0, 1, 3, 5, 10, 15, 30)  # 0 means no clock
DEFAULT_MINUTES = 10


class Chess:
    SEATS = ("white", "black")
    SUPPORTS_BOT = True
    SWAP_ON_REMATCH = True  # the players trade colours each round
    CHOOSE_SEAT = True  # a player may pick white or black until the first move of a round
    WAITS_FOR_PLAYERS = True  # the room calls start() as soon as both seats are taken
    BOT_CHATS = False  # the computer does not greet the player or comment on the result

    def __init__(self) -> None:
        self.board = chess.Board()
        self.winner: str | None = None  # "white", "black", "draw", or "aborted" for a game called off at the start
        self.reason: str | None = None
        self.last: tuple[str, str] | None = None
        self.round = 1
        self.moves = 0
        self.history: list[str] = []  # this round's moves, e.g. ["e4", "e5", "Nf3"]
        self.path: list[str] = []  # the same moves as squares, e.g. ["e2e4", "e7e5"], to step back through the game
        self.scores = {"white": 0, "black": 0, "draw": 0}
        self.draw_offer: str | None = None  # the seat whose draw offer is waiting for an answer
        self.draw_asked: dict[str, int] = {}  # seat -> the move count when it last offered, so offers can't be spammed
        self.rematch_offer: str | None = None  # the seat that wants another game, once this one is over
        self.unrated = False  # True after a move is taken back: the result then says little about strength
        # False until both seats are taken. Moves are refused and the computer waits until then.
        # A rematch begins at once: both players have already agreed to it.
        self.live = False
        self.now = time.monotonic  # tests replace this to move time on
        self.control = DEFAULT_MINUTES * 60  # seconds each side gets; 0 means no clock
        self.remaining = {"white": float(self.control), "black": float(self.control)}
        self.running_since: float | None = None  # when the side to move's clock started, while it runs

    @property
    def turn(self) -> str:
        return "white" if self.board.turn == chess.WHITE else "black"

    @property
    def started(self) -> bool:
        return self.moves > 0 or self.round > 1 or self.winner is not None

    def start(self) -> None:
        if self.live:
            raise MoveError("The game has already started.")
        self.live = True

    def apply(self, data: dict[str, Any], seat: str) -> None:
        origin, target, promotion = data.get("from"), data.get("to"), data.get("promotion", "q")
        if not self.live:
            raise MoveError("Wait for an opponent to join first.")
        if self.winner:
            raise MoveError("The game is over. Start a rematch.")
        if seat != self.turn:
            raise MoveError("It's not your turn.")
        if origin not in SQUARES or target not in SQUARES:
            raise MoveError("Pick a piece and a square on the board.")
        if promotion not in ("q", "r", "b", "n"):
            raise MoveError("You can promote to a queen, rook, bishop or knight.")

        move = chess.Move.from_uci(origin + target)
        piece = self.board.piece_at(move.from_square)
        if piece and piece.piece_type == chess.PAWN and chess.square_rank(move.to_square) in (0, 7):
            move = chess.Move.from_uci(origin + target + promotion)
        if move not in self.board.legal_moves:
            raise MoveError("That move isn't allowed.")
        if self.check_time():
            return  # the flag fell before this move arrived
        self._stop_clock()

        san = self.board.san(move)  # must be worked out before the move is played
        self.board.push(move)
        self.moves += 1
        self.history.append(san)
        self.path.append(move.uci())
        self.last = (origin, target)
        if self.draw_offer != seat:
            self.draw_offer = None  # playing on turns the other side's offer down
        outcome = self.board.outcome()
        if outcome:
            winner = "draw" if outcome.winner is None else ("white" if outcome.winner else "black")
            self._end(winner, REASONS.get(outcome.termination, "a draw"))
        elif self.control:
            self.running_since = self.now()

    def _end(self, winner: str, reason: str) -> None:
        self._stop_clock()
        self.winner, self.reason = winner, reason
        self.draw_offer = None
        if winner in self.scores:
            self.scores[winner] += 1

    def _stop_clock(self) -> None:
        """Charge the side to move for the time it has used, and stop its clock."""
        if self.running_since is not None:
            self.remaining[self.turn] = max(0.0, self.remaining[self.turn] - (self.now() - self.running_since))
            self.running_since = None

    def time_left(self) -> float | None:
        """Seconds the side to move has left while its clock runs, else None."""
        if self.running_since is None or self.winner:
            return None
        return self.remaining[self.turn] - (self.now() - self.running_since)

    def check_time(self) -> bool:
        """End the game if the side to move has run out of time. Returns True when it did."""
        left = self.time_left()
        if left is None or left > 0:
            return False
        loser = self.turn
        self._stop_clock()
        self.remaining[loser] = 0.0
        other = "black" if loser == "white" else "white"
        if self.board.has_insufficient_material(chess.WHITE if other == "white" else chess.BLACK):
            self._end("draw", "timeout with too little material to win")
        else:
            self._end(other, "timeout")
        return True

    def set_clock(self, minutes: Any) -> None:
        """Choose the time each side gets. Only before the first move of a round."""
        if self.moves > 0 or self.winner:
            raise MoveError("The clock can only be changed before the first move.")
        if minutes not in CLOCK_MINUTES:
            raise MoveError("Pick one of the time controls.")
        self.control = minutes * 60
        self.remaining = {"white": float(self.control), "black": float(self.control)}
        self.running_since = None

    def bot_move(self, bot: Any, seat: str) -> dict[str, Any]:
        """Ask a computer opponent for its move. A bot that picks an illegal move plays the first legal one."""
        legal = {move.uci(): move for move in self.board.legal_moves}
        try:
            uci = bot.choose(self.board.fen())
        except Exception:
            uci = ""
        move = legal.get(uci) or next(iter(legal.values()))
        return {"from": chess.square_name(move.from_square), "to": chess.square_name(move.to_square),
                "promotion": chess.piece_symbol(move.promotion) if move.promotion else "q"}

    def _must_be_on(self) -> None:
        if not self.live:
            raise MoveError("The game hasn't started yet.")
        if self.winner:
            raise MoveError("The game is over.")

    def resign(self, seat: str) -> None:
        self._must_be_on()
        self._end("black" if seat == "white" else "white", "resignation")

    def forfeit(self, seat: str) -> None:
        """`seat` left the game and didn't come back: the other side wins."""
        self._must_be_on()
        self._end("black" if seat == "white" else "white", "abandonment")

    def abort(self) -> None:
        """Call the game off. Only until both sides have moved; it counts for nothing."""
        self._must_be_on()
        if self.moves >= 2:
            raise MoveError("It's too late to abort. You can resign.")
        self._end("aborted", "aborted")

    def offer_draw(self, seat: str) -> None:
        """Offer a draw, or accept the one the other side has offered. The offer stands until they answer or move."""
        self._must_be_on()
        if self.check_time():
            return
        if self.draw_offer and self.draw_offer != seat:
            self._end("draw", "agreement")
            return
        if self.moves < 2:
            raise MoveError("You can offer a draw once both sides have moved.")
        if self.draw_offer == seat:
            return
        if self.moves - self.draw_asked.get(seat, -2) < 2:
            raise MoveError("You can offer a draw again after your next move.")
        self.draw_offer = seat
        self.draw_asked[seat] = self.moves

    def decline_draw(self, seat: str) -> None:
        if self.draw_offer and self.draw_offer != seat:
            self.draw_offer = None

    def take_back(self, seat: str) -> None:
        """Undo `seat`'s last move, and the reply to it if there was one. Time already used is not given back. The
        room allows this only against a computer."""
        self._must_be_on()
        if self.check_time():
            return
        undo = 2 if self.turn == seat else 1
        if self.moves < undo:
            raise MoveError("There is no move to take back.")
        self._stop_clock()
        for _ in range(undo):
            self.board.pop()
            self.history.pop()
            self.path.pop()
        self.moves -= undo
        self.last = (self.path[-1][:2], self.path[-1][2:4]) if self.path else None
        self.unrated = True
        if self.control and self.moves:
            self.running_since = self.now()

    def offer_rematch(self, seat: str) -> bool:
        """Ask for another game. True when the other side had already asked, so it can begin."""
        if not self.winner:
            raise MoveError("The game isn't over yet.")
        if self.rematch_offer and self.rematch_offer != seat:
            return True
        self.rematch_offer = seat
        return False

    def swap_sides(self) -> None:
        """The room swapped who plays which colour, so the scores swap too and stay with the players."""
        self.scores["white"], self.scores["black"] = self.scores["black"], self.scores["white"]

    def rematch(self) -> None:
        if not self.winner:
            raise MoveError("The game isn't over yet.")
        self.round += 1
        self.board = chess.Board()
        self.winner, self.reason, self.last, self.moves = None, None, None, 0
        self.history = []
        self.path = []
        self.draw_offer, self.draw_asked, self.rematch_offer, self.unrated = None, {}, None, False
        self.live = True
        self.remaining = {"white": float(self.control), "black": float(self.control)}
        self.running_since = None
        # The room swaps the seats, so the scores follow the players.
        self.scores["white"], self.scores["black"] = self.scores["black"], self.scores["white"]

    def view(self) -> dict[str, Any]:
        legal: dict[str, list[str]] = {}
        if not self.winner:
            for move in self.board.legal_moves:
                legal.setdefault(chess.square_name(move.from_square), []).append(chess.square_name(move.to_square))
        king = self.board.king(self.board.turn)
        return {
            "board": {chess.square_name(s): p.symbol() for s, p in self.board.piece_map().items()},
            "turn": self.turn,
            "winner": self.winner,
            "reason": self.reason,
            "legal": legal,
            "last": list(self.last) if self.last else None,
            "check": chess.square_name(king) if king is not None and self.board.is_check() else None,
            "history": list(self.history),
            "path": list(self.path),
            "round": self.round,
            "scores": dict(self.scores),
            "live": self.live,
            "clock": self._clock_view(),
            "draw_offer": self.draw_offer,
            "rematch_offer": self.rematch_offer,
            "unrated": self.unrated,
        }

    def _clock_view(self) -> dict[str, Any] | None:
        """Milliseconds left per side as of now, and whose clock is running. The browser counts down between
        updates. None when the game has no clock."""
        if not self.control:
            return None
        left = dict(self.remaining)
        running = self.turn if self.running_since is not None and not self.winner else None
        if running:
            left[running] = max(0.0, self.time_left() or 0.0)
        return {
            "control": self.control,
            "white": round(left["white"] * 1000),
            "black": round(left["black"] * 1000),
            "running": running,
        }
