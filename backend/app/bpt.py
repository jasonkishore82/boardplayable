"""BPT, the Board Playable play tokens. They have no cash value.

Every player has three balances:
  bank     where new players start, with BPT_BANK_START
  savings  earns INTEREST at the end of each whole day
  wallet   what games play with

The bank page moves BPT between them. Games only see the wallet: `take` moves BPT out of it into a game (a stake,
chips) and `give` pays BPT from a game back into it. Both are for server code that has checked the game; there is
no browser route for them, since a page could then pay itself.

An optional 4-digit PIN locks the bank page. Once the PIN is given the page stays open for OPEN_FOR after its last
use, or until it is locked again. The wallet and the balances can always be read.

One row per player holds the balances, the PIN, and the last HISTORY moves as JSON, so every change is one row
write. `version` goes up with each write and a write only lands on the version it read, so two changes at the same
moment cannot both spend the same BPT. `SqliteBptStore` keeps rows in the local SQLite file, `SupabaseBptStore` in
Supabase through its REST API with the service role key.
"""

import copy
import hashlib
import hmac
import json
import re
import secrets
import time
from dataclasses import asdict, dataclass, field
from typing import Any, Callable, Literal, Protocol, TypeVar
from urllib.parse import quote

import httpx

from .config import Settings
from .local.db import now_iso, session

DAY = 24 * 60 * 60 * 1000  # ms
INTEREST = 0.005  # of the savings, per whole day, rounded down to whole BPT
HISTORY = 500  # moves kept for the activity list
PIN_TRIES = 3  # wrong PINs in a row before PINs are refused
PIN_WAIT = 5 * 60 * 1000  # ms PINs are refused for after that
OPEN_FOR = 5 * 60 * 1000  # ms the bank page stays open after its last use
WRITE_TRIES = 5  # attempts when another change lands between our read and our write

Place = Literal["bank", "savings", "wallet"]
# the moves the bank page makes: (from, to)
TRANSFERS: dict[str, tuple[Place, Place]] = {
    "withdraw": ("bank", "wallet"),
    "deposit": ("wallet", "bank"),
    "save": ("bank", "savings"),
    "unsave": ("savings", "bank"),
}
# where each kind of move takes BPT from and puts it, with None for a game
KIND_PLACES: dict[str, tuple[Place | None, Place | None]] = {
    **TRANSFERS,
    "interest": (None, "savings"),
    "take": ("wallet", None),
    "give": (None, "wallet"),
}


class BptError(Exception):
    """A move the player asked for that cannot be made. The message is shown to them."""


class BankLocked(BptError):
    pass


class BankBusy(Exception):
    """Other changes kept landing first. Rare; the caller can try again."""


def now_ms() -> int:
    return int(time.time() * 1000)


