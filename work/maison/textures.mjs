// Textures procédurales tuilables (sans couture) pour la maison patio.
// Sorties : tex/<nom>_col.png (albedo sRGB), tex/<nom>_nrm.png (normale OpenGL), tex/<nom>_rgh.png (rugosité)
// + cartes de végétation avec alpha (feuillage d'olivier, lavande, graminées).
import sharp from 'sharp';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = new URL('./tex/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true });

// ---------- bruit périodique ----------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = t => t * t * (3 - 2 * t);
function vnoise(u, v, period, seed) { // u,v in [0,1) -> périodique
  const x = u * period, y = v * period;
  const xi = Math.floor(x), yi = Math.floor(y), xf = fade(x - xi), yf = fade(y - yi);
  const m = k => ((k % period) + period) % period;
  const a = hash2(m(xi), m(yi), seed), b = hash2(m(xi + 1), m(yi), seed);
  const c = hash2(m(xi), m(yi + 1), seed), d = hash2(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(u, v, period, oct, seed, gain = 0.5) {
  let s = 0, a = 1, n = 0, p = period;
  for (let i = 0; i < oct; i++) { s += a * vnoise(u, v, p, seed + i * 31); n += a; a *= gain; p *= 2; }
  return s / n;
}
// période anisotrope (veines, fibres)
function fbm2(u, v, px, py, oct, seed) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    const x = u * px, y = v * py;
    const xi = Math.floor(x), yi = Math.floor(y), xf = fade(x - xi), yf = fade(y - yi);
    const mx = k => ((k % px) + px) % px, my = k => ((k % py) + py) % py;
    const A = hash2(mx(xi), my(yi), seed + i), B = hash2(mx(xi + 1), my(yi), seed + i);
    const C = hash2(mx(xi), my(yi + 1), seed + i), D = hash2(mx(xi + 1), my(yi + 1), seed + i);
    s += a * (A + (B - A) * xf + (C - A) * yf + (A - B - C + D) * xf * yf); n += a; a *= 0.5; px *= 2; py *= 2;
  }
  return s / n;
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

async function save(name, N, col, height, rough, normalStrength = 2) {
  const c = Buffer.alloc(N * N * 3);
  for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = clamp(col[i * 3 + k]) * 255 + 0.5;
  await sharp(c, { raw: { width: N, height: N, channels: 3 } }).png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL(`${name}_col.png`, OUT)));
  if (height) {
    const n = Buffer.alloc(N * N * 3);
    const H = (x, y) => height[((y + N) % N) * N + ((x + N) % N)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
      const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
      // convention OpenGL (Y vers le haut) : l'image a y vers le bas, donc on inverse dy
      let nx = -dx * normalStrength, ny = dy * normalStrength, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * N + x) * 3; n[i] = (nx * .5 + .5) * 255; n[i + 1] = (ny * .5 + .5) * 255; n[i + 2] = (nz * .5 + .5) * 255;
    }
    await sharp(n, { raw: { width: N, height: N, channels: 3 } }).png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL(`${name}_nrm.png`, OUT)));
  }
  if (rough) {
    const r = Buffer.alloc(N * N);
    for (let i = 0; i < N * N; i++) r[i] = clamp(rough[i]) * 255 + .5;
    await sharp(r, { raw: { width: N, height: N, channels: 1 } }).png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL(`${name}_rgh.png`, OUT)));
  }
  console.log('ok', name);
}

