# Hum in Unreal: Level 0 look test

A brief for the Claude Code session that runs on the owner's Mac inside the Unreal project, with the
editor open and the `unreal-mcp` server connected. Read all of it before touching the editor.

## What this is

Hum is a Backrooms exploration horror game. It is built and playable as a browser game (this repo,
`index.html`). The owner wants to know whether Unreal Engine 5 can give it the ultra-realistic look
they are after, on their MacBook Pro (M4 Pro, 24 GB), and whether working with an agent in the editor
is pleasant. This task answers that with the smallest thing that can: **Level 0, the Offices, rebuilt
in Unreal as a place you can walk through with a flashlight.** No game rules.

It is a test, not a port. The browser game stays the real game until the owner decides otherwise.
Judge every choice by one question: does it help the owner see what Hum would look like in Unreal?

## What you are given

In this repo (read-only for you; see Rules):

| File | What it is |
| :-- | :-- |
| `docs/ue5/level0.json` | The whole level, already in Unreal units and axes: walls, zones, lamps, 169 furniture placements, pickups, the stairwell, the water. **This is the source of truth for where things go.** |
| `tools/ue5-assets.py` | Makes Unreal-ready copies of the models (plain `.glb`) and textures (`.png`). Run it once. |
| `docs/ue5/ref/level0-map.png` | Top-down map. X runs left to right, Y runs top to bottom. |
| `docs/ue5/ref/*.jpg` | Seven screenshots of the browser game. Match the layout and mood; beat the realism. |
| `docs/ue5/ref/views.json` | Where each screenshot's camera stood and which way it looked, in Unreal units. |
| `CLAUDE.md` | The project's standing rules and design summary. The "Locked decisions" apply to you too. |
| `docs/design-doc.html` | The full design, if you need the why behind something. |

You do not need to read `index.html`. If `level0.json` and this brief disagree, the JSON wins on
positions and this brief wins on intent; if something is missing from both, ask the owner.

## Rules

1. **Do not change anything in the Hum repo.** Read from it only. The Unreal project lives in its own
   folder, never inside the repo (the repo is deployed to the web as it stands).
2. **Original work only.** No assets, names, creatures or level designs from existing Backrooms games,
   films or marketplace packs. Use the models this repo provides; make anything missing from simple
   shapes or Unreal's own starter content.
3. **Spend nothing and download nothing** (Fab, Quixel, plugins) without asking the owner first and
   saying why.
4. **Photosensitivity.** Every flickering light must obey one project-wide "Safe mode" switch that
   replaces flicker with a steady level. Build that switch before the first flickering lamp.
5. **Check before you build on it.** After each step below, look at the result (take a viewport
   screenshot and read it) before going on. If a check fails, fix it or stop and say so. Do not report
   a step as done because the commands returned without error.
6. **Save the level after every step**, and tell the owner how to undo what you did if a step goes
   wrong. If the project is under source control, commit after each passing step.
7. **Stay in scope.** If something outside this brief looks worth doing, list it in your report.

## Setup, once

1. Confirm `unreal-mcp` is connected (`/mcp`) and that the open project is the owner's test project.
   Tell the owner its name and engine version.
2. From the Hum repo's folder, make the Unreal-ready assets in a folder outside both the repo and the
   Unreal project, for example:

   ```bash
   python3 tools/ue5-assets.py ~/HumUE5/Import
   ```

   It prints one line per model and must not print `DOES NOT MATCH`. It needs nothing installed.
3. Import `~/HumUE5/Import/props/*.glb` as static meshes into `/Game/Hum/Props` and
   `textures/*.png` into `/Game/Hum/Surfaces`. For the three `_n` textures set compression to
   Normalmap and turn on **Flip Green Channel** (they are OpenGL-style). `grime` is a data texture:
   sRGB off.
4. Make a new empty level, `/Game/Hum/Maps/L0_Offices`. Build everything in it.

## Units and axes

`level0.json` is in Unreal's terms already: centimetres, Z up, `loc` is `[X, Y, Z]`, `size` is the
full `[X, Y, Z]` extent of a box centred on `loc`. The level occupies X 0 to 6400, Y 0 to 6000,
Z 0 (floor) to 300 (ceiling). A grid cell is 400.

