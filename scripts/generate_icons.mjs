import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');

/**
 * The app mark: a white metro "M" with saffron and teal station dots above a
 * gold track, on a deep navy tile. Drawn geometrically so every size stays crisp
 * and no font is required.
 */
function buildSvg({ rounded = true, safeScale = 1 } = {}) {
  const radius = rounded ? 112 : 0;
  const transform =
    safeScale === 1
      ? ''
      : `<g transform="translate(256 256) scale(${safeScale}) translate(-256 -256)">`;
  const close = safeScale === 1 ? '' : '</g>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="40" y1="20" x2="472" y2="500" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#0a1a2b"/>
      <stop offset="0.55" stop-color="#102c47"/>
      <stop offset="1" stop-color="#17466b"/>
    </linearGradient>
    <radialGradient id="glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(398 108) rotate(132) scale(300)">
      <stop offset="0" stop-color="#2bb3a3" stop-opacity=".42"/>
      <stop offset="1" stop-color="#2bb3a3" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="warm" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(96 432) rotate(-38) scale(280)">
      <stop offset="0" stop-color="#ff9a3d" stop-opacity=".3"/>
      <stop offset="1" stop-color="#ff9a3d" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#020912" flood-opacity=".38"/>
    </filter>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${radius}" fill="url(#glow)"/>
  <rect width="512" height="512" rx="${radius}" fill="url(#warm)"/>
  <g opacity=".16" stroke="#ffffff" stroke-width="2">
    <circle cx="256" cy="256" r="176" fill="none"/>
    <circle cx="256" cy="256" r="214" fill="none" stroke-dasharray="3 13" stroke-linecap="round"/>
  </g>
  ${transform}
  <g filter="url(#shadow)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M146 356V166L256 292L366 166V356" stroke="#ffffff" stroke-width="46"/>
    <path d="M132 414H380" stroke="#f6b93b" stroke-width="16"/>
  </g>
  <g filter="url(#shadow)">
    <circle cx="146" cy="166" r="31" fill="#ff8a3d" stroke="#ffffff" stroke-width="10"/>
    <circle cx="366" cy="166" r="31" fill="#2bb3a3" stroke="#ffffff" stroke-width="10"/>
    <circle cx="256" cy="292" r="27" fill="#f6b93b" stroke="#ffffff" stroke-width="10"/>
  </g>
  <g fill="#ffffff">
    <circle cx="132" cy="414" r="12"/>
    <circle cx="380" cy="414" r="12"/>
  </g>
  ${close}
</svg>`;
}

async function main() {
  await mkdir(publicDir, { recursive: true });
  const rounded = buildSvg({ rounded: true });
  const fullBleed = buildSvg({ rounded: false, safeScale: 0.8 });
  const maskable = buildSvg({ rounded: false, safeScale: 0.78 });

  await writeFile(path.join(publicDir, 'favicon.svg'), rounded, 'utf8');

  const png = async (name, svg, size) => {
    await sharp(Buffer.from(svg))
      .resize(size, size, { fit: 'contain' })
      .png({ compressionLevel: 9 })
      .toFile(path.join(publicDir, name));
  };

  await Promise.all([
    png('pwa-192x192.png', rounded, 192),
    png('pwa-512x512.png', rounded, 512),
    png('pwa-maskable-512x512.png', maskable, 512),
    png('apple-touch-icon.png', fullBleed, 180),
    png('favicon-32x32.png', rounded, 32),
  ]);
  console.log('Generated PWA icons in public/');
}

await main();
