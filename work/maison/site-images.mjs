// Compression des rendus Cycles du site (panoramas, course du soleil, comparaison, vignettes).
// node site-images.mjs <dossier_rendus> [dossier_public_assets]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(process.argv[2] || 'rendus');
const DST = path.resolve(process.argv[3] || path.join(HERE, '../../outputs/site-local/public/assets'));
const jpg = (q) => ({ quality: q, mozjpeg: true, chromaSubsampling: '4:2:0' });
let total = 0;
const out = async (img, file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); await img.toFile(file); total += fs.statSync(file).size; };
const dir = (d) => (fs.existsSync(path.join(SRC, d)) ? fs.readdirSync(path.join(SRC, d)).filter((f) => f.endsWith('.jpg')) : []);
for (const f of dir('visite')) {
  const s = path.join(SRC, 'visite', f);
  await out(sharp(s).jpeg(jpg(80)), path.join(DST, 'visite', f));
  await out(sharp(s).resize(2048, 1024).jpeg(jpg(78)), path.join(DST, 'visite', 'm', f));
}
for (const f of dir('soleil')) await out(sharp(path.join(SRC, 'soleil', f)).jpeg(jpg(78)), path.join(DST, 'soleil', f));
for (const f of dir('matiere')) await out(sharp(path.join(SRC, 'matiere', f)).jpeg(jpg(82)), path.join(DST, 'matiere', f));
console.log('rendus du site :', (total / 1024 / 1024).toFixed(1), 'Mo');