// ---------- 1. Pierre de taille (parement), tuile = 2,4 m ----------
async function pierre(N = 1024) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N), r = new Float32Array(N * N);
  const R = rng(7);
  // assises de hauteurs variables (somme = 1), blocs de longueurs variables par assise
  const courses = []; let y0 = 0;
  const hs = [0.13, 0.085, 0.16, 0.11, 0.075, 0.14, 0.105, 0.195]; // somme = 1.0
  for (const hh of hs) { const blocks = []; let x0 = R() * 0.3; const start = x0; let acc = 0;
    while (acc < 1 - 0.12) { const w = 0.14 + R() * 0.26; blocks.push([x0 + acc, w, R()]); acc += w; }
    // dernier bloc ferme la boucle périodique
    blocks.push([x0 + acc, 1 - acc, R()]);
    courses.push({ y0, hh, blocks, start }); y0 += hh; }
  const tones = ['#d9c7a4', '#cfbb95', '#e2d2b2', '#c9b48c', '#dcc8a0', '#d4c19c', '#e6d8bc', '#c7b089'].map(hex);
  const joint = 0.0055;
  for (let py = 0; py < N; py++) {
    const v = py / N; const c = courses.find(c => v >= c.y0 && v < c.y0 + c.hh) || courses[courses.length - 1];
    for (let px = 0; px < N; px++) {
      const u = px / N;
      let blk = null, bu = 0;
      for (const b of c.blocks) { let d = ((u - b[0]) % 1 + 1) % 1; if (d < b[1]) { blk = b; bu = d; break; } }
      if (!blk) blk = c.blocks[0];
      const dvx = Math.min(bu, blk[1] - bu), dvy = Math.min(v - c.y0, c.y0 + c.hh - v);
      const edge = Math.min(dvx, dvy);
      const jn = fbm(u, v, 64, 2, 5) * 0.004;
      const inJoint = edge < joint + jn;
      const tone = tones[Math.floor(blk[2] * tones.length)];
      const big = fbm(u, v, 6, 4, 11), mid = fbm(u, v, 32, 4, 13), fine = fbm(u, v, 256, 2, 17);
      const pits = sstep(0.72, 0.8, fbm(u, v, 128, 2, 19));
      const fossil = sstep(0.62, 0.7, fbm(u + blk[2], v, 48, 3, 23)) * 0.5;
      const i = py * N + px;
      if (inJoint) {
        const m = 0.72 + mid * 0.1;
        col[i * 3] = 0.78 * m; col[i * 3 + 1] = 0.72 * m; col[i * 3 + 2] = 0.62 * m;
        h[i] = 0.05 + fine * 0.03; r[i] = 0.95;
      } else {
        const shade = 0.9 + (big - 0.5) * 0.22 + (mid - 0.5) * 0.12 + (fine - 0.5) * 0.06 - pits * 0.12 - fossil * 0.06;
        // bords légèrement arrondis / épaufrés
        const bevel = sstep(joint, joint + 0.012 + mid * 0.008, edge);
        col[i * 3] = tone[0] * shade; col[i * 3 + 1] = tone[1] * shade; col[i * 3 + 2] = tone[2] * shade;
        h[i] = 0.35 + bevel * 0.45 + (mid - .5) * .12 + (fine - .5) * .08 - pits * .1;
        r[i] = 0.82 + fine * 0.12;
      }
    }
  }
  await save('pierre', N, col, h, r, 3.2);
}

// ---------- 2. Enduit à la chaux, tuile = 3 m ----------
async function enduit(N = 1024) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N);
  const base = hex('#d8c6a6');
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const cloud = fbm(u, v, 4, 5, 41), trowel = fbm2(u, v, 6, 18, 3, 43), grain = fbm(u, v, 256, 2, 47), spec = hash2(px, py, 3);
    const s = 0.94 + (cloud - .5) * 0.16 + (trowel - .5) * 0.07 + (grain - .5) * 0.05 + (spec > 0.985 ? -0.06 : 0);
    col[i * 3] = base[0] * s; col[i * 3 + 1] = base[1] * s; col[i * 3 + 2] = base[2] * s * 0.98;
    h[i] = trowel * 0.25 + grain * 0.35 + (spec > 0.985 ? -0.3 : 0);
  }
  await save('enduit', N, col, h, null, 1.6);
}

