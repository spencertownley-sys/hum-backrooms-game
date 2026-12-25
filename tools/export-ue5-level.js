// Writes docs/ue5/level0.json: Level 0 exactly as the game builds it, already converted to Unreal's units and axes,
// so an Unreal session can place everything without reading index.html.
// Run (from the repo root, same setup as the tests): node tools/export-ue5-level.js
// Re-run after the layout changes (new put() lines, or owner's edits merged into LAYOUT).
//
// Axes. Game (three.js): metres, y up, right-handed. Unreal: centimetres, Z up, left-handed.
//   Unreal X = game x * 100,  Unreal Y = game z * 100,  Unreal Z = game y * 100
// That should be the same swap Unreal's glTF importer makes; the brief has the Unreal session prove it on four pieces first.
// A game rotation quaternion (x,y,z,w) becomes Unreal (-x,-z,-y,w); a turn of ry radians about the game's y becomes Unreal yaw -ry.
const { launch, realErrors, root, path } = require('../tests/_harness');
const fs = require('fs');

const NAMES = { 1: 'Wake room', 2: 'Cubicle farm', 3: 'Break room', 4: 'Dark wing', 5: 'Server room', 6: 'Stairwell', 7: 'Hub corridor', 8: 'Flooded room' };
const LAMP = ['steady', 'buzzy', 'dying'];
const r1 = (v) => Math.round(v * 10) / 10, r4 = (v) => Math.round(v * 1e4) / 1e4;
const cm = (x, y, z) => [r1(x * 100), r1(z * 100), r1(y * 100)]; // game (x,y,z) metres -> Unreal [X,Y,Z] cm
const size = (sx, sy, sz) => [r1(sx * 100), r1(sz * 100), r1(sy * 100)];

