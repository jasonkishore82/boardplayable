"""The bank page: balances, moves between bank, savings and wallet, loans, the PIN and the activity list."""

from collections.abc import Awaitable
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..auth import User, current_user
from ..bpt import BankBusy, BankLocked, Bpt, BptError, make_bpt
from ..config import Settings, get_settings

router = APIRouter(prefix="/v1/bpt", tags=["bpt"])


def get_bpt(settings: Settings = Depends(get_settings)) -> Bpt:
    bpt = make_bpt(settings)
    if bpt is None:
        raise HTTPException(503, "The bank is not set up on this server.")
    return bpt


class AmountBody(BaseModel):
    # Any type, so a wrong one gets the bank's own message rather than a validation error.
    amount: Any = None


class FriendLoanBody(BaseModel):
    friend_id: Any = None
    amount: Any = None


class AnswerBody(BaseModel):
    lend: bool


class PinBody(BaseModel):
    pin: Any = None
    current: Any = None


async def answer(call: Awaitable[Any]) -> Any:
    """The result, or the bank's message as an HTTP error. 423 means the PIN is needed first."""
    try:
        return await call
    except BankLocked as exc:
        raise HTTPException(423, str(exc)) from exc
    except BptError as exc:
        raise HTTPException(400, str(exc)) from exc
    except BankBusy as exc:
        raise HTTPException(409, "The bank was busy. Try again.") from exc


@router.get("")
async def balance(user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.balance(user.id))


@router.get("/moves")
async def moves(
    place: Literal["bank", "savings", "wallet", "loan"] | None = None,
    start: int | None = None,
    end: int | None = None,
    user: User = Depends(current_user),
    bpt: Bpt = Depends(get_bpt),
) -> dict[str, Any]:
    """Moves, newest first, for one place or all of them, between `start` and `end` (ms, end not included). The
    wallet's moves need no PIN, as the wallet is on show anyway."""
    return {"moves": await answer(bpt.moves(user.id, place, start, end))}


@router.post("/loan/borrow")
async def borrow(body: AmountBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.borrow(user.id, body.amount))


@router.post("/loan/repay")
async def repay(body: AmountBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.repay(user.id, body.amount))


@router.post("/friend-loans")
async def ask_friend(body: FriendLoanBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.ask_friend(user.id, body.friend_id, body.amount))


@router.post("/friend-loans/{loan_id}/answer")
async def answer_friend(
    loan_id: str, body: AnswerBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)
) -> dict[str, Any]:
    return await answer(bpt.answer_friend(user.id, loan_id, body.lend))


@router.post("/friend-loans/{loan_id}/cancel")
async def cancel_friend(loan_id: str, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.cancel_friend(user.id, loan_id))


@router.post("/friend-loans/{loan_id}/repay")
async def repay_friend(
    loan_id: str, body: AmountBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)
) -> dict[str, Any]:
    return await answer(bpt.repay_friend(user.id, loan_id, body.amount))


@router.post("/{kind}")
async def transfer(
    kind: Literal["withdraw", "deposit", "save", "unsave"],
    body: AmountBody,
    user: User = Depends(current_user),
    bpt: Bpt = Depends(get_bpt),
) -> dict[str, Any]:
    return await answer(bpt.transfer(user.id, kind, body.amount))


@router.post("/pin/unlock")
async def unlock(body: PinBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.unlock(user.id, body.pin))


@router.post("/pin/lock")
async def lock(user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.lock(user.id))


@router.post("/pin/set")
async def set_pin(body: PinBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.set_pin(user.id, body.pin, body.current))


@router.post("/pin/remove")
async def remove_pin(body: PinBody, user: User = Depends(current_user), bpt: Bpt = Depends(get_bpt)) -> dict[str, Any]:
    return await answer(bpt.remove_pin(user.id, body.current))