// ---------- 3. Travertin (dallage 60 x 120 cm, joints fins), tuile = 2,4 m ----------
async function travertin(N = 1024) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N), r = new Float32Array(N * N);
  const tones = ['#ddc9a6', '#d6c09a', '#e2d0b0', '#d2ba93', '#dac6a2', '#d8c7a8'].map(hex);
  // 4 rangées de 0,6 m (v) ; dalles de 1,2 m décalées de demi
  const rows = 4, cols = 2;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const row = Math.floor(v * rows); const off = (row % 2) * 0.5 / cols * 1;
    const uu = ((u + off) % 1 + 1) % 1; const ci = Math.floor(uu * cols);
    const lu = uu * cols - ci, lv = v * rows - row;
    const id = hash2(row, ci + row * 7, 99);
    const tone = tones[Math.floor(id * tones.length)];
    const edge = Math.min(lu / cols * 2.4 * 2, (1 - lu) / cols * 2.4 * 2, lv * 0.6 * 2, (1 - lv) * 0.6 * 2); // en m (approx)
    const joint = edge < 0.0022 * 2;
    // veines horizontales (litage du travertin) orientées selon la dalle
    const vein = fbm2(uu * 1 + id, v, 3, 16, 4, 61 + Math.floor(id * 9));
    const band = Math.sin((v * rows * 9 + vein * 7 + id * 10) * Math.PI) * 0.5 + 0.5;
    const pores = sstep(0.76, 0.84, fbm(u, v, 160, 3, 67)) * sstep(0.35, 0.75, vein);
    const cloud = fbm(u, v, 8, 4, 71);
    let s = 0.96 + (band - .5) * 0.02 + (cloud - .5) * 0.08 - pores * 0.2;
    if (joint) { s = 0.78; }
    col[i * 3] = tone[0] * s; col[i * 3 + 1] = tone[1] * s; col[i * 3 + 2] = tone[2] * s * 0.99;
    h[i] = joint ? 0.0 : 0.6 - pores * 0.35;
    r[i] = joint ? 0.9 : 0.32 + pores * 0.5 + (cloud - .5) * 0.12; // adouci / poli satiné
  }
  await save('travertin', N, col, h, r, 2.2);
}

// ---------- 4. Chêne (lames de 14 cm), tuile = 2 m ----------
async function chene(N = 1024) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N), r = new Float32Array(N * N);
  const light = hex('#b38c63'), dark = hex('#86633f');
  const planks = 14; // dans la tuile (u = largeur)
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const p = Math.floor(u * planks), lu = u * planks - p;
    const id = hash2(p, 3, 5), segOff = hash2(p, 9, 7);
    const vv = (v + segOff) % 1; // bout de lame décalé
    const endJoint = Math.abs(((vv * 2) % 1) - 0.0) < 0.004 || ((vv * 2) % 1) > 0.996;
    // fibres : bruit très étiré dans v, ondulation
    const warp = fbm2(u, v, 8, 2, 3, 81) * 0.6;
    const grain = fbm2(lu * 0.4 + id + warp * 0.08, v, 6, 1, 5, 83 + p);
    const rings = Math.sin((lu * 6 + grain * 9 + id * 20) * Math.PI) * 0.5 + 0.5;
    const fine = fbm2(u, v, 512, 4, 2, 85);
    let t = clamp(0.35 + (rings - .5) * 0.45 + (grain - .5) * 0.5 + (id - .5) * 0.5);
    const edge = Math.min(lu, 1 - lu);
    const gap = edge < 0.01;
    let c = [mix(light[0], dark[0], t), mix(light[1], dark[1], t), mix(light[2], dark[2], t)];
    const s = 0.93 + (fine - .5) * 0.18;
    if (gap) { c = c.map(x => x * 0.45); }
    col[i * 3] = c[0] * s; col[i * 3 + 1] = c[1] * s; col[i * 3 + 2] = c[2] * s;
    h[i] = gap ? 0 : 0.6 + (fine - .5) * 0.2 + (rings - .5) * 0.06;
    r[i] = 0.55 + (fine - .5) * 0.15 + (gap ? .3 : 0);
  }
  await save('chene', N, col, h, r, 2.0);
}

// ---------- 5. Lin (tissu), tuile = 0,4 m ----------
async function lin(N = 512) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N);
  const base = hex('#ece5d8');
  const threads = 96;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const slub = fbm2(u, v, 2, 64, 3, 91), slub2 = fbm2(u, v, 64, 2, 3, 93);
    const a = Math.sin(u * threads * Math.PI * 2) * 0.5 + 0.5, b = Math.sin(v * threads * Math.PI * 2) * 0.5 + 0.5;
    const over = (Math.floor(u * threads * 2) + Math.floor(v * threads * 2)) % 2;
    const w = over ? a : b;
    const s = 0.86 + w * 0.1 + (slub - .5) * 0.12 + (slub2 - .5) * 0.1 + (fbm(u, v, 8, 3, 95) - .5) * 0.06;
    col[i * 3] = base[0] * s; col[i * 3 + 1] = base[1] * s; col[i * 3 + 2] = base[2] * s;
    h[i] = w * 0.7 + slub * 0.3;
  }
  await save('lin', N, col, h, null, 1.2);
}

