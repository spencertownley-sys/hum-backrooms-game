// Headless test of Level 1, the garage: getting there from Level 0, crouching, breath, the radio, breakers and circuits,
// how the Occupant hears, sees, loses and catches you, lost property, the lift ride, the save, and the layout editor down here.
// Drives the game through window.__hum.garage; skip(s) runs s seconds of game time at once.
// Run one part with: node tests/test_garage.js arrive|hunt|lift   (all three, two at a time, without an argument)
const { launch, realErrors } = require('./_harness');
const { spawn } = require('child_process');
const part = process.argv[2];

async function open(query) {
  const { browser, page, errors } = await launch();
  await page.setViewportSize({ width: 320, height: 180 });
  await page.goto('http://hum.local/index.html' + query);
  await page.waitForFunction(() => window.__hum && __hum.furniture.ready && __hum.creatures.ready, null, { timeout: 60000 });
  let bad = 0;
  const ok = (name, v, extra) => { if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + name + (v || extra === undefined ? '' : ' ' + JSON.stringify(extra))); };
  const done = async () => { const e = realErrors(errors); ok('no page errors', !e.length, e.slice(0, 4)); await browser.close(); console.log(bad ? bad + ' failed' : 'part passed'); process.exit(bad ? 1 : 0); };
  return { page, ok, done };
}

