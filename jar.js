/* The full-screen jar of digital cash. It first works out where every bill comes to rest, from the
   bottom of the glass to the rim, so the jar is full at exactly 100% and half the bills are in at 50%. */
const Jar = (() => {
  const INK = '#03170c', COL = ['#54ff9a', '#2fe676', '#63ffab'], SHADES = [0, 0.2, 0.4];
  let el = null, W = 0, H = 0, D = 1, s = null, spots = [], sprites = [];
  let part = 0, have = 0, air = [], dust = [], on = false, first = true, last = 0, beat = 0;
  const clamp = (a, v, b) => Math.max(a, Math.min(b, v));

  /* ---------- the glass ---------- */
  function measure() {
    const T = el.bar.offsetTop + el.bar.offsetHeight + 8, B = H - 6 - (parseFloat(getComputedStyle(el.box).getPropertyValue('--safe-b')) || 0);
    const hw = W / 2 - 6, nw = hw * 0.76, bw = clamp(42, Math.sqrt(W * H) / 13, 72);
    s = { T, B, cx: W / 2, hw, nw, neck: T + 28, sh: Math.min(H * 0.12, (hw - nw) * 1.5), r: Math.min(58, W * 0.13), bw, bh: bw * 0.46 };
  }
  /* half the width of the inside of the jar at height y */
  function inner(y) {
    const { neck, sh, nw, hw, B, r } = s;
    if (y <= neck) return nw;
    if (y < neck + sh) return nw + (hw - nw) * Math.sqrt(1 - ((neck + sh - y) / sh) ** 2);
    return y > B - r ? hw - r + Math.sqrt(Math.max(0, r * r - (y - B + r) ** 2)) : hw;
  }
  const roof = d => d <= s.nw ? s.T + 24 : s.neck + s.sh - s.sh * Math.sqrt(Math.max(0, 1 - ((d - s.nw) / (s.hw - s.nw)) ** 2));
  const ground = d => d <= s.hw - s.r ? s.B : s.B - s.r + Math.sqrt(Math.max(0, s.r ** 2 - (d - s.hw + s.r) ** 2));
  function outline(g) {
    g.beginPath();
    for (let y = s.T + 16; y < s.B; y += 2) g.lineTo(s.cx + inner(y), y);
    g.lineTo(s.cx + inner(s.B), s.B); g.lineTo(s.cx - inner(s.B), s.B);
    for (let y = s.B; y > s.T + 16; y -= 2) g.lineTo(s.cx - inner(y), y);
    g.closePath();
  }

  /* ---------- where each bill comes to rest ---------- */
  function pack() {
    let seed = 7; /* the same pile every time */
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const { cx, hw, bw, bh } = s, step = 3, n = Math.floor(2 * hw / step), xs = Array.from({ length: n }, (_, i) => cx - hw + (i + 0.5) * step);
    const top = xs.map(x => ground(Math.abs(x - cx))), cap = xs.map(x => roof(Math.abs(x - cx)));
    spots = [];
    for (let open; (open = xs.map((_, i) => i).filter(i => top[i] - cap[i] > bh * 0.35)).length && spots.length < 4000;) {
      let at = open[Math.floor(rnd() * open.length)];
      for (let k = 0; k < 3; k++) { const i = open[Math.floor(rnd() * open.length)]; if (top[i] > top[at]) at = i; }
      let a = (rnd() + rnd() - 1) * 0.62;
      const half = bw / 2 * Math.cos(a) + bh / 2 * Math.abs(Math.sin(a)), room = Math.max(0, inner(top[at] - bh * 0.5) - half);
      const x = clamp(cx - room, xs[at] + (rnd() - 0.5) * bw * 0.4, cx + room);
      const lo = clamp(0, Math.floor((x - half * 0.9 - cx + hw) / step), n - 1), hi = clamp(lo, Math.floor((x + half * 0.9 - cx + hw) / step), n - 1);
      let mean = 0; for (let i = lo; i <= hi; i++) mean += top[i]; mean /= hi - lo + 1;
      a += clamp(-0.5, Math.atan((top[hi] - top[lo]) / (2 * half)) * 0.6, 0.5);
      const up = mean - bh * 0.5; for (let i = lo; i <= hi; i++) top[i] = Math.min(top[i], up);
      top[at] = Math.min(top[at], up); /* always makes progress, even where the glass curves in */
      const c = rnd(), kind = c < 0.45 ? 0 : c < 0.8 ? 1 : 2; /* shades of green only */
      spots.push({ x, y: mean - bh * 0.22, a, img: kind * SHADES.length + Math.floor(rnd() * SHADES.length) });
    }
  }
  const count = p => p >= 1 ? spots.length : p <= 0 ? 0 : clamp(1, Math.round(p * spots.length), spots.length - 1);
  /* height of the top of the pile once n bills are in */
  function level(n) { if (!n) return s.B; const a = spots.slice(Math.max(0, n - 14), n); return a.reduce((t, b) => t + b.y, 0) / a.length - s.bh * 0.4; }

  /* ---------- one digital bill ---------- */
  function sprite(c, dark) {
    const { bw, bh } = s, p = 5, cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.ceil((bw + 2 * p) * D); cv.height = Math.ceil((bh + 2 * p) * D); g.scale(D, D); g.translate(p, p);
    const card = () => { g.beginPath(); g.roundRect(0, 0, bw, bh, bh * 0.16); };
    g.shadowColor = '#000d'; g.shadowBlur = 5 * D; g.fillStyle = INK; card(); g.fill(); g.shadowBlur = 0; g.shadowColor = '#0000';
    const f = g.createLinearGradient(0, 0, bw, bh); f.addColorStop(0, c + 'a8'); f.addColorStop(0.55, c + '4d'); f.addColorStop(1, c + '80'); g.fillStyle = f; card(); g.fill();
    g.strokeStyle = c; g.lineWidth = 1.3; card(); g.stroke();
    g.globalAlpha = 0.55; g.lineWidth = 0.8; g.strokeRect(bw * 0.075, bh * 0.17, bw * 0.85, bh * 0.66); g.globalAlpha = 1;
    g.fillStyle = c; g.beginPath(); g.arc(bw / 2, bh / 2, bh * 0.33, 0, 7); g.fill();
    const q = bh * 0.1; for (const [x, y] of [[0.17, 0.3], [0.17, 0.6], [0.26, 0.45], [0.74, 0.45], [0.83, 0.3], [0.83, 0.6]]) g.fillRect(bw * x - q / 2, bh * y, q, q);
    g.fillStyle = INK; g.font = `800 ${bh * 0.5}px Lexend,"Segoe UI",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', bw / 2, bh * 0.53);
    if (dark) { g.globalAlpha = dark; g.fillStyle = INK; card(); g.fill(); }
    return cv;
  }
  function draw(g, img, x, y, a, flip = 1) {
    const w = img.width / D, h = img.height / D;
    g.save(); g.translate(x, y); g.rotate(a); g.scale(1, flip); g.drawImage(img, -w / 2, -h / 2, w, h); g.restore();
  }

  /* ---------- drawing ---------- */
  const ctx = c => { const g = c.getContext('2d'); g.setTransform(D, 0, 0, D, 0, 0); return g; };
  function drawPile() {
    const g = ctx(el.pile), busy = new Set(air.filter(b => !b.up).map(b => b.i));
    g.clearRect(0, 0, W, H); g.save(); outline(g); g.clip();
    const f = g.createLinearGradient(0, s.T, 0, s.B); f.addColorStop(0, '#54ff9a0a'); f.addColorStop(1, '#54ff9a26'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    for (let i = 0; i < have; i++) if (!busy.has(i)) { const b = spots[i]; draw(g, sprites[b.img], b.x, b.y, b.a); }
    g.restore();
  }
  function settle(i) { const g = ctx(el.pile), b = spots[i]; g.save(); outline(g); g.clip(); draw(g, sprites[b.img], b.x, b.y, b.a); g.restore(); }
  function drawGlass() {
    const g = ctx(el.glass), { T, B, cx, hw, nw, neck, sh, r } = s; g.clearRect(0, 0, W, H);
    const [bills, allow, save] = el.colors();
    const f = g.createLinearGradient(0, T, 0, B); f.addColorStop(0, bills); f.addColorStop(0.45, save); f.addColorStop(1, '#54ff9a');
    g.lineJoin = 'round'; g.strokeStyle = f; g.shadowColor = '#54ff9a'; g.shadowBlur = 16 * D; g.lineWidth = 3; outline(g); g.stroke(); g.shadowBlur = 0;
    g.globalAlpha = 0.16; g.lineWidth = 12; g.save(); outline(g); g.clip(); outline(g); g.stroke(); g.restore(); g.globalAlpha = 1;
    g.lineCap = 'round'; g.strokeStyle = '#ffffff4d'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - hw + 17, neck + sh + 14); g.lineTo(cx - hw + 17, T + (B - T) * 0.42); g.stroke();
    g.beginPath(); g.moveTo(cx - hw + 17, T + (B - T) * 0.42 + 20); g.lineTo(cx - hw + 17, T + (B - T) * 0.42 + 30); g.stroke();
    /* how full it is, marked on the glass */
    g.font = '500 12px Lexend,"Segoe UI",sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const q of [0.25, 0.5, 0.75]) {
      const y = level(count(q)), x = cx + inner(y) - 8;
      g.fillStyle = '#0a0612cc'; g.beginPath(); g.roundRect(x - 56, y - 11, 54, 22, 11); g.fill();
      g.fillStyle = '#f6f0ff'; g.fillText(q * 100 + '%', x - 22, y + 1); g.fillRect(x - 17, y - 1, 10, 2);
    }
    const lid = g.createLinearGradient(cx - nw, 0, cx + nw, 0); [allow, bills, save, '#54ff9a'].forEach((c, i) => lid.addColorStop(i / 3, c));
    g.fillStyle = el.colors()[4]; g.strokeStyle = lid; g.lineWidth = 3; g.shadowColor = bills; g.shadowBlur = 12 * D; g.beginPath(); g.roundRect(cx - nw - 7, T, 2 * nw + 14, 18, 9); g.fill(); g.stroke(); g.shadowBlur = 0;
  }
  function frame(t) {
    if (!on) return; requestAnimationFrame(frame);
    if (!air.length && t - last < 32) return;
    const dt = Math.min(60, t - last) / 1000; last = t;
    const g = ctx(el.fx), top = level(have); g.clearRect(0, 0, W, H);
    /* a band of light climbs through the cash */
    const k = (t % 6500) / 2800, tall = 80;
    if (have && k < 1) {
      const y = Math.round(s.B - (s.B - top + tall) * k), f = g.createLinearGradient(0, y, 0, y + tall); f.addColorStop(0, '#fff0'); f.addColorStop(0.5, '#ffffff57'); f.addColorStop(1, '#fff0');
      g.save(); g.beginPath(); g.rect(0, y, W, tall); g.clip(); g.drawImage(el.pile, 0, 0, W, H); g.globalCompositeOperation = 'source-atop'; g.fillStyle = f; g.fillRect(0, y, W, tall); g.restore();
    }
    if (have && dust.length < 24 && Math.random() < 0.25) dust.push({ x: s.cx + (Math.random() * 2 - 1) * (inner(top) - 14), y: top, v: 14 + Math.random() * 26, q: 2 + Math.random() * 3, c: COL[Math.floor(Math.random() * COL.length)], a: 1 });
    dust = dust.filter(b => { b.y -= b.v * dt; b.a -= dt * 0.35; if (b.a <= 0 || b.y < s.T + 26) return false; g.globalAlpha = b.a; g.fillStyle = b.c; g.fillRect(b.x, b.y, b.q, b.q); return true; });
    g.globalAlpha = 1;
    let hit = false;
    air = air.filter(b => {
      const z = (t - b.t0) / b.ms; if (z < 0) return true;
      const p = b.p;
      if (b.up) {
        if (z >= 1) return false;
        const e = z * z; g.globalAlpha = Math.min(1, 2 - 2 * z);
        draw(g, sprites[p.img], p.x + (b.x - p.x) * z + Math.sin(z * 7 + b.turn) * 14, p.y + (-40 - p.y) * e, p.a + z * b.turn, Math.cos(z * 9)); g.globalAlpha = 1; return true;
      }
      if (z >= 1) { settle(b.i); hit = true; return false; }
      const left = 1 - z;
      draw(g, sprites[p.img], b.x + (p.x - b.x) * z ** 1.2 + Math.sin(z * 9 + b.turn) * 16 * left, -30 + (p.y + 30) * z ** 1.25, p.a + left * b.turn, Math.cos(left * b.flips * Math.PI));
      return true;
    });
    if (hit && t - beat > 55) { beat = t; el.land?.(); }
  }

  /* ---------- used by the app ---------- */
  function size() {
    const w = el.box.clientWidth, h = el.box.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h || (w === W && h === H && d === D && s)) return false;
    W = w; H = h; D = d; for (const c of [el.pile, el.fx, el.glass]) { c.width = W * D; c.height = H * D; }
    measure(); sprites = COL.flatMap(c => SHADES.map(d => sprite(c, d))); pack(); drawGlass(); air = []; dust = [];
    return true;
  }
  /* p is how full to show it, from 0 to 1. Gives back how long the cash takes to land. */
  function show(p) {
    const fresh = size(), move = el.move(), was = have; part = p;
    const n = count(p), t = performance.now();
    if (fresh || first) have = first && move ? Math.max(0, n - 30) : n;
    first = false; let ms = 0;
    if (!move) { air = []; have = n; drawPile(); ctx(el.fx).clearRect(0, 0, W, H); on = false; return 0; }
    const from = have;
    if (n > from) {
      const gap = Math.min(75, 2300 / (n - from));
      for (let i = from; i < n; i++) air.push({ i, p: spots[i], t0: t + (i - from) * gap, ms: 520 + spots[i].y * 0.75, x: s.cx + (Math.random() - 0.5) * s.nw, turn: (Math.random() - 0.5) * 5, flips: 1 + Math.floor(Math.random() * 3) * 2 - 1 });
      ms = (n - from) * gap + 520 + s.B * 0.75; have = n; if (fresh || from !== was) drawPile();
    } else if (n < from) {
      air = air.filter(b => b.up || b.i < n);
      const gone = spots.slice(Math.max(n, from - 70), from); have = n; drawPile();
      gone.forEach((q, i) => air.push({ up: true, p: q, t0: t + i * 9, ms: 700 + Math.random() * 400, x: s.cx + (Math.random() - 0.5) * s.nw, turn: (Math.random() - 0.5) * 6 }));
    } else if (fresh) drawPile();
    if (!on) { on = true; requestAnimationFrame(frame); }
    return ms;
  }
  return {
    show,
    mount(parts) { el = parts; new ResizeObserver(() => { if (s && el.box.clientWidth && size()) { have = count(part); drawPile(); } }).observe(el.box); },
    /* the bills are drawn before the fonts arrive, so draw them again once they do */
    redraw() { if (s) { const w = W; W = 0; if (el.box.clientWidth && size()) { have = count(part); drawPile(); } else W = w; } },
    stop() { on = false; if (air.length) { air = []; if (s) drawPile(); } },
    bills: () => sprites.slice(0, 9),
    state: () => ({ all: spots.length, have, flying: air.length, on, top: s && level(have), T: s?.T, B: s?.B }),
  };
})();
