// The asset library: every asset we make for the games is registered here, so it shows on /assets_build and any game
// can look it up by id with getAsset(). Put the file under public/assets/<kind>/ and add one entry below.

export type AssetKind = 'image' | 'texture' | 'model' | 'sound' | 'icon'

export type Asset = {
  /** Unique, URL-safe id. Games refer to the asset by this. */
  id: string
  name: string
  kind: AssetKind
  /** Path under public/, e.g. /assets/textures/felt.jpg. */
  src: string
  /** Game ids from the catalog that use (or will use) this asset. Empty = not assigned yet. */
  games: string[]
  tags?: string[]
  notes?: string
}

export const ASSET_KINDS: { id: AssetKind; label: string }[] = [
  { id: 'image', label: 'Images' },
  { id: 'texture', label: 'Textures' },
  { id: 'model', label: '3D models' },
  { id: 'sound', label: 'Sounds' },
  { id: 'icon', label: 'Icons' },
]

export const ASSETS: Asset[] = [
  // Existing art already in public/, registered so it shows in the library.
  { id: 'cover-chess', name: 'Chess cover', kind: 'image', src: '/covers/chess.jpg', games: ['chess'], tags: ['cover'] },
  { id: 'cover-tic-tac-toe', name: 'Tic-tac-toe cover', kind: 'image', src: '/covers/tic-tac-toe.jpg', games: ['tic-tac-toe'], tags: ['cover'] },
  { id: 'cover-free-flight', name: 'Free Flight cover', kind: 'image', src: '/covers/free-flight.jpg', games: ['free-flight'], tags: ['cover'] },
  { id: 'cover-bowling', name: 'Bowling cover', kind: 'image', src: '/covers/bowling.jpg', games: ['bowling'], tags: ['cover'] },
  { id: 'cover-roulette', name: 'Roulette cover', kind: 'image', src: '/covers/roulette.jpg', games: ['roulette'], tags: ['cover'] },
  { id: 'cover-one-card', name: 'One Card cover', kind: 'image', src: '/covers/one-card.jpg', games: ['one-card'], tags: ['cover'] },
  { id: 'cover-higher-or-lower', name: 'Higher or Lower cover', kind: 'image', src: '/covers/higher-or-lower.jpg', games: ['higher-or-lower'], tags: ['cover'] },
  { id: 'cover-memory-match', name: 'Memory Match cover', kind: 'image', src: '/covers/memory-match.jpg', games: ['memory-match'], tags: ['cover'] },
  { id: 'cover-stacker', name: 'Stacker cover', kind: 'image', src: '/covers/stacker.jpg', games: ['stacker'], tags: ['cover'] },
  { id: 'cover-orchard-slice', name: 'Orchard Slice cover', kind: 'image', src: '/covers/orchard-slice.jpg', games: ['orchard-slice'], tags: ['cover'] },
  { id: 'cover-mini-golf', name: 'Mini Golf cover', kind: 'image', src: '/covers/mini-golf.jpg', games: ['mini-golf'], tags: ['cover'] },
  { id: 'cover-desert-run', name: 'Desert Run cover', kind: 'image', src: '/covers/desert-run.jpg', games: ['desert-run'], tags: ['cover'] },
  { id: 'cover-dragon-flight', name: 'Dragon Flight cover', kind: 'image', src: '/covers/dragon-flight.jpg', games: ['dragon-flight'], tags: ['cover'] },
  { id: 'cover-crater-lake-cruise', name: 'Crater Lake Cruise cover', kind: 'image', src: '/covers/crater-lake-cruise.jpg', games: ['crater-lake-cruise'], tags: ['cover'] },
  { id: 'cover-crazy-eights', name: 'Crazy Eights cover', kind: 'image', src: '/covers/crazy-eights.jpg', games: ['crazy-eights'], tags: ['cover'] },
  { id: 'cover-slots', name: 'Slots cover', kind: 'image', src: '/covers/slots.jpg', games: ['slots'], tags: ['cover'] },
  { id: 'cover-scratch-cards', name: 'Scratch Cards cover', kind: 'image', src: '/covers/scratch-cards.jpg', games: ['scratch-cards'], tags: ['cover'] },
  { id: 'cover-plinko', name: 'Plinko cover', kind: 'image', src: '/covers/plinko.jpg', games: ['plinko'], tags: ['cover'] },
  { id: 'cover-money-wheel', name: 'Money Wheel cover', kind: 'image', src: '/covers/money-wheel.jpg', games: ['money-wheel'], tags: ['cover'] },
  { id: 'cover-claw-machine', name: 'Claw Machine cover', kind: 'image', src: '/covers/claw-machine.jpg', games: ['claw-machine'], tags: ['cover'] },
  { id: 'cover-rock-paper-scissors', name: 'Rock Paper Scissors cover', kind: 'image', src: '/covers/rock-paper-scissors.jpg', games: ['rock-paper-scissors'], tags: ['cover'] },
  { id: 'cover-bingo', name: 'Bingo cover', kind: 'image', src: '/covers/bingo.jpg', games: ['bingo'], tags: ['cover'] },
  { id: 'cover-pen-fight', name: 'Pen Fight cover', kind: 'image', src: '/covers/pen-fight.jpg', games: ['pen-fight'], tags: ['cover'] },
  { id: 'cover-classic-snakes', name: 'Classic Snakes cover', kind: 'image', src: '/covers/classic-snakes.jpg', games: ['classic-snakes'], tags: ['cover'] },
  { id: 'cover-top-rung', name: 'Top Rung cover', kind: 'image', src: '/covers/top-rung.jpg', games: ['top-rung'], tags: ['cover'] },
  { id: 'cover-buzzer-quiz', name: 'Buzzer Quiz cover', kind: 'image', src: '/covers/buzzer-quiz.jpg', games: ['buzzer-quiz'], tags: ['cover'] },
  { id: 'cover-draw-and-guess', name: 'Draw and Guess cover', kind: 'image', src: '/covers/draw-and-guess.jpg', games: ['draw-and-guess'], tags: ['cover'] },
  { id: 'bg-chess-dusk', name: 'Chess dusk backdrop', kind: 'image', src: '/backgrounds/chess-dusk.webp', games: ['chess'], tags: ['background'] },
  { id: 'logo', name: 'BoardPlayable logo', kind: 'icon', src: '/logo-bp.svg', games: [], tags: ['brand'] },

  // 3D models built in code. `src` is the component's file; import it and place it in a scene.
  {
    id: 'model-low-poly-sea',
    name: 'Low-poly sea',
    kind: 'model',
    src: 'src/features/assets/models/LowPolySea.tsx',
    games: ['dogfight'],
    tags: ['water', 'ocean', 'environment', 'animated'],
    notes:
      'Animated, flat-shaded sea. <LowPolySea size segments waveHeight speed deepColor shallowColor foamColor />. Drag to orbit.',
  },
  {
    id: 'model-fighter-jet',
    name: 'Fighter jet',
    kind: 'model',
    src: 'src/features/assets/models/jetModel.ts',
    games: ['free-flight'],
    tags: ['aircraft', 'plane', 'vehicle', 'player', 'animated'],
    notes:
      'Plain three.js: createJet({ hull, trim, dark, canopy, flame }) returns { group, update(t, boost), dispose }. Nose toward -Z, like the current Free Flight ship. React: <FighterJet boost />.',
  },
  {
    id: 'model-strike-jet',
    name: 'Strike jet',
    kind: 'model',
    src: 'src/features/assets/models/strikeJetModel.ts',
    games: ['dogfight'],
    tags: ['aircraft', 'plane', 'vehicle', 'player', 'weapon', 'animated'],
    notes:
      'Detailed fighter with canards, twin engines, wing missiles, nav lights and a belly launch tube. createStrikeJet() returns { group, muzzle, gun, update(t, boost), fire(t), ready(t), dispose }; fire() plays the flash and reload, then launch a missile at muzzle. React: <StrikeJet fireKey autoFire guns />.',
  },
  {
    id: 'model-projectiles',
    name: 'Missile and tracer bullet',
    kind: 'model',
    src: 'src/features/assets/models/projectiles.ts',
    games: ['dogfight'],
    tags: ['weapon', 'projectile', 'missile', 'bullet', 'effect', 'animated'],
    notes:
      'createMissile() has a rocket flame and a smoke trail (add missile.trail to the scene too); createTracer() is a glowing gun round. createMissileSystem(scene) / createTracerSystem(scene) launch, fly and clean them up.',
  },
  {
    id: 'model-sea-scene',
    name: 'Sea scene',
    kind: 'model',
    src: 'src/features/assets/models/SeaScene.tsx',
    games: ['dogfight'],
    tags: ['environment', 'scene', 'water', 'ocean', 'sky', 'island', 'clouds', 'animated'],
    notes:
      'Full scene: gradient sky with sun, low-poly sea, three islands with palms, rocks, drifting clouds and the strike jet on patrol. <SeaScene timeOfDay="day|sunset" jet fireEvery guns clouds waveHeight seaDetail />.',
  },
  {
    id: 'model-enemy-drone',
    name: 'Enemy drone',
    kind: 'model',
    src: 'src/features/assets/models/enemyModels.ts',
    games: ['dogfight'],
    tags: ['aircraft', 'vehicle', 'enemy', 'animated'],
    notes:
      'Small ducted-fan drone for swarms. createEnemyDrone({ hull, dark, glow }) returns { group, guns, update(t, boost), hit(t), dispose }. React: <EnemyCraft kind="drone" guns />.',
  },
  {
    id: 'model-enemy-fighter',
    name: 'Enemy fighter',
    kind: 'model',
    src: 'src/features/assets/models/enemyModels.ts',
    games: ['dogfight'],
    tags: ['aircraft', 'plane', 'vehicle', 'enemy', 'animated'],
    notes:
      'Charcoal dogfighter with forward-swept wings and two wing-tip cannons. createEnemyFighter() works like createEnemyDrone(). Fire tracers in ENEMY_TRACER red from its guns. React: <EnemyCraft kind="fighter" guns />.',
  },
  {
    id: 'model-explosion',
    name: 'Explosion',
    kind: 'model',
    src: 'src/features/assets/models/explosionModel.ts',
    games: ['dogfight'],
    tags: ['effect', 'fire', 'smoke', 'debris', 'animated'],
    notes:
      'Flash, fireball, sparks, shock ring, debris and smoke over 2.2 seconds. createExplosionSystem(scene).explode(t, position, size), then update(t) each frame.',
  },
]

export function getAsset(id: string): Asset | undefined {
  return ASSETS.find((a) => a.id === id)
}

export function assetsForGame(gameId: string): Asset[] {
  return ASSETS.filter((a) => a.games.includes(gameId))
}
