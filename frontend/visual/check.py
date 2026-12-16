"""Pictures of the main screens of chess and tic-tac-toe, compared with the ones in baseline/, and a few checks of keyboard play.

    python visual/check.py              compare; anything different goes to visual/out/ with a picture of the difference
    python visual/check.py --update     take the pictures again, after a change that was meant to look different
    python visual/check.py won check    only these screens

Run it from the frontend folder. It starts its own dev server, and stands in for the API with the states in states.json,
so every run shows the same thing. It needs Chrome and `pip install playwright pillow`.

Text is drawn a little differently on each system, so pictures from one kind of computer do not match another's. These
were taken on Windows.
"""

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import Page, WebSocketRoute, expect, sync_playwright

HERE = Path(__file__).resolve().parent
BASELINE, OUT = HERE / "baseline", HERE / "out"
STATES = json.loads((HERE / "states.json").read_text(encoding="utf-8"))
PORT = 5291
SITE = f"http://localhost:{PORT}"
API = f"{SITE}/__api"

STRENGTH = 24  # how far a colour channel must move to count (0-255); less is smoothing
ALLOWED = 0.0002  # the share of the picture that may differ

SIZES = {"desktop": (1280, 800), "phone": (390, 844)}
ME = {"id": "visual-me", "email": "sam@example.com", "username": "sam", "created_at": "2026-01-01T00:00:00Z"}
BOTS = [
    {"id": "easy", "name": "Easy Bot", "description": "Plays random moves.", "available": True},
    {"id": "medium", "name": "Medium Bot", "description": "Takes free pieces. Looks one move ahead.", "available": True},
    {"id": "maia-1500", "name": "Maia 1500", "description": "Plays like a 1500-rated person.", "available": True},
]
TTT_BOTS = [
    {"id": "easy", "name": "Easy Bot", "description": "Plays at random.", "available": True},
    {"id": "medium", "name": "Medium Bot", "description": "Takes wins and blocks yours.", "available": True},
    {"id": "jkw", "name": "Hard Bot", "description": "Never loses. A draw is a good result.", "available": True},
]
CHAT = [
    {"id": "1", "from": "system", "username": None, "text": "Game 1 started", "at": "2026-01-01T10:00:00Z", "system": True},
    {"id": "2", "from": "visual-friend", "username": "priya", "text": "Good luck!", "at": "2026-01-01T10:00:20Z"},
    {"id": "3", "from": "visual-me", "username": "sam", "text": "You too", "at": "2026-01-01T10:00:31Z"},
]


def press(page: Page, name: str) -> None:
    page.get_by_role("button", name=name, exact=True).click()


def squares(page: Page, *names: str) -> None:
    for name in names:
        page.locator(f"[data-square={name}]").click()


def join_error(page: Page) -> None:
    press(page, "Join with a code")
    page.get_by_label("Game code or invite link").fill("12")
    press(page, "Join game")


# Screen: (state, or None for the New game screen; what to do first). Screens in DARK are also taken in dark mode. Names
# that start with "ttt-" are tic-tac-toe, the rest are chess.
SCREENS = {
    "new-game": (None, lambda page: press(page, "White")),
    "new-game-friend": (None, lambda page: press(page, "Friend")),
    "join-error": (None, join_error),
    "invite": ("invite", None),
    "start": ("start", None),
    "midgame": ("midgame", None),
    "check": ("check", None),
    "legal-moves": ("promoting", lambda page: squares(page, "g1")),
    "premove": ("midgame", lambda page: squares(page, "d2", "e4")),
    "stepping-back": ("midgame", lambda page: [press(page, "Previous move") for _ in range(4)]),
    "promotion": ("promoting", lambda page: squares(page, "b7", "a8")),
    "draw-offer": ("draw-offer", None),
    "resign": ("midgame", lambda page: press(page, "Resign")),
    "menu": ("midgame", lambda page: press(page, "More")),
    "chat": ("midgame", lambda page: page.get_by_role("tab", name="Chat").click()),
    "bot": ("bot", None),
    "won": ("won", None),
    "rematch": ("rematch", None),
    "aborted": ("aborted", None),
    "ttt-new-game": (None, None),
    "ttt-invite": ("ttt-invite", None),
    "ttt-start": ("ttt-start", None),
    "ttt-midgame": ("ttt-midgame", None),
    "ttt-won": ("ttt-won", None),
    "ttt-lost": ("ttt-lost", None),
    "ttt-draw": ("ttt-draw", None),
}
DARK = {"new-game", "midgame", "check", "won", "ttt-new-game", "ttt-midgame"}


