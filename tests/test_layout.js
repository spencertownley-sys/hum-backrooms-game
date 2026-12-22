// Headless test for the layout editor. Run: node tests/test_layout.js
// Uses real mouse and key input; checks the placements the game itself reads.
const { launch, realErrors } = require('./_harness');
let failures = 0;
function check(name, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failures++; }

(async () => {
  const { browser, page, errors } = await launch();
  page.setDefaultTimeout(40000);
  await page.setViewportSize({ width: 960, height: 540 });
  const open = async () => { await page.goto('http://hum.local/index.html?nointro&edit'); await page.waitForFunction(() => window.__hum && __hum.edit.isReady()); };
  const entry = (id) => page.evaluate((id) => __hum.entry(id), id);
  const at = (id) => page.evaluate((id) => __hum.edit.screen(id), id);
  const count = () => page.evaluate(() => Object.keys(__hum.edit.edits()).length);
  const look = (x, z, d) => page.evaluate(([x, z, d]) => __hum.edit.go(x, z, d), [x, z, d]);
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const drag = async (a, dx, dy) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); for (let k = 1; k <= 5; k++) await page.mouse.move(a.x + dx * k / 5, a.y + dy * k / 5); await settle(); await page.mouse.up(); await settle(); };
  const solid = (x, z) => page.evaluate(([x, z]) => __hum.pointBlocked(x, z), [x, z]);

  await open();
  check('opens with no changes and everything reachable', (await count()) === 0 && (await page.evaluate(() => __hum.edit.blocked().length)) === 0);

  // --- drag a desk: its monitor comes along, collision follows ---
  const desk = 'desk@34,12', crt = 'crt@34,12';
  await look(31, 12, 12); await settle();
  const d0 = await entry(desk), c0 = await entry(crt);
  let p = await at(desk);
  await drag({ x: p.x, y: p.y + 6 }, -90, 0);
  const d1 = await entry(desk), c1 = await entry(crt);
  const sel = await page.evaluate(() => __hum.edit.selected());
  check('dragging moves the desk', sel[0] === desk && d1.x < d0.x - 0.5, { sel, from: d0.x, to: d1.x });
  check('the monitor on it moves with it', Math.abs((c1.x - c0.x) - (d1.x - d0.x)) < 0.002 && c1.y === c0.y, { crt: c1.x - c0.x, desk: d1.x - d0.x });
  check('collision follows the desk', !(await solid(d0.x + 0.2, d0.z)) && (await solid(d1.x, d1.z)));

  // --- turn, undo, redo ---
  await page.keyboard.press('KeyQ');
  check('Q turns the selection by 15 degrees', Math.abs((await entry(desk)).ry - d1.ry - Math.PI / 12) < 0.002);
  await page.keyboard.press('Control+KeyZ'); await page.keyboard.press('Control+KeyZ');
  check('undo twice puts it back exactly', (await count()) === 0 && (await entry(desk)).x === d0.x);
  await page.keyboard.press('Control+Shift+KeyZ');
  check('redo moves it again', (await entry(desk)).x === d1.x);

  // --- remove and bring back ---
  await look(20, 48, 12); await settle();
  p = await at('coffee@18.2,48'); await page.mouse.click(p.x, p.y);
  await page.keyboard.press('Delete');
  check('Delete removes the coffee table and its collision', (await entry('coffee@18.2,48')).gone && !(await solid(18.2, 48)));
  await page.click('#ed-gone summary'); await page.click('#ed-gonelist button');
  check('it can be brought back from the list of removed things', !(await entry('coffee@18.2,48')).gone && (await solid(18.2, 48)));

  // --- story items ---
  await look(14, 41, 9); await settle();
  p = await at('wallphone@12.165,41'); await page.mouse.click(p.x, p.y); await page.keyboard.press('Delete');
  check('the phone is locked and says why', !(await entry('wallphone@12.165,41')).gone && /story/.test(await page.textContent('#ed-msg')));
  await look(53, 7, 9); await settle();
  p = await at('fuse@53,6.5'); await page.mouse.click(p.x, p.y); await page.keyboard.press('Delete');
  check('the fuse cannot be removed', !(await entry('fuse@53,6.5')).gone && (await page.evaluate(() => __hum.edit.selected()[0])) === 'fuse@53,6.5');
  await drag(p, 60, 40);
  const f1 = await entry('fuse@53,6.5');
  check('the fuse can be moved, and the pickup itself moves', f1.x > 53.2 && (await page.evaluate(() => __hum.itemAt(13, 1).x)) === f1.x, f1);

  // --- the pile ---
  await look(24, 13.5, 14); await settle();
  p = await at('dining@23.95,13.5'); await page.mouse.click(p.x, p.y); await page.click('#ed-pile');
  const pile = await page.evaluate(() => __hum.edit.selected().length);
  for (let k = 0; k < 4; k++) await page.keyboard.press('Shift+ArrowRight');
  check('the whole pile can be moved, with its collision', pile > 20 && (await solid(28, 13.5)) && !(await solid(22, 13.5)), pile);

  // --- blocking the way is reported ---
  // (written as a saved layout, with some values the game must refuse)
  const n0 = await count();
  await page.evaluate(() => localStorage.setItem('hum.layout.level0', JSON.stringify(Object.assign(__hum.edit.edits(), { 'chester@30,31.3': [59.2, 30, 1.5708, 0], 'bogus@1,1': [1, 1, 0, 0], 'fridge@12.52,49.3': [900, 900, 0, 0], 'fuse@53,6.5': 0 }))));

  // --- saved layout is applied when the page loads again ---
  await open();
  const d2 = await entry(desk);
  check('the layout is still there after a reload', d2.x === d1.x && (await count()) >= n0, { before: n0, after: await count() });
  check('nonsense and forbidden saved values are ignored', (await entry('fridge@12.52,49.3')).x === 12.52 && !(await entry('fuse@53,6.5')).gone);
  const bl = await page.evaluate(() => [__hum.edit.blocked(), document.getElementById('ed-warn').hidden]);
  check('a blocked stairwell is reported', bl[0].indexOf('The stairwell') >= 0 && !bl[1], bl);

  // --- copy, reset ---
  await page.click('#ed-copy');
  const txt = await page.inputValue('#ed-text');
  check('Copy changes gives the full list as text', Object.keys(JSON.parse(txt.slice(txt.indexOf('{')))).length === (await count()));
  await page.click('#ed-reset');
  check('Reset puts everything back', (await count()) === 0 && (await page.evaluate(() => __hum.edit.blocked().length)) === 0);

  // --- into the game and back ---
  await look(20, 44, 20);
  await page.click('#ed-walk'); await page.waitForFunction(() => __hum.state().gt > 0.3);
  const g = await page.evaluate(() => ({ s: __hum.state().pos, on: __hum.edit.isOn(), h: document.getElementById('edit').hidden }));
  check('Walk around here starts the game at that spot', !g.on && g.h && Math.hypot(g.s.x - 20, g.s.z - 44) < 3, g);
  check('no page errors', realErrors(errors).length === 0, realErrors(errors));
  console.log(failures ? failures + ' checks failed' : 'all checks passed');
  await browser.close(); process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