The browser game uses metres with y up; the exporter swapped y and z and multiplied by 100, which
should be the same change Unreal's glTF importer makes. If so, an imported model placed at a `props[]` entry's
`loc`, with its `quat` as rotation and its `scale` (1 if absent), should stand exactly where the game
puts it. Every model stands on its own Z=0 and is centred on its footprint.

**Prove that before placing 169 things.** Import `desk`, and check its bounds against
`mesh_sizes.desk` (X, Y, Z extents in cm). Then place the `breaker`, the `wallphone` and one
`arclamp` from `props[]` and look at them: the breaker panel and the phone must sit flat against
their walls facing into the room, and the lamp's head must hang towards the dark wing's north wall
(low Y). If extents come out permuted, or things face the wrong way by a fixed turn, work out the
one correction (an import rotation, or a fixed extra rotation applied to every placement), apply it
everywhere, and say in your report what it was.

`quat` is `[x, y, z, w]`. Where a piece is only turned and not tipped, `yaw` in degrees is given too
and is equivalent.

## Build order

Do these in order. Each ends with a check.

1. **Shell.** One floor and one ceiling per `zones[]` rectangle (so the void between rooms has
   neither), and every box in `walls[]`. Doorways are simply the gaps. Add the `stairwell` boxes and
   its steel door (shut), the lit STAIRS sign and the red status lamp.
   *Check: a top-down screenshot matches `ref/level0-map.png` room for room and gap for gap.*
2. **Surfaces.** Three materials mapped in world space, never per-wall UVs, so the pattern runs
   unbroken across wall joins:
   - wallpaper: `wall` + `wall_n`, one image per 106 cm, roughness about 0.86
   - carpet: `carpet` + `carpet_n`, one image per 160 cm, roughness about 0.95
   - ceiling: `ceiling` + `ceiling_n`, one image per 133.3 cm (it holds 2 x 2 tiles of 66.7 cm; the
     grid starts at X=0, Y=0, so the lamps land exactly in it), roughness about 0.93

   Then age them, which is most of the look. In the browser game this is done in the shader with
   the `grime` texture sampled at several unrelated sizes: brown water runs coming down the walls
   from the ceiling, a dirty band along the skirting, darker corners where wall meets floor and
   ceiling, worn and damp patches in the carpet, the odd stained or sagging ceiling tile. Reproduce
   the effect by whatever Unreal means suit (world-aligned grime in the material, decals, vertex
   paint). Nothing should repeat visibly down a 48 m corridor. Keep the average colours close to
   the reference shots: sour yellow walls, olive-brown carpet, off-white ceiling.
   Add the `trim`: a dark vinyl skirting and a thin metal angle at the ceiling.
   *Check: stand at the start and look down the hub. No visible tiling, no seams at wall joins.*
3. **Lamps.** One recessed fluorescent panel per `lamps[]` entry: an emissive panel of the given
   `size` set into the ceiling at `loc`, and a light under it. Colour `#ffe8a0`. `behaviour` is
   `steady` (a barely visible shimmer), `buzzy` (jitters between about 80% and 100%, many times a
   second) or `dying` (mostly on, with spells of hard stutter down to about 10%). Lamps marked
   `off_until_fuse` are dead at the start: add one switch, "Power", that turns them on, default off.
   Build "Safe mode" first (Rule 4). Rooms without a lamp entry have none: the dark wing has exactly
   one, far end, dying.
   *Check: the lit and dark areas match the map's shading; Safe mode stops every flicker.*
4. **Atmosphere.** See "The look" below.
   *Check: from the start, the far end of the hub is lost in darkness, not in pale haze.*
5. **Furniture.** After the calibration above, place every `props[]` entry (instanced where a mesh
   repeats: 32 racks, 16 mugs, 15 partitions). `collide: false` pieces have no collision. Pieces
   with `heap: true` are the pile in the cubicle farm and are deliberately tipped and intersecting.
   Each of the twelve `arclamp`s carries a small warm bulb (`#ffc070`) at the end of its arc; in the
   dark wing those twelve small glows on the north wall are the only light besides the one lamp.
   Add the `pickups[]` as their meshes lying on the floor (pages are a sheet of paper).
   *Check: put the camera at each entry in `ref/views.json` and compare with its screenshot. Same
   things in the same places. (The hand and flashlight in the screenshots are not part of this pass.)*
