// Encodage WebP des textures et des lightmaps (processus séparé : libvips seul dans ce processus).
// node encode-images.mjs <dossier_export> <dossier_sortie_textures> <dossier_assets_site>
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

sharp.concurrency(1);
sharp.cache(false);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [SRC, TEXOUT, DST] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(TEXOUT, { recursive: true });
fs.mkdirSync(DST, { recursive: true });
const BIG = /^(travertin|chene)_(col|nrm|rgh)$|^(pierre|enduit|platre_chaud|lin_ecru)_col$/;
for (const f of fs.readdirSync(path.join(HERE, 'tex'))) {
  if (!f.endsWith('.png')) continue;
  const name = f.slice(0, -4);
  const detail = /_(nrm|rgh)$/.test(name);
  const size = name === 'olivier_bouquets' ? 2048 : BIG.test(name) ? 1024 : /^(gravier|terre|roche|beton|ecorce|terrecuite)_/.test(name) ? 384 : /^terrain_(nrm|rgh)/.test(name) ? 256 : 512;
  // retouches de teinte appliquées à l'encodage web (sans recuire la lumière)
  const GRADE = { enduit_col: [1.3, 1.3, 1.36], pierre_col: [1.06, 1.05, 1.03] };
  let img = sharp(path.join(HERE, 'tex', f));
  if (GRADE[name]) img = img.linear(GRADE[name], [0, 0, 0]);
  if (/_rgh$/.test(name)) {
    // glTF : texture métal/rugosité -> G = rugosité, B = métal (0), R libre (1)
    const { data, info } = await img.resize(size, size, { fit: 'inside', withoutEnlargement: true }).greyscale().raw().toBuffer({ resolveWithObject: true });
    const rgb = Buffer.alloc(info.width * info.height * 3);
    for (let i = 0, j = 0; i < data.length; i += info.channels, j += 3) { rgb[j] = 255; rgb[j + 1] = data[i]; rgb[j + 2] = 0; }
    await sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality: 80, effort: 5 }).toFile(path.join(TEXOUT, name + '.webp'));
    continue;
  }
  await img.resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: detail ? 74 : 80, alphaQuality: 90, smartSubsample: !detail, effort: 5 })
    .toFile(path.join(TEXOUT, name + '.webp'));
}
// textures des objets scannés (Poly Haven) : 512 px suffisent pour des objets de quelques dizaines de cm
const SC = path.join(HERE, 'scans', 'models');
if (fs.existsSync(SC)) for (const id of fs.readdirSync(SC)) {
  const d = path.join(SC, id, 'textures');
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) {
    const name = f.replace(/.(jpg|png)$/, '');
    await sharp(path.join(d, f)).resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: /_(nor|arm|rough)/.test(name) ? 72 : 80, effort: 5 }).toFile(path.join(TEXOUT, name + '.webp'));
  }
}
const meta = JSON.parse(fs.readFileSync(path.join(SRC, 'maison.json'), 'utf8'));
for (const name of Object.keys(meta.lightmaps)) {
  await sharp(path.join(SRC, name + '.png')).webp({ quality: 86, smartSubsample: true, effort: 5 }).toFile(path.join(DST, name + '.webp'));
  await sharp(path.join(SRC, name + '.png')).resize(Math.round(meta.lightmaps[name] / 2)).webp({ quality: 84, smartSubsample: true, effort: 5 }).toFile(path.join(DST, name + '_m.webp'));
}
await sharp(path.join(SRC, 'env_patio.jpg')).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(DST, 'env_patio.jpg'));
// ciel : bande d'horizon (de -6° à +66° de hauteur) en 8k et 4k, et ciel entier en 2k (zénith, reflets du mode léger)
if (fs.existsSync(path.join(SRC, 'ciel.jpg'))) {
  const src = path.join(SRC, 'ciel.jpg');
  const { width: W, height: H } = await sharp(src).metadata();
  const top = Math.round((90 - 66) / 180 * H), h = Math.round(72 / 180 * H);
  await sharp(src).extract({ left: 0, top, width: W, height: h }).jpeg({ quality: 80, mozjpeg: true, chromaSubsampling: '4:2:0' }).toFile(path.join(DST, 'ciel_bande.jpg'));
  await sharp(src).extract({ left: 0, top, width: W, height: h }).resize(4096, Math.round(h * 4096 / W)).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(DST, 'ciel_bande_m.jpg'));
  await sharp(src).resize(2048, 1024).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(DST, 'ciel_bas.jpg'));
}
console.log('images encodées');
