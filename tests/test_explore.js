// Headless test for explore.html, the walkable blockout of all six levels.
// Run: node tests/test_explore.js            (all levels)
//      node tests/test_explore.js 3          (one level; used to run the levels side by side)
// Pass condition: ends with "all checks passed".
const { launch, realErrors } = require('./_harness');

(async () => {
  const only = process.argv[2] === undefined ? null : +process.argv[2];
  const { browser, page, errors } = await launch();
  let failed = 0;
  const check = (name, ok, info) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (info === undefined ? '' : '  ' + JSON.stringify(info))); if (!ok) failed++; };

  await page.goto('http://hum.local/explore.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ex, null, { timeout: 30000 });
  check('menu lists six levels', await page.evaluate(() => document.querySelectorAll('#levels button').length) === 6);

  const names = ['Offices', 'Garage', 'Pipe Halls', 'Pool Halls', 'Hotel', 'Mall'];
  for (let n = 0; n < 6; n++) {
    if (only !== null && only !== n) continue;
    const r = await page.evaluate((n) => { __ex.load(n); const reach = __ex.reach(); __ex.tick(0.05, 2); return { reach, s: __ex.state(), hud: document.getElementById('h-lv').textContent }; }, n);
    await page.waitForTimeout(400); // let a frame draw so the triangle count is real
    const s = await page.evaluate(() => __ex.state());
    check(`L${n} loads and is named`, s.level === n && r.hud.includes(names[n]), r.hud);
    check(`L${n} every goal and the way down can be walked to`, r.reach.pins.length > 0 && r.reach.pins.every(Boolean), r.reach.pins);
    check(`L${n} every pickup can be walked to`, r.reach.items.every(Boolean), r.reach.items);
    check(`L${n} has light`, s.lamps > 0, s.lamps);
    check(`L${n} is cheap to draw`, s.tris > 500 && s.tris < 120000 && s.calls < 90, { tris: s.tris, calls: s.calls });
    check(`L${n} starts in a named room, not inside anything`, !!s.room && await page.evaluate(() => !__ex.blocked(__ex.P.x, __ex.P.z)), s.room);

    // the way down leads to the next level
    const next = await page.evaluate(() => { const e = __ex.exit(); __ex.tp(e[0] - 0.3, e[1]); __ex.dry(); __ex.tick(0.05, 3); return __ex.state().near; });
    check(`L${n} standing at the way down is noticed`, next);
    await page.evaluate(() => document.getElementById('card').style.display = 'none');
    await page.evaluate(() => __ex.play());
    await page.keyboard.press('Enter');
    check(`L${n} Enter goes to level ${(n + 1) % 6}`, await page.evaluate(() => __ex.state().level) === (n + 1) % 6);
  }

  if (only === null || only === 0) { // real keys move you, walls stop you, figures leave
    await page.evaluate(() => { __ex.load(0); __ex.play(); });
    const a = await page.evaluate(() => __ex.state());
    await page.keyboard.down('KeyW');
    await page.waitForFunction((x) => Math.abs(__ex.state().x - x) > 0.5, a.x, { timeout: 60000 });
    await page.keyboard.up('KeyW');
    check('W walks forward', true);
    const stuck = await page.evaluate(() => { __ex.tp(6, 27, 1.57); __ex.keys.KeyW = true; __ex.tick(0.05, 400); __ex.keys.KeyW = false; return __ex.state(); });
    check('a wall stops you', stuck.x > 0.2 && stuck.x < 1, stuck.x);
    const f = await page.evaluate(() => { const b = __ex.state().figs; __ex.tp(38.4, 12, 0); __ex.tick(0.05, 2); return [b, __ex.state().figs]; });
    check('a figure leaves when you come close', f[1] === f[0] - 1, f);
    await page.keyboard.press('KeyM');
    check('M hides the map', await page.evaluate(() => document.getElementById('mini').style.display) === 'none');
    await page.keyboard.press('Escape');
    check('Esc opens the menu', await page.evaluate(() => !__ex.state().playing && !document.getElementById('card').hidden));
  }
  if (only === null || only === 3) { // the pool drains one valve at a time
    const p = await page.evaluate(() => {
      __ex.load(3); const out = []; const deep = () => [__ex.blocked(22.5, 30), __ex.blocked(24, 30), __ex.blocked(25.7, 30), __ex.blocked(27.3, 30), __ex.blocked(32, 30)];
      out.push(deep());
      [[3.6, 6.4], [60.4, 6.4], [60.4, 53.6], [3.6, 53.6]].forEach((v) => { __ex.tp(v[0], v[1]); __ex.tick(0.05, 2); out.push(deep()); });
      return { out, s: __ex.state() };
    });
    check('pool: one more step opens with each valve', JSON.stringify(p.out.map((d) => d.filter((b) => !b).length)) === '[1,2,3,4,5]', p.out.map((d) => d.filter((b) => !b).length));
    check('pool: four valves counted and all goals done', p.s.valves === 4 && p.s.pins.slice(0, 4).every(Boolean), p.s.pins);
  }
  if (only === null || only === 4) { // hotel door numbers
    const h = await page.evaluate(() => { __ex.load(4); const a = __ex.state().plaques.slice(); __ex.tp(5, 30, 1.57); for (let k = 0; k < 40; k++) __ex.tick(0.05, 30); return [a, __ex.state().plaques]; });
    check('hotel: one door says 000 and one says LINEN', h[0].filter((t) => t === '000').length === 1 && h[0].includes('LINEN'), h[0].length);
    check('hotel: numbers change behind your back, 000 does not', h[0].some((t, k) => t !== h[1][k]) && h[1].filter((t) => t === '000').length === 1);
  }

  const errs = realErrors(errors);
  check('no page errors', errs.length === 0, errs);
  await browser.close();
  console.log(failed ? failed + ' checks FAILED' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})();
