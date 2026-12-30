/* Screens, forms, sounds and saving. The money rules live in core.js. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const { fmt, plain, parseMoney, diff, addDays } = Core;
const wait = ms => new Promise(r => setTimeout(r, ms));
const LISTS = ['checks', 'spends', 'bills', 'goals', 'moves', 'pots'];
const own = !window.claude?.use && window.localMoney; /* saving on this device */
const TABS = ['home', 'spending', 'bills', 'goals', 'pay'];
const BASE = { allowance: ['Allowance', 'allow'], savings: ['Savings', 'save'], bills: ['Bills', 'bills'] };
const POTCOL = ['#ffd84d', '#ff8a3d', '#ff6b6b', '#2fe6c8', '#7d9bff', '#e3c8ff'], POTCOLNAME = ['Yellow', 'Orange', 'Coral', 'Teal', 'Blue', 'Lilac'], MOST = 6;
const data = { settings: null, jar: null, checks: [], spends: [], bills: [], goals: [], moves: [], pots: [] };
const find = (list, id) => data[list].find(x => x.id === id);
const now = () => Core.today();
const potName = id => (BASE[id] ? data.settings?.names?.[id] || BASE[id][0] : find('pots', id)?.name) || 'a deleted pot';
/* for the middle of a sentence: the usual names go in lower case, someone's own names stay as they typed them */
const potIn = id => BASE[id] && !data.settings?.names?.[id] ? BASE[id][0].toLowerCase() : potName(id);
const potCol = id => BASE[id] ? `var(--${BASE[id][1]})` : POTCOL[find('pots', id)?.color ?? 0];
const pots = () => [...Object.keys(BASE), ...Core.openPots(data).map(p => p.id)];
const saved = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('my-money-' + k)); localStorage.setItem('my-money-' + k, JSON.stringify(v)); } catch { return null; } };

let refs = null, ready = false, dlg = null, busy = false, shown = 200, seenWins = saved('seen');
const LOOKS = { neon: 'Neon night', sunset: 'Sunset', ocean: 'Deep sea', silver: 'Black and silver' };
const feel = { look: 'neon', sfx: true, hum: false, move: !matchMedia('(prefers-reduced-motion:reduce)').matches, ...saved('feel') };

/* ---------- words ---------- */
function nice(s) {
  const n = diff(now(), s);
  if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; if (n === -1) return 'yesterday';
  const [y, m, d] = Core.parts(s);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(y !== new Date().getFullYear() && Math.abs(n) > 180 && { year: 'numeric' }) });
}
const short = c => fmt(c).replace(/\.00$/, '');
const cap = s => s[0].toUpperCase() + s.slice(1);
const shortDate = s => { const [y, m, d] = Core.parts(s); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y !== new Date().getFullYear() && diff(now(), s) > 300 && { year: 'numeric' }) }); };
const days = n => `${n} ${n === 1 ? 'day' : 'days'}`;
const PAL = ['#ff3d9a', '#37c8ff', '#b07bff', '#ff8a3d', '#54ff9a', '#ffd84d', '#ff6b6b', '#e3c8ff'];
const CATS = ['Food', 'Groceries', 'Bills', 'Gas and car', 'Games', 'Subscriptions', 'Clothes', 'Phone and internet', 'Giving', 'Other'];
const cats = () => [...new Set([...CATS, ...data.spends.map(s => s.cat)])];
/* little pictures for each type of spending */
const ICON = {
  Food: 'M7 3v7a2.500 2.500 0 0 0 5 0V3M9.500 3v18M17 21v-7h-2.500V7c0-2.500 1-4 2.500-4z', Groceries: 'M4 9h16l-1.800 10.500H5.800zM8 9l3-6M16 9l-3-6M10 13v3M14 13v3',
  Bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.500 8h5M9.500 12h5', 'Gas and car': 'M4 16v-3l2-6h12l2 6v3zM4 13h16M7 16v2.500M17 16v2.500',
  Games: 'M7 8h10a4 4 0 0 1 4 4.500c0 2.500-.8 4.500-2.500 4.500S16 14.500 15 14.500H9c-1 0-1.800 2.500-3.500 2.500S3 15 3 12.500A4 4 0 0 1 7 8zM8 10.500v2.500M6.800 11.800h2.500M16 11.500h.01',
  Subscriptions: 'M5 11a7 7 0 0 1 12-4.500L19 8.500M19 4v4.500h-4.500M19 13a7 7 0 0 1-12 4.500L5 15.500M5 20v-4.500h4.500', Clothes: 'M8.500 4 3.500 7l2 4L8 10v10h8V10l2.500 1 2-4-5-3a3.500 3.500 0 0 1-7 0z',
  'Phone and internet': 'M8 3h8v18H8zM11 18h2', Giving: 'M12 20S4 15 4 9.300A4.200 4.200 0 0 1 12 7.500 4.200 4.200 0 0 1 20 9.300C20 15 12 20 12 20z', Other: 'M4 12.500V4h8.500l8 8-8.500 8.500zM8.500 8.500h.01',
};
const chip = c => `<span class="ico" style="--c:${hue(c)}" aria-hidden="true">${ICON[c] ? `<svg viewBox="0 0 24 24"><path d="${ICON[c]}"/></svg>` : esc([...c][0]?.toUpperCase() || '?')}</span>`;
const hue = c => { const i = CATS.indexOf(c); return PAL[(i >= 0 ? i : [...c].reduce((n, x) => n + x.charCodeAt(0), 0)) % PAL.length]; };

/* ---------- sound: everything is made here, no files ---------- */
const S = (() => {
  let ac = null, hum = null, flick = null;
  const ctx = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch { return null; } };
  function tone(f, at, len, type = 'sine', vol = 0.1, to = f) {
    if (!feel.sfx || !ctx()) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.03);
  }
  const run = (notes, step, len, type, vol) => notes.forEach((f, i) => tone(f, i * step, len, type, vol));
  return {
    tap: () => tone(520, 0, 0.07, 'triangle', 0.06, 760),
    coin: () => { tone(988, 0, 0.08, 'square', 0.035); tone(1319, 0.08, 0.28, 'square', 0.035); },
    drain: () => { tone(620, 0, 0.28, 'sine', 0.11, 210); tone(300, 0.16, 0.16, 'triangle', 0.06, 160); },
    pour: i => { for (let k = 0; k < 9; k++) tone([300, 380, 480][i] * (1 + k * 0.09), k * 0.055, 0.09, 'sine', 0.09, [300, 380, 480][i] * (1.25 + k * 0.09)); },
    win: () => { run([523, 659, 784, 1047, 1319], 0.09, 0.32, 'triangle', 0.1); tone(262, 0, 0.7, 'sine', 0.08); },
    level: () => { run([392, 523, 659, 784, 1047, 1319, 1568], 0.08, 0.4, 'triangle', 0.1); run([523, 659, 784], 0, 1.3, 'sine', 0.05); },
    /* one bill landing: a soft papery flick, a little different each time */
    bill() {
      if (!feel.sfx || (navigator.userActivation && !navigator.userActivation.hasBeenActive) || !ctx()) return;
      if (!flick) { flick = ac.createBuffer(1, ac.sampleRate * 0.06, ac.sampleRate); const d = flick.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
      const o = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.buffer = flick; f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 2600; g.gain.value = 0.16; o.connect(f).connect(g).connect(ac.destination); o.start();
      tone(700 + Math.random() * 500, 0, 0.04, 'sine', 0.018);
    },
    oops: () => tone(220, 0, 0.2, 'triangle', 0.1, 150),
    hum(on) {
      if (hum) { const h = hum; hum = null; clearInterval(h.timer); h.out.gain.setTargetAtTime(0.0001, ac.currentTime, 0.5); setTimeout(() => h.all.forEach(o => o.stop()), 2500); }
      if (!on || !ctx()) return;
      const out = ac.createGain(); out.gain.value = 0.0001; out.gain.setTargetAtTime(0.035, ac.currentTime, 2); out.connect(ac.destination);
      const sets = [[110, 164.8, 220, 277.2], [98, 146.8, 220, 246.9], [123.5, 164.8, 207.7, 246.9], [110, 146.8, 185, 277.2]]; let n = 0;
      const all = sets[0].map((f, i) => { const o = ac.createOscillator(); o.frequency.value = f; o.detune.value = i * 3 - 4; o.connect(out); o.start(); return o; });
      hum = { out, all, timer: setInterval(() => { n = (n + 1) % sets.length; all.forEach((o, i) => o.frequency.setTargetAtTime(sets[n][i], ac.currentTime, 2.5)); }, 11000) };
    },
  };
})();

/* ---------- the slow neon sky ---------- */
const sky = $('sky').getContext('2d');
let skyCol = [], lidCol = '', night = '#0a0612';
function paintSky(t) {
  const W = 160, H = 100; sky.globalCompositeOperation = 'source-over'; sky.fillStyle = night; sky.fillRect(0, 0, W, H);
  sky.globalCompositeOperation = 'lighter'; sky.lineCap = 'round';
  skyCol.forEach((c, i) => {
    sky.strokeStyle = c; sky.beginPath();
    for (let x = -4; x <= W + 4; x += 4) sky.lineTo(x, H * (0.16 + 0.24 * i) + Math.sin(x * 0.028 * (1 + i * 0.2) + t * 0.12 + i * 2) * 11 + Math.sin(x * 0.011 - t * 0.07 + i) * 17);
    for (let w = 26; w > 1; w -= 2.5) { sky.lineWidth = w; sky.globalAlpha = 0.035; sky.stroke(); }
  });
  sky.globalAlpha = 1;
}
let skyAt = 0;
function skyLoop(ms) { if (!feel.move) return; if (ms - skyAt > 60) { skyAt = ms; paintSky(ms / 1000); } requestAnimationFrame(skyLoop); }

function applyFeel() {
  document.documentElement.classList.toggle('still', !feel.move);
  document.documentElement.dataset.look = LOOKS[feel.look] ? feel.look : 'neon';
  const c = getComputedStyle(document.documentElement), v = n => c.getPropertyValue('--' + n).trim();
  skyCol = ['bills', 'allow', 'save', 'go'].map(v); lidCol = v('field'); night = v('night'); document.querySelector('meta[name=theme-color]').content = night;
  paintSky(3); if (feel.move) requestAnimationFrame(skyLoop);
}
const BUBBLES = [18, 41, 63, 82].map((x, i) => `<i style="left:${x}%;animation-delay:${-i * 1.3}s;animation-duration:${4 + i * 0.9}s"></i>`).join('');
document.querySelectorAll('.liq').forEach(l => { l.innerHTML = BUBBLES; });

