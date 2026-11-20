// Échantillons de matières pour la section « La matière » du site (1024 px, WebP).
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DST = path.resolve(process.argv[2] || path.join(HERE, '../../outputs/site-local/public/assets/matiere'));
const SRC = { pierre: ['pierre_col', 'pierre_nrm', 'pierre_rgh'], travertin: ['travertin_col', 'travertin_nrm', 'travertin_rgh'],
  chene: ['chene_col', 'chene_nrm', 'chene_rgh'], lin: ['lin_ecru_col', 'lin_nrm', 'lin_rgh'] };
for (const [id, maps] of Object.entries(SRC)) {
  for (const [i, s] of ['col', 'nrm', 'rgh'].entries()) {
    await sharp(path.join(HERE, 'tex', maps[i] + '.png')).resize(1024, 1024)
      .webp({ quality: s === 'col' ? 84 : 78, effort: 5 }).toFile(path.join(DST, `${id}_${s}.webp`));
  }
}
console.log('matières OK');
