// The game library. Every screen that lists games reads from here,
// so adding a game is one new entry in GAMES.

export type CategoryId = 'strategy' | 'classic' | 'arcade' | 'casino' | 'sports' | 'game-show' | 'party'

export type Game = {
  /** URL-safe id, also used as the folder name under src/games/engines/. */
  id: string
  name: string
  /** One line, shown on the card. */
  description: string
  category: CategoryId
  /** Null when the count depends on the variant (e.g. card games). */
  players: { min: number; max: number } | null
  status: 'available' | 'coming-soon'
  /** A coming-soon game picked to be listed ahead of its release. The Games page lists only available games for
   *  now, so this marks which ones to bring back. */
  showcase?: boolean
}

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'strategy', label: 'Strategy' },
  { id: 'classic', label: 'Classic' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'casino', label: 'Casino' },
  { id: 'sports', label: 'Sports' },
  { id: 'game-show', label: 'Game show' },
  { id: 'party', label: 'Party' },
]

export const GAMES: Game[] = [
  {
    id: 'chess',
    name: 'Chess',
    description: 'Play a friend or a bot, with or without a clock.',
    category: 'strategy',
    players: { min: 2, max: 2 },
    status: 'available',
  },
  {
    id: 'tic-tac-toe',
    name: 'Tic-tac-toe',
    description: 'Get three in a row before your opponent does.',
    category: 'classic',
    players: { min: 2, max: 2 },
    status: 'available',
  },
  {
    id: 'face-board',
    name: 'Face Board',
    description: 'Fill the board with your own photos, pick a secret face and flip frames down as you guess.',
    category: 'classic',
    players: { min: 2, max: 2 },
    status: 'coming-soon',
  },
  {
    id: 'free-flight',
    name: 'Free Flight',
    description: 'Fly over a sunset sea or sky islands, or through a nebula or an asteroid belt. You can’t crash.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'available',
  },
  {
    id: 'dogfight',
    name: 'Dogfight',
    description: 'Fly a strike jet over the islands and shoot down wave after wave of drones and fighters.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    // Not part of the first release (docs/COMING_SOON.md): playable on the dev server, hidden in production builds.
    status: import.meta.env.DEV ? 'available' : 'coming-soon',
  },
  {
    id: 'race-car-x',
    name: 'Race Car X',
    description: 'Pick your colour, start from the back of the grid and race up to eleven cars round a full circuit.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon', // built, held back from the first release: docs/COMING_SOON.md
  },
  {
    id: 'warship',
    name: 'Warship',
    description: 'Guess where the other fleet is hidden and sink it before yours goes down.',
    category: 'strategy',
    players: { min: 2, max: 2 },
    status: 'coming-soon',
  },
  {
    id: 'snakes-and-ladders',
    name: 'Snakes and ladders',
    description: 'Roll to move. Ladders take you up the board and snakes send you back down.',
    category: 'classic',
    players: { min: 2, max: 2 },
    status: 'coming-soon',
  },
  {
    id: 'game-of-life',
    name: 'The Game of Life',
    description: 'Spin the wheel and move through jobs, family and money until you retire.',
    category: 'classic',
    players: { min: 2, max: 6 },
    status: 'coming-soon',
  },
  {
    id: 'one-card',
    name: 'One Card',
    description: 'Match the colour or number, play your cards, and shout when you are down to one.',
    category: 'classic',
    players: { min: 2, max: 10 },
    status: 'coming-soon', // built, held back from the first release: docs/COMING_SOON.md
  },
  {
    id: 'roulette',
    name: 'Roulette',
    description: 'Put your chips on a number or colour, then spin the wheel.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon', // built, held back from the first release: docs/COMING_SOON.md
  },
  {
    id: 'poker',
    name: 'Poker',
    description: "Texas hold'em: bet, bluff and make the best five-card hand.",
    category: 'casino',
    players: { min: 2, max: 8 },
    status: 'coming-soon',
  },
  {
    id: 'bowling',
    name: 'Bowling',
    description: 'Four lanes, ten frames. Flick the mouse or swing your phone to roll strikes and spares.',
    category: 'sports',
    players: { min: 1, max: 4 },
    status: 'coming-soon', // built, held back from the first release: docs/COMING_SOON.md
  },
  {
    id: 'cricket-nets',
    name: 'Cricket Nets',
    description: 'Face a bowling machine on a full-size 3D pitch. Swing with the mouse, or use your phone as the bat.',
    category: 'sports',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
  },
  {
    id: 'cricket',
    name: 'Hand Cricket',
    description: 'Each ball, you both pick 1 to 6. Match the batter and they are out; otherwise they score what they picked.',
    category: 'sports',
    players: { min: 2, max: 2 },
    status: 'coming-soon',
  },
  {
    id: 'badminton',
    name: 'Badminton',
    description: 'Singles against the computer on a full-size court. Click to swing, or swing your phone like a racket.',
    category: 'sports',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
  },
  {
    id: 'tennis',
    name: 'Tennis',
    description: 'Win points to take games, and games to take the set.',
    category: 'sports',
    players: { min: 2, max: 4 },
    status: 'coming-soon',
  },
  {
    id: 'table-tennis',
    name: 'Table tennis',
    description: 'Fast rallies across a small table. First to 11 points takes the game.',
    category: 'sports',
    players: { min: 2, max: 4 },
    status: 'coming-soon',
  },
  {
    id: 'carrom',
    name: 'Carrom',
    description: 'Flick the striker to pocket your coins and the queen on a square wooden board.',
    category: 'classic',
    players: { min: 2, max: 4 },
    status: 'coming-soon',
  },

  // The games built in the Games For BP folder (D:\Live Portfolio\Games For BP). They run on their own library server
  // and are listed here ahead of their port; the engines come over one at a time.
  {
    id: 'higher-or-lower',
    name: 'Higher or Lower',
    description: 'Guess whether the next card is higher or lower. Cash out before you are wrong.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'memory-match',
    name: 'Memory Match',
    description: 'Turn over wooden tiles to find the pairs. Play with 12, 20 or 30 tiles.',
    category: 'classic',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'stacker',
    name: 'Stacker',
    description: 'Drop sliding wooden blocks to build a tower to the flag before the time runs out. Eight levels.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'orchard-slice',
    name: 'Orchard Slice',
    description: 'Swipe to cut the fruit thrown up from the crates, and leave the hornet nests alone. Eight timed levels.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'mini-golf',
    name: 'Mini Golf',
    description: 'Putt round nine holes with mounds, ponds and a windmill. Sink the ball before the time runs out to earn points.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'desert-run',
    name: 'Desert Run',
    description: 'Your dinosaur runs across the desert on its own. Jump the cacti and duck the birds until the clock runs out. Eight levels.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'dragon-flight',
    name: 'Dragon Flight',
    description: 'Fly a dragon anywhere over snowy mountains and breathe fire to set the pine forests alight. No clock and no stake.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'crater-lake-cruise',
    name: 'Crater Lake Cruise',
    description: 'Ride a small motorboat anywhere on a lake ringed by cliffs, and find the five places on the map. No clock and no stake.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'crazy-eights',
    name: 'Crazy Eights',
    description: 'Up to four players race to play all their cards. Open a room, share its code and bots fill the empty seats. The winner takes the pot.',
    category: 'classic',
    players: { min: 2, max: 4 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'blackjack',
    name: 'Blackjack',
    description: 'Beat the dealer to 21 without going bust.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'video-poker',
    name: 'Video Poker',
    description: 'Draw five cards, hold the good ones and draw again for a paying hand.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'craps',
    name: 'Craps',
    description: 'Roll two dice and bet on the pass line and the point.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'slots',
    name: 'Slots',
    description: 'A three reel fruit machine with one pay line. Bet BPT, pull the lever and match the symbols.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'scratch-cards',
    name: 'Scratch Cards',
    description: 'Buy a card with BPT and scratch off the silver panels. Find the same amount three times to win it.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'plinko',
    name: 'Plinko',
    description: 'Drop balls down a pegboard into bins that pay up to 96 times the bet. Pick 8, 12 or 16 rows and the risk.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'money-wheel',
    name: 'Money Wheel',
    description: 'Bet BPT on 1, 2, 5, 10, 20, the star or the crown, then spin the upright wheel. Pays up to 40 to 1.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'claw-machine',
    name: 'Claw Machine',
    description: 'Pay a BPT stake for a go, steer the claw over a toy and drop it. A toy that reaches the chute pays up to 15 times the stake. Five levels.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'rock-paper-scissors',
    name: 'Rock Paper Scissors',
    description: 'Bet BPT and throw against the house. Each win multiplies the pot by 1.94. Cash out before you lose.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'bingo',
    name: 'Bingo',
    description: 'Buy up to 4 cards with BPT. The cage draws 30 balls. Daub each number before the next ball, and win on lines or corners.',
    category: 'casino',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'pen-fight',
    name: 'Pen Fight',
    description: 'Flick your pen to knock the other off a school desk. Best of three rounds. A match won pays twice the stake.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'classic-snakes',
    name: 'Classic Snakes',
    description: 'Steer a coral snake round a garden arena and eat berries to grow. Other snakes that hit your body are lost. Six timed levels.',
    category: 'arcade',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'deal-the-cases',
    name: 'Deal the Cases',
    description: 'Pick a case, open the others and take or refuse the offers for yours.',
    category: 'game-show',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'top-rung',
    name: 'Top Rung',
    description: 'Answer questions to climb a 12-rung library ladder. Bank the pot whenever you like. A wrong answer loses it.',
    category: 'game-show',
    players: { min: 1, max: 1 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'buzzer-quiz',
    name: 'Buzzer Quiz',
    description: 'Up to four players race to buzz in and answer ten questions. Open a room, share its code and bots take the empty stands. The most points wins the pot.',
    category: 'game-show',
    players: { min: 2, max: 4 },
    status: 'coming-soon',
    showcase: true,
  },
  {
    id: 'draw-and-guess',
    name: 'Draw and Guess',
    description: 'One player draws a word on the easel and the others type their guesses. Open a room, share its code and bots guess from the empty seats. The most points wins the pot.',
    category: 'party',
    players: { min: 2, max: 4 },
    status: 'coming-soon',
    showcase: true,
  },
]

export function formatPlayers(players: Game['players']): string {
  if (!players) return 'Varies by game'
  const { min, max } = players
  if (max === 1) return 'Single player'
  if (min === max) return `${max} players`
  return `Up to ${max} players`
}

export function getGame(id: string | undefined): Game | undefined {
  return GAMES.find((g) => g.id === id)
}

export function groupByCategory(games: Game[] = GAMES) {
  return CATEGORIES.map((c) => ({ ...c, games: games.filter((g) => g.category === c.id) })).filter(
    (c) => c.games.length > 0,
  )
}
