// Textures à demi-définition pour la variante légère du GLB (téléphones, vieux PC).
// Processus séparé : sharp ne doit pas cohabiter avec gltf-transform/meshoptimizer.
// node demi-textures.mjs <dossier_textures_web> <dossier_sortie>
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

sharp.concurrency(1);
sharp.cache(false);
const [SRC, DST] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(DST, { recursive: true });
for (const f of fs.readdirSync(SRC)) {
  if (!f.endsWith('.webp')) continue;
  const m = await sharp(path.join(SRC, f)).metadata();
  const w = Math.max(128, Math.round(m.width / 2));
  await sharp(path.join(SRC, f)).resize(w).webp({ quality: 78, alphaQuality: 90, effort: 5 }).toFile(path.join(DST, f));
}
console.log('textures légères :', fs.readdirSync(DST).length);
