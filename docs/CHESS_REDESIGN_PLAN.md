# Chess redesign plan

The chess lobby and table work, but the flow and the look read as generic "AI-built". This document lists what
reads that way and a phased plan to rebuild the UI and UX so the game looks and feels professionally built.

## What reads as AI slop

### The flow (UX)

1. **Four clicks before your first move.** Start a game → How do you want to play? → Choose a bot → blurred board →
   Start game. Polished chess sites get you to a board in one or two.
2. **Choices come at the wrong time.** You pick time control and colour on the blurred board after the room is
   created. Colour is also offered twice: on that start card and again on your name strip.
3. **A Start gate against a bot.** The bot is ready immediately, so the blurred board and "Start game" button add
   nothing.
4. **Options that don't work.** The Maia cards say "Not installed on this server yet" and "jkw Chess Bot" says
   "Coming soon". That is server status leaking into the product.
5. **Fake friendliness.** The bot says "Good luck! Let's play." in chat, chat is open by default against a computer,
   and the quick replies include "Nice move!" and "Rematch?" aimed at a bot.
6. **Filler copy.** Lines like "Two players, one king each. Checkmate to win.", "Practise against the computer." and
   "Your move. You are white." state the obvious.
7. **The end of the game is announced three times:** a pop-up result card, a "Play again" button under the board,
   and a status line beside it.
8. **Tools in the wrong place.** Screenshot and PDF export sit in the top bar during play.
9. **Missing basics, extra decoration.** There's no way to step back through moves, no draw offer, no takeback, no
   move sounds and no PGN export. Meanwhile there are pulsing thinking dots, pulsing rings and a pulsing clock.
10. **Wrong loading text.** The loading screen says "Connecting…" while it's actually loading code.

### The look (UI)

1. **Unicode pieces** (♚♛♜ in `frontend/src/games/engines/chess/rules.ts`). This is the biggest amateur tell: the
   pieces render differently on every OS and font.
2. **A stock "dusk city" photo** behind the game, under a tinted veil, plus the purple radial glow
   (`rgb(116 51 214)` in `Room.module.css`). This is the default AI look.
3. **Glass effects everywhere.** `backdrop-filter: blur`, a board blurred with `blur(6px) brightness(0.7)`, and 60px
   drop shadows.
4. **No consistent corner radius.** There are 4, 10, 12, 14, 16, 20, 22 and 999px, with pill-shaped buttons
   throughout.
5. **Seven decorative animations:** piece-lift, target-in, move-in, promo-rise, think, think-ring and clock-low.
6. **The board looks like a card,** with rounded corners and a drop shadow. A board should be a crisp, flat object.
7. **Board, moves and chat stretched to equal height** reads as a dashboard rather than a game table.

---

## Phased rebuild

### Phase 0: Direction (1–2 days, design only)

**Status: done (2026-12-12).** See [chess-design/DIRECTION.md](chess-design/DIRECTION.md).

- Write 3–4 principles, for example: *the board is the hero; every element earns its place; motion only explains
  state.*
- Set up tokens:
  - one neutral palette and one accent (drop the purple)
  - two radii (2px and 6px)
  - a type scale, with tabular numerals for clocks
  - a single elevation level
- Pick 2–3 board colour themes and an SVG piece set. Check the licence: many popular sets are GPL or CC BY-SA, so a
  permissive set or a commissioned one is safer.
- **Deliverable:** one static mockup each of the lobby, a game in progress and the game-over state.

### Phase 1: Remove the slop (low risk, about 2–3 days)

**Status: done (2026-12-12).**

All of this is deletion or text changes, with no new flow:

- Remove the dusk backdrop, the purple glow, the glass effects and the start-board blur. Change radii to the new
  tokens.
- Cut animations down to piece slide, drag and a static low-time colour.
- Hide bots that aren't installed and remove jkw.
- Remove the bot's chat greeting. Close chat by default in bot games.
- Move screenshot and PDF export into a "⋯" menu.
- Rewrite every line of copy to be short and factual. Fix the loading text.
- Remove the duplicate colour picker from the name strip.

