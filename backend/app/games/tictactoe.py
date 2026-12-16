"""Tic-tac-toe rules. Pure logic, no networking. The room server calls this to referee every move."""

import time
from dataclasses import dataclass, field
from typing import Any

LINES = ((0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6))


class MoveError(Exception):
    """A move that breaks the rules. The message is safe to show the player."""


@dataclass
class TicTacToe:
    SEATS = ("X", "O")
    SUPPORTS_BOT = True
    SWAP_ON_REMATCH = False
    CHOOSE_SEAT = True
    BOT_CHATS = False

    board: list[str | None] = field(default_factory=lambda: [None] * 9)
    turn: str = "X"
    winner: str | None = None  # "X", "O", "draw", or "aborted" for a bet round called off before both sides moved
    reason: str | None = None  # how a round was won other than by a line: "time" or "abandonment"
    line: tuple[int, int, int] | None = None
    round: int = 1
    moves: int = 0  # moves played in the current round
    history: list[str] = field(default_factory=list)  # this round's moves, e.g. ["X5", "O1"]
    scores: dict[str, int] = field(default_factory=lambda: {"X": 0, "O": 0, "draw": 0})
    results: list[str] = field(default_factory=list)  # how each finished round ended, oldest first: "X", "O" or "draw"
    rematch_offer: str | None = None  # the mark that has asked for another round
    # Bets only (app/betting.py). A bet room holds the board until both stakes are held (live False), and gives each
    # move a time limit so nobody can stall a game they are losing. Ordinary rooms keep live True and no limit.
    live: bool = True
    move_limit: float = 0  # seconds for each move, once the first move is played; 0 for no limit
    deadline: float | None = None  # when the side to move runs out of time
    now: Any = field(default=time.monotonic, repr=False, compare=False)  # tests replace this to move time on

    @property
    def started(self) -> bool:
        return self.moves > 0 or self.round > 1

    def start(self) -> None:
        if self.live:
            raise MoveError("The game has already started.")
        self.live = True

    def set_move_limit(self, seconds: float) -> None:
        self.move_limit = seconds

    def time_left(self) -> float | None:
        """Seconds the side to move has left, when there is a move limit and it is running."""
        if self.deadline is None or self.winner:
            return None
        return max(0.0, self.deadline - self.now())

    def check_time(self) -> bool:
        """End the round if the side to move has run out of time. True if it has (now or before)."""
        if self.winner:
            return self.reason == "time"
        if self.deadline is None or self.now() < self.deadline:
            return False
        self._win(other_mark(self.turn), "time")
        return True

    def forfeit(self, seat: str) -> None:
        """`seat` left a bet and didn't come back: the other side wins the round."""
        if not self.live or self.winner:
            raise MoveError("The game isn't on.")
        self._win(other_mark(seat), "abandonment")

    def abort(self) -> None:
        """Call a bet round off before both sides have moved. It counts for nothing."""
        if not self.live or self.winner:
            raise MoveError("The game isn't on.")
        if self.moves >= 2:
            raise MoveError("It's too late to call the game off.")
        self.winner, self.deadline = "aborted", None

    def _win(self, mark: str, reason: str | None = None) -> None:
        self.winner, self.reason, self.deadline = mark, reason, None
        self.scores[mark] += 1
        self.results.append(mark)

    def apply(self, data: dict[str, Any], seat: str) -> None:
        """Entry point for the room server: data is the player's move message."""
        self.play(data.get("cell"), seat)

    def bot_move(self, bot: Any, seat: str) -> dict[str, Any]:
        """Ask a computer opponent for its move. A bot that picks a taken square plays the first free one."""
        free = [i for i, cell in enumerate(self.board) if cell is None]
        try:
            cell = bot.choose(list(self.board), seat)
        except Exception:
            cell = -1
        return {"cell": cell if cell in free else free[0]}

    def play(self, cell: Any, mark: str) -> None:
        if not self.live:
            raise MoveError("The game starts once both players agree to the bet.")
        if self.check_time():
            return  # time ran out before this move arrived: the round is over
        if self.winner:
            raise MoveError("The game is over. Start a rematch.")
        if mark != self.turn:
            raise MoveError("It's not your turn.")
        if not isinstance(cell, int) or isinstance(cell, bool) or not 0 <= cell < 9:
            raise MoveError("Pick a square on the board.")
        if self.board[cell] is not None:
            raise MoveError("That square is taken.")

        self.board[cell] = mark
        self.moves += 1
        self.history.append(f"{mark}{cell + 1}")
        for a, b, c in LINES:
            if self.board[a] == self.board[b] == self.board[c] == mark:
                self.line = (a, b, c)
                self._win(mark)
                return
        if self.moves == 9:
            self.winner, self.deadline = "draw", None
            self.scores["draw"] += 1
            self.results.append("draw")
            return
        self.turn = other_mark(mark)
        if self.move_limit:
            self.deadline = self.now() + self.move_limit

    def offer_rematch(self, seat: str) -> bool:
        """Ask for another round. True when the other side had already asked, so it can begin."""
        if not self.winner:
            raise MoveError("The game isn't over yet.")
        if self.rematch_offer and self.rematch_offer != seat:
            return True
        self.rematch_offer = seat
        return False

    def swap_sides(self) -> None:
        """The room swapped who plays which mark, so what has been won stays with the players."""
        self.scores["X"], self.scores["O"] = self.scores["O"], self.scores["X"]
        self.results = [{"X": "O", "O": "X"}.get(result, result) for result in self.results]

    def rematch(self) -> None:
        if not self.winner:
            raise MoveError("The game isn't over yet.")
        self.round += 1
        self.board = [None] * 9
        self.winner, self.reason, self.line, self.moves, self.deadline = None, None, None, 0, None
        self.history = []
        self.rematch_offer = None
        # The player who went second last time goes first.
        self.turn = "X" if self.round % 2 == 1 else "O"

    def view(self) -> dict[str, Any]:
        return {
            "board": list(self.board),
            "turn": self.turn,
            "winner": self.winner,
            "line": list(self.line) if self.line else None,
            "round": self.round,
            "history": list(self.history),
            "scores": dict(self.scores),
            "results": list(self.results),
            "rematch_offer": self.rematch_offer,
            "reason": self.reason,
            # Milliseconds the side to move has left, in a bet; None when no move is being timed.
            "time_left": None if (left := self.time_left()) is None else int(left * 1000),
        }


def other_mark(mark: str) -> str:
    return "O" if mark == "X" else "X"
