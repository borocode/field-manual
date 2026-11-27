import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');

fs.mkdirSync(publicDir, { recursive: true });

const rootAssets = [
  'CNAME',
  '.nojekyll',
  'favicon.ico',
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  'llms.txt',
  'llms-full.txt',
  'SKILL.md',
];

for (const file of rootAssets) {
  const src = path.join(root, file);
  const dst = path.join(publicDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
  }
}

const ogSrc = path.join(root, 'assets', 'og-card.png');
const ogDstDir = path.join(publicDir, 'assets');
if (fs.existsSync(ogSrc)) {
  fs.mkdirSync(ogDstDir, { recursive: true });
  fs.copyFileSync(ogSrc, path.join(ogDstDir, 'og-card.png'));
}

console.log('Synced static assets into public/');