**Files:** `frontend/src/games/engines/chess/Chess.module.css`, `frontend/src/games/room/Room.module.css`,
`frontend/src/games/room/Lobby.tsx`, `backend/app/games/chessbots.py`, `backend/app/realtime/rooms.py`

### Phase 2: Rebuild the flow (about 1 week)

**Status: done (2026-12-12).** Both players' arrival starts the game, so there is no Start button. Random colour is
picked in the browser, so it needed no backend change.

- **One "New game" screen** replaces the lobby and both step screens:
  - **Opponent:** Friend / Computer, with a strength selector for Computer
  - **Time:** a grid of presets such as 1, 3, 5, 10, 15 and 30 minutes and Unlimited. Increments like 3+2 would
    need a backend change, which can come later.
  - **Colour:** White / Random / Black (Random is new on the backend)
  - **Join with code** as a small secondary link
  - A single **Play** button
- **Bot games** start the moment the board loads (skip `NEEDS_START` for bot rooms).
- **Friend games:** the room opens with a clear invite panel (link, copy button, code) and an unblurred board. The
  game starts when the second player joins, or the host presses Start.
- Move the 2D/3D choice into a board-settings menu inside the game.

**Files:** `backend/app/games/chessgame.py`, `backend/app/realtime/rooms.py`,
`frontend/src/games/engines/chess/index.tsx`, and a new lobby component

### Phase 3: The table (about 1–1.5 weeks)

**Status: done (2026-12-12).** The server sends each move's squares (`path`) so the browser can rebuild any earlier
position. In a game with no clock, "To move" stands where the clock would be.

- **Board:** SVG pieces, a flat board with no rounded corners and coordinates inside the edge squares. Highlight the
  last move and a king in check. Show dots for legal moves and rings for captures.
- **Player panels:** name, rating, captured pieces with the material difference (+2), and a clear clock block that
  is easy to read at a glance.
- **Move list:** a proper two-column table where you can click any move or use ← → to step through the game, with a
  "back to live" control.
- **Layout:** board on the left, a single right column (players, clocks, moves, game actions), and chat as a tab
  inside that column instead of a third panel.
- **Mobile:** board edge to edge, clocks directly above and below it, moves as a horizontal strip.

### Phase 4: The full game (about 1–2 weeks)

**Status: done (2026-12-12).** Choices the plan left open: either side may abort until both have moved; a draw offer ends
when it is declined or the other side moves, and can be repeated only after another move; the computer takes no draw
offers; a takeback makes the game unrated and does not return the time used; a premove always promotes to a queen. Draw
offers and premoves are not shown on the 3D board.

- Draw offers and an abort option before move 2.
- Takeback against bots. Rematch becomes an offer the other player accepts, rather than starting instantly.
- Premoves, plus sounds for move, capture, check and low time, with a mute option.
- Show the game-over result in the right column instead of a modal: result, rating change, Rematch, New game, and
  export (PGN plus the existing PDF).
- Chat and quick replies only in games against people.

### Phase 5: Hardening (about 1 week)

**Status: done except the usability test (2026-12-12),** which needs real players. Its script and results sheet are in
[USABILITY_TEST.md](chess-design/USABILITY_TEST.md). Choices the plan left open: the board is one stop for Tab, and the
arrow keys move over it; after a mouse click they step through the moves instead, as they do everywhere off the board. The
3D board cannot be played with the keyboard, and says so to screen readers. The coordinates are darker than first
designed, so they can be read on both square colours.

The screenshots are in `frontend/visual/`. From `frontend/`, `python visual/check.py` compares the main screens with the
saved pictures and checks keyboard play; `--update` saves new ones after an intended change. It is run by hand, and the
pictures only match on Windows.

- Full keyboard play and screen-reader labels.
- Reduced-motion support.
- Visual regression screenshots of the main states.
- A usability test with 3–5 players: time to first move, and whether they can find resign, draw and rematch without
  help.

---

## Suggested order

Phase 1 first. It's mostly deletion and will change how the game feels more than anything else. Phase 0 can run
alongside it so Phase 2 has a target to build to.
