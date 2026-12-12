# Chess redesign: direction (Phase 0)

The design target for Phases 1–5 of the [chess redesign plan](../CHESS_REDESIGN_PLAN.md).

## Principles

1. **The board is the hero.** It is the largest thing on the page and the only place with strong colour. It is never
   blurred, tinted, rounded or covered during play.
2. **Every element earns its place.** If it doesn't help someone choose a game, make a move or read the position, it
   goes. Each fact appears once.
3. **Motion only explains state.** A piece slides because it moved. Nothing pulses, glows or loops.
4. **Say the fact.** "White wins by checkmate", not "Great game!". No server status and no coming-soon items.

## Tokens

The values live in [tokens.css](../../frontend/src/games/engines/chess/tokens.css), scoped to `[data-chess]` so the
rest of the app is unaffected. The chess page has used them since Phase 1. The same file points the app's own tokens at
these values inside chess, so shared parts (buttons, chat, the result card) match without changing other games.

| Token | Decision |
| --- | --- |
| Neutrals | Warm greys, in a dark and a light set. No purple, no gradients. |
| Accent | Brass: `#d4a24c` on dark, `#8f6418` on light. Used for the primary button, the selected option, the current move and focus. |
| State colours | Red for low time, check and rating loss. Green for rating gain only. |
| Radii | 2px for small marks, 6px for buttons and panels. The board has none. |
| Type | Inter at 12, 13, 15, 18, 24 and 32px. Tabular numerals for clocks, ratings and moves. |
| Elevation | One shadow, for menus and the promotion picker only. |
| Motion | 140ms for a piece move, 100ms for interface changes. |

## Board themes

| Theme | Light square | Dark square |
| --- | --- | --- |
| Slate (default) | `#dfe3e6` | `#8a98a5` |
| Walnut | `#ecd9b9` | `#a87b55` |
| Sage | `#e5e8dc` | `#7f9a76` |

Captured pieces sit on a small tray in the board's dark-square colour. Without it, black pieces disappear on the dark
panel.

## Piece set

**Cburnett**, 12 SVG files in [pieces/cburnett](../../frontend/public/assets/chess/pieces/cburnett/).

The [source page](https://commons.wikimedia.org/wiki/File:Chess_klt45.svg) offers a choice of GFDL, CC BY-SA 3.0, GPL
or BSD. We take BSD, which allows commercial use and has no share-alike condition. It does require the copyright notice
to ship with the files, so keep `LICENSE.md` in that folder. The licence was read on the white king's page; the other
11 files come from the same author's set, so check their pages before a commercial launch.

The set is widely used and will look familiar to chess players. A commissioned set could replace it later by swapping
the 12 files.

## Mockups

| Screen | File | What it settles |
| --- | --- | --- |
| Lobby | [lobby.html](mockups/lobby.html) | One screen for every choice, one Play button |
| In game | [game.html](mockups/game.html) | One right column: players, clocks, moves, actions. Chat is a tab; exports are in the ⋯ menu |
| Game over | [game-over.html](mockups/game-over.html) | The result sits in the column, with no modal. Rating changes show beside each name |

Open the files in a browser after running `npm install` in `frontend` (the mockups load Inter from there). The yellow
bar switches board theme and light/dark mode; it is not part of the design. Only the bar, the links and the ⋯ button
respond to clicks. Names, ratings and clocks are sample data.

## Notes for later phases

- **Strength:** 1100, 1500 and 1900 are the Maia bots. Show them only when they are installed.
- **Not built yet:** draw offers, sounds and PGN export appear in the mockups but need Phase 4. Flip board and a choice
  of board theme are in the mockup's menu but in no phase yet.
- **Bot games:** no Chat tab.
- **Mobile:** the mockups only stack on narrow screens. The built layout (Phase 3) puts each player directly above or
  below an edge-to-edge board, with the moves on one line under it.
