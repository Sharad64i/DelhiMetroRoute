import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');

function buildSvg({ rounded = true, safeScale = 1 } = {}) {
  const radius = rounded ? 96 : 0;
  const transform =
    safeScale === 1
      ? ''
      : `<g transform="translate(256 256) scale(${safeScale}) translate(-256 -256)">`;
  const close = safeScale === 1 ? '' : '</g>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#f5f5f5"/>
  <rect x="18" y="18" width="476" height="476" rx="${Math.max(0, radius - 12)}" fill="none" stroke="#1a1a1a" stroke-width="8"/>
  ${transform}
  <g fill="none" stroke="#1a1a1a" stroke-linecap="round" stroke-linejoin="round">
    <path d="M146 350V166L256 290L366 166V350" stroke-width="30"/>
    <path d="M136 402H376" stroke-width="10"/>
  </g>
  <g fill="#f5f5f5" stroke="#1a1a1a" stroke-width="10">
    <circle cx="146" cy="166" r="24"/>
    <circle cx="366" cy="166" r="24"/>
    <circle cx="256" cy="290" r="22"/>
  </g>
  <g fill="#1a1a1a">
    <circle cx="146" cy="166" r="8"/>
    <circle cx="366" cy="166" r="8"/>
    <circle cx="256" cy="290" r="7"/>
    <circle cx="136" cy="402" r="7"/>
    <circle cx="376" cy="402" r="7"/>
  </g>
  ${close}
</svg>`;
}

async function main() {
  await mkdir(publicDir, { recursive: true });
  const rounded = buildSvg({ rounded: true });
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
    png('apple-touch-icon.png', buildSvg({ rounded: false, safeScale: 0.82 }), 180),
    png('favicon-32x32.png', rounded, 32),
  ]);
  console.log('Generated PWA icons in public/');
}

await main();
