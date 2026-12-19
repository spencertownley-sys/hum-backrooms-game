// Headless test for Phase 1a (Level 0 playable). Run: node tests/test_phase1a.js
// Drives the game through window.__hum. Ends with "pageerrors: []" and exit code 0 when everything passes.
const { launch, realErrors, root, path } = require('./_harness');

let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!ok) failures++;
}
const st = (page) => page.evaluate(() => window.__hum.state());
// Software GL runs the game at a few fps and the game clock only advances in frames, so every wait is on game state.
const gameWait = (page, sec) => page.evaluate((sec) => new Promise((res) => {
  const g0 = window.__hum.state().gt;
  (function poll() { window.__hum.state().gt - g0 >= sec ? res() : setTimeout(poll, 30); })();
}), sec);
const until = (page, fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms || 90000, polling: 50 }).then(() => true, () => false);

(async () => {
  const { browser, page, errors } = await launch();
  await page.goto('file://' + path.join(root, 'index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hum, null, { timeout: 15000 });
  await page.click('#enter');
  await page.waitForTimeout(600);
  // keep the director out of the way except where a test turns it on
  await page.evaluate(() => { window.__hum.dir.graceUntil = 1e9; });

  // --- 1. stats and diegetic signals ---
  let s = await st(page);
  check('starts at full Grip and Hydration', s.grip === 1 && s.hydration > 0.99);
  await page.evaluate(() => window.__hum.set({ grip: 0.2, hydration: 0.1 }));
  await page.waitForTimeout(500);
  const pulse = await page.evaluate(() => parseFloat(document.getElementById('pulse').style.opacity));
  check('screen pulse shows at low Grip', pulse > 0.05, pulse);
  const grainOp = await page.evaluate(() => parseFloat(document.getElementById('grain').style.opacity));
  check('grain thickens when dry', grainOp > 0.1, grainOp);
  const hudText = await page.evaluate(() => document.getElementById('hud').textContent + document.getElementById('caption').textContent);
  check('no stat numbers on the HUD', !/\d+\s*%/.test(hudText));
  await page.evaluate(() => window.__hum.set({ grip: 1, hydration: 1 }));

  // --- 3. notes: the fixed first page sits in the starting corridor ---
  await page.evaluate(() => window.__hum.teleport(16, 2, -Math.PI / 2));
  await page.keyboard.down('KeyW');
  await until(page, () => window.__hum.state().notes.length > 0);
  await page.keyboard.up('KeyW');
  s = await st(page);
  check('walking the corridor picks up page 0', s.notes.includes(0), s.notes);
  const cardVisible = await page.evaluate(() => document.getElementById('notecard').style.opacity === '1');
  check('page text is shown', cardVisible);

  // --- 4. writing restores Grip, only with credit, and ends on movement ---
  await page.evaluate(() => window.__hum.set({ grip: 0.5 }));
  await page.keyboard.press('KeyN');
  await gameWait(page, 1);
  s = await st(page);
  check('writing is active and Grip rises', s.writing && s.grip > 0.5, { writing: s.writing, grip: s.grip });
  await page.keyboard.down('KeyW'); await until(page, () => !window.__hum.state().writing, null, 20000); await page.keyboard.up('KeyW');
  s = await st(page);
  check('moving stops writing', !s.writing);
  // credit runs out: spend it, then pressing N does nothing
  let before = (await st(page)).writeCredit;
  await page.keyboard.press('KeyN'); await until(page, () => !window.__hum.state().writing && window.__hum.state().writeCredit < 0.01);
  s = await st(page);
  check('credit is spent and writing ends by itself', !s.writing && s.writeCredit < before && s.writeCredit < 0.01, { credit: s.writeCredit });
  await page.keyboard.press('KeyN'); await page.waitForTimeout(200);
  check('no credit: N does not start writing', !(await st(page)).writing);

  // --- 5. the stairwell is locked until three pages ---
  const sc = await page.evaluate(() => window.__hum.stairCell);
  await page.evaluate((c) => window.__hum.teleport(c.x0 - 10, c.zc, -Math.PI / 2), sc);
  await page.keyboard.down('KeyW'); await until(page, (x0) => window.__hum.state().pos.x > x0 - 1.0, sc.x0, 120000); await gameWait(page, 1); await page.keyboard.up('KeyW');
  s = await st(page);
  check('locked door blocks the player', s.pos.x < sc.x0 && !s.stair.unlocked && s.stair.open === 0, { x: s.pos.x, door: sc.x0 });
  const lockedMsg = await page.evaluate(() => document.getElementById('caption').textContent);
  check('locked door explains itself', /bolted/i.test(lockedMsg), lockedMsg);
  await page.evaluate(() => { window.__hum.collectNote(1); window.__hum.collectNote(2); });
  s = await st(page);
  check('three pages unlock it', s.notes.length === 3 && s.stair.unlocked, s.notes);
  await page.evaluate((c) => window.__hum.teleport(c.x0 - 10, c.zc, -Math.PI / 2), sc);
  await page.keyboard.down('KeyW');
  await until(page, () => window.__hum.state().exited, null, 120000);
  await page.keyboard.up('KeyW');
  s = await st(page);
  check('walking through the open door triggers the exit', s.exited, { x: s.pos.x, open: s.stair.open });
  check('exit card is shown', await until(page, () => !document.getElementById('exit').hidden, null, 15000));
  await page.click('#exit-back');
  await gameWait(page, 0.3);
  check('Back to the hall resumes play', !(await st(page)).exited);

  // --- 6. Occupant: one state per trigger, through the director, dwell time ---
  await page.evaluate(() => { const h = window.__hum; h.teleport(2, 2, -Math.PI / 2); h.dir.graceUntil = 0; h.dir.budget = 6; h.dir.quietUntil = 0; h.dir.nextAmbient = 0; h.dir.ambientSince = 0;
    h.occ.state = 0; h.occ.interest = 1; h.occ.nextUp = 0; h.occ.x = 40; h.occ.z = 2; });
  await until(page, () => window.__hum.state().occ.state >= 1, null, 20000);
  s = await st(page);
  check('maxed interest moves Dormant -> Curious, not further', s.occ.state === 1, s.occ);
  await gameWait(page, 2);
  s = await st(page);
  check('dwell time holds it at Curious', s.occ.state === 1, s.occ);
  await page.evaluate(() => { window.__hum.occ.nextUp = 0; window.__hum.occ.interest = 1; window.__hum.dir.budget = 6; });
  await until(page, () => window.__hum.state().occ.state >= 2, null, 20000);
  s = await st(page);
  check('next trigger moves it to Stalking', s.occ.state === 2, s.occ);
  // without budget, it cannot step up
  await page.evaluate(() => { const h = window.__hum; h.occ.state = 1; h.occ.interest = 0.9; h.occ.nextUp = 0; h.dir.budget = 0; h.dir.quietUntil = 0; });
  await gameWait(page, 1);
  s = await st(page);
  check('no budget: the Occupant cannot escalate', s.occ.state === 1, s.occ);
  // noise raises interest from Dormant
  await page.evaluate(() => { const h = window.__hum; h.occ.state = 0; h.occ.interest = 0; h.occ.x = h.state().pos.x + 8; h.occ.z = h.state().pos.z; h.dir.graceUntil = 1e9; });
  await page.keyboard.down('KeyD'); await gameWait(page, 3); await page.keyboard.up('KeyD');
  s = await st(page);
  check('footsteps nearby raise interest', s.occ.interest > 0.02 || s.occ.state > 0, s.occ);

  // --- 7. director: 90s quiet after every scare, ambient before threat, budget never negative ---
  const sim = await page.evaluate(() => {
    const h = window.__hum, d = h.dir;
    d.graceUntil = 0; d.budget = 6; d.quietUntil = 0; d.nextAmbient = 0; d.ambientSince = 0; d.log.length = 0;
    h.occ.interest = 0; h.occ.state = 0;
    let minBudget = 99;
    const gtStart = h.state().gt;
    for (let k = 0; k < 24; k++) { h.simDirector(30); minBudget = Math.min(minBudget, d.budget); h.occ.interest = 0; }
    return { log: d.log.slice().reverse(), minBudget, secs: h.state().gt - gtStart };
  });
  const parse = (l) => ({ t: parseInt(l, 10), scare: /scare:/.test(l), text: l });
  const evs = sim.log.map(parse);
  const scares = evs.filter((e) => e.scare);
  let gapOK = true, seqOK = true, sinceScare = 99;
  for (let k = 1; k < scares.length; k++) if (scares[k].t - scares[k - 1].t < 89) gapOK = false;
  evs.forEach((e) => { if (e.scare) { if (/figure|blackout/.test(e.text) && sinceScare < 2) seqOK = false; sinceScare = 0; } else sinceScare++; });
  check('director produced events over 12 simulated minutes', evs.length >= 8, { events: evs.length, scares: scares.length });
  check('every scare is at least 90s after the previous one', gapOK && scares.length >= 2, scares.map((e) => e.t));
  check('director scares follow at least 2 ambient events', seqOK);
  check('budget never goes negative', sim.minBudget >= -1e-6, sim.minBudget);
  const graceCheck = await page.evaluate(() => { const h = window.__hum; h.dir.graceUntil = h.state().gt + 60; h.dir.log.length = 0; h.dir.budget = 6; h.simDirector(50); return h.dir.log.length; });
  check('nothing fires during the opening grace period', graceCheck === 0, graceCheck);

  // --- 8. safe mode: the pulse is steady, no per-beat change ---
  await page.evaluate(() => { const h = window.__hum; h.settings.safe = true; h.set({ grip: 0.1 }); });
  const samples = [];
  for (let k = 0; k < 8; k++) { samples.push(await page.evaluate(() => parseFloat(document.getElementById('pulse').style.opacity))); await gameWait(page, 0.1); }
  const spread = Math.max(...samples) - Math.min(...samples);
  check('safe mode: pulse does not beat', spread < 0.05, { spread });

  // --- 9. pause card shows exact numbers ---
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(800);
  const card = await page.evaluate(() => ({ g: document.getElementById('s-grip').textContent, h: document.getElementById('s-hyd').textContent, c: document.getElementById('s-chg').textContent, nb: document.querySelectorAll('#nb li').length, dbg: document.getElementById('dbgtxt').textContent }));
  check('pause card shows exact stats and notebook', /%$/.test(card.g) && /%$/.test(card.h) && /%$/.test(card.c) && card.nb === 3, card);
  await page.screenshot({ path: path.join(__dirname, 'shot-pause.png') });

  const errs = realErrors(errors);
  console.log('pageerrors:', JSON.stringify(errs, null, 1));
  console.log(failures ? failures + ' check(s) FAILED' : 'all checks passed');
  await browser.close();
  process.exit(failures || errs.some((e) => e.startsWith('pageerror')) ? 1 : 0);
})();
