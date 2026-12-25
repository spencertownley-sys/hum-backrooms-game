// Shared by the headless tests. If a local three r128 build is available (THREE_JS env var, or
// node_modules/three/build/three.min.js after `npm i -D three@0.128.0`), it is served in place of the CDN copy
// so the tests also run offline. Otherwise the page loads Three.js from cdnjs as normal.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..');

async function launch() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const local = process.env.THREE_JS || path.join(root, 'node_modules/three/build/three.min.js');
  if (fs.existsSync(local)) {
    await page.route('**/three.min.js', (r) => r.fulfill({ path: local, contentType: 'application/javascript' }));
  }
  // The repo at http://hum.local/, because browsers refuse fetch() (the furniture models) from file://.
  const types = { '.html': 'text/html; charset=utf-8', '.mp4': 'video/mp4', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
  await page.route('http://hum.local/**', (r) => {
    const f = path.join(root, decodeURIComponent(new URL(r.request().url()).pathname));
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: types[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  await page.route('**/fonts.googleapis.com/**', (r) => r.abort());
  return { browser, page, errors };
}

function realErrors(errors) {
  return errors.filter((e) => !e.includes('Failed to load resource') && !e.includes('ERR_FAILED'));
}

module.exports = { launch, realErrors, root, path };