def open_page(browser, size: str, theme: str, state: str | None, game: str = "chess") -> tuple[Page, list[dict]]:
    """A page showing `state`, and the list of what it sends to the server."""
    width, height = SIZES[size]
    context = browser.new_context(
        viewport={"width": width, "height": height},
        reduced_motion="reduce",
        locale="en-GB",
        timezone_id="UTC",
    )
    page = context.new_page()
    page.set_default_timeout(15000)
    sent: list[dict] = []
    session = {
        "accessToken": "visual",
        "user": {"id": ME["id"], "email": ME["email"], "username": "sam", "createdAt": ME["created_at"], "isGuest": False},
    }
    page.add_init_script(
        f"localStorage.setItem('bp_local_session', {json.dumps(json.dumps(session))});"
        f"localStorage.setItem('boardplayable.view', 'standard');"
        f"localStorage.setItem('theme', '{theme}');"
    )
    answers = {"/v1/local/session": {"access_token": "visual", "user": ME}, "/v1/bots": BOTS if game == "chess" else TTT_BOTS}

    def answer(route):
        path = route.request.url.split("/__api", 1)[1].split("?")[0]
        route.fulfill(json=answers[path]) if path in answers else route.fulfill(status=404, json={"detail": "none"})

    page.route("**/__api/**", answer)

    def room(ws: WebSocketRoute) -> None:
        ws.on_message(lambda text: sent.append(json.loads(text)))
        players = [{"id": s["id"], "username": s["username"]} for s in STATES[state]["seats"].values() if s]
        ws.send(json.dumps({"type": "presence", "players": players}))
        ws.send(json.dumps({"type": "state", "game": STATES[state]}))
        ws.send(json.dumps({"type": "history", "messages": CHAT}))

    page.route_web_socket("**/__api/v1/rooms/**", room)
    page.goto(f"{SITE}/games/{game}" + ("?room=482913" if state else ""))
    page.locator("[data-square=e2], [data-cell='4']").wait_for(state="attached")
    if state is None:
        page.get_by_role("button", name="Medium", exact=True).wait_for()
    return page, sent


def settle(page: Page) -> None:
    page.mouse.move(0, 0)
    page.evaluate(
        "Promise.all([document.fonts.ready, ...[...document.images].filter((i) => i.loading !== 'lazy' || i.complete)"
        ".map((i) => i.decode().catch(() => {}))])"
    )
    page.wait_for_timeout(250)


def difference(old: Path, new: Path) -> tuple[float, Image.Image | None]:
    a, b = Image.open(old).convert("RGB"), Image.open(new).convert("RGB")
    if a.size != b.size:
        return 1.0, None
    channels = ImageChops.difference(a, b).split()
    worst = ImageChops.lighter(ImageChops.lighter(channels[0], channels[1]), channels[2])
    mask = worst.point(lambda value: 255 if value > STRENGTH else 0)
    share = mask.histogram()[255] / (a.width * a.height)
    marked = Image.composite(Image.new("RGB", a.size, "#ff0050"), Image.blend(a, Image.new("RGB", a.size, "white"), 0.7), mask)
    return share, marked


def pictures(browser, only: list[str], update: bool) -> list[str]:
    problems = []
    BASELINE.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("*.png"):
        old.unlink()
    for name, (state, act) in SCREENS.items():
        if only and name not in only:
            continue
        for size in SIZES:
            for theme in ("light", "dark") if name in DARK else ("light",):
                shot = f"{name}-{size}" + ("-dark" if theme == "dark" else "")
                game = "tic-tac-toe" if name.startswith("ttt-") else "chess"
                page, _ = open_page(browser, size, theme, state, game)
                page.on("pageerror", lambda error, shot=shot: problems.append(f"{shot}: {error}"))
                if act:
                    act(page)
                settle(page)
                saved = BASELINE / f"{shot}.png"
                taken = saved if update else OUT / f"{shot}.png"
                page.screenshot(path=str(taken))
                page.context.close()
                if update:
                    print("saved ", shot)
                    continue
                if not saved.exists():
                    problems.append(f"{shot}: no baseline yet (run with --update)")
                    continue
                share, marked = difference(saved, taken)
                if share > ALLOWED:
                    problems.append(f"{shot}: {share:.2%} of the picture changed")
                    if marked:
                        marked.save(OUT / f"{shot}-diff.png")
                else:
                    taken.unlink()
                    print("same  ", shot)
    return problems


def focused(page: Page) -> str | None:
    return page.evaluate("document.activeElement?.dataset?.square ?? document.activeElement?.textContent")


