"""The rules for Bet mode. See docs/BETTING_PLAN.md.

A room can be opened as a bet with ?stake=N. Every round then holds N BPT from each person's wallet while it is
played (app/bpt.py, hold_bet) and pays it out when it ends (settle_bet):

  against a friend   the winner takes the pot less FRIEND_FEE; a draw or an aborted game gives the stakes back.
  against a bot      the house pays the stake back plus a profit that depends on how strong the bot is
                     (house_profit); a loss keeps the stake; a draw or an aborted game gives it back.

BPT is play money with no cash value, which is what keeps this a game and not gambling: never let BPT be bought,
sold or exchanged for anything of value.
"""

from typing import Any

from .ratings import expected

BET_GAMES = {"chess", "tic-tac-toe"}
# Games that can be bet against the computer. Tic-tac-toe can't: its bots are either easy to beat every time or
# can't be beaten at all, so the house can't price a fair bet.
HOUSE_BET_GAMES = {"chess"}

MIN_STAKE = 10
MAX_STAKE = 1000
FRIEND_FEE = 0.05  # of the pot, kept by the house when a friend game is won
HOUSE_EDGE = 0.05  # the house's average take on a bet against a bot
MAX_MULTIPLE = 5  # most a win against a bot can pay, as a multiple of the stake (on top of the stake back)
BOT_DAILY_CAP = 2000  # most BPT a player can win from bots in a day (UTC)
PROVISIONAL_GAMES = 10  # rated games before a player's rating is trusted to price a bet
FORFEIT_SECONDS = 60  # how long a player who left a friend bet has to come back before they lose it
MOVE_SECONDS = 30  # in a bet game with no clock (tic-tac-toe), how long a player has for each move before they lose

# Profit on a win, as a multiple of the stake, when the player's rating can't price the bet: bots with no rating,
# and players with fewer than PROVISIONAL_GAMES rated games.
FIXED_PROFIT = {"bot-easy": 0.25, "bot-medium": 0.6, "bot-maia-1100": 1.2, "bot-maia-1500": 2.0, "bot-maia-1900": 3.0}


class BetError(Exception):
    """A bet that can't be placed. The message is shown to the player."""


def parse_stake(value: Any) -> int | None:
    """The stake asked for in a room's address: None for no bet. Raises BetError for an amount outside the limits."""
    if value in (None, ""):
        return None
    if not (isinstance(value, str) and value.isascii() and value.isdigit()):
        raise BetError("A bet is a whole number of BPT.")
    stake = int(value)
    if stake == 0:
        return None
    if not MIN_STAKE <= stake <= MAX_STAKE:
        raise BetError(f"Bets are from {MIN_STAKE:,} to {MAX_STAKE:,} BPT.")
    return stake


def friend_payout(pot: int) -> tuple[int, int]:
    """(what the winner is paid, the fee kept) for a pot."""
    fee = int(pot * FRIEND_FEE)
    return pot - fee, fee


def house_profit(stake: int, bot_id: str, bot_elo: int | None, rating: int | None, rated_games: int) -> int:
    """What a win against this bot pays on top of the stake.

    With a rated bot and a settled player rating, the odds come from the Elo formula with the house's edge, so on
    average every player loses a little against every bot and an easy bot can't be farmed:
        profit = stake * (1 - HOUSE_EDGE) * (1 - E) / E,   E = the player's chance of winning.
    Otherwise FIXED_PROFIT. Never more than MAX_MULTIPLE times the stake, never less than 1 BPT."""
    if bot_elo and rating is not None and rated_games >= PROVISIONAL_GAMES:
        chance = expected(rating, bot_elo)
        multiple = (1 - HOUSE_EDGE) * (1 - chance) / chance
    else:
        multiple = FIXED_PROFIT.get(bot_id, FIXED_PROFIT["bot-easy"])
    return max(1, int(stake * min(multiple, MAX_MULTIPLE)))
