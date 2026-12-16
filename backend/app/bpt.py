"""BPT, the Board Playable play tokens. They have no cash value.

Every player has three balances:
  bank     where new players start, with BPT_BANK_START
  savings  earns INTEREST at the end of each whole day
  wallet   what games play with

Loans are paid into the bank and repaid from it. The Bank of Board Playable lends up to BPT_LOAN_LIMIT, and what is
owed grows by LOAN_INTEREST at the end of each whole day. A friend can lend too: the borrower asks, the friend
agrees or not, and no interest is charged. A friend loan is kept in both players' rows, and every change to it
writes both rows together, so BPT cannot be lost or made between them.

The bank page moves BPT between them. Games only see the wallet: `take` moves BPT out of it into a game (a stake,
chips) and `give` pays BPT from a game back into it. Both are for server code that has checked the game; there is
no browser route for them, since a page could then pay itself.

Bets (see app/betting.py and docs/BETTING_PLAN.md) hold a stake out of the wallet for one round of a game: `hold_bet`
takes it and notes it in the row's `held` list under the round's key, and `settle_bet` pays the round out and crosses
the note off, in the same write. A round whose note is already gone is never paid again. If the server that ran
the game goes away, a note older than HOLD_LIMIT is refunded the next time the row is changed.

An optional 4-digit PIN locks the bank page. Once the PIN is given the page stays open for OPEN_FOR after its last
use, or until it is locked again. The wallet and the balances can always be read.

One row per player holds the balances, the loans, the PIN, and the last HISTORY moves as JSON, so every change is
one row write, or two written in one transaction for a friend loan. `version` goes up with each write and a write only lands on the version it read, so two changes at the same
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
LOAN_INTEREST = 0.01  # of what is owed to the bank, per whole day, rounded up to whole BPT
FRIEND_LOANS_KEPT = 20  # finished friend loans kept in the list; asked and open ones are always kept
HISTORY = 500  # moves kept for the activity list
PIN_TRIES = 3  # wrong PINs in a row before PINs are refused
PIN_WAIT = 5 * 60 * 1000  # ms PINs are refused for after that
OPEN_FOR = 5 * 60 * 1000  # ms the bank page stays open after its last use
WRITE_TRIES = 5  # attempts when another change lands between our read and our write
HOLD_LIMIT = 6 * 60 * 60 * 1000  # ms; a stake held this long belongs to a game that is gone, so it is refunded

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
    "borrow": (None, "bank"),
    "repay": ("bank", None),
    "loan_interest": (None, None),
    "friend_borrow": (None, "bank"),
    "friend_repay": ("bank", None),
    "friend_lend": ("bank", None),
    "friend_repaid": (None, "bank"),
    "bet": ("wallet", None),
    "bet_won": (None, "wallet"),
    "bet_refund": (None, "wallet"),
}
LOAN_KINDS = {"borrow", "repay", "loan_interest", "friend_borrow", "friend_repay", "friend_lend", "friend_repaid"}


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
    loan: int = 0  # owed to the bank
    loan_at: int | None = None  # ms; when loan interest was last worked out
    history: list[dict[str, Any]] = field(default_factory=list)
    # {id, friend, name, role ("borrower" or "lender", this player's side), status, amount, owed, at}, the same
    # loan in both players' rows. status: asked, open, repaid, declined or cancelled.
    friend_loans: list[dict[str, Any]] = field(default_factory=list)
    # Stakes held for rounds being played: {key, amount, at}. See hold_bet and settle_bet.
    held: list[dict[str, Any]] = field(default_factory=list)
    version: int = 0

    def view(self, now: int, loan_limit: int) -> dict[str, Any]:
        is_open = self.is_open(now)
        return {
            "bank": self.bank,
            "wallet": self.wallet,
            "savings": self.savings,
            "has_pin": self.pin_hash is not None,
            "open": is_open,
            "interest_percent": INTEREST * 100,
            "loan": self.loan,
            "loan_limit": loan_limit,
            "loan_interest_percent": LOAN_INTEREST * 100,
            "in_play": sum(h["amount"] for h in self.held),
            # who lends to whom is bank business, so it waits for the PIN like the activity list
            "friend_loans": self.friend_loans[::-1] if is_open else [],
        }

    def is_open(self, now: int) -> bool:
        return self.pin_hash is None or now < self.open_until

    def log(
        self, now: int, kind: str, amount: int, game: str | None = None, friend: str | None = None, **extra: Any
    ) -> None:
        self.history.append(
            {
                "at": now,
                "kind": kind,
                "amount": amount,
                **({"game": game} if game else {}),
                **({"friend": friend} if friend else {}),
                **extra,
            }
        )
        del self.history[:-HISTORY]

    def refund_stale_holds(self, now: int) -> None:
        """Give back stakes held longer than any game lasts: the game that held them is gone."""
        for hold in [h for h in self.held if now - h["at"] > HOLD_LIMIT]:
            self.held.remove(hold)
            self.wallet += hold["amount"]
            self.log(now, "bet_refund", hold["amount"], hold.get("game"))

    def house_profit_today(self, now: int) -> int:
        """BPT won from bots since midnight (UTC), over and above the stakes."""
        start = now - now % DAY
        return sum(m.get("profit", 0) for m in self.history if m["kind"] == "bet_won" and m.get("house") and m["at"] >= start)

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

    def charge_loan_interest(self, now: int) -> None:
        if self.loan <= 0 or self.loan_at is None or now - self.loan_at < DAY:
            return
        days = (now - self.loan_at) // DAY
        charged = 0
        for _ in range(days):
            # rounded up in whole numbers, as loan * LOAN_INTEREST in floats can land a hair over a whole BPT
            k = -(-self.loan // round(1 / LOAN_INTEREST))
            self.loan += k
            charged += k
        self.loan_at += days * DAY
        self.log(self.loan_at, "loan_interest", charged)

    def borrow(self, now: int, amount: Any, limit: int) -> None:
        whole(amount)
        if self.loan + amount > limit:
            raise BptError(f"The bank lends up to {limit:,} BPT in all. You can borrow {max(0, limit - self.loan):,} more.")
        if self.loan == 0:
            self.loan_at = now
        self.loan += amount
        self.bank += amount
        self.log(now, "borrow", amount)

    def repay(self, now: int, amount: Any) -> None:
        whole(amount)
        if amount > self.loan:
            raise BptError(f"You owe the bank {self.loan:,} BPT.")
        if amount > self.bank:
            raise BptError("Your bank does not hold that much.")
        self.bank -= amount
        self.loan -= amount
        if self.loan == 0:
            self.loan_at = None
        self.log(now, "repay", amount)

    def friend_loan(self, loan_id: Any) -> dict[str, Any]:
        for loan in self.friend_loans:
            if loan["id"] == loan_id:
                return loan
        raise BptError("There is no such loan.")

    def keep_friend_loans(self) -> None:
        done = [loan for loan in self.friend_loans if loan["status"] not in ("asked", "open")]
        drop = {id(loan) for loan in done[:-FRIEND_LOANS_KEPT]}
        self.friend_loans = [loan for loan in self.friend_loans if id(loan) not in drop]

    def move(self, now: int, amount: Any, source: Place | None, to: Place | None, kind: str, game: str | None = None) -> None:
        """Move `amount` BPT from one place to another. None as `source` or `to` is a game."""
        whole(amount)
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


def whole(amount: Any) -> None:
    # bool is an int in Python, and True must not pass as 1 BPT
    if type(amount) is not int or amount < 1:
        raise BptError("The amount must be a whole number of BPT.")


def hash_pin(pin: str, salt: str) -> str:
    return hashlib.scrypt(pin.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32).hex()


class BptStore(Protocol):
    async def load(self, user_id: str, bank_start: int) -> Account:
        """The player's row, made with `bank_start` in the bank when they have none yet."""
        ...

    async def save(self, user_id: str, account: Account) -> bool:
        """Write the row if it is still at `account.version`. False when another change landed first."""
        ...

    async def save_many(self, rows: list[tuple[str, Account]]) -> bool:
        """Write all the rows or none: none when any one of them has moved on from its version."""
        ...

    async def friend_name(self, user_id: str, friend_id: str) -> str | None:
        """The friend's username, or None when the two are not friends."""
        ...


