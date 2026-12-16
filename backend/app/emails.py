"""The emails the API sends, as HTML with a plain-text copy.

Layout is tables with inline styles, which is what mail apps (Gmail, Outlook) render reliably. The logo is a PNG
attached to the email and shown inline by its content id: Gmail does not show SVG, and an inline picture appears
without the reader having to load remote images.

Every email here is transactional (a sign-up or password-reset code the reader just asked for) and must stay that
way: no news, offers or promotion in them (CAN-SPAM, GDPR/ePrivacy). Board Playable sends no marketing email. Before
adding any, it needs: opt-in with confirmation (double opt-in), a suppression list checked before every send, a working
one-click unsubscribe (List-Unsubscribe and List-Unsubscribe-Post headers plus a link), the sender's postal address,
a clear sender name and an honest subject.
"""

import base64
from functools import cache
from html import escape
from pathlib import Path

RED = "#e3123f"
LOGO_CID = "bp-logo"
_LOGO_PATH = Path(__file__).parent / "assets" / "email-logo.png"


@cache
def logo_attachment() -> dict[str, str]:
    """The logo as a Resend attachment, shown in the HTML as cid:bp-logo."""
    content = base64.b64encode(_LOGO_PATH.read_bytes()).decode()
    return {"filename": "logo.png", "content": content, "content_id": LOGO_CID}


def _layout(preheader: str, body: str) -> str:
    """The shared frame: a white card with the red bar and the logo, on a warm grey page."""
    return f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Board Playable</title></head>
<body style="margin:0;padding:0;background:#f4f1ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1a19;">
<div style="display:none;max-height:0;overflow:hidden;">{escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ee;padding:40px 16px;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden;">
    <tr><td style="height:6px;background:{RED};font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr><td align="center" style="padding:36px 36px 0;">
      <img src="cid:{LOGO_CID}" width="56" height="56" alt="Board Playable" style="display:block;border:0;border-radius:12px;">
    </td></tr>
{body}
  </table>
  <p style="margin:20px 0 0;font-size:12px;color:#a19a94;">Board Playable &middot; boardplayable.site</p>
</td></tr></table>
</body></html>"""


# The words that change between a sign-up code and a password-reset code.
_CODE_COPY = {
    "signup": {
        "subject": "{code} is your Board Playable code",
        "title": "Confirm your email",
        "line": "Enter this code in Board Playable to finish signing up.",
        "ignore": "If you didn\u2019t ask for it, you can ignore this email.",
    },
    "reset": {
        "subject": "{code} is your Board Playable password reset code",
        "title": "Reset your password",
        "line": "Enter this code in Board Playable, then choose a new password.",
        "ignore": "If you didn\u2019t ask to reset your password, ignore this email. Your password stays the same.",
    },
}


def code_email(code: str, minutes: int, purpose: str = "signup") -> tuple[str, str, str]:
    """Subject, HTML and plain text for a one-time code: `signup` or `reset`."""
    copy = _CODE_COPY[purpose]
    safe = escape(code)
    body = f"""    <tr><td align="center" style="padding:20px 36px 0;">
      <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:800;letter-spacing:-.01em;">{copy["title"]}</h1>
    </td></tr>
    <tr><td align="center" style="padding:10px 36px 0;font-size:15px;line-height:1.6;color:#55504c;">
      {copy["line"]}
    </td></tr>
    <tr><td align="center" style="padding:24px 36px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="background:#f7f3f1;border:1px solid #ece6e2;border-radius:12px;padding:16px 18px 16px 28px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#1c1a19;">{safe}</td>
      </tr></table>
    </td></tr>
    <tr><td align="center" style="padding:20px 36px 36px;font-size:13px;line-height:1.6;color:#8a847f;">
      The code expires in {minutes} minutes.<br>{escape(copy["ignore"])}
    </td></tr>"""
    html = _layout(f"Your code is {code}. It expires in {minutes} minutes.", body)
    text = (
        f"{copy['title']}\n\nYour code is {code}.\n\n"
        f"{copy['line']} It expires in {minutes} minutes.\n\n"
        f"{copy['ignore']}"
    )
    return copy["subject"].format(code=code), html, text
