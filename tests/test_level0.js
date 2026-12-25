// Headless test for Level 0 v2 (the small hand-built wing). Run: node tests/test_level0.js
// Drives the game through window.__hum; all waits are on game state (software GL is slow).
const { launch, realErrors, root, path } = require('./_harness');
let failures = 0;
function check(name, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failures++; }
const st = (page) => page.evaluate(() => window.__hum.state());
const gameWait = (page, sec) => page.evaluate((sec) => new Promise((res) => { const g0 = window.__hum.state().gt; (function poll() { window.__hum.state().gt - g0 >= sec ? res() : setTimeout(poll, 30); })(); }), sec);
const until = (page, fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms || 90000, polling: 50 }).then(() => true, () => false);

(async () => {
  const { browser, page, errors } = await launch();
  await page.setViewportSize({ width: 640, height: 360 }); // software GL: fewer pixels, much faster run
  await page.goto('http://hum.local/index.html?nointro', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hum, null, { timeout: 15000 });
  await page.click('#enter');
  await page.waitForTimeout(600);

  // --- layout ---
  const lay = await page.evaluate(() => {
    const h = window.__hum, W = h.LW, H = h.LH, seen = new Set(), q = [[1, 6]], zones = {};
    seen.add('1,6');
    while (q.length) {
      const [i, j] = q.pop();
      zones[h.zoneAt(i, j)] = (zones[h.zoneAt(i, j)] || 0) + 1;
      const nb = [[i + 1, j, !h.wallEast(i, j)], [i - 1, j, !h.wallEast(i - 1, j)], [i, j + 1, !h.wallNorth(i, j)], [i, j - 1, !h.wallNorth(i, j - 1)]];
      nb.forEach(([a, b, open]) => { const k = a + ',' + b; if (open && h.zoneAt(a, b) && !seen.has(k)) { seen.add(k); q.push([a, b]); } });
    }
    let total = 0; for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) if (h.zoneAt(i, j)) total++;
    // sealed: no open edge from a room cell into the void
    let leaks = 0;
    for (let i = -1; i <= W; i++) for (let j = -1; j <= H; j++) {
      const a = h.zoneAt(i, j), e = h.zoneAt(i + 1, j), n = h.zoneAt(i, j + 1);
      if ((!a !== !e) && !h.wallEast(i, j) && a !== 6 && e !== 6) leaks++;
      if ((!a !== !n) && !h.wallNorth(i, j) && a !== 6 && n !== 6) leaks++;
    }
    return { reachable: seen.size, total, zones, leaks };
  });
  check('every room cell is reachable from the wake room', lay.reachable === lay.total, lay);
  check('the wing is sealed (no gap into the void)', lay.leaks === 0, lay.leaks);
  check('all eight zones exist', Object.keys(lay.zones).length === 8, lay.zones);
  check('wing is about 1/7 of the old level (< 4400 m2)', lay.total * 16 < 4400, lay.total * 16);

  // --- furniture models ---
  await until(page, () => window.__hum.furniture.ready || window.__hum.furniture.failed, null, 40000);
  const fur = await page.evaluate(() => ({ ready: window.__hum.furniture.ready, groups: window.__hum.furniture.groups.length }));
  check('furniture models load and replace the stand-ins', fur.ready && fur.groups > 30, fur);
  await until(page, () => window.__hum.surfaces.ready || window.__hum.surfaces.failed, null, 40000);
  check('wallpaper, carpet and ceiling textures load', await page.evaluate(() => window.__hum.surfaces.ready));
  await until(page, () => window.__hum.creatures.ready || window.__hum.creatures.failed, null, 40000);
  const cre = await page.evaluate(() => { const c = window.__hum.creatures; return { ready: c.ready, clips: Object.keys(c.lib).sort().map((n) => n + ':' + Object.keys(c.lib[n].acts).sort().join('+')) }; });
  check('three creature models load with their animations', cre.ready && cre.clips.join() === 'level:crawl+idle,nofront:face+idle+walk,stoop:idle+reach', cre);
  // Flood fill on a 0.2 m grid with the player's own width: nothing we placed may wall off an objective.
  const walk = await page.evaluate(() => {
    const h = window.__hum, G = 0.2, R = 0.3, free = (x, z) => { for (let a = 0; a < 8; a++) if (h.pointBlocked(x + Math.cos(a * Math.PI / 4) * R, z + Math.sin(a * Math.PI / 4) * R)) return false; return !h.pointBlocked(x, z); };
    const seen = new Set(), q = [[30, 135]]; seen.add('30,135');
    while (q.length) { const [i, j] = q.pop(); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { const k = (i + a) + ',' + (j + b); if (i + a < 0 || j + b < 0 || i + a > 320 || j + b > 300 || seen.has(k)) return; if (free((i + a) * G, (j + b) * G)) { seen.add(k); q.push([i + a, j + b]); } }); }
    const near = (x, z, r) => { for (const k of seen) { const [i, j] = k.split(',').map(Number); if (Math.hypot(i * G - x, j * G - z) < r) return true; } return false; };
    const goals = { phone: [12.4, 41, 1.2], panel: [51.8, 42, 1.2], fuse: [53, 6.5, 0.8], pageCubicles: [13.6, 21.4, 0.9], pageBreak: [19.6, 40.6, 0.9], pageFlood: [5.6, 46.5, 0.9], battDark: [31, 7, 0.6], battServer: [49, 35, 0.6], waterBreak: [14, 36, 0.7], waterCorner: [26, 50, 0.7], stairs: [h.stairCell.x0 - 1, h.stairCell.zc, 0.6] };
    return Object.keys(goals).filter((k) => !near(...goals[k]));
  });
  check('phone, panel, fuse, pages, pickups and stairs can all be walked to', walk.length === 0, walk);

  // --- start state ---
  let s = await st(page);
  check('starts in the wake room', s.zone === 1, s.zone);
  await until(page, () => window.__hum.models().hand, null, 20000);
  const md = await page.evaluate(() => window.__hum.models());
  check('hand is in view and every pickup near the player uses its model', md.hand && md.pickups > 0 && md.pickups === md.swapped && !md.fuseShown, md);
  await gameWait(page, 1);
  const cap = await page.evaluate(() => document.getElementById('caption').textContent);
  check('opening voiceover line appears', /ceiling/.test(cap), cap);

  // --- stats and diegetic signals (carried over from Phase 1a) ---
  await page.evaluate(() => { window.__hum.dir.graceUntil = 1e9; window.__hum.set({ grip: 0.2, hydration: 0.1 }); });
  await page.waitForTimeout(500);
  const pulse = await page.evaluate(() => parseFloat(document.getElementById('pulse').style.opacity));
  check('screen pulse shows at low Grip', pulse > 0.05, pulse);
  const hudText = await page.evaluate(() => document.getElementById('hud').textContent + document.getElementById('caption').textContent);
  check('no stat numbers on the HUD', !/\d+\s*%/.test(hudText));
  await page.evaluate(() => window.__hum.set({ grip: 1, hydration: 1 }));

  // --- chalk + writing ---
  await page.evaluate(() => window.__hum.teleport(6, 27, -Math.PI / 2));
  await page.keyboard.press('KeyC');
  check('C leaves a chalk mark', (await page.evaluate(() => window.__hum.chalk.length)) === 1);
  await page.evaluate(() => window.__hum.collectNote(0));
  await page.evaluate(() => window.__hum.set({ grip: 0.5 }));
  await page.keyboard.press('KeyN'); await gameWait(page, 1);
  s = await st(page);
  check('writing restores Grip', s.writing && s.grip > 0.5, s.grip);
  await page.keyboard.press('KeyN');

  // --- walls stop the player (the wake room west wall) ---
  await page.evaluate(() => window.__hum.teleport(1.5, 27, Math.PI / 2));
  await page.keyboard.down('KeyW'); await gameWait(page, 4); await page.keyboard.up('KeyW');
  s = await st(page);
  check('cannot walk out of the wing', s.pos.x > 0.2, s.pos);

  // --- the stairwell is dead without power ---
  s = await st(page);
  check('stair locked at start', !s.stair.unlocked && s.stair.open === 0);

  // --- break room: phone rings, E answers the tape ---
  await page.evaluate(() => window.__hum.teleport(16, 41, Math.PI / 2));
  await until(page, () => window.__hum.story.phoneRinging);
  check('phone rings on entering the break room', await page.evaluate(() => window.__hum.story.phoneRinging));
  await page.evaluate(() => window.__hum.teleport(13.6, 41, Math.PI / 2));
  await page.keyboard.press('KeyE');
  check('E answers the phone', await page.evaluate(() => window.__hum.story.answered));
  await until(page, () => /fuse/.test(document.getElementById('caption').textContent), null, 120000);
  check('tape tells you about the fuse', /fuse/.test(await page.evaluate(() => document.getElementById('caption').textContent)));

  // --- panel without a fuse does nothing ---
  await page.evaluate(() => window.__hum.teleport(49.5, 42, 0));
  await page.keyboard.press('KeyE');
  s = await st(page);
  check('panel needs a fuse', !s.fitted && !(await page.evaluate(() => window.__hum.power().on)));

  // --- dark wing: fuse pickup + scripted sighting ---
  await page.evaluate(() => { window.__hum.teleport(42, 22, 0); });
  await until(page, () => window.__hum.story.zoneSeen[4] !== undefined);
  await page.evaluate(() => window.__hum.teleport(53, 6.9, 0));
  await until(page, () => window.__hum.state().hasFuse, null, 60000);
  s = await st(page);
  check('fuse picked up', s.hasFuse);
  await until(page, () => window.__hum.story.beats.some((b) => /dark wing/.test(b)), null, 90000);
  check('the dark wing sighting is the Stoop', await page.evaluate(() => window.__hum.figure().who === 'stoop'), await page.evaluate(() => window.__hum.figure()));
  check('dark wing sighting beat fired', await page.evaluate(() => window.__hum.story.beats.some((b) => /dark wing/.test(b))), await page.evaluate(() => window.__hum.story.beats));

  // --- fit the fuse ---
  await page.evaluate(() => window.__hum.teleport(49.5, 42, Math.PI / 2));
  await page.keyboard.press('KeyE');
  await until(page, () => window.__hum.power().level >= 1, null, 120000);
  s = await st(page);
  check('fuse fitted, power up', s.fitted && (await page.evaluate(() => window.__hum.power().level)) >= 1);
  check('the fitted fuse shows in the panel', (await page.evaluate(() => window.__hum.models())).fuseShown);
  await until(page, () => window.__hum.state().stair.unlocked, null, 60000);
  s = await st(page);
  check('stair unlocks with power', s.stair.unlocked);
  await until(page, () => window.__hum.story.beats.some((b) => /behind/.test(b)), null, 120000);
  check('what is behind you is No Front', await page.evaluate(() => window.__hum.figure().who === 'nofront'), await page.evaluate(() => window.__hum.figure()));
  check('behind-you beat fired after the fans stopped', await page.evaluate(() => window.__hum.story.beats.some((b) => /behind/.test(b))));

  // --- flooded room: the Level Head crawls at you and never arrives ---
  await page.evaluate(() => window.__hum.teleport(6, 45.5, Math.PI));
  await until(page, () => window.__hum.story.beats.some((b) => /flooded/.test(b)), null, 90000);
  check('the flooded room holds the Level Head', await page.evaluate(() => window.__hum.figure().who === 'level'), await page.evaluate(() => window.__hum.figure()));
  await page.evaluate(() => { window.__near = 99; window.__crawled = false; const f = () => { const g = window.__hum.figure(), p = window.__hum.state().pos; if (g.on && g.who === 'level') { window.__near = Math.min(window.__near, Math.hypot(g.x - p.x, g.z - p.z)); if (g.clip === 'crawl') window.__crawled = true; requestAnimationFrame(f); } }; f();
    const g = window.__hum.figure(), p = window.__hum.state().pos; window.__hum.teleport(p.x, p.z, Math.atan2(p.x - g.x, p.z - g.z)); });
  await until(page, () => window.__hum.figure().who !== 'level', null, 90000);
  const lv = await page.evaluate(() => ({ near: window.__near, crawled: window.__crawled, on: window.__hum.figure().on }));
  check('it crawls, stays out of reach and vanishes', lv.crawled && lv.near > 1.5 && lv.near < 90 && !lv.on, lv);

  // --- stairwell door opens, exit card ---
  await page.evaluate(() => window.__hum.teleport(56, 30, -Math.PI / 2));
  await page.keyboard.down('KeyW');
  const gotExit = await until(page, () => window.__hum.state().exited, null, 120000);
  await page.keyboard.up('KeyW');
  check('walking into the open stairwell ends the level', gotExit);

  // --- map: visited cells recorded, chalk placed ---
  const vis = await page.evaluate(() => Object.keys(window.__hum.visited).length);
  check('notebook map has recorded rooms', vis > 20, vis);
  await page.evaluate(() => { document.getElementById('exit').hidden = true; });
  await browser.close();
  const re = realErrors(errors);
  console.log('pageerrors:', JSON.stringify(re));
  if (failures || re.length) { console.log(failures + ' failed'); process.exit(1); }
  console.log('all checks passed');
})();