JSON_COLUMNS = ("history", "friend_loans", "held")
COLUMNS = [f for f in Account.__dataclass_fields__ if f not in JSON_COLUMNS]


class StaleRow(Exception):
    """A row in a joint write had moved on, so none of it was written."""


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
        return Account(**{c: row[c] for c in COLUMNS}, **{c: json.loads(row[c]) for c in JSON_COLUMNS})

    async def save(self, user_id: str, account: Account) -> bool:
        return await self.save_many([(user_id, account)])

    async def save_many(self, rows: list[tuple[str, Account]]) -> bool:
        try:
            with session(self.path) as conn:
                for user_id, account in rows:
                    values = {c: getattr(account, c) for c in COLUMNS if c != "version"}
                    values.update({c: json.dumps(getattr(account, c)) for c in JSON_COLUMNS})
                    cur = conn.execute(
                        f"update bpt_accounts set {', '.join(f'{c} = ?' for c in values)}, "  # noqa: S608 (fixed column names)
                        "version = version + 1, updated_at = ? where user_id = ? and version = ?",
                        (*values.values(), now_iso(), user_id, account.version),
                    )
                    if cur.rowcount != 1:
                        raise StaleRow  # the session rolls back the rows already written
        except StaleRow:
            return False
        return True

    async def friend_name(self, user_id: str, friend_id: str) -> str | None:
        with session(self.path) as conn:
            row = conn.execute(
                "select p.username from friendships f join profiles p on p.id = ? where f.status = 'accepted' and "
                "((f.requester_id = ? and f.addressee_id = ?) or (f.requester_id = ? and f.addressee_id = ?))",
                (friend_id, user_id, friend_id, friend_id, user_id),
            ).fetchone()
        return row["username"] if row else None


