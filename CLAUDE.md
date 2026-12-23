# Hum — Backrooms exploration horror

Open-world 3D exploration horror set in the Backrooms. Ultra-realistic target look, creepy first, a little scary second. Single player, no weapons. Browser-first (Three.js), with Godot as a possible later step and UE5 only as a far-future port target (owner's machine is a Ryzen AI mini PC with integrated graphics and 16GB RAM — it cannot run the UE5 editor, so do not propose UE5 workflows).

## Current state (Dec 2026)

- `index.html` — Level 0 v2 (Dec 2026): the endless hash maze was replaced by one small hand-built wing (16x15 cells, 147 room cells, ~2,350 m2 of floor) of eight zones (wake room, cubicle farm with a furniture heap, break room with a ringing phone, dark wing, server room, flooded room, hub corridor, stairwell). Objective: take the fuse from the dark wing, fit it in the server-room breaker panel (E), walk to the stairwell. Pages are optional story. Voiceover (captions + optional browser speech), phone tape, scripted Occupant beats (dark wing, behind you after the fans stop, flooded room), notebook map (hold M) and chalk (C). Optional opening video `assets/intro.mp4` plays on Enter (skippable; the game starts without it). Underneath: Grip/Hydration, notebook, Occupant v1 (Dormant/Curious/Stalking) and the tension director (random scares off, `dir.scripted`). Single self-contained file, Three.js r128 from cdnjs, no build step. This is the codebase to grow, not a throwaway.
- `assets/props/*.glb` — 51 models (33 furniture pieces from the owner's Higgsfield 3D library, 18 made for Level 0: monitors, partitions, racks, breaker panel, phone, pickups and so on), shrunk and aged by `tools/bake-props.mjs`. `index.html` loads them at start (`loadFurniture`) and swaps out the box stand-ins; if any file fails, or the page runs from `file://`, the boxes stay. Placement is hand-authored in `stageFurniture()` with `put(name,x,z,ry,opts)`; models stand on y=0, face +z and are in metres. To add one: add it to the table in the bake script, re-bake, then `put` it. The `rack` is baked as a 26-triangle box with the full model photographed onto it (`shell`), because there are 32 of them. `cell`, `bottle` and `fuse` are swapped into the pickups by `dressItem`. `layoutFurniture()` draws all placements with their shadows, lights and collision, and can be run again at any time.
- The hand with the flashlight is a cut-out picture, not a model (`assets/textures/hand.webp` + `hand_n.webp`, made by `tools/bake-hand.py`): it is only ever seen from one angle, and generated 3D hands came out with mangled fingers. `HAND` holds its size and place in screen heights, `updateHand` sways and lowers it (still under `prefers-reduced-motion`).
- **Layout editor** (`edit` in `index.html`; "Arrange the rooms" on the start/pause card, or `?edit`): click, drag, turn, raise, remove furniture and pickups, undo, reset. Entries have stable ids (`desk@34,12` = name and where the code first put it), so do not change a placement's original coordinates in `put()`; the owner's edits are `{id:[x,z,turn,height]}` or `{id:0}` for removed. They are saved in the owner's browser (`localStorage`) and applied to the game there. When the owner pastes "Hum Level 0 layout changes: {...}", merge that object into `LAYOUT` to make it permanent (first done Dec 2026: 39 pieces removed, 3 moved, so many `put()` lines in `stageFurniture()` are switched off there; models nothing uses are not downloaded). New placements need `lock` if the story depends on their spot, `heap` for the pile.
- `assets/textures/*.webp` — wallpaper, loop carpet and mineral-fibre ceiling (colour + normal map each) and `grime`, all computed by `tools/bake-surfaces.py` (numpy + pillow, no source photos, about 1.5 MB). `surfaceMat(kind)` in `index.html` maps them in world metres (never per-wall UVs) and lays stains, dirt and edge shading over the level in the shader; the tables are in `SURF`, which also holds the stairwell's concrete and steel (speckle canvases, no files). If a file fails, or on `file://`, the old canvas textures stay. The ceiling grid is `TILE` = 4 m / 6 and the lamps are sized and offset to sit in it; skirting and the ceiling angle are instanced per chunk (`trimMat`). The carpet tile must stay free of anything larger than a few loops (it repeats every 1.6 m); all wear and stains come from the shader at sizes that share no common period. Keep average colours where they are (the mood settings were tuned to them) and anisotropy low.
- `assets/creatures/*.glb` — the Occupant's three bodies, original designs approved by the owner (Dec 2026), rigged, posed and animated by `tools/rig-creatures.py` (plus `rig-creatures-face.py`, which grafts No Front's separately built face; Blender's `bpy` from pip). `stoop` (clips `idle`, `reach`) is the dark wing beat; `nofront` (`idle`, `walk`, `face`; +z is the face side, the other side is hair) is the behind-you beat and the roaming Occupant; `level` (`idle`, `crawl`) is the flooded room beat. `loadCreatures`/`parseCreature` read them without GLTFLoader, `placeFigAt(x,z,{who,room,act,...})` places one, `actFigure` runs its reaction (wait, react, sink into the dark). If they fail to load the old silhouettes stay. One skinned body of each exists, so `wearCreature` moves it between `fig` and `occG`.
- `docs/design-doc.html` — the full game design document (Form GD-02). The authoritative design.
- `docs/concept-review.html` — the original five-concept exploration (Form GD-01). Historical context; "Hum" won.
- `tests/test_hum.js` — headless Playwright smoke test (renders, enters, walks, checks for page errors).
- `tests/test_level0.js` — headless Level 0 v2 test (layout reachable and sealed, stats, chalk, writing, phone tape, fuse, power, scripted beats, stairwell exit, notebook map). Replaces the old Phase 1a test. Drives the game through `window.__hum`; add `?nointro` to the URL to skip the cutscene. `tests/_harness.js` is the shared launcher.
- **The loop (Phase 1b, Dec 2026)**, "the loop" section of `index.html`: Grip at 0 → `gripZero` → `updateDown` (fall, black, wake; one slow fade on the game clock) → `wakeElsewhere`. The owner's room layout never rerolls: `reseed()` changes `seedW`, which only feeds which lamps work and how (`panelOn`/`panelType`), the stain offset (`surfU.shift`), where unfound cells and water lie (`scatter`) and where you wake (`wakeSpot`). Kept: notebook, map, chalk, perks, power. Left where you fell: the flashlight (still lit, `hasFlash=false`; the one SpotLight is moved to it, no extra light) and the fuse. Anything lying outside the chunk grid is a `drops[]` entry made with `drop()`. Desk chairs turn to `chairFace` (never in the editor). Perks: `PERKS`, checked with `has(id)`; `showPerks` offers two of different `kind` on the exit card; `startOver` replays the level with the perk. `?seed=7` fixes the run's seed. Gate input and per-frame play on `awake()`, not `running&&!exited`.
- `tests/test_loop.js` — headless test of all of that.
- `tests/test_layout.js` — headless test of the layout editor with real mouse and key input.

## Locked decisions — do not revisit without the owner asking

- Mood settings locked from playtesting: `fog: 0.062, flicker: 0.9, hum: 0.75, warm: 0.32`. These are the defaults in `index.html`.
- **No running at game start.** Walk only (1.6 m/s). Sprint ("Adrenaline", 3.2 m/s) unlocks permanently during a scripted chase in Level 2, costs Grip while active, and is loud. It is a panic button, not a travel speed.
- **Flashlight is a resource.** Bright hard beam; ~4 min continuous use per full charge; dims and stutters below 30%; dies at 0 until a battery cell (floor pickup, +50%) is loaded. Tied to Grip: below half Grip the beam wavers, flicker warning starts at 45%, and drain runs ~25% faster.
- No HUD numbers. All three stats (Grip / Hydration / Charge) read diegetically; exact values only on the pause screen.
- Entities are original designs (the Occupant, etc.) — use Backrooms tropes (noclip, levels, almond water) but never assets, names, or creatures from existing Backrooms games or the film project.

## Design summary (full detail in docs/design-doc.html)

- **Pillars:** the space is the monster; slow is the default; light is life and it runs out; knowledge is the real progression.
- **Stats:** Grip (sanity — drains in darkness/near Occupant/witnessing wrongness; restores in steady light, almond water, writing in notebook), Hydration, Charge.
- **Six levels, one descent:** L0 Offices (tutorial, find stairwell) → L1 Garage (echo/noise, freight elevator) → L2 Pipe Halls (heat, scripted chase, run unlock) → L3 Pool Halls (water + delayed reflections, drain the pool) → L4 Hotel (re-seeding doors, chalk pinning, find room 000) → L5 Mall (near-total darkness finale, reach The Door).
- **The Occupant:** one persistent entity, five states (Dormant → Curious → Stalking → Hunting → Breaking). Never teleports to punish. Catching you is not death — it crashes Grip and steals your flashlight or water. Death is only Grip = 0.
- **Death/meta:** Grip 0 → wake in a re-seeded wing of the same level. Keep notebook + one perk + abilities; lose carried gear/resources (scattered nearby).
- **Perks:** choose 1 of 2 at each level exit (Dark Adapt, Light Discipline, Quiet Soles, Iron Grip, Scavenger's Eye, Second Wind, Steady Sprint, Cartographer).
- **Economy:** battery cells, almond water, chalk. No currency/crafting/vendors.
- **Tension director:** event budget, minimum 90s quiet after every scare, Occupant moves at most one state per trigger.
- **Endings:** The Door (sparse notebook → dental office at dusk) / The Author (full note trail → the desk, secret NG+).

## Architecture of index.html (keep these patterns)

- **Deterministic world:** `hash(x,y,seed)` (integer mix) drives everything — walls (`wallEast`/`wallNorth`), pillars, lamp placement/type, battery cells. No stored map; the same coordinates always generate the same world. Keep all new world features hash-driven.
- **Chunks:** 6×6-cell chunks (cell = 4m), instanced meshes, built/disposed around the player (`updateChunks`). Radius 2.
- **Lights:** emissive panel instances everywhere + a pool of only 6 real PointLights (`assignLamps`) that follow the player. Keep the pool small — perf target is integrated GPUs.
- **Lamp behavior:** `lampBase(i,j,t)` per panel type (steady/buzzy/dying) × the global flicker setting; `events[]` are local blackouts with safe-mode-aware fades.
- **Audio:** all WebAudio, no audio files. 60Hz hum stack (oscillators → lowpass), convolution reverb from generated impulse, noise-burst footsteps, distant thumps with stereo pan, `humDip()` when the figure appears.
- **The figure:** spawn ahead with line-of-sight checks (`spawnFigure`), leaves when stared at (~0.7s), approached, or timed out.
- **Settings/pause:** `settings` object + pause card with sliders; `settings.safe` is the photosensitivity mode — every new flicker/strobe effect MUST have a safe-mode branch (slow fades, no strobing).
- Pointer lock with drag-to-look fallback; `prefers-reduced-motion` respected (no head bob, no grain animation).

## Phase 1a — Level 0 playable (DONE, see below for what Phase 1b adds)

1. Grip + Hydration stats with diegetic signals (breathing, hum detune, screen pulse; exact numbers on pause card only).
2. Notebook v1: collect wanderer notes placed in the world; writing in it restores Grip; notes render on the pause card.
3. The stairwell goal: landmark placement, locked until 3 notes read, level exit trigger.
4. Occupant v1: persistent position, Dormant/Curious/Stalking states only (no chases yet), driven by noise and light.
5. Tension director v1: event budget + 90s quiet rule (replace the current random timers).

Phase 1a notes: The Occupant ignores walls (it is only seen down a clear line). Director scares need 2 ambient events first, cost 3, then 90s quiet; the Occupant asks the director before each state step. Almond water (hash-driven) restores Hydration.

Phase 1b (blackout, re-seeded wake, first perk) is built; see "The loop" above. Next, after the owner's playtest: Phase 2, Levels 1 and 2. The phases through to release (3: Pool Halls and Hotel, 4: Mall and endings, 5: polish and release; that split is a proposal) are in the Phases section of `docs/design-doc.html`.

## Dev workflow

- Run locally: `python3 -m http.server` then open `http://localhost:8000` (pointer lock needs http(s) or localhost; `file://` falls back to drag-look).
- Smoke test: `npm i -D playwright three@0.128.0 && npx playwright install chromium && node tests/test_hum.js` — must end with `pageerrors: []`. Then `node tests/test_level0.js`, `node tests/test_loop.js` and `node tests/test_layout.js` must each end `all checks passed`. With `three` installed (or `THREE_JS=/path/to/three.min.js`) the tests serve Three locally and run offline. Software GL runs the game at a few fps and the game clock advances per frame, so tests wait on game state, never wall-clock.
- Keep the game a single self-contained `index.html` until it passes ~3000 lines; then split into ES modules with a trivial build (or import maps), never a heavy toolchain.
- Three.js is pinned to r128 (`three.min.js`, global `THREE`). If upgrading, note r128 APIs in use: `outputEncoding`/`sRGBEncoding`, `CanvasTexture`, `InstancedMesh.setColorAt`.
- Performance budget: 60fps on integrated graphics at 1080p. Test with the draw loop capped; prefer instancing and the light pool over more real lights.
- Horror tuning rule: wrongness before threat. New scares go through the director, not on independent random timers.