// ---------- 6. Écorce d'olivier, tuile = 0,8 m ----------
async function ecorce(N = 512) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N);
  const a = hex('#6f685a'), b = hex('#3d382f'), c2 = hex('#8f8a7a');
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const fiss = fbm2(u, v, 10, 2, 5, 101), fine = fbm(u, v, 64, 3, 103), lich = fbm(u, v, 12, 4, 107);
    const ridge = 1 - Math.abs(fiss * 2 - 1);
    const t = sstep(0.55, 0.9, ridge);
    let c = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    const l = sstep(0.62, 0.72, lich) * 0.5; c = c.map((x, k) => mix(x, c2[k], l));
    const s = 0.9 + (fine - .5) * 0.3;
    col[i * 3] = c[0] * s; col[i * 3 + 1] = c[1] * s; col[i * 3 + 2] = c[2] * s;
    h[i] = 1 - t * 0.8 + fine * 0.2;
  }
  await save('ecorce', N, col, h, null, 4);
}

// ---------- 7. Terre cuite, tuile = 1 m ----------
async function terrecuite(N = 512) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N);
  const base = hex('#c08a63'), pale = hex('#d9b394');
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const cl = fbm(u, v, 4, 5, 111), fine = fbm(u, v, 128, 2, 113), lime = sstep(0.55, 0.75, fbm(u, v, 6, 4, 117));
    let c = base.map((x, k) => mix(x, pale[k], lime * 0.3));
    const s = 0.92 + (cl - .5) * 0.2 + (fine - .5) * 0.08;
    col[i * 3] = c[0] * s; col[i * 3 + 1] = c[1] * s; col[i * 3 + 2] = c[2] * s;
    h[i] = fine;
  }
  await save('terrecuite', N, col, h, null, 1.0);
}

// ---------- 8. Gravier / terre de jardin, tuile = 1,5 m ----------
async function gravier(N = 1024) {
  const col = new Float32Array(N * N * 3), h = new Float32Array(N * N);
  const base = hex('#bfa888');
  // cailloux : cellules de voronoï périodiques
  const G = 90, pts = [];
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) pts.push([(gx + hash2(gx, gy, 1)) / G, (gy + hash2(gx, gy, 2)) / G, hash2(gx, gy, 3)]);
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const u = px / N, v = py / N, i = py * N + px;
    const gx = Math.floor(u * G), gy = Math.floor(v * G);
    let d1 = 9, d2 = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = (gx + ox + G) % G, cy = (gy + oy + G) % G; const p = pts[cy * G + cx];
      let dx = p[0] - u, dy = p[1] - v; dx -= Math.round(dx); dy -= Math.round(dy);
      const d = Math.hypot(dx, dy) * G; if (d < d1) { d2 = d1; d1 = d; id = p[2]; } else if (d < d2) d2 = d;
    }
    const stone = sstep(0.0, 0.25, d2 - d1);
    const tone = 0.75 + id * 0.4; const dust = fbm(u, v, 16, 3, 121);
    const s = mix(0.55, tone, stone) * (0.9 + (dust - .5) * 0.2);
    col[i * 3] = base[0] * s; col[i * 3 + 1] = base[1] * s * 0.98; col[i * 3 + 2] = base[2] * s * 0.95;
    h[i] = stone * (1 - d1 * 0.6);
  }
  await save('gravier', N, col, h, null, 3);
}