class SupabaseBptStore:
    def __init__(self, url: str, key: str) -> None:
        self.rest = f"{url.rstrip('/')}/rest/v1"
        self.url = f"{self.rest}/bpt_accounts"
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
        return Account(**{c: row[c] for c in COLUMNS}, **{c: row[c] for c in JSON_COLUMNS})

    async def save(self, user_id: str, account: Account) -> bool:
        values = {c: getattr(account, c) for c in COLUMNS if c != "version"}
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.patch(
                f"{self.url}?user_id=eq.{quote(user_id, safe='')}&version=eq.{account.version}",
                headers={**self.headers, "Prefer": "return=representation"},
                json={**values, **{c: getattr(account, c) for c in JSON_COLUMNS}, "version": account.version + 1, "updated_at": now_iso()},
            )
        res.raise_for_status()
        return len(res.json()) == 1

    async def save_many(self, rows: list[tuple[str, Account]]) -> bool:
        # PostgREST writes one table call at a time, so the joint write is the bpt_save_many function, which
        # runs as one transaction (supabase/migrations/20261214000000_bpt_loans.sql).
        body = [{"user_id": user_id, **asdict(account)} for user_id, account in rows]
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.post(f"{self.rest}/rpc/bpt_save_many", headers=self.headers, json={"rows": body})
        if res.status_code == 400 and "bpt_stale" in res.text:
            return False
        res.raise_for_status()
        return True

    async def friend_name(self, user_id: str, friend_id: str) -> str | None:
        a, b = quote(user_id, safe=""), quote(friend_id, safe="")
        async with httpx.AsyncClient(timeout=5) as client:
            res = await client.get(
                f"{self.rest}/friendships?status=eq.accepted&select=id"
                f"&or=(and(requester_id.eq.{a},addressee_id.eq.{b}),and(requester_id.eq.{b},addressee_id.eq.{a}))",
                headers=self.headers,
            )
            res.raise_for_status()
            if not res.json():
                return None
            res = await client.get(f"{self.rest}/profiles?id=eq.{b}&select=username", headers=self.headers)
            res.raise_for_status()
            rows = res.json()
        return rows[0]["username"] if rows else None


T = TypeVar("T")


