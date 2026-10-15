'use strict';
// Renders a satori element tree to a PNG (resvg). Fonts are the site's own
// (Anton + JetBrains Mono, OFL — licences next to the files).
const fs = require('fs');
const path = require('path');

let fonts = null;
function loadFonts() {
  if (fonts) return fonts;
  const dir = path.join(__dirname, 'assets', 'fonts');
  const read = (f) => fs.readFileSync(path.join(dir, f));
  fonts = [
    { name: 'Anton', data: read('Anton-Regular.ttf'), weight: 400, style: 'normal' },
    { name: 'JetBrains Mono', data: read('JetBrainsMono-Regular.ttf'), weight: 400, style: 'normal' },
    { name: 'JetBrains Mono', data: read('JetBrainsMono-Bold.ttf'), weight: 700, style: 'normal' },
  ];
  return fonts;
}

/** satori tree → PNG bytes (1200×630). */
async function renderPng(tree, width = 1200, height = 630) {
  const satori = require('satori').default || require('satori');
  const { Resvg } = require('@resvg/resvg-js');
  const svg = await satori(tree, { width, height, fonts: loadFonts() });
  return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
}

module.exports = { renderPng };