function decompose(e) { // column-major 4x4 = T * R * S -> Unreal location, quaternion, scale
  const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
  const m = [e[0] / sx, e[1] / sx, e[2] / sx, e[4] / sy, e[5] / sy, e[6] / sy, e[8] / sz, e[9] / sz, e[10] / sz]; // columns
  const m00 = m[0], m10 = m[1], m20 = m[2], m01 = m[3], m11 = m[4], m21 = m[5], m02 = m[6], m12 = m[7], m22 = m[8], tr = m00 + m11 + m22;
  let x, y, z, w, s;
  if (tr > 0) { s = 0.5 / Math.sqrt(tr + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return { loc: cm(e[12], e[13], e[14]), quat: [r4(-x), r4(-z), r4(-y), r4(w)], scale: [r4(sx), r4(sz), r4(sy)] };
}

(async () => {
  const { browser, page, errors } = await launch();
  await page.goto('http://hum.local/index.html?nointro&seed=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hum && __hum.furniture.ready, null, { timeout: 60000 });
  const g = await page.evaluate(() => {
    const H = __hum, S = H.S, out = { S, LW: H.LW, LH: H.LH, layout: H.layout(), cells: [], walls: [], items: [], stair: H.stairCell };
    for (let i = 0; i < H.LW; i++) for (let j = 0; j < H.LH; j++) { const z = H.zoneAt(i, j); if (z) out.cells.push([i, j, z]); const it = H.itemAt(i, j); if (it && !it.gone) out.items.push({ type: it.type, x: it.x, z: it.z, y: it.y || 0, page: it.type === 'note' ? it.id : undefined }); }
    for (let i = -1; i < H.LW; i++) for (let j = -1; j < H.LH; j++) {
      if (H.wallEast(i, j)) out.walls.push([(i + 1) * S, (j + 0.5) * S, 0.2, S + 0.2]);
      if (H.wallNorth(i, j)) out.walls.push([(i + 0.5) * S, (j + 1) * S, S + 0.2, 0.2]);
    }
    return out;
  });
  await browser.close();
  if (realErrors(errors).length) { console.error(realErrors(errors)); process.exit(1); }

  const L = g.layout, S = g.S, H = L.H, html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const ZR = JSON.parse(/var ZR=(\[\[.*?\]\]);/.exec(html)[1]);
  const sizes = {};
  const props = L.models.map((m) => {
    const d = decompose(m.mx), o = m.o, tilt = !!(o.rx || o.rz);
    sizes[m.n] = size(m.size[0], m.size[1], m.size[2]);
    return { mesh: m.n, loc: d.loc, quat: d.quat, yaw: tilt ? undefined : r1(-m.ry * 180 / Math.PI), scale: d.scale.some((v) => Math.abs(v - 1) > 1e-3) ? d.scale : undefined,
      collide: !o.ghost, heap: o.heap ? true : undefined, lit: o.lit ? true : undefined, story: o.lock || undefined };
  });
  const sx0 = g.stair.i * S, sz0 = g.stair.j * S, sx1 = sx0 + S, sz1 = sz0 + S, sxc = sx0 + S / 2, szc = sz0 + S / 2;
  const box = (name, cx, cy, cz, w, h, d, extra) => Object.assign({ name, loc: cm(cx, cy, cz), size: size(w, h, d) }, extra || {});
  const out = {
    about: 'Hum, Level 0 (the Offices), exported from the browser game by tools/export-ue5-level.js. Do not edit by hand; re-run the tool.',
    units: 'Unreal: centimetres, Z up. Every loc is [X,Y,Z]; every size is the full [X,Y,Z] extent of a box centred on loc. X = game x*100, Y = game z*100, Z = game y*100.',
    rotation: 'quat is [x,y,z,w] for unreal.Quat. yaw (degrees) is given too when the piece is only turned, not tipped.',
    bounds: { size: size(g.LW * S, H, g.LH * S), cell: S * 100, ceiling_height: H * 100 },
    player: { start: cm(L.start.x, 0, L.start.z), start_yaw: r1(Math.atan2(-Math.cos(L.start.yaw), -Math.sin(L.start.yaw)) * 180 / Math.PI), facing: 'east (+X), down the hub corridor', eye_height: 170, walk_speed: 160, crouch_speed: 80, crouch_eye_height: 92, no_run: true, no_jump: true },
    zones: ZR.map((r) => ({ id: r[0], name: NAMES[r[0]], min: cm(r[1] * S, 0, r[2] * S), max: cm((r[3] + 1) * S, H, (r[4] + 1) * S) })),
    doors: 'Openings are a whole 4 m cell edge wide and full height (no door leaves), except the stairwell door. They are simply the gaps in walls[].',
    walls: g.walls.map((w) => ({ loc: cm(w[0], H / 2, w[1]), size: size(w[2], H, w[3]) })),
    trim: { skirting: { height: 10, proud_of_wall: 1.4, colour: '#3a2c16' }, ceiling_angle: { height: 2.2, proud_of_wall: 2.2, colour: '#b8b092' } },
    ceiling_grid: { tile: r1(L.TILE * 100), note: 'Mineral-fibre tiles in a grid that starts at X=0,Y=0. Lamps replace two tiles side by side.' },
    lamps: L.lamps.map((l) => ({ loc: cm((l.i + 0.5) * S + (l.turned ? L.TILE / 2 : 0), H, (l.j + 0.5) * S + (l.turned ? 0 : L.TILE / 2)),
      size: l.turned ? size(L.TILE - 0.03, 0.024, L.TILE * 2 - 0.03) : size(L.TILE * 2 - 0.03, 0.024, L.TILE - 0.03), zone: NAMES[g.cells.find((c) => c[0] === l.i && c[1] === l.j)[2]],
      behaviour: LAMP[l.type], off_until_fuse: l.fuse || undefined })),
    stairwell: {
      note: 'A concrete box one cell big at the east end of the hub. Steel door on its west face, shut until the fuse is fitted. For the look test leave it shut.',
      concrete: [box('east wall', sx1, H / 2, szc, 0.4, H, S + 0.4), box('south wall', sxc, H / 2, sz1, S + 0.4, H, 0.4), box('north wall', sxc, H / 2, sz0, S + 0.4, H, 0.4),
        box('door jamb north', sx0, H / 2, sz0 + 0.5, 0.4, H, 1.0), box('door jamb south', sx0, H / 2, sz1 - 0.5, 0.4, H, 1.0), box('lintel', sx0, 2.8, szc, 0.4, 0.4, 2.0)],
      door: box('steel door', sx0 - 0.02, 1.3, szc, 0.12, 2.6, 2.0),
      sign: box('green lit sign reading STAIRS, facing west', sx0 - 0.206, 2.8, szc, 0.01, 0.375, 1.5, { colours: ['#66ffa8', '#04120a'] }),
      status_lamp: box('small red lamp on the south jamb', sx0 - 0.21, 1.8, sz1 - 0.5, 0.05, 0.22, 0.22, { colour: '#ff3020' })
    },
    water: box('ankle-deep still water filling the flooded room', 6, 0.07, 46, 11.6, 0.001, 19.6, { colour: '#14201f', opacity: 0.72, roughness: 0.04 }),
    exit_sign: box('green lit sign reading EXIT on the flooded room south wall, facing north. It points at a blank wall.', 6, 2.45, 55.78, 0.9, 0.34, 0.01, { colours: ['#5dff9a', '#021a0a'] }),
    story_spots: { phone: cm(L.phone.x, 0.9, L.phone.z), breaker_panel: cm(L.panel.x, 1.1, L.panel.z) },
    pickups: g.items.map((it) => ({ type: { batt: 'battery cell', water: 'almond water', note: 'page', fuse: 'fuse' }[it.type] || it.type, mesh: { batt: 'cell', water: 'bottle', fuse: 'fuse' }[it.type], loc: cm(it.x, it.y, it.z) })),
    mesh_sizes: sizes,
    props
  };
  const dir = path.join(root, 'docs/ue5'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'level0.json'), JSON.stringify(out, null, 1).replace(/\[\n\s+(-?[\d.e-]+),\n\s+(-?[\d.e-]+),\n\s+(-?[\d.e-]+)(?:,\n\s+(-?[\d.e-]+))?\n\s+\]/g, (m, a, b, c, d) => '[' + [a, b, c].concat(d === undefined ? [] : [d]).join(', ') + ']') + '\n');
  console.log('walls', out.walls.length, 'lamps', out.lamps.length, 'props', props.length, 'meshes', Object.keys(sizes).length, 'pickups', out.pickups.length);
})();
