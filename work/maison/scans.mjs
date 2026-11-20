// Télécharge les ressources scannées CC0 de Poly Haven (textures, HDRI, objets) dans scans/,
// puis convertit les textures aux noms attendus par build_maison.py (tex/<nom>_col|_nrm|_rgh.png).
// Licence : CC0 (https://polyhaven.com/license). node scans.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'scans');
const TEX = path.join(HERE, 'tex');

// nom dans le pipeline -> texture Poly Haven
export const TEXTURES = {
  pierre: 'sandstone_blocks_08',     // pierre de taille beige, 3 m
  enduit: 'beige_wall_002',          // enduit extérieur, 3 m
  platre: 'plastered_wall',          // enduit intérieur, 2 m
  travertin: 'marble_01',            // dalles beiges, 1,5 m
  chene: 'oak_veneer_01',            // chêne, 1,83 m
  lin: 'rough_linen',                // lin, 0,27 m
  gravier: 'sandy_gravel',           // gravier sableux, 2,1 m
  ecorce: 'bark_willow_02',          // écorce, 2,15 m
  terrain: 'grass_ground',           // sol de prairie sèche autour du jardin
};
export const HDRI = 'dry_orchard_meadow';
export const MODELS = ['ceramic_vase_01', 'ceramic_vase_02', 'ceramic_vase_03', 'potted_plant_02', 'potted_plant_04',
  'planter_pot_clay', 'wooden_bowl_01', 'modern_arm_chair_01', 'side_table_01'];

async function get(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  return dest;
}
const files = (id) => fetch('https://api.polyhaven.com/files/' + id).then((r) => r.json());

for (const [nom, id] of Object.entries(TEXTURES)) {
  const f = await files(id);
  const maps = { col: f.Diffuse, nrm: f.nor_gl, rgh: f.Rough };
  for (const [suf, m] of Object.entries(maps)) {
    const src = await get(m['2k'].jpg.url, path.join(OUT, 'tex', `${id}_${suf}.jpg`));
    await sharp(src).resize(2048, 2048).png().toFile(path.join(TEX, `${nom}_${suf}.png`));
  }
  console.log('texture', nom, '<-', id);
}

{
  const f = await files(HDRI);
  await get(f.hdri['4k'].hdr.url, path.join(OUT, 'hdri', HDRI + '_4k.hdr'));
  console.log('hdri', HDRI);
}

for (const id of MODELS) {
  const f = await files(id);
  const g = f.gltf['1k'].gltf;
  const dir = path.join(OUT, 'models', id);
  await get(g.url, path.join(dir, path.basename(new URL(g.url).pathname)));
  for (const [rel, inc] of Object.entries(g.include || {})) await get(inc.url, path.join(dir, rel));
  console.log('objet', id);
}