6. **Water.** The `water` box is a still, dark, reflective surface 7 cm above the floor of the
   flooded room, and the `exit_sign` glows on its far wall.
   *Check: the lamp and the sign reflect in it.*
7. **Walking.** A first-person pawn using the `player` block: starts at `start` facing +X, eye at
   170 cm, capsule radius about 30, walks at **160 cm/s and no faster**, crouches (92 cm eye, 80 cm/s), cannot run or jump.
   The slow walk is a locked design decision; do not "fix" it. Camera: the game uses a 72 degree
   vertical field of view, which is about 104 degrees horizontal at 16:9; use your judgement between
   90 and 104 and say what you chose.
   Flashlight on `F`: a hard, bright, slightly warm spot (`#fff2d0`), cone about 28 degrees
   half-angle with a soft outer edge, useful to about 24 m, held low and right of centre so it sways
   a little with the walk. No battery, no hand model.
   *Check: walk from the start to the stairwell door, then through each room. Nothing blocks a
   doorway, nothing can be walked through that should be solid.*

## The look

Target: a photograph of a dead office floor at night, not a video game level. "Creepy first, a
little scary second." The browser game's settings describe the mood and are the owner's locked
choices; translate them, do not reinterpret them.

- **Light is weak and local.** Each lamp lights a pool of a few metres. Between lamps it is dim;
  where lamps are out it is properly dark. Do not add fill light to make it readable. The browser
  game's ambient level is low and warm (`#ffe9a0`).
- **Distance goes to black-brown.** Fog colour `#1a160a`. In the browser game about two thirds of
  the contrast is gone at 16 m, nine tenths at 24 m, and nothing is visible past about 32 m. Match
  those distances. The air is not white or misty; a faint haze in the lamp pools is welcome.
- **Warm, slightly sick colour.** Yellow-green cast, low saturation, no blue anywhere except the
  green signs.
- **Real global illumination is the point of this test.** Use Lumen in its software mode. Let the
  light bounce off the carpet and walls; that is what the browser cannot do. Soft contact shadows
  under furniture. Subtle film grain and a slight vignette are in the game; no lens flares, no
  heavy bloom, no chromatic aberration.
- **Wrong, not wrecked.** The rooms are clean-ish and intact. The wrongness is in the arrangement:
  a house's furniture in one pile, a mannequin in a suit seated at a table in the break room,
  twelve lamps bowed to a wall, one pair of shoes left neatly by a mattress. Do not add blood,
  debris, graffiti or horror set dressing.

## This Mac

M4 Pro, 24 GB shared between system and graphics. Aim for a steady 30 fps or better in the editor
viewport at High scalability, and 60 in a standalone window if it comes easily.

- Lumen software ray tracing, not hardware. No path tracer.
- Shadows from the flashlight and from a handful of lamps near the camera; the rest unshadowed.
- 2K textures at most. The provided ones are 1K and tile; that is fine.
- Nanite is not needed: all the furniture together is about 240,000 triangles.
- If a step makes the editor stutter or warns about memory, stop and report it. That is a result.

## Done means

- All seven checks pass.
- The level opens, plays from the start point, and the owner can walk every room with `F` for the
  flashlight, and can flip "Power" and "Safe mode".
- Nothing in the Hum repo changed.

## Report back

When done, or when stuck, write a short report for the owner, in plain words:

1. What works, with seven screenshots taken from the camera positions in `docs/ue5/ref/views.json`.
2. The frame rate you saw in the editor and in a standalone window, and the scalability setting.
3. Any correction you had to make to positions or rotations.
4. What looks worse than the browser game, if anything, and what looks better.
5. What you made up because it was not specified.
6. What you would do next, in order, with a rough size for each.

The owner will bring that report back to the session that maintains the browser game.

## Not in this pass

Grip, Hydration and battery; the notebook, pages and chalk; the Occupant and its three bodies
(`assets/creatures/`); the phone call, fuse and breaker story; sound; the intro video; the hand
holding the flashlight; saving; menus; Level 1. All of these exist in the browser game and would be
rebuilt later if the owner chooses Unreal.
