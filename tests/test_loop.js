// Headless test for the loop: Grip zero, waking in a re-seeded wing, dropped things, perks, and starting over. Run: node tests/test_loop.js
const { launch, realErrors } = require('./_harness');
let failures = 0;
function check(name, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failures++; }
const st = (page) => page.evaluate(() => window.__hum.state());
const until = (page, fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms || 120000, polling: 50 }).then(() => true, () => false);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

(async () => {
  const { browser, page, errors } = await launch();
  await page.setViewportSize({ width: 320, height: 180 }); // software GL: few pixels, much faster run
  await page.goto('http://hum.local/index.html?nointro&seed=7', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hum && window.__hum.furniture.ready, null, { timeout: 60000 });
  const lamps = () => page.evaluate(() => { const h = window.__hum, o = []; for (let i = 0; i < h.LW; i++) for (let j = 0; j < h.LH; j++) if (h.panelOn(i, j)) o.push(i + ',' + j); return o.join(' '); });
  const lamps0 = await lamps();
  await page.click('#enter');
  await until(page, () => window.__hum.state().gt > 0.3);

  // --- first blackout, in the dark wing with the fuse and a lit flashlight in hand ---
  await page.evaluate(() => { const h = window.__hum; h.dir.graceUntil = 1e9; h.collectNote(0); h.teleport(53, 7, 0); });
  check('the fuse is picked up', await until(page, () => window.__hum.state().hasFuse));
  await page.evaluate(() => { const h = window.__hum; h.teleport(50, 9, 0); h.placeChalk(); h.set({ battery: 0.6, flashOn: true }); });
  const fell = { x: 50, z: 9 }, seen0 = await page.evaluate(() => Object.keys(window.__hum.visited).length);
  await page.evaluate(() => window.__hum.set({ grip: 0 }));
  check('Grip zero starts a blackout', await until(page, () => window.__hum.state().down === 0));
  await page.keyboard.down('KeyW');
  check('the view sinks and closes', await until(page, () => window.__hum.eye().y < 1 && +window.__hum.eye().fade > 0.3));
  check('you wake up', await until(page, () => window.__hum.state().falls === 1 && window.__hum.state().down === null));
  await page.keyboard.up('KeyW');
  let s = await st(page);
  check('somewhere else, in another room, on free floor', dist(s.pos, fell) > 18 && s.zone !== 4 && !(await page.evaluate((p) => window.__hum.pointBlocked(p.x, p.z), s.pos)), [s.pos, s.zone]);
  check('Grip and water are partly back', s.grip > 0.5 && s.grip < 0.7 && s.hydration >= 0.49, [s.grip, s.hydration]);
  check('notebook, map and chalk are kept', s.notes.length === 1 && await page.evaluate((n) => Object.keys(window.__hum.visited).length >= n && window.__hum.chalk.length === 1, seen0));
  const light = s.drops.find((d) => d.type === 'light'), fuse = s.drops.find((d) => d.type === 'fuse');
  check('flashlight and fuse lie where you fell', !s.hasFlash && !s.hasFuse && light && fuse && dist(light, fell) < 2 && dist(fuse, fell) < 2, [light, fuse]);
  check('the dropped flashlight is still shining', await page.evaluate(() => { const e = window.__hum.eye(); return !e.beam && e.flash > 1; }));
  check('other lamps work now', (await lamps()) !== lamps0);
  const moved = s.drops.filter((d) => d.type === 'batt' || d.type === 'water');
  check('cells and water have moved, at least one of each', moved.some((d) => d.type === 'batt') && moved.some((d) => d.type === 'water'), moved);
  const reach = await page.evaluate(() => { const h = window.__hum, w = h.edit.walkable(); return { start: w.start, drops: h.state().drops.every((d) => !!w.nearest(d.x, d.z, 0.5)), panel: !!w.nearest(51.8, 42, 2.2), stairs: !!w.nearest(h.stairCell.x0 - 0.9, h.stairCell.zc, 0.6) }; });
  check('everything can still be reached', reach.start && reach.drops && reach.panel && reach.stairs, reach);
  check('nothing hunts you right after', s.occ.state === 0 && s.dir.quietUntil - s.gt > 60, s.dir.quietUntil - s.gt);
  check('the desk chairs look at the place where you fell', await page.evaluate((f) => { const c = window.__hum.chairFace(); return c && Math.hypot(c.x - f.x, c.z - f.z) < 0.5; }, fell));
  await page.keyboard.press('KeyF');
  check('F does nothing without the flashlight', !(await st(page)).flashOn);

  // --- a second blackout before going back must not move or lose what lies there ---
  await page.evaluate(() => window.__hum.set({ grip: 0 }));
  await until(page, () => window.__hum.state().falls === 2 && window.__hum.state().down === null);
  s = await st(page);
  check('a second fall leaves the first light where it was', s.drops.filter((d) => d.type === 'light').length === 1 && dist(s.drops.find((d) => d.type === 'light'), light) < 0.01 && s.drops.filter((d) => d.type === 'fuse').length === 1);
  await page.evaluate((p) => window.__hum.teleport(p.x, p.z, 0), light);
  check('the flashlight can be taken back, lit and charged', await until(page, () => { const h = window.__hum, q = h.state(); return q.hasFlash && q.flashOn && q.battery > 0.4 && h.eye().beam; }), (await st(page)).battery);
  await page.evaluate((p) => window.__hum.teleport(p.x, p.z, 0), fuse);
  check('and so can the fuse', await until(page, () => window.__hum.state().hasFuse));

  // --- the level can still be finished, and the power survives a blackout ---
  await page.evaluate(() => { const h = window.__hum; h.teleport(50.2, 42, 0); h.interact(); });
  await until(page, () => window.__hum.power().level >= 1 && window.__hum.state().stair.unlocked);
  await page.evaluate(() => window.__hum.set({ grip: 0 }));
  await until(page, () => window.__hum.state().falls === 3 && window.__hum.state().down === null);
  s = await st(page);
  check('the power stays on after a blackout', s.fitted && s.stair.unlocked && await page.evaluate(() => window.__hum.power().on));
  const leave = async () => {
    await page.evaluate(() => window.__hum.teleport(58.6, 30, -Math.PI / 2));
    await until(page, () => window.__hum.state().stair.open > 0.96);
    await page.keyboard.down('KeyW'); const ok = await until(page, () => window.__hum.state().exited); await page.keyboard.up('KeyW');
    return ok && until(page, () => !document.getElementById('exit').hidden);
  };
  check('the stairs end the level', await leave());

  // --- the perk ---
  s = await st(page);
  const kinds = { dark: 'l', light: 'l', iron: 'n', wind: 'n', quiet: 's', scav: 's' };
  check('two perks of different kinds are offered', s.offer && s.offer.length === 2 && kinds[s.offer[0]] !== kinds[s.offer[1]], s.offer);
  check('you cannot leave before choosing', await page.isHidden('#exit-again'));
  await page.keyboard.press('Digit1');
  const p2 = await st(page);
  check('the 1 key takes the first one, and only that one', p2.perks.length === 1 && p2.perks[0] === s.offer[0] && !p2.offer, p2.perks);
  await page.click('#exit-again');
  await until(page, (g) => !window.__hum.state().exited && window.__hum.state().gt > g, p2.gt);
  s = await st(page);
  check('waking up again resets the level but keeps notebook and perk', !s.fitted && !s.stair.unlocked && s.falls === 0 && s.hasFlash && s.zone === 1 && s.notes.length === 1 && s.perks.length === 1 && s.grip > 0.95, [s.zone, s.wing]);
  await page.evaluate(() => window.__hum.teleport(53, 7, 0));
  check('the fuse is back in the dark wing', await until(page, () => window.__hum.state().hasFuse));

  // --- what the perks do ---
  await page.evaluate(() => { const h = window.__hum; h.perk('wind'); h.set({ grip: 0 }); });
  await until(page, () => window.__hum.state().grip > 0.2);
  s = await st(page);
  check('Second Wind turns the first zero into a stumble', s.falls === 0 && s.down === null && s.hasFlash && s.grip > 0.2);
  await page.evaluate(() => window.__hum.set({ grip: 0 }));
  check('but only once', await until(page, () => window.__hum.state().falls === 1));
  await until(page, () => window.__hum.state().down === null);
  const drain = (flag) => page.evaluate((flag) => new Promise((res) => { const h = window.__hum; h.teleport(1.2, 54, 0); if (flag) h.perk(flag); h.set({ grip: 0.9, flashOn: false }); const g0 = h.state().gt; let a = null; (function poll() { const b = h.state(); if (!a && b.gt - g0 > 4) a = b; a && b.gt - a.gt > 2 ? res((a.grip - b.grip) / (b.gt - a.gt)) : setTimeout(poll, 50); })(); }), flag); // 4 s first, for the light level to settle
  const d0 = await drain(null), d1 = await drain('dark');
  check('Dark Adapt slows the drain by about a third', d0 > 0 && d1 / d0 > 0.55 && d1 / d0 < 0.88, [d0, d1]);
  await browser.close();
  const re = realErrors(errors);
  console.log('pageerrors:', JSON.stringify(re));
  if (failures || re.length) { console.log(failures + ' failed'); process.exit(1); }
  console.log('all checks passed');
})();