class Bpt:
    def __init__(self, store: BptStore, bank_start: int, loan_limit: int, clock: Callable[[], int] = now_ms) -> None:
        self.store = store
        self.bank_start = bank_start
        self.loan_limit = loan_limit
        self.clock = clock

    def view(self, account: Account) -> dict[str, Any]:
        return account.view(self.clock(), self.loan_limit)

    async def change_many(self, user_ids: list[str], apply: Callable[[list[Account], int], T]) -> tuple[list[Account], T]:
        """Read the players' rows, apply a change, write back the ones it changed, together. A change that raises
        BptError is still written, so wrong PINs are counted, and the error is raised after."""
        for _ in range(WRITE_TRIES):
            accounts = [await self.store.load(u, self.bank_start) for u in user_ids]
            before = copy.deepcopy(accounts)
            now = self.clock()
            for account in accounts:
                account.pay_interest(now)
                account.charge_loan_interest(now)
                account.refund_stale_holds(now)
            error: BptError | None = None
            out: Any = None
            try:
                out = apply(accounts, now)
            except BptError as exc:
                error = exc
            changed = [(u, a) for u, a, b in zip(user_ids, accounts, before) if asdict(a) != asdict(b)]
            if len(changed) == 1 and not await self.store.save(*changed[0]):
                continue
            if len(changed) > 1 and not await self.store.save_many(changed):
                continue
            if error:
                raise error
            return accounts, out
        raise BankBusy

    async def change(self, user_id: str, apply: Callable[[Account, int], T]) -> tuple[Account, T]:
        accounts, out = await self.change_many([user_id], lambda a, now: apply(a[0], now))
        return accounts[0], out

    async def balance(self, user_id: str) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: None)
        return self.view(account)

    @staticmethod
    def opened(apply: Callable[[list[Account], int], T]) -> Callable[[list[Account], int], T]:
        """A change from the bank page of the first player, which must be open. Using it keeps it open."""

        def run(accounts: list[Account], now: int) -> T:
            a = accounts[0]
            if not a.is_open(now):
                raise BankLocked("Enter your PIN first.")
            out = apply(accounts, now)
            if a.pin_hash:
                a.open_until = now + OPEN_FOR
            return out

        return run

    async def _open(self, user_id: str, apply: Callable[[Account, int], T]) -> tuple[Account, T]:
        accounts, out = await self.change_many([user_id], self.opened(lambda a, now: apply(a[0], now)))
        return accounts[0], out

    async def transfer(self, user_id: str, kind: str, amount: Any) -> dict[str, Any]:
        source, to = TRANSFERS[kind]
        account, _ = await self._open(user_id, lambda a, now: a.move(now, amount, source, to, kind))
        return self.view(account)

    async def moves(self, user_id: str, place: Place | Literal["loan"] | None, start: int | None, end: int | None) -> list[dict[str, Any]]:
        """Moves that touch `place` (any place when None, loan moves for "loan") with `start` <= at < `end`, newest
        first. Only the wallet's moves can be read while the bank is locked."""

        def touches(kind: str) -> bool:
            if place is None:
                return True
            return kind in LOAN_KINDS if place == "loan" else place in KIND_PLACES[kind]

        def pick(a: Account, now: int) -> list[dict[str, Any]]:
            return [
                m
                for m in a.history[::-1]
                if touches(m["kind"]) and (start is None or m["at"] >= start) and (end is None or m["at"] < end)
            ]

        if place == "wallet":
            _, out = await self.change(user_id, pick)
        else:
            _, out = await self._open(user_id, pick)
        return out

    async def unlock(self, user_id: str, pin: Any) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: a.unlock(now, pin))
        return self.view(account)

    async def lock(self, user_id: str) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: setattr(a, "open_until", 0))
        return self.view(account)

    async def set_pin(self, user_id: str, pin: Any, current: Any) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: a.set_pin(now, pin, current))
        return self.view(account)

    async def remove_pin(self, user_id: str, current: Any) -> dict[str, Any]:
        account, _ = await self.change(user_id, lambda a, now: a.remove_pin(now, current))
        return self.view(account)

    async def borrow(self, user_id: str, amount: Any) -> dict[str, Any]:
        account, _ = await self._open(user_id, lambda a, now: a.borrow(now, amount, self.loan_limit))
        return self.view(account)

    async def repay(self, user_id: str, amount: Any) -> dict[str, Any]:
        account, _ = await self._open(user_id, lambda a, now: a.repay(now, amount))
        return self.view(account)

    async def ask_friend(self, user_id: str, friend_id: Any, amount: Any) -> dict[str, Any]:
        """Ask a friend for a loan. Nothing moves until they agree."""
        whole(amount)
        if not isinstance(friend_id, str) or friend_id == user_id:
            raise BptError("Choose one of your friends.")
        name = await self.store.friend_name(user_id, friend_id)
        my_name = await self.store.friend_name(friend_id, user_id)
        if name is None or my_name is None:
            raise BptError("You can only ask your friends for a loan.")

        def ask(accounts: list[Account], now: int) -> None:
            me, friend = accounts
            if any(loan["friend"] == friend_id and loan["status"] in ("asked", "open") for loan in me.friend_loans):
                raise BptError(f"You already have a loan with {name}. Settle it first.")
            loan = {"id": secrets.token_hex(8), "amount": amount, "owed": 0, "status": "asked", "at": now}
            me.friend_loans.append({**loan, "friend": friend_id, "name": name, "role": "borrower"})
            friend.friend_loans.append({**loan, "friend": user_id, "name": my_name, "role": "lender"})
            me.keep_friend_loans()
            friend.keep_friend_loans()

        accounts, _ = await self.change_many([user_id, friend_id], self.opened(ask))
        return self.view(accounts[0])

    async def _friend_step(self, user_id: str, loan_id: Any, role: str, step: Callable[[Account, Account, dict[str, Any], dict[str, Any], int], None]) -> dict[str, Any]:
        """One step on a friend loan by `user_id`, who must be on the `role` side of it. Both rows change together."""
        account = await self.store.load(user_id, self.bank_start)
        mine = account.friend_loan(loan_id)
        if mine["role"] != role:
            raise BptError("Only the other side of this loan can do that.")

        def run(accounts: list[Account], now: int) -> None:
            me, friend = accounts
            a, b = me.friend_loan(loan_id), friend.friend_loan(loan_id)
            step(me, friend, a, b, now)
            me.keep_friend_loans()
            friend.keep_friend_loans()

        accounts, _ = await self.change_many([user_id, mine["friend"]], self.opened(run))
        return self.view(accounts[0])

    async def answer_friend(self, user_id: str, loan_id: Any, lend: bool) -> dict[str, Any]:
        """The lender agrees, which moves the BPT from their bank to the borrower's, or says no."""

        def step(me: Account, friend: Account, a: dict[str, Any], b: dict[str, Any], now: int) -> None:
            if a["status"] != "asked":
                raise BptError("This loan has already been answered.")
            if not lend:
                a["status"] = b["status"] = "declined"
                return
            amount = a["amount"]
            if amount > me.bank:
                raise BptError(f"Your bank holds {me.bank:,} BPT, less than {amount:,}.")
            me.bank -= amount
            friend.bank += amount
            a["status"] = b["status"] = "open"
            a["owed"] = b["owed"] = amount
            me.log(now, "friend_lend", amount, friend=a["name"])
            friend.log(now, "friend_borrow", amount, friend=b["name"])

        return await self._friend_step(user_id, loan_id, "lender", step)

    async def cancel_friend(self, user_id: str, loan_id: Any) -> dict[str, Any]:
        """The borrower takes back a request nobody has answered."""

        def step(me: Account, friend: Account, a: dict[str, Any], b: dict[str, Any], now: int) -> None:
            if a["status"] != "asked":
                raise BptError("This loan has already been answered.")
            a["status"] = b["status"] = "cancelled"

        return await self._friend_step(user_id, loan_id, "borrower", step)

    async def repay_friend(self, user_id: str, loan_id: Any, amount: Any) -> dict[str, Any]:
        """The borrower pays some or all of a friend loan back, from their bank into the friend's."""
        whole(amount)

        def step(me: Account, friend: Account, a: dict[str, Any], b: dict[str, Any], now: int) -> None:
            if a["status"] != "open":
                raise BptError("This loan is not open.")
            if amount > a["owed"]:
                raise BptError(f"You owe {a['name']} {a['owed']:,} BPT.")
            if amount > me.bank:
                raise BptError("Your bank does not hold that much.")
            me.bank -= amount
            friend.bank += amount
            a["owed"] = b["owed"] = a["owed"] - amount
            if a["owed"] == 0:
                a["status"] = b["status"] = "repaid"
            me.log(now, "friend_repay", amount, friend=a["name"])
            friend.log(now, "friend_repaid", amount, friend=b["name"])

        return await self._friend_step(user_id, loan_id, "borrower", step)

    async def take(self, user_id: str, amount: int, game: str) -> dict[str, Any]:
        """Move BPT from the player's wallet into a game. Raises BptError when the wallet holds less."""
        account, _ = await self.change(user_id, lambda a, now: a.move(now, amount, "wallet", None, "take", game))
        return self.view(account)

    async def give(self, user_id: str, amount: int, game: str) -> dict[str, Any]:
        """Pay BPT from a game into the player's wallet."""
        account, _ = await self.change(user_id, lambda a, now: a.move(now, amount, None, "wallet", "give", game))
        return self.view(account)

    async def house_won_today(self, user_id: str) -> tuple[int, int]:
        """(BPT won from bots today, the wallet), for pricing a bet before it is placed."""
        account, won = await self.change(user_id, lambda a, now: a.house_profit_today(now))
        return won, account.wallet

    async def hold_bet(self, user_id: str, amount: int, key: str, game: str, house: bool = False) -> int:
        """Take a stake out of the wallet and hold it for the round `key`. Returns, for a bet against a bot
        (`house`), the BPT already won from bots today, so the payout can respect the daily cap. Holding the same
        round twice takes the stake once. Raises BptError when the stake can't be placed."""

        def hold(a: Account, now: int) -> int:
            won_today = a.house_profit_today(now)
            if any(h["key"] == key for h in a.held):
                return won_today
            if a.loan > a.wallet:
                raise BptError("You owe the bank more than your wallet holds. Repay some of the loan before betting.")
            if amount > a.wallet:
                raise BptError(f"Your wallet holds {a.wallet:,} BPT. Withdraw from the bank to bet {amount:,}.")
            a.move(now, amount, "wallet", None, "bet", game)
            a.held.append({"key": key, "amount": amount, "at": now, "game": game})
            return won_today

        _, won_today = await self.change(user_id, hold)
        return won_today

    async def settle_bet(self, user_id: str, key: str, pay: int, refund: bool = False, house_cap: int | None = None) -> int | None:
        """Pay `pay` BPT (the stake back and any winnings) into the wallet for the round `key`, and stop holding its
        stake. `refund` logs it as the stake coming back rather than a win. For a win against a bot, `house_cap` is the
        most that may be won from bots in a day: the winnings over the stake are cut to fit what is left of it.
        Returns what was paid, or None, paying nothing, when the round was already settled."""

        def settle(a: Account, now: int) -> int | None:
            hold = next((h for h in a.held if h["key"] == key), None)
            if hold is None:
                return None
            a.held.remove(hold)
            amount, extra = pay, {}
            if house_cap is not None:
                profit = max(0, min(pay - hold["amount"], house_cap - a.house_profit_today(now)))
                amount, extra = hold["amount"] + profit, {"house": True, "profit": profit}
            if amount > 0:
                a.wallet += amount
                a.log(now, "bet_refund" if refund else "bet_won", amount, hold.get("game"), **extra)
            return amount

        _, paid = await self.change(user_id, settle)
        return paid


def make_bpt(settings: Settings) -> Bpt | None:
    """The bank, or None when the server has nowhere to keep it."""
    if settings.local_mode:
        return Bpt(SqliteBptStore(settings.local_db_path), settings.bpt_bank_start, settings.bpt_loan_limit)
    if settings.supabase_url and settings.supabase_service_role_key:
        store = SupabaseBptStore(settings.supabase_url, settings.supabase_service_role_key)
        return Bpt(store, settings.bpt_bank_start, settings.bpt_loan_limit)
    return None
