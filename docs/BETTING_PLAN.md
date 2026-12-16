# Betting plan: Friendly and Bet modes

Status: **built for chess** (vs bots and vs friends) and **tic-tac-toe** (vs friends only). Other games are not
built yet. The open decisions at the end were built with the defaults below; every number lives in
`backend/app/betting.py`.

## How chess does it (as built)

- **Server:** `backend/app/betting.py` (rules and odds), `backend/app/bpt.py` (`hold_bet`, `settle_bet`, the `held`
  list on each BPT row), `backend/app/realtime/rooms.py` (when stakes are held and paid). Tests:
  `backend/tests/test_betting.py`.
- **Opening a bet:** `?stake=N` on the room's address. Only whoever opens the room sets it. The invite link carries
  the stake, and the friend still has to press **Accept bet** (`{"type": "bet_accept"}`).
- **Paying once:** each round is a note in each player's `held` list, keyed `<room>#<round>`. Paying out removes the
  note in the same write, so a round can't be paid twice.
- **Server restart:** a note older than 6 hours (`HOLD_LIMIT`) is refunded the next time that player's BPT row
  changes. Bets always use a clock, so no real game is that long.
- **Leaving:**
  - Before both sides have moved, the bet is called off and the stakes go back.
  - After that, against a friend who stays, the leaver has 60 seconds to come back or loses.
  - Against a bot, leaving loses.
  - If everyone leaves, the stakes go back.
- **Bot odds:** Maia bots use the Elo formula once the player has 10 rated games. Before that, and for Easy and
  Medium, the fixed table applies: Easy +0.25×, Medium +0.6×, Maia 1100 +1.2×, Maia 1500 +2×, Maia 1900 +3×.
- **Quote before betting:** `GET /v1/bpt/bet-quote?stake=N[&bot=id]` gives the New Game screen the exact payout.
- **Guardrails built:** the clock is required, takebacks are refused, there's no betting while the bank loan is
  more than the wallet, and the daily bot cap applies. **Not built yet:** the self-set daily loss limit.
- **Migrations:** `supabase/migrations/20261216010000_bpt_bets.sql` and `backend/local_migrations/0007_bpt_bets.sql`.

## How tic-tac-toe does it (as built)

- **Friends only.** Its bots are either beaten every time (Easy) or can't be beaten, so the house can't price a fair
  bet. `HOUSE_BET_GAMES` in `betting.py` lists the games that can be bet against the computer; the room refuses a
  tic-tac-toe bet with a bot, and the New Game screen hides "Computer" in Bet mode.
- **Same flow as chess:** `?stake=N`, the friend presses **Accept bet**, the winner takes the pot minus 5%, a draw
  gives the stakes back, and every rematch holds a new stake.
- **A time limit instead of a clock:** each move after the first has 30 seconds (`MOVE_SECONDS`), or that player
  loses the round "on time". Without it, a losing player could stall for ever. The first move isn't timed: until both
  sides have moved, leaving calls the bet off and refunds it.
- **Shared screen code:** `frontend/src/games/room/bet.ts` (stakes, quote, wording) is used by both games.

Every game can be played two ways, against a bot or against a friend:

```
Mode:      [ Friendly ]  [ Bet ]
Opponent:  [ Bot ]       [ Friend (room code) ]
```

| | vs Bot | vs Friend |
|---|---|---|
| **Friendly** | Free practice. No BPT moves. | Free match by room code. No BPT moves. |
| **Bet** | You bet against the house. The payout depends on how strong the bot is. | Both players put in the same stake. The winner takes the pot, minus a fee. |

Friendly games always stay free, so nobody has to bet to play. Chess ratings change in both modes.

## Built on what exists

- **BPT** (`backend/app/bpt.py`) is play money with no cash value. Each player has a bank (10,000 BPT to start,
  `BPT_BANK_START`), savings that earn interest, and a wallet. Loans go up to `BPT_LOAN_LIMIT` (5,000).
- **Games only touch the wallet**, through `take` (BPT into a game) and `give` (BPT back out). Only server code
  that has checked the game can call them; there is no browser route.
- **Bank → Activity** already lists every BPT move.

## Rules for every bet

1. **Stakes come from the wallet only.** If the wallet is short, link to Bank → Withdraw.
2. **Limits:** at least 10 BPT and at most 1,000 BPT a game. The top limit could rise later, for example to 2,500
   after 50 games.
3. **The stake is locked when the game starts.** The server takes it from each wallet with `take` and holds it for
   the room. Nobody can change it mid-game.
4. **The server alone decides the result** from its game engine and pays out with `give`. The browser never
   reports who won.
5. **Each game is paid once.** Payment is keyed to the room id, so a refresh or a repeated message can't pay twice.
6. **If the server restarts**, every unpaid game is refunded in full. Rooms live only in server memory, so stakes
   need a small record kept outside it (room id, players, amounts, status: held, paid or refunded).
