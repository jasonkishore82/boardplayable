"""Elo ratings for live games.

Every player starts at 1200. After a rated game both players move by K * (score - expected), where `expected` is
the chance the Elo formula gives them of winning against that opponent. K is 40 for a player's first 30 rated
games, so new ratings settle quickly, and 20 after that.

A game is rated when it is one of RATED_GAMES and both seats hold people, or a person plays a bot with a fixed
rating (the Maia bots, which play like a 1100, 1500 or 1900 player). The bot's rating never changes. Games against
the other bots are not rated.

Ratings live in `game_stats` (columns `rating` and `rated_games`), one row per player per game. `SqliteRatings`
keeps them in the local SQLite file, `SupabaseRatings` in Supabase through its REST API with the service role key.
"""

import logging
from typing import Any, Protocol
from urllib.parse import quote

import httpx

from .config import Settings
from .local.db import now_iso, session

log = logging.getLogger(__name__)

RATED_GAMES = {"chess"}
START_RATING = 1200
FLOOR = 100
NEW_PLAYER_GAMES = 30  # games played with the higher K
K_NEW = 40
K_SETTLED = 20


def expected(rating: float, opponent: float) -> float:
    """The chance, by the Elo formula, that a player rated `rating` beats one rated `opponent`."""
    return 1 / (1 + 10 ** ((opponent - rating) / 400))


def k_factor(rated_games: int) -> int:
    return K_NEW if rated_games < NEW_PLAYER_GAMES else K_SETTLED


def new_rating(rating: int, rated_games: int, opponent: int, score: float) -> int:
    """`score` is 1 for a win, 0.5 for a draw and 0 for a loss."""
    change = round(k_factor(rated_games) * (score - expected(rating, opponent)))
    return max(FLOOR, rating + change)


class RatingStore(Protocol):
    async def get(self, user_id: str, game_id: str) -> tuple[int, int]:
        """(rating, rated games). A player with no row yet is (START_RATING, 0)."""
        ...

    async def save(self, user_id: str, game_id: str, rating: int, rated_games: int) -> None: ...


class SqliteRatings:
    def __init__(self, path: str) -> None:
        self.path = path

    async def get(self, user_id: str, game_id: str) -> tuple[int, int]:
        with session(self.path) as conn:
            row = conn.execute(
                "select rating, rated_games from game_stats where user_id = ? and game_id = ?", (user_id, game_id)
            ).fetchone()
        return (row["rating"], row["rated_games"]) if row else (START_RATING, 0)

    async def save(self, user_id: str, game_id: str, rating: int, rated_games: int) -> None:
        with session(self.path) as conn:
            conn.execute(
                "insert into game_stats (user_id, game_id, rating, rated_games, updated_at) values (?, ?, ?, ?, ?) "
                "on conflict (user_id, game_id) do update set rating = excluded.rating, "
                "rated_games = excluded.rated_games, updated_at = excluded.updated_at",
                (user_id, game_id, rating, rated_games, now_iso()),
            )


class SupabaseRatings:
    def __init__(self, url: str, key: str) -> None:
        self.url = url.rstrip("/")
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    async def get(self, user_id: str, game_id: str) -> tuple[int, int]:
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.get(
                f"{self.url}/rest/v1/game_stats?user_id=eq.{quote(user_id, safe='')}"
                f"&game_id=eq.{quote(game_id, safe='')}&select=rating,rated_games",
                headers=self.headers,
            )
        res.raise_for_status()
        rows = res.json()
        return (rows[0]["rating"], rows[0]["rated_games"]) if rows else (START_RATING, 0)

    async def save(self, user_id: str, game_id: str, rating: int, rated_games: int) -> None:
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.post(
                f"{self.url}/rest/v1/game_stats?on_conflict=user_id,game_id",
                headers={**self.headers, "Prefer": "resolution=merge-duplicates,return=minimal"},
                json={"user_id": user_id, "game_id": game_id, "rating": rating, "rated_games": rated_games},
            )
        res.raise_for_status()


def make_rating_store(settings: Settings) -> RatingStore | None:
    """Where ratings are kept, or None when the server has nowhere to keep them (games are then unrated)."""
    if settings.local_mode:
        return SqliteRatings(settings.local_db_path)
    if settings.supabase_url and settings.supabase_service_role_key:
        return SupabaseRatings(settings.supabase_url, settings.supabase_service_role_key)
    return None


async def rate_game(
    store: RatingStore, game_id: str, players: dict[str, str | None], fixed: dict[str, int], winner: str
) -> dict[str, dict[str, Any]]:
    """Rate one finished two-seat game.

    `players` maps each seat to the user id of the person in it, or None for a bot. `fixed` maps a bot's seat to
    its fixed rating. `winner` is a seat or "draw". Returns, per seat, {"rating": after, "change": after - before}.
    Only people are saved.
    """
    seats = list(players)
    before: dict[str, tuple[int, int]] = {}
    for seat in seats:
        uid = players[seat]
        before[seat] = await store.get(uid, game_id) if uid else (fixed[seat], 0)
    result: dict[str, dict[str, Any]] = {}
    for seat, other in zip(seats, reversed(seats)):
        rating, games = before[seat]
        if players[seat] is None:
            result[seat] = {"rating": rating, "change": 0}
            continue
        score = 0.5 if winner == "draw" else (1.0 if winner == seat else 0.0)
        after = new_rating(rating, games, before[other][0], score)
        await store.save(players[seat], game_id, after, games + 1)
        result[seat] = {"rating": after, "change": after - rating}
    return result
