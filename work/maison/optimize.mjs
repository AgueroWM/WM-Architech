// Optimisation web : GLB compressé (meshopt + WebP) et lightmaps WebP, copiés dans le site local.
// node optimize.mjs [dossier_export] [dossier_site_assets]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(process.argv[2] || 'export');
const DST = path.resolve(process.argv[3] || path.join(HERE, '../../outputs/site-local/public/assets/maison'));
const TEXWEB = path.join(SRC, 'tex-web');
fs.mkdirSync(DST, { recursive: true });

// 1. images (processus séparé)
execFileSync(process.execPath, [path.join(HERE, 'encode-images.mjs'), SRC, TEXWEB, DST], { stdio: 'inherit' });

// 2. géométrie
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
});
const doc = await io.read(path.join(SRC, 'maison-patio-brut.glb'));
for (const t of doc.getRoot().listTextures()) {
  const n = (t.getName() || '').replace(/.(jpg|jpeg|png|webp)$/i, '');
  const f = path.join(TEXWEB, n + '.webp');
  if (fs.existsSync(f)) t.setImage(new Uint8Array(fs.readFileSync(f))).setMimeType('image/webp');
  else console.warn('texture non remplacée :', t.getName());
}
await doc.transform(
  dedup(),
  prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
  meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 8 }),
);
await io.write(path.join(DST, 'maison-patio.glb'), doc);
// variante légère (téléphones, vieux PC) : mêmes formes, textures à demi-définition (processus séparé pour sharp)
const TEXWEB_M = path.join(SRC, 'tex-web-m');
execFileSync(process.execPath, [path.join(HERE, 'demi-textures.mjs'), TEXWEB, TEXWEB_M], { stdio: 'inherit' });
const docM = await io.read(path.join(SRC, 'maison-patio-brut.glb'));
for (const t of docM.getRoot().listTextures()) {
  const n = (t.getName() || '').replace(/.(jpg|jpeg|png|webp)$/i, '');
  const f = path.join(TEXWEB_M, n + '.webp');
  if (fs.existsSync(f)) t.setImage(new Uint8Array(fs.readFileSync(f))).setMimeType('image/webp');
}
await docM.transform(
  dedup(),
  prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
  meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 8 }),
);
await io.write(path.join(DST, 'maison-patio-m.glb'), docM);
fs.copyFileSync(path.join(SRC, 'maison.json'), path.join(DST, 'maison.json'));

let total = 0;
for (const f of fs.readdirSync(DST)) {
  const n = fs.statSync(path.join(DST, f)).size; total += n;
  console.log(f.padEnd(22), (n / 1024).toFixed(0).padStart(6), 'Ko');
}
console.log('TOTAL', (total / 1024 / 1024).toFixed(2), 'Mo');
