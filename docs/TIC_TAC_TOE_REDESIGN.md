# Tic-tac-toe redesign

**Status: done (2026-12-12).** Tic-tac-toe now follows the [chess design direction](chess-design/DIRECTION.md): same
colours, corners, layout and controls.

## What read as AI slop, and what replaced it

| Before | Now |
| --- | --- |
| Several lobby screens before the first move | One screen: opponent, strength, side, Play |
| "jkw Chess Bot" as an opponent in a game that isn't chess | The same trained bot, called Hard |
| Nine outlined, rounded cards for a board | Two lines each way on a flat board |
| A status line, three score tiles and a pop-up card, all giving the result | The result once, above the list of rounds |
| "Good luck! Let's play." and "Good game! You got me." from the computer | Nothing. Chat is only there against a person |
| A 3D board with glowing, pulsing marks and a glossy dock | The flat board's colours, no glow or movement, one plain button |

## Choices

- **No clock, resign, draw offer, takeback, move list or sounds.** A round is at most nine moves. Rounds won and how
  each one ended matter more, so those are what the column shows.
- **Hard cannot lose.** Every possible game against it was checked. Medium loses to two threats at once, so it is the
  one to beat and the one chosen at first.
- **Sides:** you can pick X or O. X starts the first round, then the first move alternates.
- **Rematch is an offer** against a person, as in chess, so the board isn't cleared while the other player is still
  looking at it. Against the computer it starts at once.
- **Board size:** at most 600px. Three squares a side need no more.
- **Keyboard:** the board is one stop for Tab, the arrow keys move over it and Enter plays. Moves, results and rematch
  offers are announced to screen readers.

## Where things are

- The game: `frontend/src/games/engines/tic-tac-toe/`. It takes its colours from chess's `tokens.css`.
- The New game controls and the board sizing are now shared by both games: `NewGameParts.tsx`, `NewGame.module.css` and
  `boardFit.ts` in `frontend/src/games/room/`.
- `python visual/check.py`, run from `frontend/`, covers tic-tac-toe too (the screens named `ttt-`).