def keyboard(browser) -> None:
    """Plays with the keyboard alone."""
    page, sent = open_page(browser, "desktop", "light", "promoting")
    keys = page.keyboard
    status = page.get_by_role("status").first

    # The board is one stop for Tab, and the arrows move over it, also onto squares that can't be played.
    page.locator("[data-square=e2]").focus()
    for key in ("ArrowUp", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowDown"):
        keys.press(key)
    assert focused(page) == "f1", focused(page)
    keys.press("Home")
    assert focused(page) == "a1"
    assert page.locator("[data-square][tabindex='0']").count() == 1

    # Pick a piece up, put it down with Escape, pick it up again and move it.
    page.locator("[data-square=b1]").focus()
    keys.press("Enter")
    expect(page.locator("[data-square=c3]")).to_have_accessible_name("c3, empty, you can move here")
    keys.press("Escape")
    expect(page.locator("[data-square=c3]")).to_have_accessible_name("c3, empty")
    keys.press("Enter")
    for key in ("ArrowRight", "ArrowUp", "ArrowUp", "Space"):
        keys.press(key)
    assert sent[-1] == {"type": "move", "from": "b1", "to": "c3"}, sent

    # Promote. Tab stays in the pop-up, and closing it goes back to the board.
    page.locator("[data-square=b7]").focus()
    for key in ("Enter", "ArrowLeft", "ArrowUp", "Enter"):
        keys.press(key)
    assert focused(page) == "Queen"
    keys.press("Shift+Tab")
    assert focused(page) == "Cancel"
    keys.press("Tab")
    assert focused(page) == "Queen"
    keys.press("Escape")
    assert focused(page) == "a8"
    page.locator("[data-square=b7]").focus()
    for key in ("Enter", "ArrowLeft", "ArrowUp", "Enter", "Tab", "Enter"):
        keys.press(key)
    assert sent[-1] == {"type": "move", "from": "b7", "to": "a8", "promotion": "r"}, sent

    # Away from the board the arrows step through the moves, and say where they are.
    page.get_by_role("button", name="Resign").focus()
    keys.press("ArrowLeft")
    expect(status).to_have_text("Move 4: White pawn takes b7.")
    keys.press("End")
    expect(status).to_have_text("Back to the latest position.")

    # Resign, and answer no, then yes.
    keys.press("Enter")
    assert focused(page) == "Keep playing"
    keys.press("Enter")
    assert focused(page) == "Resign" and sent[-1]["type"] == "move"
    for key in ("Enter", "Tab", "Enter"):
        keys.press(key)
    assert sent[-1] == {"type": "resign"}
    page.context.close()

    # After a click the arrows step through the moves even though the board has the focus.
    page, _ = open_page(browser, "desktop", "light", "midgame")
    page.locator("[data-square=e5]").click(force=True)  # not a square that can be played
    page.keyboard.press("ArrowLeft")
    expect(page.get_by_role("button", name="Back to live")).to_be_visible()
    page.context.close()

    # Every control has a name.
    for game, state in [("chess", s) for s in (None, "invite", "midgame", "draw-offer", "won")] + [
        ("tic-tac-toe", s) for s in (None, "ttt-invite", "ttt-midgame", "ttt-won")
    ]:
        page, _ = open_page(browser, "phone", "light", state, game)
        unnamed = page.evaluate(
            "[...document.querySelectorAll('[data-chess] :is(button, a, input)')].filter((e) => !e.closest('[inert]')"
            " && !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length)).map((e) => e.outerHTML)"
        )
        assert not unnamed, unnamed
        page.context.close()

    # Tic-tac-toe: one stop for Tab, the arrows stay on the board, and a taken square can be read but not played.
    page, sent = open_page(browser, "desktop", "light", "ttt-midgame", "tic-tac-toe")
    assert page.locator("[data-cell][tabindex='0']").count() == 1
    page.locator("[data-cell='0']").focus()
    for key in ("ArrowUp", "ArrowLeft", "Enter", "ArrowDown"):
        page.keyboard.press(key)
    assert page.evaluate("document.activeElement.ariaLabel") == "row 2, column 1, empty" and not sent
    page.keyboard.press("Enter")
    assert sent == [{"type": "move", "cell": 3}], sent
    page.context.close()
    print("keyboard play works")


def start_site() -> subprocess.Popen:
    env = {**os.environ, "VITE_API_URL": API, "VITE_AUTH_BACKEND": "local"}
    site = subprocess.Popen(
        ["node", "node_modules/vite/bin/vite.js", "--port", str(PORT), "--strictPort"],
        cwd=HERE.parent,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(120):
        if site.poll() is not None:
            sys.exit(f"The dev server did not start. Is port {PORT} in use?")
        try:
            urllib.request.urlopen(SITE, timeout=2).close()
            return site
        except OSError:
            time.sleep(0.5)
    site.terminate()
    sys.exit("The dev server did not answer.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("screens", nargs="*", choices=[[], *SCREENS], help="only these screens")
    parser.add_argument("--update", action="store_true", help="save the pictures as the new baseline")
    args = parser.parse_args()

    site = start_site()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel="chrome")
            if not args.screens:
                keyboard(browser)
            problems = pictures(browser, args.screens, args.update)
            browser.close()
    finally:
        site.terminate()
        site.wait()
    if problems:
        print(f"\n{len(problems)} to look at (see {OUT}):", *problems, sep="\n  ")
        sys.exit(1)


if __name__ == "__main__":
    main()
