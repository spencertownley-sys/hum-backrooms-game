# Hum

An open-world exploration horror game set in the Backrooms. You walk an endless, humming office sprawl that gets less honest the deeper you go. No weapons, no HUD — your flashlight is a resource, your sanity is a stat, and running is something the game has to teach you.

**Play the current build:** serve the repo and open it —

```bash
python3 -m http.server
# then open http://localhost:8000
```

WASD move · mouse look · F flashlight · P/Esc pause and tune. Headphones strongly recommended.

## Repo layout

- `index.html` — the playable build (Phase 0 mood prototype: endless yellow offices, battery-fed flashlight, wrongness events)
- `docs/design-doc.html` — full game design document
- `docs/concept-review.html` — the five original concepts this was chosen from
- `tests/test_hum.js` — headless smoke test (Playwright)
- `CLAUDE.md` — project context and next tasks for Claude Code

## Status

Phase 0 complete (mood locked). Next: Phase 1a — a playable Level 0 with Grip/Hydration stats, the notebook, the stairwell goal, and the Occupant's first AI states. See `CLAUDE.md`.
