"""In-memory room registry for live play.

A room tracks who is connected, keeps a short chat history, and relays messages between players. If the room
id starts with a known game id (for example `tic-tac-toe:ab12cd`) the room also runs that game: the first people
to join take its seats, everyone else watches, and the server checks every move.

A single API instance holds the state, so scale out with a shared broker (e.g. Redis) once rooms need to span
instances.

Messages from the browser (JSON):
    {"type": "chat", "text": "..."}   say something to the room
    {"type": "move", ...}             make a move (game rooms). Fields depend on the game:
                                      tic-tac-toe {"cell": 0-8}, chess {"from": "e2", "to": "e4"},
                                      snakes and ladders {} (the server rolls the dice),
                                      cricket {"pick": 1-6} (kept secret until both sides have picked)
    {"type": "resign"}                give up the game (chess)
    {"type": "seat", "seat": "black"} play the other side (chess, tic-tac-toe). Only until the first move of a round is played.
    {"type": "clock", "minutes": 10}  minutes each side gets, 0 for no clock (chess). Only before the first move.
    {"type": "rematch"}               start the next round once a game is over (game rooms). In chess and tic-tac-toe against a person
                                      this is an offer, and the round starts when the other player sends it too.
    {"type": "draw"}                  offer a draw, or accept the other player's offer (chess, against a person)
    {"type": "decline_draw"}          turn the other player's offer down (chess)
    {"type": "abort"}                 call the game off, until both sides have moved (chess)
    {"type": "takeback"}              undo your last move and the reply to it (chess, against a computer). The round is
                                      then unrated.

Rated games (see app/ratings.py) add each seated player's Elo rating to the state as seats[seat]["rating"], and,
once a round is over, how much it changed as "rating_change": {seat: change}.
    anything else                     relayed to everyone as {"type": "message", "from": id, "data": ...}

Messages to the browser:
    {"type": "presence", "players": [...]}
    {"type": "state", "game": {...}}          game rooms: board, turn, winner, seats, scores
    {"type": "history", "messages": [...]}    sent once to a newcomer
    {"type": "chat", "id", "from", "username", "text", "at"}
    {"type": "chat", ..., "from": "system", "system": true}   a note from the room, e.g. "Game 2 started"
    {"type": "error", "message": "..."}
"""

import asyncio
import logging
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from ..auth import User
from ..games.bots import Bot
from ..games.chessgame import Chess
from ..games.cricket import Cricket
from ..games.snakes import SnakesAndLadders
from ..games.tictactoe import MoveError, TicTacToe
from ..ratings import RATED_GAMES, RatingStore, rate_game

MAX_PLAYERS = 6
MAX_CHAT_LENGTH = 500
CHAT_HISTORY = 100
# How long the computer "thinks" before it moves, so the move doesn't land instantly. Tests set it to 0.
BOT_DELAY = 0.7
# How long an empty room's invite keeps the host's time and side, if everyone leaves before the game begins.
INVITE_SECONDS = 15 * 60

log = logging.getLogger(__name__)

GAMES = {"tic-tac-toe": TicTacToe, "chess": Chess, "snakes-and-ladders": SnakesAndLadders, "cricket": Cricket}


@dataclass
class Room:
    id: str
    members: dict[str, tuple[User, WebSocket]] = field(default_factory=dict)
    game: Any = None  # an instance of one of the classes in GAMES
    seats: dict[str, str] = field(default_factory=dict)  # seat -> user id
    names: dict[str, str | None] = field(default_factory=dict)  # user id -> username
    chat: list[dict[str, Any]] = field(default_factory=list)
    bot: Bot | None = None  # a computer opponent, seated like a player (the last seat to start with)
    bot_task: asyncio.Task | None = None
    ratings: RatingStore | None = None  # set when this room's games are rated
    rating_of: dict[str, int] = field(default_factory=dict)  # user id -> Elo rating
    rating_change: dict[str, int] | None = None  # seat -> change from the round that just ended
    rated_round: int = 0  # the last round whose result went into the ratings
    clock_task: asyncio.Task | None = None  # ends the game when the side to move runs out of time

    def players(self) -> list[dict[str, str | None]]:
        return [{"id": u.id, "username": u.username} for u, _ in self.members.values()]

    def mark_of(self, user_id: str) -> str | None:
        return next((m for m, uid in self.seats.items() if uid == user_id), None)

    def game_view(self) -> dict[str, Any] | None:
        if self.game is None:
            return None
        seats = {mark: self._seat_view(self.seats[mark]) if mark in self.seats else None for mark in self.game.SEATS}
        view = {**self.game.view(), "seats": seats}
        if self.ratings is not None:
            view["rating_change"] = self.rating_change
        return view

    def _seat_view(self, user_id: str) -> dict[str, Any]:
        seat: dict[str, Any] = {"id": user_id, "username": self.names.get(user_id)}
        if self.ratings is not None:
            seat["rating"] = self.rating_of.get(user_id)
        return seat