const parts = {
  async arrive() {
    const { page, ok, done } = await open('/?nointro&seed=7'.slice(1));
    await page.click('#enter'); await page.waitForFunction(() => __hum.state().gt > 0.2);
    // Q works upstairs too: lower, slower, quieter
    await page.keyboard.press('q'); await page.waitForFunction(() => __hum.garage.body().eyeDown > 0.7);
    ok('crouching lowers the eye', (await page.evaluate(() => __hum.eye().y)) < 1.05); await page.keyboard.press('q');
    // leave Level 0 without the light; it must be waiting below
    const l0 = await page.evaluate(() => { __hum.collectNote(0); __hum.set({ flashOn: true }); __hum.story.hasFuse = true; __hum.story.zoneSeen[3] = __hum.story.zoneSeen[4] = __hum.story.zoneSeen[8] = 1; __hum.placeChalk(); return { visited: Object.keys(__hum.visited).length, calls: __hum.info().calls }; });
    await page.evaluate(() => { __hum.story.fitted = false; __hum.teleport(50.6, 42, -1.57); __hum.interact(); });
    await page.waitForFunction(() => __hum.state().stair.unlocked, null, { timeout: 60000 });
    await page.evaluate(() => __hum.teleport(59, 30, -1.57)); await page.waitForFunction(() => __hum.state().stair.open > 0.95, null, { timeout: 60000 });
    await page.evaluate(() => __hum.teleport(62, 30, -1.57)); await page.waitForFunction(() => !document.getElementById('exit').hidden, null, { timeout: 60000 });
    ok('the exit card offers the way down after a perk', await page.evaluate(() => { document.querySelector('#perk-list button').click(); const b = document.getElementById('exit-down'); return !b.hidden && !document.getElementById('exit-go').hidden && b.offsetWidth > 0; }));
    await page.evaluate(() => document.getElementById('exit-down').click()); await page.waitForFunction(() => __hum.garage.level() === 1 && __hum.state().gt > 0 && document.getElementById('overlay').hidden);
    const a = await page.evaluate(() => { const s = __hum.state(); return { zone: s.zone, notes: s.notes, perks: s.perks.length, seen: Object.keys(__hum.visited).length, chalk: __hum.chalk.length, flash: s.hasFlash, title: document.getElementById('t-goal').textContent }; });
    ok('you arrive at the foot of the stairs with notebook, perk and light', a.zone === 21 && a.notes.length === 1 && a.perks === 1 && a.flash, a);
    ok('the garage has its own map and chalk', a.seen < 6 && a.chalk === 0, a); ok('the card describes the garage', /lift/i.test(a.title), a.title);
    // the level itself
    const g = await page.evaluate(() => {
      const H = __hum, G = H.garage, w = H.edit.walkable(), S = H.S, bad = [], leaks = []; let cells = 0;
      for (let i = 0; i < H.LW; i++) for (let j = 0; j < H.LH; j++) { const z = H.zoneAt(i, j); if (!z) continue; cells++; if (z !== 6 && !(z === 29 && i === 0) && !w.nearest((i + .5) * S, (j + .5) * S, 2.6)) bad.push([i, j, z]); if (z !== 6 && ((!H.zoneAt(i + 1, j) && !H.wallEast(i, j)) || (!H.zoneAt(i, j + 1) && !H.wallNorth(i, j)) || (!H.zoneAt(i - 1, j) && !H.wallEast(i - 1, j)) || (!H.zoneAt(i, j - 1) && !H.wallNorth(i, j - 1)))) leaks.push([i, j]); }
      const items = []; for (let i = 0; i < H.LW; i++) for (let j = 0; j < H.LH; j++) { const it = H.itemAt(i, j); if (it) items.push([it.type, !!w.nearest(it.x, it.z, it.type === 'radio' ? 1.3 : 0.7), Math.floor(it.x / S) === i && Math.floor(it.z / S) === j]); }
      const n = G.nav(), f = n.field(12, 23), to = (x, z) => f[n.cell(x, z)];
      return { cells, bad, leaks, items, br: G.BR.map(b => !!w.nearest(b.x, b.z, 1.9)), lift: !!w.nearest(H.stairCell.x0 - 0.9, H.stairCell.zc, 0.6), check: H.edit.check(), nav: [[44, 8], [48, 48], [54, 30], [4, 9], [61, 4], [61, 52], [4, 36]].map(p => to(p[0], p[1]) < 1e8), inMiddle: G.BR.map(b => H.zoneAtXZ(b.x, b.z)) };
    });
    ok('every room can be walked to', !g.bad.length && g.cells > 140, g.bad); ok('no gaps in the outer walls', !g.leaks.length, g.leaks);
    ok('every pickup can be reached and sits in its own cell', g.items.length === 8 && g.items.every(i => i[1] && i[2]), g.items); ok('all three breakers and the lift can be reached', g.br.every(Boolean) && g.lift && !g.check.length, g);
    ok('the Occupant can walk everywhere too', g.nav.every(Boolean), g.nav);
    ok('deck B starts with no light at all, deck A with some', await page.evaluate(() => { const H = __hum; let a = 0, b = 0; for (let i = 0; i < 16; i++) for (let j = 0; j < 15; j++) if (H.panelOn(i, j)) { const p = H.garage.panelPower(i, j), z = H.zoneAt(i, j); if (z === 22) a += p; if (z === 23) b += p; } return b === 0 && a >= 4; }));
    // radio
    await page.evaluate(() => __hum.teleport(2.9, 34.1, 0)); await page.waitForFunction(() => __hum.garage.body().radio, null, { timeout: 60000 }); await page.keyboard.press('r');
    ok('R raises the radio and puts the light away', await page.evaluate(() => __hum.garage.body().radioOn && !__hum.state().flashOn));
    ok('static rises as it comes near', await page.evaluate(() => { const G = __hum.garage, H = __hum; G.wake(); H.occ.x = 32; H.occ.z = 34; const far = G.body().radioLevel; H.occ.x = 8; const near = G.body().radioLevel; return near > far + 0.2; }));
    await page.keyboard.press('f'); ok('the light comes back up instead of the radio', await page.evaluate(() => !__hum.garage.body().radioOn && __hum.state().flashOn));
    // editor, down here
    await page.keyboard.press('p'); await page.waitForFunction(() => !document.getElementById('overlay').hidden); await page.click('#ed-open'); await page.waitForFunction(() => __hum.edit.isReady());
    const ed = await page.evaluate(() => ({ rooms: document.getElementById('ed-rooms').textContent, car: !!__hum.entry('L1:sedan@28,2.75'), l0: Object.keys(__hum.edit.edits()).length, warn: document.getElementById('ed-warn').hidden }));
    ok('the editor opens on the garage', /Deck B/.test(ed.rooms) && ed.car && ed.l0 === 0 && ed.warn, ed);
    const id = await page.evaluate(() => { const e = __hum.furniture.groups; __hum.edit.go(4, 36, 20); return 'L1:stool@1,38.9'; }); await page.waitForTimeout(300);
    const at = await page.evaluate((i) => __hum.edit.screen(i), id); await page.mouse.click(at.x, at.y); await page.keyboard.press('Delete');
    const cp = await page.evaluate((i) => ({ gone: __hum.entry(i).gone, saved: localStorage.getItem('hum.layout.level1'), zero: localStorage.getItem('hum.layout.level0') }), id);
    ok('removing something is saved for the garage only', cp.gone && /stool/.test(cp.saved || '') && !cp.zero, cp);
    await done();
  },

  async hunt() {
    const { page, ok, done } = await open('?level=1&nointro&seed=7'); await page.click('#enter'); await page.waitForFunction(() => __hum.state().gt > 0.1);
    // breath
    await page.keyboard.down('Space'); await page.waitForFunction(() => __hum.garage.body().breath < 0.9); ok('Space holds your breath', await page.evaluate(() => __hum.garage.body().holding)); await page.keyboard.up('Space');
    ok('letting go lets it out', await page.evaluate(() => !__hum.garage.body().holding));
    const r = await page.evaluate(() => {
      const H = __hum, G = H.garage, h = G.hunt, o = H.occ, out = {}, prep = (x, z, ox, oz, crouch) => { H.set({ grip: 1, hydration: 1, battery: 1, flashOn: false }); H.dir.quietUntil = 0; H.dir.graceUntil = 0; H.teleport(x, z, 0); h.on = false; G.wake(); h.see = 0; h.catchT = 0; h.mode = 'walk'; o.state = 0; o.x = ox; o.z = oz; H.dir.quietUntil = 0; G.round(); };
      const lim = (sec, stop) => { let t = 0; while (t < sec && !stop()) { G.skip(0.1); t += 0.1; } return t; };
      // it walks its rounds without getting stuck or passing through anything
      prep(4, 28, 44, 23); H.dir.quietUntil = 1e9; let dist = 0, still = 0, inWall = 0, last = [o.x, o.z], places = new Set(); for (let k = 0; k < 2400; k++) { G.skip(0.1); const d = Math.hypot(o.x - last[0], o.z - last[1]); dist += d; if (d < 0.01) still++; if (H.pointBlocked(o.x, o.z)) inWall++; last = [o.x, o.z]; places.add(H.zoneAtXZ(o.x, o.z)); } out.walk = { dist: Math.round(dist), still, inWall, places: places.size };
      // a noise: it stops, listens, then goes to look
      prep(9, 23, 30, 23); o.x = 30; o.z = 30.6; H.teleport(9.5, 35.5, 0); G.hear(24, 23, 12); G.hear(24, 23, 12); out.listens = h.mode; for (let k = 0; k < 8; k++) { G.skip(0.5); G.hear(24, 23, 12); if (h.mode === 'seek') break; } out.seeks = h.mode; out.near = Math.hypot(h.gx - 24, h.gz - 23) < 7;
      // crouched steps do not carry; standing ones do
      prep(9.5, 35.5, 20, 31); G.hear(9.5, 35.5, 3); out.quiet = h.mode; G.hear(9.5, 35.5, 12); out.loud = h.mode;
      // standing in the open in front of it: seen, followed, caught, and it takes the light
      prep(12, 23, 18, 23); H.set({ flashOn: true }); out.seenIn = lim(8, () => h.mode === 'chase'); out.chase = h.mode; const g0 = H.state().grip; out.caughtIn = lim(12, () => h.catchT > 0); G.skip(4); const s = H.state(); out.after = { grip: g0 - s.grip, flash: s.hasFlash, drop: s.drops.filter(d => d.type === 'light')[0], quiet: H.dir.quietUntil - s.gt, far: Math.hypot(o.x - 12, o.z - 23), alive: s.down === null };
      // straight after, it keeps away
      let min = 99; for (let k = 0; k < 60; k++) { G.skip(1); H.set({ grip: 1 }); min = Math.min(min, Math.hypot(o.x - 12, o.z - 23)); } out.keepsAway = min;
      // caught with nothing in your hands: water
      prep(12, 23, 14, 23); h.mode = 'chase'; h.see = 1; o.state = 2; h.field = G.nav().field(12, 23); H.dir.quietUntil = 0; lim(6, () => h.catchT > 0); G.skip(4); out.water = H.state().hydration;
      return out;
    });
    ok('it walks its rounds through the level', r.walk.dist > 90 && r.walk.places >= 4 && r.walk.inWall < 5, r.walk); ok('it never stands still for long on its rounds', r.walk.still < 60, r.walk);
    ok('a noise makes it stop, then come to look', r.listens === 'listen' && r.seeks === 'seek' && r.near, r); ok('crouched steps do not reach it, upright ones do', r.quiet === 'walk' && r.loud === 'listen', r);
    ok('it sees you in the open and follows', r.chase === 'chase', r); ok('it catches you if you stand there', r.caughtIn < 12, r);
    ok('caught: about a third of your Grip and the flashlight, not your life', r.after.grip > 0.25 && r.after.grip < 0.5 && !r.after.flash && r.after.alive, r.after); ok('the light is waiting in lost property', r.after.drop && r.after.drop.x < 8 && r.after.drop.z < 12, r.after); ok('then at least 90 quiet seconds, and it keeps away', r.after.quiet > 88 && r.keepsAway > 9, r);
    ok('with no light to take it takes water', r.water < 0.7, r.water);
    const w = await page.evaluate(() => { __hum.teleport(3.2, 8.6, 0); return 1; }); await page.waitForFunction(() => __hum.state().hasFlash, null, { timeout: 60000 }); ok('you can fetch the light back', w === 1);
    // hiding: crouched behind a car it cannot see you; standing it can. Walking away works.
    const q = await page.evaluate(() => { const G = __hum.garage, H = __hum, out = {}; // the car in bay 4 of the middle row stands between these two points
      out.low = G.sight(20, 24.6, 20, 31.4, 0.9); out.high = G.sight(20, 24.6, 20, 31.4, 1.6); out.pillar = G.sight(12, 28, 20.1, 28, 1.6);
      const h = G.hunt, o = H.occ; H.set({ grip: 1, battery: 1, flashOn: false }); H.teleport(30, 23, 1.57); h.on = false; G.wake(); o.x = 24; o.z = 23; h.mode = 'chase'; h.see = 1; h.lost = 0; o.state = 2; h.lx = 30; h.lz = 23; h.field = G.nav().field(30, 23); h.fieldAt = H.state().gt; H.dir.quietUntil = 0;
      let x = 30, z = 23, min = 99; for (let k = 0; k < 140; k++) { if (x < 46.4) x += 0.16; else if (z < 30) z += 0.16; else if (x < 53) x += 0.16; H.teleport(x, z, 1.57); H.set({ grip: 1 }); G.skip(0.1); min = Math.min(min, Math.hypot(o.x - x, o.z - z)); } out.min = min; out.caught = h.catchT; out.mode = h.mode; return out; });
    ok('a car hides you when you crouch, not when you stand', !q.low && q.high, q); ok('walking away from it works', q.min > 3 && !q.caught, q);
    // Grip zero down here
    await page.evaluate(() => { __hum.garage.throwBreaker(0); __hum.teleport(40, 47, 0); __hum.set({ grip: 0 }); }); await page.waitForFunction(() => __hum.state().falls >= 1 && __hum.state().down === null, null, { timeout: 90000 });
    const f = await page.evaluate(() => { const s = __hum.state(); return { zone: s.zone, light: s.drops.some(d => d.type === 'light'), br: __hum.garage.BR.map(b => b.on), hunt: __hum.garage.hunt.on, blocked: __hum.pointBlocked(s.pos.x, s.pos.z) }; });
    ok('a blackout wakes you elsewhere in the garage, breakers still up', [21, 22, 24, 25, 26].includes(f.zone) && f.light && f.br[0] && !f.hunt && !f.blocked, f);
    await done();
  },

  async lift() {
    const { page, ok, done } = await open('?level=1&nointro&seed=7'); await page.click('#enter'); await page.waitForFunction(() => __hum.state().gt > 0.1);
    // pull one by hand
    await page.evaluate(() => __hum.teleport(1.7, 35.9, 1.57)); await page.waitForFunction(() => /breaker/.test(document.getElementById('hint').textContent)); await page.keyboard.press('e');
    await page.waitForFunction(() => __hum.garage.BR[0].on, null, { timeout: 60000 });
    const one = await page.evaluate(() => { const G = __hum.garage, H = __hum; const r = { mode: G.hunt.mode, on: G.hunt.on, toMe: Math.hypot(G.hunt.gx - 0.4, G.hunt.gz - 35.9) }; H.dir.quietUntil = 0; G.skip(8); let c = 0, b = 0; for (let i = 0; i < 16; i++) for (let j = 0; j < 15; j++) if (H.panelOn(i, j)) { const p = G.panelPower(i, j), k = G.circuit(i, j); if (k === 0) c += p; if (k === 1) b += p; } r.c = c; r.b = b; r.save = G.save(); return r; });
    ok('a breaker lights its own deck only', one.c >= 2 && one.b === 0, one); ok('and brings the Occupant to look', one.on && one.mode === 'seek' && one.toMe < 7, one); ok('the game is saved', one.save && one.save.breakers[0] && !one.save.breakers[1], one.save);
    const two = await page.evaluate(() => { const G = __hum.garage, H = __hum; H.teleport(57, 30, -1.57); G.throwBreaker(2); G.skip(4); const shut = G.lift.open; G.throwBreaker(1); H.dir.quietUntil = 1e9; for (let k = 0; k < 14; k++) { G.skip(1); H.set({ grip: 1 }); } return { shut, open: G.lift.open, on: G.lift.on, sheet: G.sheet.flat.visible, calls: H.info().calls }; });
    ok('the lift stays shut with two, opens with three', two.shut === 0 && two.on && two.open === 1, two);
    await page.evaluate(() => __hum.teleport(62.3, 30, 1.57)); await page.waitForFunction(() => /gate/.test(document.getElementById('hint').textContent), null, { timeout: 60000 }); await page.keyboard.press('e');
    ok('E closes the gate and it moves', await page.evaluate(() => { __hum.garage.skip(6); return __hum.garage.lift.phase === 'ride' && __hum.garage.lift.shaft.position.y > 1; }));
    const ride = await page.evaluate(() => { const G = __hum.garage, H = __hum, L = G.lift, out = { x: [] }; H.set({ grip: 0.9 }); const to = (a) => { while (L.t < a) G.skip(0.1); };
      to(39.2); out.far = [L.rider, L.host.visible, L.host.getWorldPosition(new THREE.Vector3()).y]; to(56.6); out.near = [L.rider, L.host.visible, L.host.getWorldPosition(new THREE.Vector3()).y, L.turned, H.creatures.lib.nofront.now]; to(74); out.dark = L.lamp; to(81); out.hair = L.hair.visible; to(86); out.back = L.lamp; out.grip = H.state().grip; out.hunt = G.hunt.on; to(91.8); out.exited = H.state().exited; G.skip(1); out.end = H.state().exited; out.t = L.t; return out; });
    ok('it stands on two of the floors you pass, at eye level', ride.far[0] === 1 && ride.far[1] && Math.abs(ride.far[2]) < 0.6 && ride.near[0] === 2 && Math.abs(ride.near[2]) < 0.6, ride); ok('the second time it turns round', ride.near[3] && ride.near[4] === 'face', ride);
    ok('the lamp goes out, hair comes down, the lamp comes back', ride.dark < 0.1 && ride.hair && ride.back > 0.8, ride); ok('nothing in the lift can black you out', ride.grip > 0.5 && !ride.hunt, ride); ok('about ninety seconds, then the exit', !ride.exited && ride.end && ride.t < 94, ride);
    await page.waitForFunction(() => !document.getElementById('exit').hidden, null, { timeout: 60000 });
    ok('the exit card is for the garage', await page.evaluate(() => /Garage/.test(document.getElementById('exit-where').textContent) && document.getElementById('exit-down').hidden && document.querySelectorAll('#perk-list button').length === 2));
    await page.evaluate(() => { document.querySelector('#perk-list button').click(); document.getElementById('exit-again').click(); }); await page.waitForFunction(() => __hum.garage.lift.phase === '' && !__hum.state().exited);
    ok('walking it again starts clean, with the perk', await page.evaluate(() => { const G = __hum.garage, s = __hum.state(); return G.BR.every(b => !b.on) && !G.lift.on && s.perks.length === 1 && s.zone === 21 && G.save().perks.length === 1; }));
    // come back another day
    await page.evaluate(() => { __hum.collectNote(13); __hum.garage.throwBreaker(1); }); await page.goto('http://hum.local/index.html?nointro'); await page.waitForFunction(() => window.__hum && __hum.furniture.ready, null, { timeout: 60000 });
    ok('the start card offers to continue', await page.evaluate(() => !document.getElementById('go-on').hidden && /beginning/.test(document.getElementById('enter').textContent)));
    await page.click('#go-on'); await page.waitForFunction(() => __hum.garage.level() === 1 && document.getElementById('overlay').hidden);
    ok('and puts you back with breakers, pages and perk', await page.evaluate(() => { const s = __hum.state(); return __hum.garage.BR[1].on && !__hum.garage.BR[0].on && s.notes.includes(13) && s.perks.length === 1; }));
    await done();
  },
};

if (part) parts[part]().catch((e) => { console.log('FAIL ' + part + ' ' + e.message.slice(0, 700)); process.exit(1); });
else {
  const todo = Object.keys(parts), codes = [];
  const worker = async () => { while (todo.length) { const p = todo.shift(); await new Promise((res) => { let out = ''; const c = spawn(process.execPath, [__filename, p], { env: process.env }); c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d); c.on('close', (code) => { console.log('--- ' + p + '\n' + out.trim()); codes.push(code); res(); }); }); } };
  Promise.all([worker(), worker()]).then(() => { const bad = codes.filter(Boolean).length; console.log(bad ? bad + ' parts failed' : 'all checks passed'); process.exit(bad ? 1 : 0); });
}