/* ---------- saving ---------- */
const bare = ({ id, ...v }) => v;
const newId = list => refs[list].doc().id;
async function write(list, id, v) {
  for (let k = 0; ; k++) {
    try { const r = refs[list].doc(id); return await (v ? r.set(v) : r.delete()); }
    catch (e) { if (k > 4 || !['resource_exhausted', 'unavailable'].includes(e?.code)) throw e; await wait(k ? 2500 : 600); }
  }
}
const why = e => e?.code === 'quota_exceeded' ? 'Your storage is full, so that didn’t save. Delete some old entries and try again.' : 'That didn’t save. Check your connection and try again.';

async function remove(list, id, quiet) {
  const back = [], x = find(list, id); if (!x) return;
  if (list === 'pots') {
    const left = Core.balances(data)[id], m = left && newId('moves');
    if (left) await write('moves', m, { date: now(), from: id, to: 'allowance', amount: left, at: Date.now() });
    await write('pots', id, { ...bare(x), gone: true });
    return toast(left ? `Deleted. ${fmt(left)} went to ${potIn('allowance')}.` : 'Deleted.', async () => { await write('pots', id, bare(x)); if (m) await write('moves', m, null); });
  }
  const kill = async (l, o) => { back.push([l, o.id, bare(o)]); await write(l, o.id, null); };
  await kill(list, x);
  if (list === 'spends') {
    for (const g of data.goals) {
      if (x.goalId === g.id && g.done) { back.push(['goals', g.id, bare(g)]); await write('goals', g.id, { ...bare(g), done: null }); }
      if (g.spendId === id && !Core.goalSaved(data, g.id)) await kill('goals', g);
    }
  }
  if (!quiet) toast('Deleted.', async () => { for (const [l, i, v] of back) await write(l, i, v); });
}

let toastTimer = 0;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('toast').innerHTML = `<div><span>${esc(text)}</span>${undo ? '<button type="button">Undo</button>' : ''}</div>`;
  if (undo) $('toast').querySelector('button').onclick = async () => { $('toast').innerHTML = ''; S.coin(); try { await undo(); } catch (e) { toast(why(e)); } };
  toastTimer = setTimeout(() => { $('toast').innerHTML = ''; }, undo ? 9000 : 4000);
}

/* ---------- drawing the screens ---------- */
const bar = (w, c) => `<span class="bar"${c ? ` style="--c:${c}"` : ''}><i style="--w:${Math.max(0, Math.min(1, w || 0))}"></i></span>`;
const act = (name, args) => `data-do="${name}" data-args="${esc(JSON.stringify(args || {}))}"`;
const none = t => `<p class="none">${t}</p>`;