@dataclass
class Invite:
    """What the host chose, kept while their room is empty (a phone can drop its connection just by switching apps)."""

    host: str
    seat: str
    minutes: int
    expires: float


class RoomFull(Exception):
    pass


def new_room(room_id: str) -> Room:
    game_class = GAMES.get(room_id.split(":", 1)[0])
    return Room(room_id, game=game_class() if game_class else None)


class RoomManager:
    def __init__(self) -> None:
        self._rooms: dict[str, Room] = {}
        self._invites: dict[str, Invite] = {}
        self._lock = asyncio.Lock()

    async def join(
        self,
        room_id: str,
        user: User,
        ws: WebSocket,
        bot: Bot | None = None,
        seat: str | None = None,
        ratings: RatingStore | None = None,
        minutes: int | None = None,
    ) -> Room:
        """`seat` is the side the player would like ("white" or "black" in chess). It is used when they are given a
        seat, if the game lets players choose and that seat is free. `ratings` is where Elo ratings are kept; the
        room's games are rated when the room is created with one and the game is one of RATED_GAMES. `minutes` is the
        time each side gets, in games with a clock; like the bot, only whoever opens the room can set it."""
        new_bot_room = False
        began = False
        async with self._lock:
            room = self._rooms.get(room_id)
            if room is None:
                room = self._rooms[room_id] = new_room(room_id)
                # A friend who types the code while the host is away still gets the game the host set up.
                invite = self._invites.pop(room_id, None)
                if invite and invite.expires > time.monotonic() and bot is None:
                    if minutes is None:
                        minutes = invite.minutes
                    if seat is None:
                        seat = next(
                            s for s in room.game.SEATS if (s == invite.seat) == (user.id == invite.host)
                        )
                if ratings is not None and room.game is not None and room_id.split(":", 1)[0] in RATED_GAMES:
                    room.ratings = ratings
                if minutes is not None and hasattr(room.game, "set_clock"):
                    try:
                        room.game.set_clock(minutes)
                    except MoveError:
                        pass  # not a time control we offer: keep the game's own default
                # A computer opponent can only be added by whoever opens the room.
                if bot is not None and room.game is not None and room.game.SUPPORTS_BOT:
                    room.bot = bot
                    room.names[bot.id] = bot.name
                    if getattr(bot, "elo", None):
                        room.rating_of[bot.id] = bot.elo
                    new_bot_room = True
            if user.id not in room.members and len(room.members) >= MAX_PLAYERS:
                raise RoomFull(room_id)
            room.members[user.id] = (user, ws)
            room.names[user.id] = user.username
            if room.game and room.mark_of(user.id) is None:
                free = [m for m in room.game.SEATS if m not in room.seats]
                # A computer opponent that has not sat down yet needs one seat left for it.
                if room.bot and room.mark_of(room.bot.id) is None and len(free) < 2:
                    free = []
                wanted = seat if getattr(room.game, "CHOOSE_SEAT", False) and seat in free else None
                if free:
                    room.seats[wanted or free[0]] = user.id
            if room.bot and room.mark_of(room.bot.id) is None:
                # The computer takes the last seat, or the other one if the player chose that.
                left = [m for m in reversed(room.game.SEATS) if m not in room.seats]
                if left:
                    room.seats[left[0]] = room.bot.id
            began = self._begin_if_ready(room)
        try:
            await self._welcome(room, user, ws, new_bot_room, began)
        except BaseException:  # the connection went away meanwhile: don't leave an empty chair behind
            await asyncio.shield(self.leave(room, user))
            raise
        return room

    async def _welcome(self, room: Room, user: User, ws: WebSocket, new_bot_room: bool, began: bool) -> None:
        """Tell everyone about a player who has just sat down, and the player about the room."""
        if room.ratings is not None and user.id not in room.rating_of:
            try:
                room.rating_of[user.id] = (await room.ratings.get(user.id, room.id.split(":", 1)[0]))[0]
            except Exception:
                log.exception("Couldn't load the rating of %s", user.id)
        await self.broadcast(room, {"type": "presence", "players": room.players()})
        if room.game:
            await self.broadcast(room, {"type": "state", "game": room.game_view()})
        if room.chat:
            await self._send(ws, {"type": "history", "messages": room.chat})
        if new_bot_room and room.bot and getattr(room.game, "BOT_CHATS", True):
            await self._say(room, room.bot, "Good luck! Let's play.")
        if began and room.bot is None:
            await self._announce(room, f"Game {room.game.round} started")
        self._schedule_bot(room)

    async def leave(self, room: Room, user: User) -> None:
        async with self._lock:
            room.members.pop(user.id, None)
            # Leaving before a game starts frees the seat for someone else.
            if room.game and not room.game.started:
                mark = room.mark_of(user.id)
                if mark:
                    if not room.members and room.bot is None and hasattr(room.game, "set_clock"):
                        self._keep_invite(room, user, mark)
                    del room.seats[mark]
                    if getattr(room.game, "WAITS_FOR_PLAYERS", False):
                        room.game.live = False  # back to waiting; it begins again when the seat is filled
            elif room.game and getattr(room.game, "rematch_offer", None) == room.mark_of(user.id):
                room.game.rematch_offer = None  # nobody is there to play it
            if not room.members:
                self._rooms.pop(room.id, None)
                if room.bot_task:
                    room.bot_task.cancel()
                if room.clock_task:
                    room.clock_task.cancel()
        await self.broadcast(room, {"type": "presence", "players": room.players()})
        if room.game and room.members:
            await self.broadcast(room, {"type": "state", "game": room.game_view()})

    def _keep_invite(self, room: Room, host: User, seat: str) -> None:
        now = time.monotonic()
        self._invites = {key: invite for key, invite in self._invites.items() if invite.expires > now}
        self._invites[room.id] = Invite(host.id, seat, room.game.control // 60, now + INVITE_SECONDS)

    async def handle(self, room: Room, user: User, ws: WebSocket, data: Any) -> None:
        kind = data.get("type") if isinstance(data, dict) else None

        if kind == "chat":
            text = str(data.get("text", "")).strip()[:MAX_CHAT_LENGTH]
            if not text:
                return
            message = {
                "type": "chat",
                "id": str(uuid.uuid4()),
                "from": user.id,
                "username": user.username,
                "text": text,
                "at": datetime.now(timezone.utc).isoformat(),
            }
            room.chat.append(message)
            del room.chat[:-CHAT_HISTORY]
            await self.broadcast(room, message)
        elif kind == "clock":
            game = room.game
            if game is None or not hasattr(game, "set_clock"):
                await self._send(ws, {"type": "error", "message": "This game has no clock."})
                return
            if room.mark_of(user.id) is None:
                await self._send(ws, {"type": "error", "message": "You're watching this game."})
                return
            try:
                game.set_clock(data.get("minutes"))
            except MoveError as exc:
                await self._send(ws, {"type": "error", "message": str(exc)})
                return
            await self.broadcast(room, {"type": "state", "game": room.game_view()})
        elif kind == "seat":
            problem = self._change_seat(room, user, data.get("seat"))
            if problem:
                await self._send(ws, {"type": "error", "message": problem})
                return
            await self.broadcast(room, {"type": "state", "game": room.game_view()})
            self._schedule_bot(room)
        elif kind in ("move", "rematch", "resign", "draw", "decline_draw", "abort", "takeback"):
            if room.game is None:
                await self._send(ws, {"type": "error", "message": "This room has no game."})
                return
            mark = room.mark_of(user.id)
            if mark is None:
                await self._send(ws, {"type": "error", "message": "You're watching this game."})
                return
            began = False
            try:
                if kind == "move":
                    room.game.apply(data, mark)
                elif kind in ("draw", "decline_draw", "abort", "takeback"):
                    self._chess_request(room, kind, mark)
                elif kind == "resign":
                    if not hasattr(room.game, "resign"):
                        raise MoveError("You can't resign this game.")
                    room.game.resign(mark)
                elif room.bot is not None or not hasattr(room.game, "offer_rematch") or room.game.offer_rematch(mark):
                    room.game.rematch()
                    began = True
                    self._stop_bot(room)  # it may still be thinking about the round that ended
                    room.rating_change = None
                    if room.game.SWAP_ON_REMATCH:
                        a, b = room.game.SEATS
                        if a in room.seats and b in room.seats:
                            room.seats[a], room.seats[b] = room.seats[b], room.seats[a]
            except MoveError as exc:
                await self._send(ws, {"type": "error", "message": str(exc)})
                return
            await self._rate(room)
            await self.broadcast(room, {"type": "state", "game": room.game_view()})
            if began:
                await self._announce(room, f"Game {room.game.round} started")
            self._schedule_bot(room)
            self._schedule_clock(room)
            if kind == "move":
                await self._wrap_up(room)
        else:
            await self.broadcast(room, {"type": "message", "from": user.id, "data": data})

    def _chess_request(self, room: Room, kind: str, mark: str) -> None:
        game = room.game
        if not hasattr(game, "offer_draw"):
            raise MoveError("You can't do that in this game.")
        if kind == "abort":
            game.abort()
        elif kind == "takeback":
            if room.bot is None:
                raise MoveError("You can only take moves back against the computer.")
            game.take_back(mark)
            self._stop_bot(room)
        elif room.bot is not None:
            raise MoveError("The computer doesn't agree draws.")
        elif kind == "draw":
            game.offer_draw(mark)
        else:
            game.decline_draw(mark)

    def _stop_bot(self, room: Room) -> None:
        """Forget the move the computer is working on. The position it is for is gone."""
        if room.bot_task:
            room.bot_task.cancel()
            room.bot_task = None

    def _begin_if_ready(self, room: Room) -> bool:
        """Begin a game that waits for its players, once every seat is taken. Returns True when it began."""
        game = room.game
        if not getattr(game, "WAITS_FOR_PLAYERS", False) or game.live:
            return False
        if any(seat not in room.seats for seat in game.SEATS):
            return False
        game.start()
        return True

    def _change_seat(self, room: Room, user: User, target: Any) -> str | None:
        """Move the player to the seat they asked for, trading places with whoever sits there. Returns the reason
        when it can't be done."""
        game = room.game
        if game is None:
            return "This room has no game."
        if not getattr(game, "CHOOSE_SEAT", False):
            return "You can't choose sides in this game."
        mark = room.mark_of(user.id)
        if mark is None:
            return "You're watching this game."
        if target not in game.SEATS:
            return "Pick one of the sides."
        if game.moves > 0 or game.winner:
            return "Sides are locked once the game is in play."
        if target == mark:
            return None
        other = room.seats.get(target)
        room.seats[target] = user.id
        if other is not None:
            room.seats[mark] = other
        else:
            del room.seats[mark]
        game.swap_sides()
        return None

    def _schedule_bot(self, room: Room) -> None:
        """If it is the computer's turn, make it move shortly."""
        game = room.game
        if room.bot is None or game is None or game.winner or game.turn != room.mark_of(room.bot.id):
            return
        if not getattr(game, "live", True):  # waiting for the players
            return
        if room.bot_task and not room.bot_task.done():
            return
        room.bot_task = asyncio.create_task(self._bot_move(room))

    async def _bot_move(self, room: Room) -> None:
        game, bot = room.game, room.bot
        if game is None or bot is None:
            return
        await asyncio.sleep(BOT_DELAY)
        seat = room.mark_of(bot.id)
        if not room.members or game.winner or seat is None or game.turn != seat:
            return
        move = await asyncio.to_thread(game.bot_move, bot, seat)
        # Someone may have moved or left while the bot was thinking.
        if not room.members or game.winner or game.turn != seat:
            return
        game.apply(move, seat)
        await self._rate(room)
        await self.broadcast(room, {"type": "state", "game": room.game_view()})
        self._schedule_clock(room)
        await self._wrap_up(room)

    def _schedule_clock(self, room: Room) -> None:
        """Wake up when the side to move's time runs out, to end the game if they still haven't moved."""
        if room.clock_task and not room.clock_task.done():
            room.clock_task.cancel()
        game = room.game
        left = game.time_left() if game is not None and hasattr(game, "time_left") else None
        if left is not None:
            room.clock_task = asyncio.create_task(self._flag(room, left))

    async def _flag(self, room: Room, delay: float) -> None:
        await asyncio.sleep(max(0.0, delay) + 0.05)
        room.clock_task = None  # this task is finishing; rescheduling below must not cancel it
        game = room.game
        if not room.members or game is None:
            return
        if not game.check_time():
            self._schedule_clock(room)  # a move came in meanwhile; wait for the new deadline
            return
        await self._rate(room)
        await self.broadcast(room, {"type": "state", "game": room.game_view()})
        await self._wrap_up(room)

    async def _rate(self, room: Room) -> None:
        """Once a rated round is over, update both players' ratings. Each round counts once."""
        game = room.game
        if room.ratings is None or game is None or not game.winner or room.rated_round == game.round:
            return
        room.rated_round = game.round
        if game.winner == "aborted" or getattr(game, "unrated", False):
            return
        players: dict[str, str | None] = {}
        fixed: dict[str, int] = {}
        for seat in game.SEATS:
            uid = room.seats.get(seat)
            if uid is None:
                return
            if room.bot and uid == room.bot.id:
                if uid not in room.rating_of:
                    return  # a bot without a fixed rating: the game is unrated
                players[seat], fixed[seat] = None, room.rating_of[uid]
            else:
                players[seat] = uid
        try:
            result = await rate_game(room.ratings, room.id.split(":", 1)[0], players, fixed, game.winner)
        except Exception:
            # A rating that can't be saved must never stop the game.
            log.exception("Couldn't save the ratings for room %s", room.id)
            return
        for seat, outcome in result.items():
            room.rating_of[room.seats[seat]] = outcome["rating"]
        room.rating_change = {seat: outcome["change"] for seat, outcome in result.items()}

    async def _wrap_up(self, room: Room) -> None:
        """When a game against the computer ends, whoever ended it, the computer says so (not in chess or tic-tac-toe)."""
        game, bot = room.game, room.bot
        if bot is None or game is None or not game.winner or not getattr(game, "BOT_CHATS", True):
            return
        if game.winner == room.mark_of(bot.id):
            text = "Good game! I got that one."
        elif game.winner == "draw":
            text = "Good game! A draw."
        else:
            text = "Good game! You got me."
        await self._say(room, bot, text)

    async def _say(self, room: Room, speaker: Bot, text: str) -> None:
        message = {
            "type": "chat",
            "id": str(uuid.uuid4()),
            "from": speaker.id,
            "username": speaker.name,
            "text": text,
            "at": datetime.now(timezone.utc).isoformat(),
        }
        room.chat.append(message)
        del room.chat[:-CHAT_HISTORY]
        await self.broadcast(room, message)

    async def _announce(self, room: Room, text: str) -> None:
        """A note from the room itself in the chat, such as which game of the session has started."""
        message = {
            "type": "chat",
            "id": str(uuid.uuid4()),
            "from": "system",
            "username": None,
            "text": text,
            "at": datetime.now(timezone.utc).isoformat(),
            "system": True,
        }
        room.chat.append(message)
        del room.chat[:-CHAT_HISTORY]
        await self.broadcast(room, message)

    async def _send(self, ws: WebSocket, message: dict) -> None:
        try:
            await ws.send_json(message)
        except Exception:  # a dropped socket is cleaned up by its own handler
            pass

    async def broadcast(self, room: Room, message: dict) -> None:
        for _, ws in list(room.members.values()):
            await self._send(ws, message)


rooms = RoomManager()
