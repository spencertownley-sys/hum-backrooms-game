// Headless smoke test for index.html.
// Setup: npm i -D playwright && npx playwright install chromium
// Run:   node tests/test_hum.js
// Pass condition: prints "overlay hidden? true" and "pageerrors: []".
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto('file://' + path.join(root, 'index.html'), { waitUntil: 'load' });
  await page.waitForTimeout(3000); // let three.js load from CDN and the first frames render
  await page.screenshot({ path: path.join(__dirname, 'shot-menu.png') });

  await page.click('#enter');
  await page.waitForTimeout(800);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4000);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: path.join(__dirname, 'shot-walk.png') });

  console.log('overlay hidden?', await page.evaluate(() => document.getElementById('overlay').hidden));
  console.log('pageerrors:', JSON.stringify(errors.filter(e => !e.includes('Failed to load resource')), null, 1));
  await browser.close();
  process.exit(errors.some(e => e.startsWith('pageerror')) ? 1 : 0);
})();