function roll(el, to) {
  const from = el._v ?? 0; el._v = to;
  if (!feel.move || from === to || document.hidden) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), token = el._t = {};
  const step = t => { if (el._t !== token) return; const k = Math.min(1, (t - t0) / 700), e = 1 - (1 - k) ** 3; el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step); setTimeout(() => { if (el._t === token) el.textContent = fmt(to); }, 900);
}
function tank(pot, level, text) {
  const l = $('t-' + pot), v = Math.max(0, Math.min(1, level || 0)).toFixed(3);
  if (l._l !== undefined && l._l !== v) { const g = l.parentElement; g.classList.remove('splash'); void g.offsetWidth; g.classList.add('splash'); }
  l._l = v; l.style.setProperty('--l', v); $('cap-' + pot).innerHTML = text;
}
const spendRow = s => `<button type="button" class="row" ${act('spend', { id: s.id })}>${chip(s.cat)}<span class="w">${esc(s.what)}<small>${esc(s.cat)}${s.from !== 'allowance' ? ' · from ' + esc(potIn(s.from)) : ''}${s.hist ? ' · before you started' : ''}</small></span><span class="amt">${fmt(s.amount)}</span></button>`;
function byDay(list) {
  let d = '';
  return list.map(s => (s.date !== d ? `<p class="day">${cap(nice(d = s.date))}</p>` : '') + spendRow(s)).join('');
}
function catBars(list, tap, lims = []) {
  const c = Core.byCategory(list), top = c[0]?.amount;
  for (const l of lims) { const i = c.findIndex(x => x.cat === l.cat), x = { cat: l.cat, amount: l.spent, l }; i < 0 ? c.push(x) : c[i] = x; }
  const say = x => !x.l ? fmt(x.amount) : x.l.left < 0 ? `<b class="over">${fmt(-x.l.left)} over</b>` : `${fmt(x.amount)} of ${short(x.l.amount)}`, much = x => x.l ? x.amount / x.l.amount : x.amount / top, col = x => x.l && x.l.left < 0 ? 'var(--hot)' : hue(x.cat);
  return c.map(x => tap ? `<button type="button" class="row cat" style="display:grid" data-cat="${esc(x.cat)}">${chip(x.cat)}<span class="w">${esc(x.cat)}</span><span>${say(x)}</span>${bar(much(x), col(x))}</button>`
    : `<div class="cat">${chip(x.cat)}<span>${esc(x.cat)}</span><span>${say(x)}</span>${bar(much(x), col(x))}</div>`).join('');
}
const newest = (a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : (b.at || 0) - (a.at || 0);
const until = st => st.end && !st.late ? st.end : addDays(now(), 14);

function render() {
  const has = !!data.settings, jar = location.hash === '#jar'; showOwn(); pill();
  $('v-load').hidden = true; $('v-start').hidden = has || jar; $('nav').hidden = !has;
  document.body.classList.toggle('in-jar', jar); $('v-jar').hidden = !jar;
  if (jar) { for (const t of TABS) $('v-' + t).hidden = true; jarScreen(); if (has) checkWins(Core.wins(data, now())); return; }
  Jar.stop();
  const tab = has ? (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home') : '';
  for (const t of TABS) $('v-' + t).hidden = t !== tab;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('j-back').href = '#' + (tab || 'home');
  if (!has) return;
  document.querySelectorAll('[data-pot]').forEach(e => { e.textContent = potName(e.dataset.pot); });
  const t = now(), st = Core.status(data, t), b = Core.balances(data), w = Core.wins(data, t);
  ({ home, spending, bills, goals, pay })[tab](t, st, b, w);
  checkWins(w);
}

function home(t, st, b, w) {
  roll($('h-num'), st.left);
  const plan = Core.dayPlan(data, t);
  $('h-sub').innerHTML = st.late ? `Payday was ${nice(st.end)}. Split your check when it lands.`
    : st.left <= 0 ? (st.end ? `Payday is ${nice(st.end)}.` : 'Your next check fills this back up.')
    : (plan.left >= 0 ? `<b>${fmt(Math.min(plan.left, st.left))}</b> is safe to spend today.` : `You’re ${fmt(-plan.left)} over today’s safe amount.`) + (st.end ? ` Payday is ${nice(st.end)}${st.daysLeft > 1 ? `, ${days(st.daysLeft)} away` : ''}.` : '');
  tank('allowance', st.base > 0 ? st.left / st.base : 0, st.base > 0 && st.left > 0 ? `${Math.round(100 * st.left / st.base)}% left` : 'Empty');
  const stop = Core.milestone(Math.max(0, b.savings));
  tank('savings', b.savings / stop, `${fmt(b.savings)}<br>Next stop ${fmt(stop).replace('.00', '')}`);
  const due = Core.dueTotal(data, until(st)), round = Math.max(due, Core.sum(data.bills, x => x.amount));
  tank('bills', round ? b.bills / round : b.bills > 0 ? 1 : 0, `${fmt(b.bills)}<br>${!data.bills.length ? 'No bills yet' : b.bills >= due ? 'Covered to payday' : `${fmt(due - b.bills)} short`}`);
  /* added pots get their own smaller tanks; they're only rebuilt when the pots themselves change */
  const mine = Core.openPots(data), box = $('h-pots'), sig = JSON.stringify(mine.map(p => [p.id, p.name, p.color]));
  if (box._sig !== sig) { box._sig = sig; box.hidden = !mine.length; box.innerHTML = mine.map(p => `<button type="button" class="tank" style="--c:${potCol(p.id)}" ${act('pot', { id: p.id })}><span class="glass"><span class="liq" id="t-${p.id}">${BUBBLES}</span></span><b>${esc(p.name)}</b><span id="cap-${p.id}"></span></button>`).join(''); }
  for (const p of mine) { const l = Core.potLevel(data, p.id, t); tank(p.id, l.level, fmt(l.left)); }
  $('h-again').innerHTML = Core.regulars(data, t).map(s => `<button type="button" ${act('again', { id: s.id })} aria-label="Log ${esc(s.what)} again, ${fmt(s.amount)}">${chip(s.cat)}${esc(s.what)} ${short(s.amount)}</button>`).join('');
  $('safe').hidden = !needsBackup(t);
  $('h-lvl').innerHTML = `<b>Level ${w.level}</b><span>${w.streak ? `${days(w.streak)} in a row under your safe amount` : w.title}</span>${bar((w.xp - w.from) / (w.to - w.from))}`;
  const a = Core.advice(data, t)[0];
  $('next').innerHTML = a ? `<p>${esc(a.text)}</p>${a.act ? `<button type="button" ${act(a.act, a.args)}>${esc(a.label)}</button>` : ''}` : `<p>You’re on track. Nothing to do right now.</p>`;
  const list = data.spends.filter(s => s.date >= st.start && s.from !== 'bills');
  $('cat-h').textContent = `Where it went since ${nice(st.start)}`;
  $('h-cats').innerHTML = catBars(list, false, Core.limits(data, t)) || none('Nothing logged yet. Your spending shows up here by type.');
  $('h-last').innerHTML = byDay([...data.spends].sort(newest).slice(0, 6)) || none('Tap “Log spending” after you buy something.');
  burn(t, st);
}

function burn(t, st) {
  const svg = $('burn'), W = svg.clientWidth, H = 230; if (!W) return;
  const pts = Core.series(data, t), first = pts[0].date;
  const day1 = Core.sum(data.spends, s => s.date === first && s.from === 'allowance' && !s.hist ? s.amount : 0);
  const end = st.end && !st.late ? st.end : addDays(t, 7), span = Math.max(1, diff(first, end));
  const vals = [pts[0].value + day1, ...pts.map(p => p.value)].map(v => Math.max(0, v)), top = Math.max(100, ...vals);
  const x = i => 4 + (W - 8) * Math.min(i, span) / span, y = v => H - 30 - (H - 62) * v / top, n = Math.min(pts.length, span);
  const line = vals.slice(0, n + 1).map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L');
  const tx = x(n), last = vals[n], side = tx > W * 0.6 ? 'end' : 'start';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('aria-label', `${potName('allowance')} went from ${fmt(vals[0])} to ${fmt(st.left)} so far${st.end ? `, with payday ${nice(st.end)}` : ''}.`);
  svg.innerHTML = `<defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop style="stop-color:var(--allow)"/><stop offset="1" style="stop-color:var(--allow);stop-opacity:.25"/></linearGradient></defs>
    <path d="M${tx} ${y(last)}L${x(span)} ${y(0)}L${tx} ${y(0)}Z" style="fill:var(--allow);opacity:.16"/><path d="M${x(0)} ${y(0)}L${line}L${tx} ${y(0)}Z" fill="url(#gr)"/><path d="M${line}" fill="none" style="stroke:color-mix(in srgb,var(--allow) 55%,#fff)" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${tx} ${y(last)}L${x(span)} ${y(0)}" style="stroke:var(--go)" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/><circle cx="${tx}" cy="${y(last)}" r="7" style="fill:var(--go);stroke:var(--night)" stroke-width="3"/>
    <text x="${tx + (side === 'end' ? -4 : 6)}" y="${Math.max(14, y(last) - 14)}" text-anchor="${side}">Now ${fmt(st.left)}</text>
    <text x="4" y="${H - 8}">${esc(cap(nice(first)))}</text><text x="${W - 4}" y="${H - 8}" text-anchor="end">${st.end && !st.late ? 'Payday, ' + esc(nice(st.end)) : esc(cap(nice(end)))}</text>`;
}

function spending(t, st) {
  const when = $('s-when').value, q = $('s-find').value.trim().toLowerCase(), m = t.slice(0, 7), lm = Core.addMonths(m + '-01', -1).slice(0, 7);
  const list = data.spends.filter(s => (when === 'all' || (when === 'check' ? s.date >= st.start : s.date.startsWith(when === 'month' ? m : lm))) && (!q || `${s.what} ${s.cat}`.toLowerCase().includes(q))).sort(newest);
  $('s-sum').textContent = `${fmt(Core.sum(list, s => s.amount))} spent`;
  const cmp = when === 'check' && !q ? Core.compare(data, t) : null, d = cmp && cmp.then - cmp.spent;
  $('s-cmp').hidden = !cmp; if (cmp) $('s-cmp').innerHTML = d > 0 ? `<b>${fmt(d)} less</b> than by this point last check.` : d < 0 ? `${fmt(-d)} more than by this point last check.` : 'The same as by this point last check.';
  $('s-cats').innerHTML = catBars(list, true, when === 'check' && !q ? Core.limits(data, t) : []) || none('Nothing here for that choice.');
  $('s-list').innerHTML = (byDay(list.slice(0, shown)) || none(data.spends.length ? 'No purchases match.' : 'Nothing logged yet. Log one yourself or import a statement from your bank.')) + (list.length > shown ? `<button type="button" id="more">Show ${Math.min(200, list.length - shown)} more</button>` : '');
}

function bills(t, st, b) {
  const u = until(st), due = Core.dueTotal(data, u);
  $('b-sum').textContent = !data.bills.length ? 'Add rent, phone, insurance and subscriptions. Each check then covers them before anything else.'
    : `${fmt(b.bills)} is set aside. ${fmt(due)} is due by ${nice(u)}, so you’re ${b.bills >= due ? 'covered.' : fmt(due - b.bills) + ' short.'}`;
  $('b-list').innerHTML = data.bills.map(x => ({ x, d: Core.nextDue(x, data.spends) })).sort((p, q) => p.d < q.d ? -1 : 1).map(({ x, d }) => `<div class="row"><span class="dot" style="--c:var(--bills)"></span><span class="w">${esc(x.name)} <small class="${d < t ? 'late' : ''}">${d < t ? 'Was due' : 'Due'} ${nice(d)}${x.every === 'year' ? ', yearly' : ''}</small></span><span class="amt">${fmt(x.amount)}</span><button type="button" class="small" ${act('bill', { id: x.id })} aria-label="Edit ${esc(x.name)}">Edit</button><button type="button" class="small go" ${act('pay', { billId: x.id })} aria-label="Mark ${esc(x.name)} paid">Paid</button></div>`).join('') || none('No bills yet.');
}

function goals(t, st, b, w) {
  $('g-sum').textContent = `${fmt(b.savings)} in ${potIn('savings')}. ${fmt(Core.freeSavings(data))} of it isn’t set aside for a goal.`;
  const open = data.goals.filter(g => !Core.isDone(data, g)), done = data.goals.filter(g => Core.isDone(data, g));
  $('g-list').innerHTML = open.map(g => {
    const s = Core.goalSaved(data, g.id), left = g.target - s;
    return `<div class="card goal ${g.kind}"><h2>${g.kind === 'payback' ? 'Pay back: ' : ''}${esc(g.name)}</h2>${bar(s / g.target)}<p>${fmt(s)} of ${fmt(g.target)}. ${left <= 0 ? 'You’ve got enough!' : g.kind === 'payback' ? `Your next check will put ${fmt(left)} back.` : `${fmt(left)} to go.`}</p>
      <div class="acts">${left <= 0 ? `<button type="button" class="small go" ${act('bought', { id: g.id })}>I bought it</button>` : `<button type="button" class="small go" ${act('goalMoney', { id: g.id })}>${g.kind === 'payback' ? 'Pay some back' : 'Add money'}</button>`}${g.kind === 'save' && s > 0 ? `<button type="button" class="small" ${act('goalMoney', { id: g.id, out: true })}>Take out</button>` : ''}<button type="button" class="small" ${act('goal', { id: g.id })}>Edit</button></div></div>`;
  }).join('') + (done.length ? `<div class="card goal"><h2>Done</h2>${done.map(g => `<button type="button" class="row" ${act('goal', { id: g.id })}><span class="w">${esc(g.name)}<small>${g.kind === 'payback' ? 'Paid back' : 'Bought'}</small></span><span class="amt">${fmt(g.target)}</span></button>`).join('')}</div>` : '') || `<div class="card">${none('Nothing to save for yet. Add something you want and give it a price.')}</div>`;
  $('w-h').textContent = `Level ${w.level}: ${w.title}`;
  $('w-bar').innerHTML = `${bar((w.xp - w.from) / (w.to - w.from))}<p class="hint">${w.to - w.xp} points to level ${w.level + 1}. You get points for logging, splitting checks, saving, paying on time and staying under your safe amount.${w.best ? ` Best run so far: ${days(w.best)}.` : ''}</p>`;
  $('w-list').innerHTML = w.badges.map((x, i) => `<div class="badge${x.got ? ' got' : ''}" style="--m:${PAL[i % 6]}"><span class="medal">${esc(x.mark)}</span><b>${esc(x.name)}</b><span>${x.got ? 'Earned' : esc(x.how)}</span></div>`).join('');
}

/* ---------- the jar ---------- */
const jarHas = () => Math.max(0, Core.jarTotal(data)), jarPart = () => data.jar ? jarHas() / data.jar.target : 0;
const jarPct = () => { const p = jarPart(); return p > 0 && p < 0.01 ? 'Under 1%' : Math.floor(Math.min(1, p) * 100) + '%'; };
function pill() {
  const p = Math.min(1, jarPart()); $('jar-pill').hidden = false; $('jar-pct').textContent = data.jar ? jarPct().replace('Under ', '<') : '';
  $('jp-a').setAttribute('offset', p); $('jp-b').setAttribute('offset', p);
}
function jarScreen() {
  const j = data.jar, has = jarHas(), n = $('j-num'), at = Core.jarDate(data, now()), full = at && shortDate(at);
  $('j-edit').hidden = $('j-add').hidden = !j; $('j-out').hidden = !has; $('j-set').hidden = !!j;
  $('j-for').textContent = j?.name || ''; $('j-for').hidden = !j?.name;
  if (j) roll(n, has); else { n._t = null; n._v = 0; n.textContent = 'Fill the jar'; }
  $('j-sub').textContent = !j ? 'Pick an amount to reach. Everything you add drops in as cash, and the jar is full when you get there.'
    : has >= j.target ? `The jar is full\nYour goal was ${short(j.target)}` : `${jarPct()} of ${short(j.target)}\n${short(j.target - has)} to go${full ? `\nFull around ${full}` : ''}`;
  return Jar.show(jarPart());
}
const jarWin = j => ({ title: 'The jar is full', text: `You reached ${short(j.target)}${j.name ? ` for ${j.name}` : ''}.`, cash: true });
const jarMove = m => m.to === 'jar' ? `Into the jar from ${m.from === 'new' ? 'new money' : esc(potIn(m.from))}` : m.to === 'out' ? 'Out of the jar and spent' : `Out of the jar to ${esc(potIn(m.to))}`;

/* the cut of each check someone chose for savings, the jar or a pot of their own */
const cutOf = c => c.amt != null ? short(c.amt) : `${c.pct || 0}%`;
const cutText = k => cutOf({ amt: data.settings[k + 'Amt'], pct: data.settings[k + 'Pct'] });
function splitText() {
  const s = data.settings, to = [`${cutText('save')} goes to ${potIn('savings')}`, ...Core.openPots(data).filter(p => p.amt || (p.amt == null && p.pct)).map(p => `${cutOf(p)} to ${p.name}`), ...(data.jar && (s.jarAmt || (s.jarAmt == null && s.jarPct)) ? [`${cutText('jar')} to the jar`] : [])];
  return `From each check, ${to.length > 1 ? to.slice(0, -1).join(', ') + ' and ' + to.at(-1) : to[0]}.`;
}

const FREQ = { weekly: 'every week', biweekly: 'every two weeks', twice: 'twice a month', monthly: 'once a month', irregular: 'on no fixed schedule' };
function pay(t, st, b) {
  const s = data.settings;
  $('p-sum').textContent = `You’re paid ${FREQ[s.freq]}${st.end ? `. ${st.late ? 'Payday was' : 'Next payday is'} ${nice(st.end)}` : ''}. ${splitText()}`;
  $('p-checks').innerHTML = [...data.checks].sort(newest).slice(0, 60).map(c => `<button type="button" class="row" ${act('check', { id: c.id })}><span class="w">${cap(nice(c.date))}${c.kind === 'extra' ? ' (extra money)' : ''}<small>${[[potName('bills'), c.bills], [potName('savings'), c.savings + Core.paybackTotal(c)], ...(c.pots || []).map(x => [potName(x.id), x.amount]), ...(c.jar ? [['Jar', c.jar]] : []), [potName('allowance'), c.allowance]].map(([n, v]) => `${esc(n)} ${fmt(v)}`).join(' · ')}</small></span><span class="amt">${fmt(c.amount)}</span></button>`).join('') || none('Your checks show up here once you split one.');
  $('p-pots').innerHTML = pots().map(p => `<div class="row"><span class="dot" style="--c:${potCol(p)}"></span><span class="w">${esc(potName(p))}</span><span class="amt">${fmt(b[p])}</span><button type="button" class="small" ${act('pot', BASE[p] ? { base: p } : { id: p })} aria-label="Edit ${esc(potName(p))}">Edit</button><button type="button" class="small" ${act('fix', { pot: p })} aria-label="Correct ${esc(potName(p))}">Correct</button></div>`).join('');
  $('p-add').hidden = Core.openPots(data).length >= MOST;
  $('p-moves').innerHTML = [...data.moves].sort(newest).slice(0, 40).map(m => {
    const g = m.goalId && find('goals', m.goalId)?.name;
    return `<button type="button" class="row" ${act('unmove', { id: m.id })}><span class="w">${m.to === 'jar' || m.from === 'jar' ? jarMove(m) : m.from === 'fix' ? `Corrected ${esc(potIn(m.to))}` : m.goalId ? (m.amount < 0 ? 'Out of ' : 'Towards ') + esc(g || 'a deleted goal') : `${esc(potName(m.from))} to ${esc(potIn(m.to))}`}<small>${cap(nice(m.date))}</small></span><span class="amt">${fmt(m.amount)}</span></button>`;
  }).join('') || none('Money you move between pots shows up here.');
}

/* a nudge when there's enough in here to miss, and it has changed since the last backup */
function needsBackup(t) {
  if (!own || (saved('snooze') || '') > t) return false;
  const last = saved('backed'), all = [...data.spends, ...data.checks, ...data.moves];
  return all.length >= 8 && diff(last || data.settings.start, t) >= (last ? 14 : 5) && (!last || all.some(x => x.at && Core.today(new Date(x.at)) > last));
}
function showOwn() {
  if (!own) return;
  const at = saved('backed');
  $('own').hidden = $('start-restore').hidden = false; $('tip').hidden = !own.needsIcon;
  $('own-p').textContent = `Everything you enter stays on this device, in this browser. If you clear your browser data or lose the device, it’s gone, so save a backup now and then. ${at ? `Last backup: ${nice(at)}.` : 'No backup yet.'}`;
}

/* ---------- celebrations ---------- */
const queue = [];
function checkWins(w) {
  const got = w.badges.filter(b => b.got).map(b => b.id);
  if (seenWins) {
    w.badges.filter(b => b.got && !seenWins.badges.includes(b.id)).slice(0, 3).forEach(b => queue.push({ badge: b, m: PAL[w.badges.indexOf(b) % 6] }));
    if (w.level > seenWins.level) queue.push({ level: w });
  }
  const badges = [...new Set([...(seenWins?.badges || []), ...got])], level = Math.max(seenWins?.level || 1, w.level);
  if (!seenWins || badges.length !== seenWins.badges.length || level !== seenWins.level) saved('seen', seenWins = { badges, level });
  setTimeout(party, 500);
}
function party() {
  if (busy || dlg || $('show').open || !queue.length) return;
  const q = queue.shift(), box = $('show-b'), ok = '<button type="button" class="go" id="show-ok">Nice</button>';
  if (q.check) {
    const c = q.check, save = c.savings + Core.paybackTotal(c), st = Core.status(data, now());
    const parts = [[potCol('bills'), potName('bills'), c.bills], [potCol('savings'), potName('savings'), save], ...(c.pots || []).map(x => [potCol(x.id), potName(x.id), x.amount]), [potCol('allowance'), potName('allowance'), c.allowance]], gap = parts.length > 3 ? 450 : 750;
    box.innerHTML = `<h2 id="show-h">+${fmt(c.amount)}</h2><div class="tanks">${parts.map(([k, n, v]) => `<div class="tank" style="--c:${k}"><span class="glass"><span class="liq"></span></span><b>${esc(n)}</b><span>${fmt(v)}</span></div>`).join('')}</div><p>${c.jar ? `${short(c.jar)} dropped in the jar. ` : ''}${st.daysLeft && st.perDay ? `That’s about ${fmt(st.perDay)} a day until payday, ${nice(st.end)}.` : 'All split and saved.'}</p>${ok}`;
    box.querySelectorAll('.liq').forEach((l, i) => setTimeout(() => { l.style.setProperty('--l', c.amount ? Math.max(parts[i][2] ? 0.05 : 0, parts[i][2] / c.amount) : 0); if (parts[i][2]) S.pour(i % 3); }, 350 + i * gap));
    setTimeout(() => { S.coin(); confetti(60); }, 350 + parts.length * gap);
  } else if (q.badge) { box.innerHTML = `<span class="medal" style="--m:${q.m}">${esc(q.badge.mark)}</span><h2 id="show-h">${esc(q.badge.name)}</h2><p>New badge: ${esc(q.badge.how.toLowerCase())}.</p>${ok}`; S.win(); }
  else if (q.level) { box.innerHTML = `<span class="medal">${q.level.level}</span><h2 id="show-h">Level ${q.level.level}</h2><p>You’re now “${esc(q.level.title)}”.</p>${ok}`; S.level(); }
  else { box.innerHTML = `<h2 id="show-h">${esc(q.title)}</h2><p>${esc(q.text)}</p>${ok}`; S.win(); }
  $('show').showModal(); $('show-ok').focus();
  if (!q.check) confetti(110, q.cash);
}
function confetti(n, cash) {
  const bills = cash ? Jar.bills() : [];
  if (!feel.move || !$('show').open) return;
  const c = $('bits'), W = c.width = innerWidth, H = c.height = innerHeight, g = c.getContext('2d');
  const p = Array.from({ length: n }, (_, i) => ({ x: W / 2, y: H * 0.42, a: Math.random() * 6.28, s: 4 + Math.random() * 11, r: Math.random() * 6, v: Math.random() * 0.3 - 0.15, w: 5 + Math.random() * 8, c: PAL[i % PAL.length], img: bills[i % bills.length] }));
  const t0 = performance.now(); let last = t0;
  (function step(t) {
    const k = (t - t0) / 1900, dt = Math.min(3, (t - last) / 16); last = t; g.clearRect(0, 0, W, H);
    if (k >= 1 || !$('show').open) return;
    g.globalAlpha = Math.min(1, 2 - 2 * k);
    for (const b of p) { b.x += Math.cos(b.a) * b.s * dt; b.y += (Math.sin(b.a) * b.s + k * 13) * dt; b.s *= 0.97 ** dt; b.r += b.v * dt; g.save(); g.translate(b.x, b.y); g.rotate(b.r); if (b.img) g.drawImage(b.img, -26, -12, 52, 52 * b.img.height / b.img.width); else { g.fillStyle = b.c; g.fillRect(-b.w / 2, -2, b.w, 4); } g.restore(); }
    requestAnimationFrame(step);
  })(t0);
}

/* ---------- forms ---------- */
const money = (id, label, v, o = {}) => `<div class="fld${o.big ? ' big' : ''}"><label for="${id}">${label}</label><div class="money"><input id="${id}" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${v == null ? '' : plain(v)}"></div>${o.hint ? `<p class="hint">${o.hint}</p>` : ''}</div>`;
const text = (id, label, v = '', more = '') => `<div class="fld"><label for="${id}">${label}</label><input id="${id}" autocomplete="off" maxlength="80" value="${esc(v)}" ${more}></div>`;
const date = (id, label, v, more = '', hint = '') => `<div class="fld"><label for="${id}">${label}</label><input id="${id}" type="date" value="${esc(v || '')}" ${more}>${hint ? `<p class="hint">${hint}</p>` : ''}</div>`;
const pick = (id, label, opts, v) => `<div class="fld"><label for="${id}">${label}</label><select id="${id}">${opts.map(([k, n]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;
const seg = (name, label, opts, v) => `<fieldset><legend>${label}</legend><div class="seg${opts.length > 3 ? ' many' : ''}">${opts.map(([k, n]) => `<label><input type="radio" id="${name}-${k}" name="${name}" value="${k}"${k === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>`;
const potSeg = (name, label, list, v, b = Core.balances(data)) => seg(name, label, list.map(p => [p, `${esc(potName(p))}<br>${fmt(b[p])}`]), v);
const tick = (id, label, on) => `<label class="tick"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span>${label}</span></label>`;
const val = id => $(id)?.value.trim() ?? '';
const cents = id => val(id) === '' ? 0 : parseMoney(val(id));
const chose = name => $('f').elements[name]?.value;
const bad = (id, msg) => { const e = Error(msg); e.field = id; e.mine = true; return e; };
const need = (id, msg) => { const c = parseMoney(val(id)); if (!(c > 0)) throw bad(id, msg); return c; };

/* choosing a percentage or a set amount of each check */
const cutForm = (id, label, hint, c) => seg(id + '-by', label, [['pct', 'A percentage'], ['amt', 'A set amount']], c.amt != null ? 'amt' : 'pct') + `<div class="fld" id="${id}-pctbox"><label for="${id}-pct"><b id="${id}-out"></b> of every check</label><input id="${id}-pct" type="range" min="0" max="100" value="${c.pct ?? 0}"></div><div id="${id}-amtbox">${money(id + '-amt', 'From every regular check', c.amt)}</div><p class="hint">${hint}</p>`;
const cutSync = id => { const set = chose(id + '-by') === 'amt'; $(id + '-pctbox').hidden = set; $(id + '-amtbox').hidden = !set; $(id + '-out').textContent = $(id + '-pct').value + '%'; };
function cutRead(id) {
  const pct = Number($(id + '-pct').value); if (chose(id + '-by') !== 'amt') return { pct };
  const amt = cents(id + '-amt'); if (amt === null || amt < 0) throw bad(id + '-amt', 'Check that amount.');
  return { pct, amt };
}

const D = {
  spend: {
    title: a => a.id ? 'Edit purchase' : a.billId ? 'Pay a bill' : a.goalId ? 'You bought it' : 'What did you spend?', list: 'spends',
    body(a) {
      const s = find('spends', a.id) || { from: 'allowance', date: now(), cat: 'Other', ...a }, b = Core.balances(data);
      const recent = a.id || a.billId || a.goalId ? [] : [...new Map([...data.spends].sort(newest).filter(x => !x.billId && !x.goalId && !x.key).map(x => [x.what.toLowerCase(), x])).values()].slice(0, 5);
      return money('x-amount', 'How much', s.amount, { big: true }) + text('x-what', 'What was it', s.what, 'placeholder="Lunch, gas, a game"') +
        (recent.length ? `<div class="chips" aria-label="Recent">${recent.map(x => `<button type="button" data-recent="${esc(x.id)}">${esc(x.what)}</button>`).join('')}</div>` : '') +
        `<div class="pair">${pick('x-cat', 'Type', [...cats().map(c => [c, c]), ['+', 'New type…']], s.cat)}${date('x-date', 'When', s.date, `max="${now()}"`)}</div><p class="hint" id="x-lim" hidden></p><div id="x-newbox" hidden>${text('x-new', 'Name the new type')}</div>` +
        potSeg('x-from', 'Take it from', [...new Set([...pots(), s.from])], s.from, b) + (a.id || a.goalId ? '' : `<div id="x-backbox" hidden>${tick('x-back', `I’ll pay this back to ${esc(potIn('savings'))} from my next check`)}</div>`);
    },
    init(a, restored) {
      let own = !!(a.id || a.cat || restored);
      const sync = () => { $('x-newbox').hidden = val('x-cat') !== '+'; if ($('x-backbox')) $('x-backbox').hidden = chose('x-from') !== 'savings';
        const l = Core.limits(data, now()).find(l => l.cat === val('x-cat')), old = find('spends', a.id), amount = Math.max(0, cents('x-amount') || 0), from = Core.period(data, now()).start;
        const had = old && old.cat === l?.cat && old.from !== 'bills' && !old.hist && old.date >= from ? old.amount : 0, left = l ? l.left + had - amount : 0;
        $('x-lim').hidden = !l || a.billId || chose('x-from') === 'bills' || val('x-date') < from; if (l) $('x-lim').innerHTML = left < 0 ? `<b class="over">That puts you ${fmt(-left)} over your ${esc(l.cat)} limit.</b>` : `Leaves ${fmt(left)} of your ${esc(l.cat)} limit.`;
      };
      $('x-what').oninput = () => { if (!own) $('x-cat').value = Core.guessCat(val('x-what'), data.spends); };
      $('x-cat').onchange = () => { own = true; sync(); if (val('x-cat') === '+') $('x-new').focus(); };
      $('dlg-b').onchange = $('dlg-b').oninput = sync;
      $('dlg-b').querySelectorAll('[data-recent]').forEach(c => { c.onclick = () => { const s = find('spends', c.dataset.recent); if (!s) return; S.tap(); $('x-what').value = s.what; $('x-cat').value = s.cat; own = true; if (!val('x-amount')) $('x-amount').value = plain(s.amount); sync(); }; });
      sync();
    },
    async save(a) {
      const amount = need('x-amount', 'Put in how much it was.'), day = val('x-date'), old = find('spends', a.id), start = data.settings.start;
      if (!Core.isDate(day) || day > now()) throw bad('x-date', 'Pick a date that isn’t in the future.');
      let cat = val('x-cat'); if (cat === '+') { cat = val('x-new'); if (!cat) throw bad('x-new', 'Give the new type a name.'); }
      const from = chose('x-from'), id = a.id || newId('spends'), what = val('x-what') || cat;
      const v = { ...(old && bare(old)), date: day, what, amount, cat, from, at: old?.at || Date.now(), hist: day < start || !!(old?.hist && old.date === day) };
      for (const k of ['billId', 'billDue', 'goalId']) if (a[k]) v[k] = a[k];
      await write('spends', id, v);
      if (a.goalId) { const g = find('goals', a.goalId); if (g) await write('goals', g.id, { ...bare(g), done: day }); queue.push({ title: `${g?.name || 'It'} is yours`, text: 'You saved for it and paid for it without touching your allowance.' }); }
      if (!a.id && !a.goalId && from === 'savings' && $('x-back')?.checked) await write('goals', newId('goals'), { name: what, kind: 'payback', target: amount, made: day, spendId: id });
      a.billId ? S.coin() : S.drain();
      toast(a.billId ? 'Paid. One less to think about.' : v.hist ? 'Saved. It’s from before you started, so it only shows in your history.' : `${fmt(amount)} logged.`, a.id ? null : () => remove('spends', id));
    },
  },

  check: {
    title: a => a.id ? 'Edit check' : 'Split a check', ok: 'Split it', list: 'checks',
    body(a) {
      const c = find('checks', a.id), s = data.settings;
      this.backs = data.goals.filter(g => g.kind === 'payback' && (c ? c.payback?.some(p => p.goalId === g.id) : !Core.isDone(data, g)));
      this.jar = !!(data.jar || c?.jar);
      this.pots = [...new Set([...Core.openPots(data).map(p => p.id), ...(c?.pots || []).map(x => x.id)])];
      const part = (id, name, col, v) => `<div class="part" style="--c:${col}"><label for="${id}">${name}</label><div class="money"><input id="${id}" inputmode="decimal" autocomplete="off" value="${v == null ? '' : plain(v)}"></div><p class="hint" id="${id}-h"></p></div>`;
      return money('c-amount', 'How much did you get', c?.amount, { big: true }) + `<div class="pair">${date('c-date', 'When', c?.date || now(), `max="${now()}" min="${s.start}"`)}${s.freq === 'irregular' && !a.id ? date('c-next', 'Next payday, if you know it', '', `min="${addDays(now(), 1)}"`) : ''}</div>` +
        tick('c-extra', 'This is extra money, not my regular check', c?.kind === 'extra') + `<div class="split" id="c-bar" aria-hidden="true"></div>` +
        part('c-bills', esc(potName('bills')), potCol('bills'), c?.bills) + this.backs.map((g, i) => part('c-back' + i, 'Pay back: ' + esc(g.name), 'var(--hot)', c?.payback.find(p => p.goalId === g.id)?.amount)).join('') + part('c-save', esc(potName('savings')), potCol('savings'), c?.savings) + this.pots.map((p, i) => part('c-pot' + i, esc(potName(p)), potCol(p), c ? c.pots?.find(x => x.id === p)?.amount || 0 : null)).join('') + (this.jar ? part('c-jar', 'The jar', 'var(--cash)', c?.jar || 0) : '') + part('c-allow', esc(potName('allowance')), potCol('allowance'), c?.allowance) +
        `<p class="hint">Change any amount you like. The difference goes to ${esc(potIn('allowance'))}, or to ${esc(potIn('savings'))} if you type ${esc(potIn('allowance'))} yourself.${a.id ? '' : ' You can try a check you haven’t got yet: nothing saves until you tap “Split it”.'}</p>`;
    },
    init(a, restored) {
      const mine = new Set(), ids = ['c-bills', ...this.backs.map((g, i) => 'c-back' + i), 'c-save', ...this.pots.map((p, i) => 'c-pot' + i), ...(this.jar ? ['c-jar'] : [])];
      let typed = false; /* the allowance was typed in, so savings takes up the difference */
      if (a.id || restored) ids.forEach(i => mine.add(i));
      const go = () => {
        const amount = Math.max(0, parseMoney(val('c-amount')) || 0), day = Core.isDate(val('c-date')) ? val('c-date') : now(), kind = $('c-extra').checked ? 'extra' : 'regular';
        const r = Core.suggestSplit(data, { amount, date: day, kind, payday: Core.isDate(val('c-next')) ? val('c-next') : undefined });
        const want = { 'c-bills': r.bills, 'c-save': r.savings, 'c-jar': r.jar }; this.backs.forEach((g, i) => { want['c-back' + i] = r.payback.find(p => p.goalId === g.id)?.amount || 0; });
        this.pots.forEach((p, i) => { want['c-pot' + i] = r.pots.find(x => x.id === p)?.amount || 0; });
        for (const i of ids) if (!mine.has(i)) $(i).value = amount ? plain(want[i]) : '';
        const add = () => ids.map(i => Math.max(0, cents(i) || 0));
        if (typed) { $('c-save').value = '0'; $('c-save').value = plain(Math.max(0, amount - Core.sum(add(), x => x) - Math.max(0, cents('c-allow') || 0))); }
        const v = add(), rest = amount - Core.sum(v, x => x), allow = typed ? Math.max(0, cents('c-allow') || 0) : rest, over = allow < 0 ? -allow : allow - rest;
        if (!typed) $('c-allow').value = amount || rest ? plain(rest) : '';
        const cols = [potCol('bills'), ...this.backs.map(() => 'var(--hot)'), potCol('savings'), ...this.pots.map(potCol), ...(this.jar ? ['var(--cash)'] : []), potCol('allowance')], tot = Math.max(amount, 1);
        $('c-bar').innerHTML = [...v, Math.max(0, allow)].map((x, i) => `<i style="--c:${cols[i]};--w:${x / tot}"></i>`).join('');
        $('c-allow-h').textContent = over > 0 ? `That’s ${fmt(over)} more than the check. Lower one of the amounts.` : '';
        if (a.id) return;
        $('c-bills-h').textContent = !data.bills.length ? 'You haven’t added any bills yet.' : r.short ? `Not quite enough: ${fmt(r.need)} is still needed for bills due by ${nice(r.until)}.` : r.need ? `Covers what’s due by ${nice(r.until)}.` : r.bills ? `Nothing extra due by ${nice(r.until)}, so this is a head start on the next ones.` : 'Already covered by what’s set aside.';
        $('c-save-h').textContent = typed ? `Takes whatever ${potIn('allowance')} leaves.` : kind === 'extra' && data.settings.saveAmt != null ? `Your usual ${cutText('save')} only comes out of regular checks.` : `Your usual cut is ${cutText('save')}.`;
        this.pots.forEach((p, i) => { const x = find('pots', p); $(`c-pot${i}-h`).textContent = x && !x.gone ? `Your usual cut is ${cutOf(x)}.` : ''; });
        if (this.jar) $('c-jar-h').textContent = data.jar ? `${short(jarHas())} of ${short(data.jar.target)} is in there now.` : '';
        this.backs.forEach((g, i) => { $(`c-back${i}-h`).textContent = `Goes back into ${potIn('savings')}. ${fmt(Math.max(0, g.target - Core.goalSaved(data, g.id)))} still owed.`; });
        const n = diff(day, r.until);
        if (over <= 0) $('c-allow-h').textContent = amount ? `Yours to spend. About ${fmt(Math.floor(Math.max(0, allow + Core.balances(data).allowance) / n))} a day until ${nice(r.until)}, counting what you have now.` : 'Whatever is left is yours to spend.';
      };
      $('dlg-b').oninput = e => {
        const i = e.target.id;
        if (i === 'c-allow') { typed = true; mine.add('c-save'); } else if (ids.includes(i)) { mine.add(i); if (i === 'c-save') typed = false; }
        go();
      };
      go();
    },
    async save(a) {
      const amount = need('c-amount', 'Put in how much the check was.'), day = val('c-date'), s = data.settings;
      if (!Core.isDate(day) || day > now()) throw bad('c-date', 'Pick the day you got paid. It can’t be in the future.');
      if (day < s.start) throw bad('c-date', `Your starting amounts are from ${nice(s.start)}, so earlier checks are already counted.`);
      const get = (id, name) => { const c = cents(id); if (c === null || c < 0) throw bad(id, `Check the ${name} amount.`); return c; };
      const bills = get('c-bills', 'bills'), savings = get('c-save', 'savings');
      const payback = this.backs.map((g, i) => ({ goalId: g.id, amount: get('c-back' + i, 'pay back') })).filter(p => p.amount), jar = this.jar ? get('c-jar', 'jar') : 0, mine = this.pots.map((id, i) => ({ id, amount: get('c-pot' + i, potName(id)) })).filter(x => x.amount), allowance = amount - bills - savings - jar - Core.sum(mine, x => x.amount) - Core.sum(payback, p => p.amount);
      if (allowance < 0) throw bad('c-bills', `Those add up to ${fmt(-allowance)} more than the check.`);
      const typed = cents('c-allow'); if (typed === null || typed < 0) throw bad('c-allow', `Check the ${potIn('allowance')} amount.`);
      if (typed > allowance) throw bad('c-allow', `Those add up to ${fmt(typed - allowance)} more than the check.`);
      const next = val('c-next');
      if (next && !(Core.isDate(next) && next > day)) throw bad('c-next', 'The next payday has to be after this one.');
      const old = find('checks', a.id), v = { date: day, amount, kind: $('c-extra').checked ? 'extra' : 'regular', bills, savings, allowance, payback, ...(mine.length && { pots: mine }), ...(jar && { jar }), at: old?.at || Date.now() };
      const was = jarPart();
      if (next) await refs.settings.set({ ...s, payday: next });
      await write('checks', a.id || newId('checks'), v);
      if (a.id) { S.coin(); toast('Check updated.'); } else queue.unshift({ check: v });
      if (jar && data.jar && was < 1 && was + (jar - (old?.jar || 0)) / data.jar.target >= 1) queue.push(jarWin(data.jar));
    },
  },

  bill: {
    title: a => a.id ? 'Edit bill' : 'Add a bill', list: 'bills',
    body(a) { const x = find('bills', a.id) || {}; return text('b-name', 'What’s it for', x.name, 'placeholder="Rent, phone, insurance"') + money('b-amount', 'How much', x.amount) + date('b-due', 'Next due date', a.id ? Core.nextDue(x, data.spends) : '') + seg('b-every', 'Comes round', [['month', 'Every month'], ['year', 'Every year']], x.every || 'month'); },
    async save(a) {
      const name = val('b-name'), due = val('b-due'); if (!name) throw bad('b-name', 'Give the bill a name.');
      const amount = need('b-amount', 'Put in how much the bill is.'); if (!Core.isDate(due)) throw bad('b-due', 'Pick when it’s next due.');
      if (due < addDays(now(), -60)) throw bad('b-due', 'Pick the next due date, not an old one.');
      const old = find('bills', a.id);
      /* an unchanged date keeps its original day, so a bill due on the 31st stays on the 31st */
      await write('bills', a.id || newId('bills'), { name, amount, every: chose('b-every'), due: old && due === Core.nextDue(old, data.spends) && old.every === chose('b-every') ? old.due : due });
      S.coin(); toast(a.id ? 'Bill updated.' : `${name} added.`);
    },
  },

  goal: {
    title: a => a.id ? 'Edit goal' : 'Add a goal', list: 'goals',
    body(a) { const g = find('goals', a.id) || { kind: 'save' }; return (a.id ? '' : seg('g-kind', 'What kind', [['save', 'Save up for something'], ['payback', `Pay back ${esc(potIn('savings'))}`]], g.kind)) + text('g-name', 'What is it', g.name, 'placeholder="Laptop, trip, a game I bought"') + money('g-target', 'How much', g.target); },
    async save(a) {
      const name = val('g-name'), old = find('goals', a.id); if (!name) throw bad('g-name', 'Give it a name.');
      const target = need('g-target', 'Put in the amount.');
      await write('goals', a.id || newId('goals'), { made: now(), kind: chose('g-kind') || 'save', ...(old && bare(old)), name, target });
      S.coin(); toast(a.id ? 'Goal updated.' : `${name} added.`);
    },
  },

  goalMoney: {
    title: a => (a.out ? 'Take money out of ' : 'Put money towards ') + (find('goals', a.id)?.name || 'goal'), ok: 'Move it',
    body(a) {
      const g = find('goals', a.id), b = Core.balances(data);
      return money('m-amount', 'How much', a.amount, { big: true, hint: a.out ? `${fmt(Core.goalSaved(data, a.id))} is in there now. It goes back to ${esc(potIn('savings'))}.` : '' }) +
        (a.out ? '' : g.kind === 'payback' ? `<p class="hint">This comes out of ${esc(potIn('allowance'))} (${fmt(b.allowance)}) and goes back into ${esc(potIn('savings'))}.</p>` : seg('m-from', 'Take it from', [['savings', `${esc(potName('savings'))}<br>${fmt(Core.freeSavings(data))} free`], ['allowance', `${esc(potName('allowance'))}<br>${fmt(b.allowance)}`]], 'savings'));
    },
    async save(a) {
      const g = find('goals', a.id), amount = need('m-amount', 'Put in how much to move.'), had = Core.goalSaved(data, a.id);
      const from = a.out ? 'savings' : g.kind === 'payback' ? 'allowance' : chose('m-from'), room = a.out ? had : from === 'savings' ? Core.freeSavings(data) : Core.balances(data).allowance;
      if (amount > room) throw bad('m-amount', `There’s only ${fmt(Math.max(0, room))} there to move.`);
      await write('moves', newId('moves'), { date: now(), from, to: 'savings', amount: a.out ? -amount : amount, goalId: a.id, at: Date.now() });
      S.coin();
      if (!a.out && had < g.target && had + amount >= g.target) queue.push(g.kind === 'payback' ? { title: 'All paid back', text: `You put back every cent for ${g.name}.` } : { title: 'You made it', text: `You’ve saved enough for ${g.name}.` });
      else toast('Moved.');
    },
  },

  move: {
    title: 'Move money', ok: 'Move it',
    body(a) { const b = Core.balances(data), o = pots().map(p => [p, `${potName(p)} (${fmt(b[p])})`]), to = a.to || 'savings'; return money('m-amount', 'How much', a.amount, { big: true }) + `<div class="pair">${pick('m-src', 'From', o, a.from || (to === 'allowance' ? 'savings' : 'allowance'))}${pick('m-dst', 'To', o, to)}</div>`; },
    async save() {
      const amount = need('m-amount', 'Put in how much to move.'), from = val('m-src'), to = val('m-dst');
      if (from === to) throw bad('m-dst', 'Pick two different pots.');
      const has = from === 'savings' ? Core.freeSavings(data) : Core.balances(data)[from];
      if (amount > has) throw bad('m-amount', `There’s only ${fmt(Math.max(0, has))} there${from === 'savings' ? ' that isn’t set aside for a goal' : ''}.`);
      await write('moves', newId('moves'), { date: now(), from, to, amount, at: Date.now() }); S.coin(); toast('Moved.');
    },
  },

  fix: {
    title: a => `Correct ${potIn(a.pot)}`, ok: 'Correct it',
    body: a => money('m-real', 'What’s really in there', Core.balances(data)[a.pot], { big: true, hint: 'Use this if the app and your bank don’t match.' }),
    async save(a) {
      const real = parseMoney(val('m-real')); if (real === null) throw bad('m-real', 'Put in the real amount.');
      const amount = real - Core.balances(data)[a.pot]; if (!amount) return;
      await write('moves', newId('moves'), { date: now(), from: 'fix', to: a.pot, amount, at: Date.now() }); S.coin(); toast('Corrected.');
    },
  },
  unmove: { title: 'Undo this move?', ok: 'Undo it', body: () => '<p>The money goes back to where it was.</p>', async save(a) { await remove('moves', a.id); S.coin(); } },

  pot: {
    title: a => a.base ? `Rename ${potIn(a.base)}` : a.id ? 'Edit pot' : 'Add a pot', list: 'pots',
    body(a) {
      if (a.base) return text('o-name', 'Call it', data.settings.names?.[a.base] || BASE[a.base][0]) + `<p class="hint">Only the name changes. Clear it to go back to “${BASE[a.base][0]}”.</p>`;
      const p = find('pots', a.id) || { color: [0, 1, 2, 3, 4, 5].find(i => !Core.openPots(data).some(x => x.color === i)) ?? 0 };
      return text('o-name', 'Call it', p.name, 'placeholder="Clothes, zakat, car"') + `<fieldset><legend>Color</legend><div class="swatches">${POTCOL.map((c, i) => `<label style="--c:${c}"><input type="radio" id="o-color-${i}" name="o-color" value="${i}" aria-label="${POTCOLNAME[i]}"${i === p.color ? ' checked' : ''}></label>`).join('')}</div></fieldset>` +
        cutForm('o', 'What goes in it', 'Leave it at 0 to fill it yourself. You can change it on any single check too.', p);
    },
    init(a) { if (a.base) return; $('dlg-b').oninput = () => cutSync('o'); cutSync('o'); },
    async save(a) {
      const name = val('o-name').slice(0, 30);
      if (a.base) { const names = { ...data.settings.names }; if (name && name !== BASE[a.base][0]) names[a.base] = name; else delete names[a.base]; await refs.settings.set({ ...data.settings, names }); S.coin(); return toast('Name changed.'); }
      if (!name) throw bad('o-name', 'Give the pot a name.');
      if (pots().some(p => p !== a.id && potName(p).toLowerCase() === name.toLowerCase())) throw bad('o-name', 'You already have a pot with that name.');
      const old = find('pots', a.id), c = cutRead('o');
      await write('pots', a.id || newId('pots'), { name, color: Number(chose('o-color') || 0), ...c, at: old?.at || Date.now() });
      S.coin(); toast(a.id ? 'Pot changed.' : `${name} added. Move money in, or let your next check fill it.`);
    },
  },

  limits: {
    title: 'Spending limits',
    body() {
      this.cats = cats().filter(c => c !== 'Bills'); const has = new Map((data.settings.limits || []).map(l => [l.cat, l.amount]));
      return '<p>The most you want to spend on each type between checks. Leave one blank for no limit.</p>' + this.cats.map((c, i) => `<div class="part lim" style="--c:${hue(c)}"><label for="l-${i}">${chip(c)}${esc(c)}</label><div class="money"><input id="l-${i}" inputmode="decimal" autocomplete="off" placeholder="No limit" value="${has.has(c) ? plain(has.get(c)) : ''}"></div></div>`).join('');
    },
    async save() {
      const limits = [];
      this.cats.forEach((cat, i) => { if (val('l-' + i) === '') return; const amount = cents('l-' + i); if (!(amount > 0)) throw bad('l-' + i, `Check the ${cat} limit.`); limits.push({ cat, amount }); });
      await refs.settings.set({ ...data.settings, limits }); S.coin(); toast(limits.length ? 'Limits saved.' : 'No limits set.');
    },
  },

  jar: {
    title: () => data.jar ? 'Change the goal' : 'Set your goal',
    body: () => money('j-target', 'How much do you want to reach', data.jar?.target, { big: true }) + text('j-name', 'What’s it for? You can leave this blank', data.jar?.name, 'placeholder="A car, a trip, just because"'),
    async save() {
      const target = need('j-target', 'Put in the amount you want to reach.'), name = val('j-name'), was = !!data.jar;
      await refs.jar.set({ target, ...(name && { name }), made: data.jar?.made || now() });
      S.coin(); toast(was ? 'Goal changed.' : 'The jar is ready. Drop some money in.');
    },
  },

  jarAdd: {
    title: 'Add to the jar', ok: 'Drop it in',
    body() {
      const b = data.settings && Core.balances(data);
      return money('j-amount', 'How much', null, { big: true }) + `<div class="chips" aria-label="Quick amounts">${[5, 10, 20, 50, 100].map(n => `<button type="button" data-amt="${n}">$${n}</button>`).join('')}</div>` +
        (b ? seg('j-from', 'Where’s it coming from', [...pots().filter(p => p !== 'bills').map(p => [p, `${esc(potName(p))}<br>${p === 'savings' ? fmt(Core.freeSavings(data)) + ' free' : fmt(b[p])}`]), ['new', 'New money']], saved('jar-from')) + '<p class="hint">“New money” is anything you haven’t put in the app yet, like cash or a gift.</p>' : '');
    },
    init() { $('dlg-b').querySelectorAll('[data-amt]').forEach(c => { c.onclick = () => { S.tap(); $('j-amount').value = c.dataset.amt; }; }); },
    async save() {
      const amount = need('j-amount', 'Put in how much to add.'), from = data.settings ? chose('j-from') : 'new', was = jarPart(), id = newId('moves');
      if (!from) throw bad('j-from-allowance', 'Pick where the money is coming from.');
      const room = from === 'new' ? Infinity : from === 'savings' ? Core.freeSavings(data) : Core.balances(data)[from];
      if (amount > room) throw bad('j-amount', `There’s only ${fmt(Math.max(0, room))} there to move.`);
      const is = (jarHas() + amount) / data.jar.target, goal = data.jar;
      await write('moves', id, { date: now(), from, to: 'jar', amount, at: Date.now() });
      saved('jar-from', from); S.coin();
      const mark = [[0.75, 'Three quarters full.'], [0.5, 'Halfway there.'], [0.25, 'A quarter full.']].find(([q]) => was < q && is >= q);
      toast(is < 1 && mark ? mark[1] : `${short(amount)} dropped in.`, () => remove('moves', id, true));
      /* let the cash land first */
      if (was < 1 && is >= 1) setTimeout(() => { if (jarPart() < 1) return; queue.push(jarWin(goal)); party(); }, feel.move ? 3400 : 500);
    },
  },

  jarOut: {
    title: 'Take from the jar', ok: 'Take it out',
    body: () => money('j-amount', 'How much', null, { big: true, hint: `${fmt(jarHas())} is in there now.` }) + (data.settings ? seg('j-to', 'Where’s it going', [...pots().filter(p => p !== 'bills').map(p => [p, esc(potName(p))]), ['out', 'I spent it']], 'out') : ''),
    async save() {
      const amount = need('j-amount', 'Put in how much to take out.'), has = jarHas(), id = newId('moves');
      if (amount > has) throw bad('j-amount', `There’s only ${fmt(has)} in the jar.`);
      await write('moves', id, { date: now(), from: 'jar', to: data.settings ? chose('j-to') : 'out', amount, at: Date.now() });
      S.drain(); toast(`${short(amount)} taken out.`, () => remove('moves', id, true));
    },
  },

  setup: {
    title: () => data.settings ? 'Change my setup' : 'Set it up', ok: 'Save',
    body() {
      const s = data.settings || { freq: 'biweekly', savePct: 20, days: [1, 15] };
      const next = data.settings ? Core.nextPayday(s, addDays(now(), -1)) : '';
      const cut = (k, label, hint) => cutForm('u-' + k, label, hint, { amt: s[k + 'Amt'], pct: s[k + 'Pct'] });
      return pick('u-freq', 'How often do you get paid', [['weekly', 'Every week'], ['biweekly', 'Every two weeks'], ['twice', 'Twice a month'], ['monthly', 'Once a month'], ['irregular', 'It changes']], s.freq) +
        `<div id="u-paybox">${date('u-pay', 'Your next payday', next, `min="${now()}"`)}</div><div id="u-daybox" class="pair">${text('u-d1', 'First payday (day of the month)', s.days?.[0] ?? 1, 'inputmode="numeric"')}${text('u-d2', 'Second payday', s.days?.[1] ?? 15, 'inputmode="numeric"')}</div>` +
        cut('save', `What goes to ${esc(potIn('savings'))}`, 'You can change it on any single check too.') + (data.jar ? cut('jar', 'What goes in the jar', 'Leave it at 0 to fill the jar yourself. It stops once the jar is full.') : '') +
        (data.settings ? '' : '<p>What have you got right now? A rough number is fine, and you can correct it later.</p><div class="pair">' + money('u-allowance', 'Left to spend') + money('u-savings', 'In savings') + money('u-bills', 'Set aside for bills') + '</div>');
    },
    init() {
      const go = () => { const f = val('u-freq'); $('u-daybox').hidden = f !== 'twice'; $('u-paybox').hidden = f === 'twice'; for (const k of ['save', 'jar']) if ($(`u-${k}-pct`)) cutSync('u-' + k); };
      $('dlg-b').oninput = go; go();
    },
    async save() {
      const freq = val('u-freq'), payday = val('u-pay'), old = data.settings, list = [Number(val('u-d1')), Number(val('u-d2'))].sort((a, b) => a - b);
      if (freq === 'twice') { if (list.some(d => !Number.isInteger(d) || d < 1 || d > 31) || list[0] === list[1]) throw bad('u-d1', 'Put in two different days from 1 to 31.'); }
      else if (!(freq === 'irregular' && !payday) && (!Core.isDate(payday) || payday < now())) throw bad('u-pay', 'Pick your next payday.');
      const cuts = {};
      for (const k of ['save', 'jar']) if ($(`u-${k}-pct`)) { const c = cutRead('u-' + k); cuts[k + 'Pct'] = c.pct; cuts[k + 'Amt'] = c.amt; }
      const open = old?.open || {};
      if (!old) for (const p of Object.keys(BASE)) { open[p] = cents('u-' + p); if (open[p] === null) throw bad('u-' + p, 'Check that amount.'); }
      await refs.settings.set({ ...old, freq, payday: freq === 'twice' ? '' : payday, days: freq === 'twice' ? list : [1, 15], ...cuts, start: old?.start || now(), open });
      if (old) { S.coin(); toast('Setup saved.'); } else queue.push({ title: 'You’re set up', text: 'Next, add your bills. Then split your first check.' });
    },
  },

  feel: {
    title: 'Look and sound', ok: null,
    body: () => `<fieldset><legend>Colors</legend><div class="looks">${Object.entries(LOOKS).map(([k, n]) => `<label data-look="${k}"><input type="radio" id="o-look-${k}" name="o-look" value="${k}"${k === feel.look ? ' checked' : ''}><i></i><i></i><i></i><i></i><span>${n}</span></label>`).join('')}</div></fieldset>` + tick('o-sfx', 'Sound effects', feel.sfx) + tick('o-hum', 'Calm background sound', feel.hum) + tick('o-move', 'Moving background and animations', feel.move) + '<p class="hint">These stay on this device only.</p>',
    init() { $('dlg-b').onchange = () => { Object.assign(feel, { look: chose('o-look') || 'neon', sfx: $('o-sfx').checked, hum: $('o-hum').checked, move: $('o-move').checked }); saved('feel', feel); applyFeel(); Jar.redraw(); S.hum(feel.hum); S.coin(); }; },
  },

  restore: {
    title: 'Restore a backup',
    get ok() { return dlg?.args.all ? 'Replace and restore' : null; },
    body(a) {
      if (!a.all) return '<p>Choose a backup file you saved from this app.</p><div class="fld"><label for="r-file">Backup file (.json)</label><input id="r-file" type="file" accept=".json,application/json"></div>';
      const n = (l, one, many) => `${a.all[l].length} ${a.all[l].length === 1 ? one : many}`;
      return `<p>This backup is from ${nice(a.day)}. It has ${n('checks', 'check', 'checks')}, ${n('spends', 'purchase', 'purchases')}, ${n('bills', 'bill', 'bills')} and ${n('goals', 'goal', 'goals')}${a.all.jar ? `, plus a jar with ${fmt(Math.max(0, Core.jarTotal(a.all)))} in it` : ''}.</p>${data.settings || data.jar ? '<p>It replaces everything in the app on this device.</p>' : ''}`;
    },
    init() {
      const f = $('r-file'); if (!f) return;
      f.onchange = async () => {
        $('dlg-e').textContent = ''; const x = f.files[0]; if (!x) return;
        const r = x.size > 2e7 ? { error: 'That file is too big to be a backup.' } : Core.readBackup(await x.text().catch(() => ''));
        if (r.error) return fail(bad('r-file', r.error));
        S.tap(); openDlg('restore', r);
      };
    },
    async save(a) {
      const was = (data.settings || data.jar) && structuredClone(data);
      seenWins = null; own.replace(a.all); S.coin();
      toast('Backup restored.', was && (async () => { seenWins = null; own.replace(was); }));
    },
  },

  import: {
    title: 'Import a statement', wide: true,
    get ok() { return dlg?.args.rows ? 'Import' : null; },
    body(a) {
      if (!a.rows) return `<p>Download your account activity as a CSV file from your bank’s website, or from Cash App, then choose it here. You get to check every line before anything saves.</p><div class="fld"><label for="i-file">Statement file (.csv)</label><input id="i-file" type="file" accept=".csv,.txt,text/csv"></div>`;
      const opts = cats(), some = a.rows.slice(0, 300);
      return `<p id="i-sum"></p>${a.minus === null ? '' : seg('i-sign', 'In this file, spending shows as', [['minus', 'Minus amounts'], ['plus', 'Plus amounts']], a.minus ? 'minus' : 'plus')}${seg('i-from', 'Take new purchases from', pots().map(p => [p, esc(potName(p))]), 'allowance')}` +
        `<div>${some.map((r, i) => `<div class="imp"><input type="checkbox" id="i-${i}" data-i="${i}"${r.on ? ' checked' : ''}><label for="i-${i}">${esc(r.what)}<small>${cap(nice(r.date))}${r.why ? ' · ' + r.why : r.hist ? ' · before you started, history only' : ''}</small></label><span class="amt">${fmt(r.amount)}</span><select data-c="${i}" aria-label="Type for ${esc(r.what)}">${opts.map(c => `<option${c === r.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>`).join('')}</div>` +
        (a.rows.length > 300 ? `<p class="hint">Showing the newest 300 of ${a.rows.length}. The rest come in too, except ones that look like repeats or transfers.</p>` : '');
    },
    init(a) {
      const load = (txt, flip) => { const r = Core.readStatement(txt, data, flip); if (r.error) throw bad('i-file', r.error); if (!r.rows.length) throw bad('i-file', 'I couldn’t find any spending in that file.'); openDlg('import', { ...r, text: txt }); };
      const file = $('i-file');
      if (file) { file.onchange = async () => { $('dlg-e').textContent = ''; try { const f = file.files[0]; if (!f) return; if (f.size > 5e6) throw bad('i-file', 'That file is too big. Try a shorter date range.'); load(await f.text(), null); S.tap(); } catch (e) { fail(e.mine ? e : bad('i-file', 'I couldn’t read that file.')); } }; return; }
      const sum = () => { const on = a.rows.filter(r => r.on); $('i-sum').textContent = `${on.length} of ${a.rows.length} purchases ticked, ${fmt(Core.sum(on, r => r.amount))}.${a.moneyIn ? ` Skipped ${a.moneyIn} money-in ${a.moneyIn === 1 ? 'line' : 'lines'}.` : ''}${a.unread ? ` Couldn’t read ${a.unread} ${a.unread === 1 ? 'line' : 'lines'}.` : ''}`; };
      $('dlg-b').onchange = e => {
        const t = e.target;
        if (t.dataset.i) a.rows[t.dataset.i].on = t.checked; else if (t.dataset.c) a.rows[t.dataset.c].cat = t.value;
        else if (t.name === 'i-sign') { try { load(a.text, t.value === 'minus'); } catch { fail(bad('', 'There’s no spending in the file that way round.')); $('i-sign-' + (a.minus ? 'minus' : 'plus')).checked = true; } return; }
        sum();
      };
      sum();
    },
    async save(a) {
      const todo = a.rows.filter(r => r.on), from = chose('i-from'), done = []; if (!todo.length) throw bad('', 'Tick at least one purchase.');
      for (const r of todo) {
        if (!dlg) break;
        const id = newId('spends');
        try { await write('spends', id, { date: r.date, what: r.what, amount: r.amount, cat: r.cat, from, hist: r.hist, key: r.key, at: Date.now() }); }
        catch (e) { throw bad('', `${done.length} of ${todo.length} saved, then it stopped. ${why(e)} Choose the same file again and the ones already saved are skipped.`); }
        done.push(id); if ($('d-ok')) $('d-ok').textContent = `${done.length} of ${todo.length}`;
      }
      S.coin(); toast(`${done.length} purchases added.`, async () => { for (const id of done) await write('spends', id, null); });
    },
  },
};

const fail = e => { $('dlg-e').textContent = e.message; S.oops(); const f = e.field && $(e.field); if (f) f.focus(); $('dlg-e').scrollIntoView({ block: 'nearest' }); };
function openDlg(name, args = {}, vals) {
  if (!ready) return toast('Still getting your money. Try again in a second.');
  const d = D[name]; if (args.id && d.list && !find(d.list, args.id)) return;
  dlg = { name, args };
  const b = $('dlg-b'); b.oninput = b.onchange = null;
  $('dlg').className = d.wide ? 'wide' : '';
  $('dlg-h').textContent = typeof d.title === 'function' ? d.title(args) : d.title;
  b.innerHTML = d.body(args); $('dlg-e').textContent = '';
  $('dlg-a').innerHTML = `${args.id && d.list ? '<button type="button" class="bad" id="d-del">Delete</button>' : ''}<button type="button" id="d-no">${d.ok === null ? 'Close' : 'Cancel'}</button>${d.ok === null ? '' : `<button class="go" id="d-ok">${d.ok || 'Save'}</button>`}`;
  for (const [id, v] of Object.entries(vals || {})) { const e = $(id); if (e && e.type !== 'file') typeof v === 'boolean' ? e.checked = v : e.value = v; }
  d.init?.(args, !!vals);
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').scrollTop = 0;
}
/* the browser's own close event isn't relied on: it only covers the Escape key and the back gesture */
const closed = () => { if ($('dlg').open || !dlg) return; dlg = null; setTimeout(party, 150); };
const closeDlg = () => { $('dlg').close(); closed(); };
$('dlg').addEventListener('close', closed);
$('dlg').addEventListener('click', e => { if (e.target === $('dlg') && !busy && !['import', 'setup'].includes(dlg?.name)) closeDlg(); });
$('f').addEventListener('submit', async e => {
  e.preventDefault(); if (busy || !dlg) return;
  const d = D[dlg.name]; if (d.ok === null) return closeDlg();
  busy = true; $('d-ok').disabled = true; $('dlg-e').textContent = '';
  try { await d.save(dlg.args); busy = false; closeDlg(); }
  catch (x) { busy = false; if (!x?.mine) console.error(x); if (dlg) fail(x?.mine ? x : bad('', why(x))); }
  if ($('d-ok')) $('d-ok').disabled = false;
});

const GO = {
  later: () => { saved('snooze', addDays(now(), 7)); render(); },
  again: async a => {
    const s = find('spends', a.id); if (!s || busy) return; busy = true;
    try {
      const id = newId('spends'); await write('spends', id, { date: now(), what: s.what, amount: s.amount, cat: s.cat, from: pots().includes(s.from) ? s.from : 'allowance', hist: false, at: Date.now() });
      S.drain(); toast(`${s.what}, ${fmt(s.amount)} logged.`, () => remove('spends', id, true));
    } catch (e) { toast(why(e)); }
    busy = false; setTimeout(party, 500);
  },
  /* no waiting before the save call: phones only allow the share sheet straight after a tap */
  backup: () => own.save({ filename: `my-money-backup-${now()}.json`, data: Core.makeBackup(data, now()) }).then(() => { saved('backed', now()); render(); toast('Backup made. Keep that file somewhere safe.'); }, e => { if (e?.name !== 'AbortError') toast('The backup wasn’t saved. Try again.'); }),
  pay: a => { const b = find('bills', a.billId); if (b) openDlg('spend', { billId: b.id, billDue: Core.nextDue(b, data.spends), what: b.name, amount: b.amount, cat: 'Bills', from: 'bills' }); },
  bought: a => { const g = find('goals', a.id); if (g) openDlg('spend', { goalId: g.id, what: g.name, amount: Core.goalSaved(data, g.id), cat: Core.guessCat(g.name, data.spends), from: 'savings' }); },
};
document.addEventListener('click', async e => {
  const t = e.target.closest('button,a'); if (!t) return;
  if (t.id === 'd-no') return closeDlg();
  if (t.id === 'show-ok') { S.tap(); $('show').close(); return setTimeout(party, 250); }
  if (t.id === 'd-del') {
    if (busy) return; const { name, args } = dlg; busy = true;
    try { await remove(D[name].list, args.id); busy = false; S.drain(); closeDlg(); } catch (x) { busy = false; fail(bad('', why(x))); }
    return;
  }
  if (t.id === 'more') { shown += 200; return render(); }
  if (t.dataset.cat) { S.tap(); $('s-find').value = $('s-find').value === t.dataset.cat ? '' : t.dataset.cat; return render(); }
  if (t.dataset.do) { S.tap(); const a = JSON.parse(t.dataset.args || '{}'); (GO[t.dataset.do] || (x => openDlg(t.dataset.do, x)))(a); }
  else if (t.closest('nav,.tanks,.jarbar,#jar-pill')) S.tap();
});
$('show').addEventListener('close', () => setTimeout(party, 250));
$('s-when').onchange = $('s-find').oninput = () => { shown = 200; render(); };
addEventListener('hashchange', () => { if (ready || data.settings) { render(); scrollTo(0, 0); } });
addEventListener('pointerdown', () => { if (feel.hum) S.hum(true); }, { once: true });
new ResizeObserver(() => { if (data.settings && !$('v-home').hidden) burn(now(), Core.status(data, now())); }).observe($('burn').parentElement);
let day = now();
const newDay = () => { if (day !== now()) { day = now(); if (ready) render(); } };
setInterval(newDay, 60000); document.addEventListener('visibilitychange', newDay);

/* ---------- start ---------- */
const note = t => { $('note').textContent = t; $('note').hidden = !t; };
function noData() {
  const t = own ? (own.trouble() === 'damaged' ? 'Your saved money can’t be read on this device. Nothing has been deleted.' : 'This browser isn’t letting the app save. Turn off private browsing, then open it again.')
    : 'I can’t open your saved money here. Sign in to the Claude account you made this with, then open the page again.';
  $('nav').hidden = true; $('v-load').innerHTML = `<p class="wait">${t}</p>`;
}

async function start(keep) {
  applyFeel();
  const use = own ? own.use : window.claude?.use; if (!use) return noData();
  const slow = setTimeout(() => note('Can’t reach your saved money yet. Still trying.'), 10000);
  const [db, user] = await Promise.all([use('db'), use('user')]), uid = await user?.id();
  if (!db || !uid) { clearTimeout(slow); note(''); return noData(); }
  const root = 'data/users/' + uid;
  refs = { settings: db.doc(root + '/settings'), jar: db.doc(root + '/jar') };
  for (const l of LISTS) refs[l] = db.collection(`${root}/lists/${l}`);
  use('downloads').then(d => {
    if (!d) return; $('export').hidden = false;
    $('export').onclick = async () => { S.tap(); try { await d.save({ filename: `my-money-${now()}.csv`, data: Core.toCSV(data) }); } catch { toast('The file wasn’t saved.'); } };
  }).catch(() => {});

  const got = new Set(), sure = new Set(); let queued = 0;
  const take = (name, snap, apply) => {
    apply(); got.add(name); if (!snap.metadata.fromCache) sure.add(name);
    if (!ready && sure.size === LISTS.length + 2) { ready = true; clearTimeout(slow); note(''); setTimeout(() => { if (keep?.dlg && data.settings) openDlg(keep.dlg.name, keep.dlg.args, keep.dlg.vals); }); }
    /* an empty first answer may just be slow, so only a confirmed one shows the welcome screen */
    if (got.size === LISTS.length + 2 && (ready || data.settings)) { clearTimeout(queued); queued = setTimeout(render); }
  };
  const lost = () => { clearTimeout(slow); note('Lost the connection to your saved money. Open the page again to carry on.'); ready = false; };
  refs.settings.onSnapshot(s => take('settings', s, () => { data.settings = s.exists ? s.data() : null; }), lost);
  refs.jar.onSnapshot(s => take('jar', s, () => { data.jar = s.exists ? s.data() : null; }), lost);
  for (const l of LISTS) refs[l].onSnapshot(s => take(l, s, () => { data[l] = s.docs.map(d => ({ ...d.data(), id: d.id })); if (l === 'pots') data[l].sort((a, b) => (a.at || 0) - (b.at || 0)); }), lost);
}
Jar.mount({ box: $('v-jar'), bar: $('j-bar'), pile: $('jar-pile'), fx: $('jar-fx'), glass: $('jar-glass'), move: () => feel.move, land: S.bill, colors: () => [...skyCol, lidCol] });
document.fonts?.ready.then(() => Jar.redraw());
const hot = window.claude?.hot;
hot?.snapshot?.(() => {
  if (!dlg || dlg.name === 'import' || dlg.name === 'restore') return {};
  const vals = {}; $('f').querySelectorAll('input,select').forEach(e => { if (e.id) vals[e.id] = /checkbox|radio/.test(e.type) ? e.checked : e.value; });
  return { dlg: { ...dlg, vals } };
});
hot?.ready ? hot.ready(start) : start(hot?.data);
}
