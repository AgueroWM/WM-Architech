// « Vos points forts » : la course du soleil, de 8 h à 20 h, pilotée par le défilement.
// 13 rendus Cycles (un par heure), fondus entre eux ; chargés seulement à l'approche de la section.
const N = 13, H0 = 8;

export function initSoleil({ mobile }) {
  const track = document.getElementById('lumiere-track');
  const canvas = document.getElementById('soleil');
  const clock = document.getElementById('clock-h');
  const sunDot = document.getElementById('clock-sun');
  if (!track) return;
  const ctx = canvas.getContext('2d');
  const frames = new Array(N).fill(null);
  let p = 0, started = false, dirty = true;

  function start() {
    // ordre de chargement : quelques heures clés d'abord, puis les autres
    const order = [0, 6, 12, 3, 9, 1, 2, 4, 5, 7, 8, 10, 11];
    order.forEach((i, k) => setTimeout(() => {
      const img = new Image();
      img.decoding = 'async';
      img.src = `/assets/soleil/${String(i).padStart(2, '0')}.jpg`;
      img.onload = () => { frames[i] = img; dirty = true; };
    }, k * 60));
  }
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; start(); } }, { rootMargin: '150% 0px' }).observe(track);

  function nearest(i, dir) { for (let j = i; j >= 0 && j < N; j += dir) if (frames[j]) return j; return -1; }
  function cover(img, alpha) {
    const cw = canvas.width, ch = canvas.height, ir = img.width / img.height, cr = cw / ch;
    let w = cw, h = ch;
    if (cr > ir) h = cw / ir; else w = ch * ir;
    ctx.globalAlpha = alpha;
    const shift = cw / ch > 1.2 ? Math.min((w - cw) / 2, cw * 0.1) : 0;   // la maison à droite du texte
    ctx.drawImage(img, (cw - w) / 2 + shift, (ch - h) / 2, w, h);
  }
  function draw() {
    const f = p * (N - 1), i = Math.floor(f), u = f - i;
    const a = nearest(i, -1) >= 0 ? nearest(i, -1) : nearest(i, 1);
    const b = nearest(Math.min(N - 1, i + 1), 1);
    if (a < 0) return;
    ctx.globalAlpha = 1;
    cover(frames[a], 1);
    if (b >= 0 && b !== a) cover(frames[b], b === i + 1 ? u : 0);
    const hours = H0 + p * (N - 1);
    const hh = Math.floor(hours), mm = Math.round((hours - hh) * 60 / 5) * 5;
    clock.textContent = `${hh + (mm === 60 ? 1 : 0)} h ${String(mm % 60).padStart(2, '0')}`;
    sunDot.style.left = (p * 100) + '%';
  }
  function resize() {
    const dpr = Math.min(devicePixelRatio, 1.5);
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr; dirty = true;
  }
  window.addEventListener('resize', resize); resize();
  const onScroll = () => {
    const r = track.getBoundingClientRect();
    const np = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    if (np !== p) { p = np; dirty = true; }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  const loop = () => { requestAnimationFrame(loop); if (dirty) { dirty = false; draw(); } };
  requestAnimationFrame(loop);
}
