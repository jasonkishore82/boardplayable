# Flight combat game: asset list

Assets for the flight combat game, Dogfight (`frontend/src/games/engines/dogfight/`). Its phone
controller is `frontend/controllers/dogfight.html`. Each one is built as a low-poly 3D asset in code and
registered in the asset library at `/assets_build` (`frontend/src/features/assets/library.ts`).

Workflow: make a reference image with the prompt at the bottom, send it with its asset number (e.g. "B2 + image"),
and the asset is built to match. Confirm assets one at a time.

Status: ✅ done · ⬜ to do

## A. Player

| # | Asset | Status | What it is |
|---|---|---|---|
| A1 | Fighter jet | ✅ | The player's plane (`models/jetModel.ts`) |
| A1b | Strike jet | ✅ | More detailed plane with a belly launch tube that fires missiles (`models/strikeJetModel.ts`) |
| A2 | Player bullet | ✅ | Short glowing tracer for the main gun (`createTracer` in `models/projectiles.ts`) |
| A3 | Player missile | ✅ | Missile with a flame and smoke trail (`createMissile` in `models/projectiles.ts`); homes in on a target when given one |
| A4 | Shield bubble | ⬜ | Faceted see-through dome around the jet while a shield is active |

## B. Enemies

| # | Asset | Status | What it is |
|---|---|---|---|
| B1 | Enemy drone | ✅ | Small, fast, weak; flies in swarms (`createEnemyDrone` in `models/enemyModels.ts`) |
| B2 | Enemy fighter | ✅ | Dark angular jet with forward-swept wings; dogfights the player (`createEnemyFighter` in `models/enemyModels.ts`) |
| B3 | Heavy bomber | ⬜ | Large, slow, tough, with rear gun turrets |
| B4 | Gunship / helicopter | ⬜ | Hovers and fires rockets; good near the ground |
| B5 | Boss: flying fortress | ⬜ | Huge airship or carrier wing with parts you can destroy separately |
| B6 | Enemy bullet / missile | ⬜ | Red or orange shots, clearly different from the player's. Bullet done (a tracer in `ENEMY_TRACER` red); missile to do |

## C. Ground and sea targets

| # | Asset | Status | What it is |
|---|---|---|---|
| C1 | Anti-aircraft turret | ⬜ | Static gun on land or on a ship |
| C2 | Missile launcher site | ⬜ | Fires missiles up at the player |
| C3 | Enemy warship | ⬜ | Destroyer on the sea with turrets; works with the low-poly sea |
| C4 | Radar tower | ⬜ | Objective target; spinning dish |
| C5 | Hangar / base | ⬜ | Building cluster to bomb |

## D. World

| # | Asset | Status | What it is |
|---|---|---|---|
| D1 | Low-poly sea | ✅ | Animated sea (`models/LowPolySea.tsx`) |
| D1b | Full sea scene | ✅ | Sea, sky, sun, islands, rocks, clouds and a patrolling jet; day and sunset (`models/SeaScene.tsx`) |
| D2 | Island | ✅ | Rocky island with a beach and palms; three variants, inside the sea scene |
| D3 | Mountain / cliff | ⬜ | Big rock shapes to fly around |
| D4 | Clouds | ✅ | Puffy faceted clouds to fly through, inside the sea scene |
| D5 | Sky dome | ✅ | Gradient sky with a sun; day and sunset, inside the sea scene |
| D6 | Trees / palms | ⬜ | Small props scattered over islands |
| D7 | Runway / aircraft carrier | ⬜ | Start and landing spot |

## E. Effects

| # | Asset | Status | What it is |
|---|---|---|---|
| E1 | Explosion | ✅ | Low-poly fireball, debris chunks and smoke puffs (`models/explosionModel.ts`) |
| E2 | Smoke trail | ⬜ | Trail behind missiles (done, part of A3) and damaged planes (to do) |
| E3 | Muzzle flash | ⬜ | Flash at the gun when firing |
| E4 | Hit sparks | ⬜ | Small burst when bullets hit |
| E5 | Wreck falling | ⬜ | Damaged plane spinning down with smoke |

