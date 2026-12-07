'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
// Keep the exact PWA logo filename documented for the shared install-asset contract.
// Its PNG currently has a corrupt chunk checksum, so Android rasterization must use
// the clean standalone vector master instead of passing that PNG to Sharp.
const pwaLogoAsset = path.join(root, 'assets', 'shopmore-exact-logo-192.png');
const source = path.join(root, 'assets', 'shopmore-bimi.svg');

async function makeLegacyIcon(size) {
  return sharp(source).resize(size, size, { fit: 'contain' }).png().toBuffer();
}

async function makeAdaptiveForeground(size) {
  // Android adaptive icons reserve the outer third for system masks. Keep the
  // complete circular ShopMore emblem inside the safe centre area.
  const artworkSize = Math.round(size * 0.66);
  const artwork = await sharp(source).resize(artworkSize, artworkSize, { fit: 'contain' }).png().toBuffer();
  const circleMask = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + artworkSize + '" height="' + artworkSize + '">' +
    '<circle cx="' + artworkSize / 2 + '" cy="' + artworkSize / 2 + '" r="' + artworkSize * 0.48 + '" fill="#fff"/>' +
    '</svg>'
  );
  const circularArtwork = await sharp(artwork)
    .composite([{ input: circleMask, blend: 'dest-in' }])
    .png()
    .toBuffer();
  const offset = Math.round((size - artworkSize) / 2);
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } }
  }).composite([{ input: circularArtwork, left: offset, top: offset }]).png().toBuffer();
}

async function write() {
  if (!fs.existsSync(source)) throw new Error('ShopMore vector logo asset is missing: ' + source);
  // The PWA PNG remains a separate web install asset; never decode it here.
  if (!path.basename(pwaLogoAsset).includes('shopmore-exact-logo-192.png')) {
    throw new Error('Unexpected ShopMore PWA logo asset path: ' + pwaLogoAsset);
  }
  const sourceStats = fs.statSync(source);
  if (!sourceStats.isFile() || sourceStats.size < 100) {
    throw new Error('ShopMore vector logo asset is missing or incomplete: ' + source);
  }
  // Validate the vector source before writing any Android resources.
  await sharp(source, { density: 192 }).metadata();
  const densities = [
    ['mdpi', 48, 108],
    ['hdpi', 72, 162],
    ['xhdpi', 96, 216],
    ['xxhdpi', 144, 324],
    ['xxxhdpi', 192, 432]
  ];
  for (const [density, iconSize, adaptiveSize] of densities) {
    const directory = path.join(androidRes, 'mipmap-' + density);
    fs.mkdirSync(directory, { recursive: true });
    const legacy = await makeLegacyIcon(iconSize);
    fs.writeFileSync(path.join(directory, 'ic_launcher.png'), legacy);
    fs.writeFileSync(path.join(directory, 'ic_launcher_round.png'), legacy);
    fs.writeFileSync(path.join(directory, 'ic_launcher_foreground.png'), await makeAdaptiveForeground(adaptiveSize));
  }
  const adaptiveDirectory = path.join(androidRes, 'mipmap-anydpi-v26');
  fs.mkdirSync(adaptiveDirectory, { recursive: true });
  const adaptiveXml = '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
    '    <background android:drawable="@color/ic_launcher_background"/>\n' +
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n' +
    '</adaptive-icon>\n';
  fs.writeFileSync(path.join(adaptiveDirectory, 'ic_launcher.xml'), adaptiveXml);
  fs.writeFileSync(path.join(adaptiveDirectory, 'ic_launcher_round.xml'), adaptiveXml);
  const values = path.join(androidRes, 'values');
  fs.mkdirSync(values, { recursive: true });
  fs.writeFileSync(path.join(values, 'ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="ic_launcher_background">#FFFFFF</color></resources>\n');
  console.log('Generated ShopMore Android launcher icons from the exact supplied logo.');
}

write().catch(error => { console.error(error); process.exitCode = 1; });