// ---------- Cartes de végétation (SVG -> PNG alpha) ----------
async function cards() {
  const R = rng(2024);
  // Rameaux d'olivier : feuilles lancéolées argentées, plusieurs tiges
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">`;
  const leaf = (x, y, ang, len, w, colTop) => {
    const rad = ang * Math.PI / 180, cx = x + Math.cos(rad) * len, cy = y + Math.sin(rad) * len;
    const nx = -Math.sin(rad) * w, ny = Math.cos(rad) * w;
    const mx = (x + cx) / 2, my = (y + cy) / 2;
    return `<path d="M${x.toFixed(1)},${y.toFixed(1)} Q${(mx + nx).toFixed(1)},${(my + ny).toFixed(1)} ${cx.toFixed(1)},${cy.toFixed(1)} Q${(mx - nx).toFixed(1)},${(my - ny).toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}Z" fill="${colTop}"/>`;
  };
  const greens = ['#7d8a62', '#8e9a72', '#6e7a55', '#a3ab88', '#b3b89c', '#77835c', '#949f7c'];
  for (let s = 0; s < 11; s++) {
    let x = 256 + (R() - .5) * 120, y = 500, ang = -90 + (R() - .5) * 50;
    const steps = 26 + Math.floor(R() * 10);
    let path = `M${x},${y}`;
    for (let k = 0; k < steps; k++) {
      ang += (R() - .5) * 14; const st = 15;
      const nx2 = x + Math.cos(ang * Math.PI / 180) * st, ny2 = y + Math.sin(ang * Math.PI / 180) * st;
      path += ` L${nx2.toFixed(1)},${ny2.toFixed(1)}`;
      if (k > 3) for (const side of [-1, 1]) {
        if (R() < 0.97) svg += leaf(nx2, ny2, ang + side * (25 + R() * 30), 36 + R() * 26, 5.5 + R() * 2.5, greens[Math.floor(R() * greens.length)]);
      }
      x = nx2; y = ny2; if (y < 30 || x < 30 || x > 482) break;
    }
    svg = svg.replace('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">', `$&<path d="${path}" stroke="#5a5242" stroke-width="2.4" fill="none"/>`);
  }
  svg += '</svg>';
  await sharp(Buffer.from(svg)).png().toFile(fileURLToPath(new URL('olivier_feuilles.png', OUT)));

  // Lavande : tiges fines, épis violets
  let lav = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">`;
  for (let s = 0; s < 46; s++) {
    const bx = 256 + (R() - .5) * 90, tx = bx + (R() - .5) * 360, ty = 30 + R() * 160;
    const cx = (bx + tx) / 2 + (R() - .5) * 40;
    lav += `<path d="M${bx.toFixed(1)},512 Q${cx.toFixed(1)},${((512 + ty) / 2).toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)}" stroke="${R() < .5 ? '#7f8a68' : '#6d7858'}" stroke-width="2" fill="none"/>`;
    const purp = ['#7c6aa6', '#8d7bb8', '#6b5a94', '#9a8cc2'];
    for (let k = 0; k < 9; k++) { const t = k / 9; const ex = tx + (cx - tx) * t * 0.25, ey = ty + t * 60;
      lav += `<ellipse cx="${(ex + (R() - .5) * 4).toFixed(1)}" cy="${ey.toFixed(1)}" rx="${(4.5 - t * 1.5).toFixed(1)}" ry="6" fill="${purp[Math.floor(R() * 4)]}"/>`; }
  }
  // feuillage gris-vert à la base
  for (let s = 0; s < 120; s++) { const x = 256 + (R() - .5) * 300, y = 380 + R() * 132, a = -90 + (R() - .5) * 120;
    lav += leaf(x, y, a, 30 + R() * 25, 2.6, R() < .5 ? '#8e9878' : '#a3ab8e'); }
  lav += '</svg>';
  await sharp(Buffer.from(lav)).png().toFile(fileURLToPath(new URL('lavande.png', OUT)));

  // Graminées / romarin
  let gr = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">`;
  for (let s = 0; s < 140; s++) {
    const bx = 256 + (R() - .5) * 140, tx = bx + (R() - .5) * 420, ty = 40 + R() * 300, cx = (bx + tx) / 2;
    const c = ['#7a845c', '#8c9468', '#a5a77c', '#69734f', '#b8b48a'][Math.floor(R() * 5)];
    gr += `<path d="M${(bx - 3).toFixed(1)},512 Q${cx.toFixed(1)},${((512 + ty) / 2).toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)} Q${(cx + 4).toFixed(1)},${((512 + ty) / 2).toFixed(1)} ${(bx + 3).toFixed(1)},512Z" fill="${c}"/>`;
  }
  gr += '</svg>';
  await sharp(Buffer.from(gr)).png().toFile(fileURLToPath(new URL('graminees.png', OUT)));
  console.log('ok cards');
}

await Promise.all([pierre(), enduit(), travertin(), chene(), lin(), ecorce(), terrecuite(), gravier(), cards()]);