7. **Results:**
   - **Win:** you get the pot, or your payout from the house against a bot.
   - **Loss:** you lose your stake.
   - **Draw:** both stakes come back, with no fee.
   - **Resigning** counts as a loss.
8. **Disconnecting:** 60 seconds to reconnect. After that you forfeit, but only if your opponent is still there.
   If both drop, both are refunded.

## Betting against a friend (room code)

- **Setting up:** the host picks Bet and a stake (quick picks: 50, 100, 250 or 500, or any amount). The room
  carries the stake.
- **Joining:** the friend sees, for example, "This room bets 250 BPT. Win +475, lose −250" and must press
  **Accept**. Nobody is charged without seeing the amount first.
- **The fee:** the winner takes the pot minus 5%. Two 250 stakes make a 500 pot, so the winner gets 475.
  - It takes some BPT out of circulation for good, which balances the BPT that savings interest and new players'
    starting balances add.
  - It makes losing on purpose, to pass BPT to a friend, cost something. Friend loans already cover moving BPT
    between friends.
- **Games with more players** (Crazy Eights, up to four): everyone puts in the same stake and the winner takes the
  pot minus 5%. The house pays the stake of a bot that fills an empty seat.
- **Rematch** asks "Again at the same stake?". No double-or-nothing: it pushes players to chase their losses.

## Betting against a bot (you vs the house)

The house pays. Payouts are set so that, on average, a player loses a little against any bot, so strong players
can't farm easy bots.

### Chess and other rated games

The payout comes from the chance of beating that bot at your rating (the Elo formula), with a 5% house edge:

```
E = chance you win = 1 / (1 + 10^((bot rating − your rating) / 400))
Profit on a win    = stake × 0.95 × (1 − E) / E      (capped at 5× the stake)
```

Ignoring draws, the expected result is −5% × stake × (1 − E): a small loss for every player against every bot.

| You | Bot | Chance you win | A win on a 100 BPT stake pays |
|---|---|---|---|
| 1200 | 1500 | 15% | +500 (the 5× cap) |
| 1500 | 1500 | 50% | +95 |
| 1500 | 1100 | 91% | +9 |

Players with fewer than 10 rated games have no reliable rating yet, so they use the fixed table below.

### Games without a rating

| Bot | Profit on a win |
|---|---|
| Easy | +0.25× stake |
| Medium | +0.6× |
| Hard | +1.2× |
| Expert | +2× |

### Limits on bot bets

- **Bots that can't be beaten**, such as perfect tic-tac-toe, can only win or draw, so they can't be bet against.
- **Daily cap:** at most 2,000 BPT won from bots a day. This limits the damage from playing with engine help, which
  can't be fully stopped.

## Healthy-play guardrails

- **Daily loss limit the player sets** in Bank, for example "stop me after I lose 1,000 today".
- **No betting while owing the bank more than the wallet holds**, so players don't borrow to chase losses.
- **Before every bet, show what can be won and lost:** "Win +X / Lose −Y / Draw: refund".
- **Bet history** in Bank → Activity, next to the other BPT moves.

## Legal: BPT must stay play money

- **Betting is legal here only because BPT can't be bought, sold or cashed out** (see the Terms,
  `frontend/src/pages/legal/LegalPage.tsx`). Nothing of real value is staked or won, so it isn't gambling.
- **Never sell BPT, and never give real prizes for it.** Once BPT can be bought or swapped for anything of value,
  Bet mode becomes real-money gaming. India's Promotion and Regulation of Online Gaming Act 2025 bans that, many US
  states regulate it, and the Apple and Google stores have strict rules on it.
- **Players must be 18 or over.** The age check (`frontend/src/lib/ageGate.ts`) already enforces this.
- **Add to the Terms when Bet mode ships:** "Bets use play money only and can't be exchanged for money or prizes."

## Build order (suggested)

1. **The stake record and settlement** on the server: hold, pay once, refund after a restart. Built on `take` and
   `give`, with tests.
2. **Friend bets in chess**, through the room code, with the Accept step.
3. **Bot bets in chess**, with the rating-based payout and the daily cap.
4. **The New Game screen:** the Mode and Opponent choices, the stake picker and the win/lose preview.
5. **Guardrails:** the loss limit, the loan rule, and bet history in Activity.
6. **More games:** tic-tac-toe against friends only (built), then the games with more players.

## Open decisions

- **The 5% fee:** keep it, or make friend bets fee-free?
- **Bot payouts:** the rating-based formula for chess, or the fixed table everywhere?
- **Which games first?** The suggestion is chess first (it has ratings and bots), then tic-tac-toe against friends
  only.
- **Stake limits and the daily bot cap:** are 10 to 1,000 BPT and 2,000 a day right?
