import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..otp import BAD_CODE, HttpGateway, check_code, get_gateway, issue_code
from ..ratelimit import check_limit, send_limit

router = APIRouter(prefix="/v1/otp", tags=["sign-up"])

EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class SendBody(BaseModel):
    email: str = Field(max_length=254)


class SignUpSendBody(SendBody):
    # The app asks for a date of birth before it asks for an email, and sends this only when the player is old enough
    # (18+; see frontend/src/lib/ageGate.ts). No email is taken without it. The date of birth is never sent here.
    age_confirmed: bool = False


def require_age(body: SignUpSendBody) -> None:
    if not body.age_confirmed:
        raise HTTPException(400, "Confirm your age before signing up.")


class VerifyBody(BaseModel):
    email: str = Field(max_length=254)
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class ResetBody(VerifyBody):
    password: str = Field(min_length=8, max_length=128)


def clean_email(value: str) -> str:
    email = value.strip().lower()
    if not EMAIL.match(email):
        raise HTTPException(400, "Enter a valid email address.")
    return email


@router.post("/send", dependencies=[Depends(send_limit)])
async def send_code(body: SignUpSendBody, gateway: HttpGateway = Depends(get_gateway)) -> dict[str, bool]:
    require_age(body)
    await issue_code(gateway, clean_email(body.email))
    # Same answer whether or not the address already has an account.
    return {"sent": True}


@router.post("/verify", dependencies=[Depends(check_limit)])
async def verify_code(body: VerifyBody, gateway: HttpGateway = Depends(get_gateway)) -> dict[str, str]:
    email = clean_email(body.email)
    await check_code(gateway, email, body.code)
    return {"token_hash": await gateway.sign_in_token(email)}


# ---- Forgot password: a code by email, then a new password ----


@router.post("/reset/send", dependencies=[Depends(send_limit)])
async def send_reset_code(body: SendBody, gateway: HttpGateway = Depends(get_gateway)) -> dict[str, bool]:
    email = clean_email(body.email)
    # Only an existing account gets an email, but the answer is the same either way, so this can't be used to find
    # out who has an account.
    if await gateway.find_user_id(email):
        await issue_code(gateway, email, "reset")
    return {"sent": True}


@router.post("/reset/confirm", dependencies=[Depends(check_limit)])
async def reset_password(body: ResetBody, gateway: HttpGateway = Depends(get_gateway)) -> dict[str, bool]:
    email = clean_email(body.email)
    await check_code(gateway, email, body.code, "reset")
    user_id = await gateway.find_user_id(email)
    if not user_id:
        raise HTTPException(400, BAD_CODE)
    await gateway.set_password(user_id, body.password)
    return {"reset": True}