@dataclass
class Account:
    bank: int
    wallet: int = 0
    savings: int = 0
    saved_at: int | None = None  # ms; when interest was last worked out
    pin_hash: str | None = None
    pin_salt: str | None = None
    wrong_pins: int = 0
    pin_wait_until: int = 0  # ms
    open_until: int = 0  # ms
    history: list[dict[str, Any]] = field(default_factory=list)
    version: int = 0

    def view(self, now: int) -> dict[str, Any]:
        return {
            "bank": self.bank,
            "wallet": self.wallet,
            "savings": self.savings,
            "has_pin": self.pin_hash is not None,
            "open": self.is_open(now),
            "interest_percent": INTEREST * 100,
        }

    def is_open(self, now: int) -> bool:
        return self.pin_hash is None or now < self.open_until

    def log(self, now: int, kind: str, amount: int, game: str | None = None) -> None:
        self.history.append({"at": now, "kind": kind, "amount": amount, **({"game": game} if game else {})})
        del self.history[:-HISTORY]

    def pay_interest(self, now: int) -> None:
        if self.savings <= 0 or self.saved_at is None or now - self.saved_at < DAY:
            return
        days = (now - self.saved_at) // DAY
        paid = 0
        for _ in range(days):
            k = int(self.savings * INTEREST)
            self.savings += k
            paid += k
        self.saved_at += days * DAY
        if paid:
            self.log(self.saved_at, "interest", paid)

    def move(self, now: int, amount: Any, source: Place | None, to: Place | None, kind: str, game: str | None = None) -> None:
        """Move `amount` BPT from one place to another. None as `source` or `to` is a game."""
        if type(amount) is not int or amount < 1:
            raise BptError("The amount must be a whole number of BPT.")
        if source and amount > getattr(self, source):
            raise BptError(f"Your {source} does not hold that much.")
        if source:
            setattr(self, source, getattr(self, source) - amount)
        if to == "savings" and self.savings == 0:
            self.saved_at = now
        if to:
            setattr(self, to, getattr(self, to) + amount)
        self.log(now, kind, amount, game)

    def check_pin(self, now: int, pin: Any) -> None:
        """Raises unless `pin` is the player's PIN, counting wrong tries."""
        if now < self.pin_wait_until:
            minutes = -(-(self.pin_wait_until - now) // 60000)
            raise BptError(f"Too many wrong PINs. Try again in {minutes} {'minute' if minutes == 1 else 'minutes'}.")
        if isinstance(pin, str) and self.pin_hash and self.pin_salt and hmac.compare_digest(hash_pin(pin, self.pin_salt), self.pin_hash):
            self.wrong_pins = 0
            return
        self.wrong_pins += 1
        if self.wrong_pins >= PIN_TRIES:
            self.wrong_pins = 0
            self.pin_wait_until = now + PIN_WAIT
            raise BptError(f"Wrong PIN. PINs are refused for {PIN_WAIT // 60000} minutes.")
        left = PIN_TRIES - self.wrong_pins
        raise BptError(f"Wrong PIN. {left} {'try' if left == 1 else 'tries'} left.")

    def unlock(self, now: int, pin: Any) -> None:
        if self.pin_hash:
            self.check_pin(now, pin)
        self.open_until = now + OPEN_FOR

    def set_pin(self, now: int, pin: Any, current: Any) -> None:
        if self.pin_hash:
            self.check_pin(now, current)
        if not isinstance(pin, str) or not re.fullmatch(r"\d{4}", pin):
            raise BptError("A PIN is 4 digits.")
        self.pin_salt = secrets.token_hex(16)
        self.pin_hash = hash_pin(pin, self.pin_salt)
        self.open_until = now + OPEN_FOR

    def remove_pin(self, now: int, current: Any) -> None:
        if self.pin_hash:
            self.check_pin(now, current)
        self.pin_hash = self.pin_salt = None


def hash_pin(pin: str, salt: str) -> str:
    return hashlib.scrypt(pin.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32).hex()


class BptStore(Protocol):
    async def load(self, user_id: str, bank_start: int) -> Account:
        """The player's row, made with `bank_start` in the bank when they have none yet."""
        ...

    async def save(self, user_id: str, account: Account) -> bool:
        """Write the row if it is still at `account.version`. False when another change landed first."""
        ...


COLUMNS = [f for f in Account.__dataclass_fields__ if f != "history"]


class SqliteBptStore:
    def __init__(self, path: str) -> None:
        self.path = path

    async def load(self, user_id: str, bank_start: int) -> Account:
        with session(self.path) as conn:
            conn.execute(
                "insert or ignore into bpt_accounts (user_id, bank, updated_at) values (?, ?, ?)",
                (user_id, bank_start, now_iso()),
            )
            row = conn.execute("select * from bpt_accounts where user_id = ?", (user_id,)).fetchone()
        return Account(**{c: row[c] for c in COLUMNS}, history=json.loads(row["history"]))

    async def save(self, user_id: str, account: Account) -> bool:
        values = {c: getattr(account, c) for c in COLUMNS if c != "version"}
        with session(self.path) as conn:
            cur = conn.execute(
                f"update bpt_accounts set {', '.join(f'{c} = ?' for c in values)}, history = ?, "  # noqa: S608 (fixed column names)
                "version = version + 1, updated_at = ? where user_id = ? and version = ?",
                (*values.values(), json.dumps(account.history), now_iso(), user_id, account.version),
            )
        return cur.rowcount == 1


class SupabaseBptStore:
    def __init__(self, url: str, key: str) -> None:
        self.url = f"{url.rstrip('/')}/rest/v1/bpt_accounts"
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    async def load(self, user_id: str, bank_start: int) -> Account:
        uid = quote(user_id, safe="")
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.get(f"{self.url}?user_id=eq.{uid}&select=*", headers=self.headers)
            res.raise_for_status()
            rows = res.json()
            if not rows:
                res = await client.post(
                    f"{self.url}?on_conflict=user_id",
                    headers={**self.headers, "Prefer": "resolution=ignore-duplicates,return=minimal"},
                    json={"user_id": user_id, "bank": bank_start},
                )
                res.raise_for_status()
                res = await client.get(f"{self.url}?user_id=eq.{uid}&select=*", headers=self.headers)
                res.raise_for_status()
                rows = res.json()
        row = rows[0]
        return Account(**{c: row[c] for c in COLUMNS}, history=row["history"])

    async def save(self, user_id: str, account: Account) -> bool:
        values = {c: getattr(account, c) for c in COLUMNS if c != "version"}
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.patch(
                f"{self.url}?user_id=eq.{quote(user_id, safe='')}&version=eq.{account.version}",
                headers={**self.headers, "Prefer": "return=representation"},
                json={**values, "history": account.history, "version": account.version + 1, "updated_at": now_iso()},
            )
        res.raise_for_status()
        return len(res.json()) == 1


T = TypeVar("T")


class Bpt:
    def __init__(self, store: BptStore, bank_start: int, clock: Callable[[], int] = now_ms) -> None:
        self.store = store
        self.bank_start = bank_start
        self.clock = clock

    async def change(self, user_id: str, apply: Callable[[Account, int], T]) -> tuple[Account, T]:
        """Read the player's row, apply a change, write it back. A change that raises BptError is still written,
        so wrong PINs are counted, and the error is raised after."""
        for _ in range(WRITE_TRIES):
            account = await self.store.load(user_id, self.bank_start)
            before = copy.deepcopy(account)
            now = self.clock()
            account.pay_interest(now)
            error: BptError | None = None
            out: Any = None
            try:
                out = apply(account, now)
            except BptError as exc:
                error = exc
            if asdict(account) != asdict(before) and not await self.store.save(user_id, account):
                continue
            if error:
                raise error
            return account, out
        raise BankBusy

    async def balance(self, user_id: str) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: None)
        return account.view(self.clock())

    async def _open(self, user_id: str, apply: Callable[[Account, int], T]) -> tuple[Account, T]:
        """A change from the bank page, which must be open. Using it keeps it open."""

        def run(a: Account, now: int) -> T:
            if not a.is_open(now):
                raise BankLocked("Enter your PIN first.")
            out = apply(a, now)
            if a.pin_hash:
                a.open_until = now + OPEN_FOR
            return out

        return await self.change(user_id, run)

    async def transfer(self, user_id: str, kind: str, amount: Any) -> dict[str, Any]:
        source, to = TRANSFERS[kind]
        account, _ = await self._open(user_id, lambda a, now: a.move(now, amount, source, to, kind))
        return account.view(self.clock())

    async def moves(self, user_id: str, place: Place | None, start: int | None, end: int | None) -> list[dict[str, Any]]:
        """Moves that touch `place` (any place when None) with `start` <= at < `end`, newest first. Only the
        wallet's moves can be read while the bank is locked."""

        def pick(a: Account, now: int) -> list[dict[str, Any]]:
            return [
                m
                for m in a.history[::-1]
                if (place is None or place in KIND_PLACES[m["kind"]])
                and (start is None or m["at"] >= start)
                and (end is None or m["at"] < end)
            ]

        if place == "wallet":
            _, out = await self.change(user_id, pick)
        else:
            _, out = await self._open(user_id, pick)
        return out

    async def unlock(self, user_id: str, pin: Any) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: a.unlock(now, pin))
        return account.view(self.clock())

    async def lock(self, user_id: str) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: setattr(a, "open_until", 0))
        return account.view(self.clock())

    async def set_pin(self, user_id: str, pin: Any, current: Any) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: a.set_pin(now, pin, current))
        return account.view(self.clock())

    async def remove_pin(self, user_id: str, current: Any) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: a.remove_pin(now, current))
        return account.view(self.clock())

    async def take(self, user_id: str, amount: int, game: str) -> dict[str, Any]:
        """Move BPT from the player's wallet into a game. Raises BptError when the wallet holds less."""
        account, _ = await self.change(user_id, lambda a, now: a.move(now, amount, "wallet", None, "take", game))
        return account.view(self.clock())

    async def give(self, user_id: str, amount: int, game: str) -> dict[str, Any]:
        """Pay BPT from a game into the player's wallet."""
        account, _ = await self.change(user_id, lambda a, now: a.move(now, amount, None, "wallet", "give", game))
        return account.view(self.clock())


def make_bpt(settings: Settings) -> Bpt | None:
    """The bank, or None when the server has nowhere to keep it."""
    if settings.local_mode:
        return Bpt(SqliteBptStore(settings.local_db_path), settings.bpt_bank_start)
    if settings.supabase_url and settings.supabase_service_role_key:
        return Bpt(SupabaseBptStore(settings.supabase_url, settings.supabase_service_role_key), settings.bpt_bank_start)
    return None