## F. Pickups

| # | Asset | Status | What it is |
|---|---|---|---|
| F1 | Health crate | ⬜ | Floating box with a cross |
| F2 | Ammo / missile crate | ⬜ | Floating box that refills missiles |
| F3 | Power-up orb | ⬜ | Spinning gem for double fire, speed or shield |
| F4 | Coin / star | ⬜ | Score collectible |

## G. Screen display (2D, drawn on top of the game)

| # | Asset | Status | What it is |
|---|---|---|---|
| G1 | Crosshair / target lock | ✅ | Aim reticle plus a lock-on box around enemies |
| G2 | Radar mini-map | ✅ | Circle showing enemies as dots |
| G3 | Health / missile bars | ✅ | Player status |
| G4 | Enemy health bar | ⬜ | Shown over bosses |

## Suggested build order

The assets for a first playable dogfight are done: jets, missile, bullets, enemy drone and fighter, explosion and sea
scene. Next:

1. C3 Enemy warship
2. B5 Boss

## Reference-image prompt (Google Flow)

Fill in `subject` and keep the rest unchanged, so every asset comes out in the same style as the fighter jet.

```json
{
  "task": "low-poly 3D game asset reference sheet",
  "project_style": "stylised low-poly arcade flight combat game, same style for every asset",
  "subject": {
    "asset_id": "REPLACE: e.g. B2",
    "name": "REPLACE: e.g. enemy fighter jet",
    "role": "REPLACE: e.g. enemy aircraft that dogfights the player",
    "description": "REPLACE: shape and parts, e.g. dark angular fighter, forward-swept wings, single tall tail fin, two engines, glowing red cockpit",
    "proportions": "REPLACE: e.g. 8 m long, 7 m wingspan, 2 m tall",
    "faction_colours": "REPLACE: player = light grey #c9d1db with red #e2483d trim; enemy = charcoal #2b2d36 with orange #ff7a1a glow; neutral world = natural colours"
  },
  "style": {
    "render": "low-poly 3D, flat shading, one solid colour per face",
    "polygon_budget": "very low: 100 to 600 triangles for vehicles, up to 1500 for bosses and terrain",
    "geometry": "built from simple primitives: boxes, cones, wedges, flat plates; sharp visible facet edges; no bevels; no curves smoother than 8 sides",
    "materials": "matte or slightly metallic solid colours, no textures, no decals, no text",
    "emissive_parts": "engines, lights and weapons glow in a single bright colour",
    "palette_size": "4 to 6 colours total"
  },
  "layout": {
    "format": "model reference sheet, single image",
    "aspect_ratio": "16:9",
    "views": [
      "top orthographic view",
      "side orthographic view (nose pointing left)",
      "front orthographic view",
      "three-quarter perspective view from above and front"
    ],
    "arrangement": "2 x 2 grid, same scale in every view, object centred, fully visible, not cropped",
    "palette_strip": "row of flat colour swatches along the bottom, one per colour used",
    "scale_reference": "thin grey 1-metre grid on the ground plane in the perspective view only"
  },
  "lighting": "soft neutral studio key light from upper left, soft fill, small contact shadow; no coloured or dramatic lighting",
  "background": "flat light grey #e6e6e6",
  "negative_prompt": [
    "photorealistic", "high poly", "smooth shading", "subdivision", "textures", "PBR detail",
    "decals", "text", "labels", "watermark", "logo", "real military insignia", "real aircraft brand",
    "people", "scenery", "busy background", "motion blur", "depth of field", "lens distortion",
    "cropped", "multiple different objects"
  ]
}
```

### Variations

- **Effects** (explosion, smoke): change `"views"` to `"sequence of 4 frames from start to end"`.
- **Screen display** (crosshair, radar): change `"render"` to `"flat 2D vector icon, transparent background"` and
  drop `"views"`.
- **Cramped grid:** keep only the three-quarter view, then make the front, side and top views as separate images.
- **Wrong proportions between views:** state them in `"description"`, e.g. "hull is 9 times longer than wide".
