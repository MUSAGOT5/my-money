/* The money rules, with no screen code in here so they can be tested alone (see tests.html).
   All amounts are whole cents. All dates are local 'YYYY-MM-DD' strings. */
const Core = (() => {
  const pad = n => String(n).padStart(2, '0');

  /* ---------- money ---------- */
  function parseMoney(s) {
    if (s == null) return null;
    let t = String(s).trim().replace(/[\u2212\u2013]/g, '-');
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    t = t.replace(/usd|[$,\s]/gi, '');
    if (t[0] === '-') { neg = !neg; t = t.slice(1); } else if (t[0] === '+') t = t.slice(1);
    const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
    if (!m || !(m[1] || m[2])) return null;
    const f = (m[2] || '').padEnd(3, '0');
    const c = Number(m[1] || 0) * 100 + Number(f.slice(0, 2)) + (f[2] >= '5' ? 1 : 0);
    if (!Number.isSafeInteger(c)) return null;
    return neg && c ? -c : c;
  }
  function fmt(c) {
    const a = Math.abs(c);
    return (c < 0 ? '-$' : '$') + String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, ',') + '.' + pad(a % 100);
  }
  const plain = c => (c / 100).toFixed(2);

  /* ---------- dates ---------- */
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const parts = s => s.split('-').map(Number);
  const toDays = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDays = n => { const d = new Date(n * 864e5); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
  const addDays = (s, n) => fromDays(toDays(s) + n);
  const diff = (a, b) => toDays(b) - toDays(a);
  const today = (d = new Date()) => iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  /* month m may run past 12; a day past the month's end becomes its last day */
  function monthDay(y, m, day) {
    y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return iso(y, m, Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()));
  }
  const addMonths = (s, n) => { const [y, m, d] = parts(s); return monthDay(y, m + n, d); };
  const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && fromDays(toDays(s)) === s;

  /* ---------- paydays ---------- */
  const PER_YEAR = { weekly: 52, biweekly: 26, twice: 24, monthly: 12 };
  /* A check that lands a day or two early must not make the real payday look like the next one. */
  const GAP = { weekly: 3, biweekly: 5, twice: 5, monthly: 10, irregular: 1 };

  function nextPayday(st, from, gap = 1) {
    const min = addDays(from, Math.max(1, gap));
    if (st.freq === 'irregular') return st.payday && st.payday >= min ? st.payday : null;
    if (st.freq === 'weekly' || st.freq === 'biweekly') {
      const step = st.freq === 'weekly' ? 7 : 14;
      return addDays(st.payday, Math.ceil(diff(st.payday, min) / step) * step);
    }
    const days = st.freq === 'twice' ? st.days : [parts(st.payday)[2]];
    const [y, m] = parts(min);
    for (let k = 0; k < 3; k++) {
      const hit = days.map(d => monthDay(y, m + k, d)).sort().find(d => d >= min);
      if (hit) return hit;
    }
    return null;
  }

  function period(data, now) {
    const st = data.settings;
    const last = data.checks.filter(c => c.kind !== 'extra' && c.date <= now)
      .reduce((a, c) => !a || c.date > a.date ? c : a, null);
    const start = last ? last.date : st.start;
    const end = nextPayday(st, start, last ? GAP[st.freq] : 1);
    return { start, end, late: !!end && end <= now, hasCheck: !!last };
  }

  /* ---------- balances ---------- */
  const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
  const paybackTotal = c => sum(c.payback || [], p => p.amount);

  /* hist = bought before the app was set up, so the starting balances already include it */
  function balances(data, upTo) {
    const st = data.settings, ok = x => !upTo || x.date <= upTo;
    const b = { allowance: st.open.allowance, savings: st.open.savings, bills: st.open.bills };
    for (const p of data.pots || []) b[p.id] = 0;
    for (const c of data.checks) if (ok(c)) {
      b.allowance += c.allowance; b.bills += c.bills; b.savings += c.savings + paybackTotal(c);
      for (const x of c.pots || []) if (x.id in b) b[x.id] += x.amount;
    }
    for (const s of data.spends) if (ok(s) && !s.hist) b[s.from] -= s.amount;
    for (const m of data.moves) if (ok(m)) {
      if (m.from in b) b[m.from] -= m.amount;
      if (m.to in b) b[m.to] += m.amount;
    }
    return b;
  }

  function goalSaved(data, id) {
    return sum(data.moves, m => m.goalId === id ? m.amount : 0) +
      sum(data.checks, c => sum(c.payback || [], p => p.goalId === id ? p.amount : 0));
  }
  /* savings that no open goal has claimed */
  function freeSavings(data) {
    return balances(data).savings - sum(data.goals, g => g.kind === 'save' && !g.done ? goalSaved(data, g.id) : 0);
  }

  /* Pots someone added themselves. A deleted one stays on file as 'gone' so old entries still add up. */
  const openPots = data => (data.pots || []).filter(p => !p.gone);
  /* how full an added pot is: what's left out of what it had to spend since the last check */
  function potLevel(data, id, now) {
    const left = balances(data)[id], from = period(data, now).start;
    const base = left + sum(data.spends, s => s.from === id && !s.hist && s.date >= from && s.date <= now ? s.amount : 0);
    return { left, level: left > 0 && base > 0 ? left / base : 0 };
  }

  /* The jar is kept apart from the three pots. Money goes in from a pot, or as 'new' money the app
     hasn't counted yet, and comes back out to a pot or as 'out' once it's spent. */
  const jarTotal = data => sum(data.moves, m => m.to === 'jar' ? m.amount : m.from === 'jar' ? -m.amount : 0) + sum(data.checks, c => c.jar || 0);

  /* the day the jar fills up if money keeps going in as fast as it has so far */
  function jarDate(data, now) {
    const total = jarTotal(data), days = [...data.moves.filter(m => m.to === 'jar'), ...data.checks.filter(c => c.jar)].map(x => x.date).sort();
    const span = days.length ? diff(days[0], now) : 0;
    if (!data.jar || total <= 0 || total >= data.jar.target || span < 7) return null;
    const n = Math.ceil((data.jar.target - total) * span / total);
    return n <= 1095 ? addDays(now, n) : null;
  }

  function status(data, now) {
    const p = period(data, now), left = balances(data).allowance;
    const spent = sum(data.spends, s => s.from === 'allowance' && !s.hist && s.date >= p.start && s.date <= now ? s.amount : 0);
    const base = left + spent, elapsed = diff(p.start, now) + 1;
    const daysLeft = p.end && !p.late ? diff(now, p.end) : null;
    const perDay = daysLeft && left > 0 ? Math.floor(left / daysLeft) : 0;
    let runsOut = null;
    if (daysLeft && elapsed >= 3 && spent > 0 && left > 0) {
      const covers = Math.floor(left / (spent / elapsed));
      if (covers < daysLeft - 1) runsOut = addDays(now, covers + 1);
    }
    const level = left <= 0 ? 'out' : left <= base * 0.2 ? 'low' : runsOut ? 'fast' : 'ok';
    return { ...p, left, spent, base, elapsed, daysLeft, perDay, runsOut, level };
  }

  /* allowance at the end of each day of this pay period, for the chart */
  function series(data, now) {
    const p = period(data, now), out = [];
    const first = diff(p.start, now) > 92 ? addDays(now, -92) : p.start;
    for (let d = first; d <= now; d = addDays(d, 1)) out.push({ date: d, value: balances(data, d).allowance });
    return out;
  }

  /* ---------- bills ---------- */
  const occurrence = (b, k) => addMonths(b.due, k * (b.every === 'year' ? 12 : 1));
  const paidSet = (b, spends) => new Set(spends.filter(s => s.billId === b.id).map(s => s.billDue));
  function nextDue(b, spends) {
    const paid = paidSet(b, spends);
    let k = 0;
    while (paid.has(occurrence(b, k))) k++;
    return occurrence(b, k);
  }
  function unpaid(b, spends, until) {
    const paid = paidSet(b, spends), out = [];
    for (let k = 0, d; (d = occurrence(b, k)) <= until; k++) if (!paid.has(d)) out.push(d);
    return out;
  }
  const dueTotal = (data, until) => sum(data.bills, b => unpaid(b, data.spends, until).length * b.amount);

  /* ---------- splitting a check ---------- */
  /* a cut is a percentage, or a set amount if one was chosen; set amounts are only for regular checks */
  const cut = (amount, pct, set, kind) => set != null ? (kind === 'extra' ? 0 : set) : Math.round(amount * (pct || 0) / 100);
  function suggestSplit(data, { amount, date, kind = 'regular', payday }) {
    const st = payday ? { ...data.settings, payday } : data.settings;
    const now = kind === 'extra' ? period(data, date).end : null;
    const next = now && now > date ? now : nextPayday(st, date, kind === 'extra' ? 1 : GAP[st.freq]);
    const until = next && next > date ? next : addDays(date, 31);
    const pot = balances(data).bills;
    const need = Math.max(0, dueTotal(data, until) - pot);
    const perYear = kind === 'extra' ? 0 : PER_YEAR[st.freq] || 0;
    const share = perYear ? Math.ceil(sum(data.bills, b => b.amount * (b.every === 'year' ? 1 : 12)) / perYear) : 0;
    /* never pile up more than one full round of every bill */
    const round = Math.max(0, sum(data.bills, b => b.amount) - pot);
    const bills = Math.min(amount, Math.max(need, Math.min(share, round)));
    let rest = amount - bills, room = Math.floor(rest / 2);
    const payback = [];
    for (const g of data.goals) if (g.kind === 'payback' && !g.done) {
      const a = Math.min(room, Math.max(0, g.target - goalSaved(data, g.id)));
      if (a > 0) { payback.push({ goalId: g.id, amount: a }); room -= a; rest -= a; }
    }
    const savings = Math.min(rest, cut(amount, st.savePct, st.saveAmt, kind)); rest -= savings;
    const pots = [];
    for (const p of openPots(data)) { const a = Math.min(rest, cut(amount, p.pct, p.amt, kind)); if (a > 0) { pots.push({ id: p.id, amount: a }); rest -= a; } }
    const jar = data.jar ? Math.min(rest, cut(amount, st.jarPct, st.jarAmt, kind), Math.max(0, data.jar.target - jarTotal(data))) : 0;
    return { bills, payback, savings, pots, jar, allowance: rest - jar, need, until, short: need > amount };
  }

  /* ---------- spending ---------- */
  const everyday = s => !s.hist && !s.billId && s.from !== 'bills';
  /* spending limits run from one check to the next */
  function limits(data, now) {
    const from = period(data, now).start;
    return (data.settings.limits || []).map(l => {
      const spent = sum(data.spends, s => s.cat === l.cat && everyday(s) && s.date >= from && s.date <= now ? s.amount : 0);
      return { ...l, spent, left: l.amount - spent };
    });
  }
  /* spending so far this check next to the same number of days after the check before */
  function compare(data, now) {
    const p = period(data, now), n = diff(p.start, now); if (!p.hasCheck || n < 1) return null;
    const before = data.checks.filter(c => c.kind !== 'extra' && c.date < p.start).map(c => c.date).sort().pop() || (data.settings.start < p.start ? data.settings.start : null);
    if (!before) return null;
    const spent = (a, b) => sum(data.spends, s => everyday(s) && s.date >= a && s.date <= b ? s.amount : 0);
    const end = addDays(before, n), then = spent(before, end < p.start ? end : addDays(p.start, -1));
    return then ? { spent: spent(p.start, now), then } : null;
  }
  /* things bought again and again, newest price first, for logging with one tap */
  function regulars(data, now) {
    const m = new Map(), from = addDays(now, -45);
    for (const s of data.spends) if (everyday(s) && !s.goalId && !s.key && s.date >= from) {
      const k = s.what.trim().toLowerCase(), e = m.get(k) || { n: 0, s }; e.n++;
      if (s.date > e.s.date || (s.date === e.s.date && (s.at || 0) > (e.s.at || 0))) e.s = s; m.set(k, e);
    }
    return [...m.values()].filter(e => e.n > 1).sort((a, b) => b.n - a.n || (a.s.date < b.s.date ? 1 : -1)).slice(0, 3).map(e => e.s);
  }

  function byCategory(spends) {
    const m = new Map();
    for (const s of spends) m.set(s.cat, (m.get(s.cat) || 0) + s.amount);
    return [...m].map(([cat, amount]) => ({ cat, amount })).sort((a, b) => b.amount - a.amount);
  }

  const GUESS = [
    ['Games', /steam|playstation|xbox|activision|blizzard|battle\.?net|epic games|nintendo|oculus|meta quest|riot|roblox|twitch/i],
    ['Subscriptions', /netflix|spotify|hulu|disney|youtube|apple\.com\/bill|discord|claude|anthropic|openai|prime video|crunchyroll|capcut|adobe|patreon/i],
    ['Gas and car', /\bshell\b|exxon|mobil\b|chevron|\bbp\b|speedway|marathon|sunoco|valero|wawa|sheetz|quiktrip|kwik trip|holiday station|circle k|\bgas\b|autozone|o'?reilly|jiffy|car wash|parking|\buber\b(?! *eats)|\blyft\b/i],
    ['Groceries', /aldi|walmart|wal-mart|\btarget\b|kroger|publix|safeway|albertsons|h-e-b|food lion|cub foods|hy-?vee|trader joe|whole foods|costco|sam'?s club|grocery|supermarket/i],
    ['Food', /mcdonald|chipotle|taco|pizza|burger|wendy|subway|starbucks|dunkin|coffee|cafe|chick-?fil|popeyes|kfc|panda express|doordash|grubhub|uber *eats|restaurant|grill|kitchen|wingstop|raising cane|shawarma|deli\b/i],
    ['Clothes', /nike|adidas|zara|h&m|uniqlo|foot locker|grailed|depop|ssense|shein|goodwill|clothing|apparel/i],
    ['Phone and internet', /t-?mobile|verizon|at&t|comcast|xfinity|mint mobile|cricket|metro by/i],
    ['Giving', /gofundme|launchgood|red cross|salvation army|unicef|church|mosque|masjid|temple|charity|donation/i],
  ];
  const tidy = s => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  function guessCat(what, spends = []) {
    const t = tidy(what);
    const seen = t && spends.find(s => tidy(s.what) === t && s.cat !== 'Other');
    if (seen) return seen.cat;
    const hit = GUESS.find(([, rx]) => rx.test(what));
    return hit ? hit[0] : 'Other';
  }

  /* ---------- streaks, levels and badges ----------
     All worked out from what is saved, so phone and PC always agree. They reward splitting,
     saving, paying on time and staying under the day's safe amount, never spending. */
  function dayPlan(data, d) {
    const p = period(data, d);
    const spent = sum(data.spends, s => s.date === d && s.from === 'allowance' && !s.hist ? s.amount : 0);
    const open = balances(data, d).allowance + spent;
    const days = p.end ? Math.max(1, diff(d, p.end)) : 14;
    const limit = open > 0 ? Math.floor(open / days) : 0;
    return { spent, limit, left: limit - spent, good: spent <= limit };
  }
  function goodDays(data, now) {
    let good = 0, run = 0, best = 0;
    for (let d = data.settings.start; d < now; d = addDays(d, 1)) {
      if (dayPlan(data, d).good) { good++; run++; best = Math.max(best, run); } else run = 0;
    }
    return { good, streak: run, best };
  }
  const isDone = (data, g) => !!g.done || (g.kind === 'payback' && goalSaved(data, g.id) >= g.target);

  const LEVELS = ['Fresh start', 'Stacker', 'Planner', 'Steady hand', 'Pot keeper', 'Big saver', 'The vault', 'Untouchable'];
  const levelStart = n => 50 * n * (n - 1);

  function wins(data, now) {
    const days = goodDays(data, now), perDay = {};
    for (const s of data.spends) if (!s.key && !s.hist && !s.billId) perDay[s.date] = (perDay[s.date] || 0) + 1;
    const logged = Object.keys(perDay).length;
    const onTime = data.spends.filter(s => s.billId && s.date <= s.billDue).length;
    const saved = sum(data.checks, c => c.savings + paybackTotal(c));
    const paidBack = data.goals.filter(g => g.kind === 'payback' && isDone(data, g)).length;
    const bought = data.goals.filter(g => g.kind === 'save' && g.done).length;
    const xp = sum(Object.values(perDay), n => Math.min(3, n) * 5) + data.checks.length * 50 +
      sum(data.spends, s => s.billId ? (s.date <= s.billDue ? 30 : 20) : 0) + Math.floor(saved / 100) +
      days.good * 10 + paidBack * 100 + bought * 150;
    let level = 1;
    while (levelStart(level + 1) <= xp) level++;
    const b = (id, mark, name, how, have, want) => ({ id, mark, name, how, have: Math.min(have, want), want, got: have >= want });
    return {
      ...days, xp, level, title: LEVELS[Math.min(level, LEVELS.length) - 1], from: levelStart(level), to: levelStart(level + 1),
      badges: [
        b('split1', '1st', 'First split', 'Split your first check', data.checks.length, 1),
        b('split5', '5x', 'Five for five', 'Split 5 checks', data.checks.length, 5),
        b('streak3', '3', 'Three in a row', 'Stay under your safe amount 3 days running', days.best, 3),
        b('streak7', '7', 'Full week', 'Stay under your safe amount 7 days running', days.best, 7),
        b('streak30', '30', 'Whole month', 'Stay under your safe amount 30 days running', days.best, 30),
        b('log7', 'log', 'Eyes open', 'Log spending on 7 different days', logged, 7),
        b('bills3', 'paid', 'On time', 'Pay 3 bills by their due date', onTime, 3),
        b('back', 'back', 'Paid yourself back', 'Return money you borrowed from savings', paidBack, 1),
        b('save100', '$100', 'First hundred', 'Send $100 of your checks to savings', saved, 10000),
        b('save500', '$500', 'Five hundred', 'Send $500 of your checks to savings', saved, 50000),
        b('save1000', '$1K', 'Four figures', 'Send $1,000 of your checks to savings', saved, 100000),
        b('goal', 'goal', 'Goal smashed', 'Save up for something and buy it', bought, 1),
      ],
    };
  }
  /* the next round number for savings to reach */
  function milestone(cents) {
    for (let k = 10000; ; k *= 10) for (const m of [1, 2.5, 5]) if (cents < k * m) return k * m;
  }

  /* ---------- what to do next, most urgent first ---------- */
  function advice(data, now) {
    const s = status(data, now), b = balances(data), free = freeSavings(data), out = [];
    const nm = k => data.settings.names?.[k] || k;
    const say = (id, text, label, act, args) => out.push({ id, text, label, act, args });
    const until = s.end && !s.late ? s.end : addDays(now, 14);
    const due = data.bills.flatMap(x => unpaid(x, data.spends, until).map(d => ({ x, d }))).sort((p, q) => p.d < q.d ? -1 : 1);
    const short = sum(due, o => o.x.amount) - b.bills;
    if (!data.checks.length) say('first', 'Put in your next check and see how it splits. Nothing saves until you say so.', 'Split a check', 'check');
    else if (s.late) say('late', 'Your payday has come round. Split the check when it lands.', 'I got paid', 'check');
    if (due[0] && due[0].d <= now) say('due', `${due[0].x.name} (${fmt(due[0].x.amount)}) ${due[0].d === now ? 'is due today' : 'is past its due date'}.`, 'Mark it paid', 'pay', { billId: due[0].x.id });
    if (short > 0 && data.checks.length) {
      const from = free >= short ? 'savings' : b.allowance >= short ? 'allowance' : null;
      say('short', `You’re ${fmt(short)} short for bills due by ${s.end && !s.late ? 'payday' : 'the next two weeks'}.`, from && 'Cover it', from && 'move', from && { from, to: 'bills', amount: short });
    }
    if (s.level === 'out' && data.checks.length && !s.late) say('out', s.daysLeft ? `Your ${nm('allowance')} is used up. ${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'} to payday, so see how many you can do without spending.` : `Your ${nm('allowance')} is used up until your next check.`);
    else if (s.runsOut) say('fast', `You’re spending fast. Stay under ${fmt(s.perDay)} a day and you’ll make it to payday.`);
    else if (s.level === 'low') say('low', `Your ${nm('allowance')} is getting low. ${fmt(s.perDay)} a day gets you to payday.`);
    const tight = limits(data, now).filter(l => l.spent >= l.amount * 0.8).sort((a, b) => a.left - b.left)[0];
    if (tight) say('limit', tight.left < 0 ? `You’re ${fmt(-tight.left)} over your ${tight.cat} limit until your next check.` : `${fmt(tight.left)} left of your ${tight.cat} limit until your next check.`);
    const goal = data.goals.find(g => g.kind === 'save' && !g.done && goalSaved(data, g.id) < g.target);
    if (goal && free >= 500 && short <= 0) say('goal', `${fmt(free)} in ${nm('savings')} has no job yet. Put some towards ${goal.name}.`, 'Add to goal', 'goalMoney', { id: goal.id, amount: Math.min(free, goal.target - goalSaved(data, goal.id)) });
    const ready = data.goals.find(g => g.kind === 'save' && !g.done && goalSaved(data, g.id) >= g.target);
    if (ready) say('ready', `You’ve saved enough for ${ready.name}.`, 'I bought it', 'bought', { id: ready.id });
    if (!data.bills.length) say('bills', 'Add your bills so every check covers them before you spend.', 'Add a bill', 'bill');
    if (!data.goals.length) say('goals', 'Pick something to save for and watch it fill up.', 'Add a goal', 'goal');
    if (!data.spends.some(x => x.date === now)) say('log', 'Spent anything today? Log it while you remember.', 'Log spending', 'spend');
    return out;
  }

  /* ---------- bank statement (CSV) ---------- */
  function parseCSV(text) {
    text = String(text).replace(/^\uFEFF/, '');
    const head = text.split(/\r?\n/).slice(0, 5).join('\n').replace(/"[^"]*"/g, '');
    const sep = [',', ';', '\t'].map(c => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else q = false;
      } else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === sep) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    row.push(cell.trim()); rows.push(row);
    return rows.filter(r => r.some(Boolean));
  }

  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  function parseDate(s) {
    s = String(s || '').trim();
    let m, y, mo, d;
    if ((m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/.exec(s))) [, y, mo, d] = m.map(Number);
    else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(s))) {
      [, mo, d, y] = m.map(Number);
      if (mo > 12) [mo, d] = [d, mo];
    } else if ((m = /^([a-z]{3})[a-z]*\.? +(\d{1,2}),? +(\d{4})/i.exec(s))) { mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; d = +m[2]; y = +m[3]; }
    else return null;
    if (y < 100) y += 2000;
    if (!(mo >= 1 && mo <= 12 && d >= 1)) return null;
    const out = iso(y, mo, d);
    return isDate(out) ? out : null;
  }

  function findColumns(rows) {
    const pick = (r, ...rx) => { for (const x of rx) { const i = r.findIndex(c => x.test(c)); if (i >= 0) return i; } return -1; };
    for (let h = 0; h < Math.min(rows.length, 15); h++) {
      const r = rows[h];
      const date = pick(r, /^(transaction|trans\.?) date$/i, /^date$/i, /\bdate\b/i);
      const debit = pick(r, /debit|withdraw|money out/i);
      const credit = pick(r, /^credit|deposit|money in/i);
      const amount = pick(r, /^net amount$/i, /^amount/i, /\bamount\b/i);
      if (date < 0 || (debit < 0 && amount < 0)) continue;
      const what = pick(r, /^(name of sender\/receiver|merchant( name)?|payee|name)$/i, /description/i, /merchant|payee|details|memo|notes/i);
      const alt = pick(r, /^notes$/i, /memo/i, /^(transaction )?type$/i);
      return { header: h, date, what, alt, amount: debit >= 0 && credit >= 0 ? -1 : amount, debit: debit >= 0 && (credit >= 0 || amount < 0) ? debit : -1 };
    }
    /* no heading row: work it out from what the cells look like */
    const body = rows.slice(0, 30), n = Math.max(...body.map(r => r.length));
    const score = f => Array.from({ length: n }, (_, i) => body.filter(r => f(r[i] || '')).length / body.length);
    const best = (a, skip = []) => a.reduce((b, v, i) => !skip.includes(i) && v > (b < 0 ? 0.6 : a[b]) ? i : b, -1);
    const date = best(score(c => parseDate(c)));
    const amount = best(score(c => /\d\.\d\d\b/.test(c) && parseMoney(c) !== null), [date]);
    if (date < 0 || amount < 0) return null;
    const len = Array.from({ length: n }, (_, i) => i === date || i === amount ? -1 : sum(body, r => /[a-z]{2}/i.test(r[i] || '') ? r[i].length : 0));
    return { header: -1, date, what: len.indexOf(Math.max(...len)), alt: -1, amount, debit: -1 };
  }

  const NOT_SPENDING = /payment.*thank|autopay|online payment|credit card (pmt|payment)|transfer|xfer|payroll|direct dep|cash out|balance adj/i;

  /* Turns a statement into rows to review. Nothing is saved from here. */
  function readStatement(text, data, flip = null) {
    const rows = parseCSV(text);
    const col = rows.length ? findColumns(rows) : null;
    if (!col) return { error: 'I couldn’t find a date and an amount in that file. Download the statement from your bank as a CSV and try again.' };
    const raw = []; let unread = 0;
    for (const r of rows.slice(col.header + 1)) {
      const date = parseDate(r[col.date]);
      const cents = parseMoney(col.debit >= 0 ? r[col.debit] || '0' : r[col.amount]);
      if (!date || cents === null) { unread++; continue; }
      raw.push({ date, cents, what: (r[col.what] || r[col.alt] || 'No description').replace(/\s+/g, ' ').slice(0, 80) });
    }
    const neg = raw.filter(r => r.cents < 0).length, pos = raw.filter(r => r.cents > 0).length;
    const minus = col.debit >= 0 ? null : flip === null ? neg >= pos : flip;
    const out = [], count = {}; let moneyIn = 0;
    for (const r of raw) {
      const amount = minus === null ? Math.abs(r.cents) : minus ? -r.cents : r.cents;
      if (amount <= 0) { moneyIn++; continue; }
      const base = `${r.date}|${amount}|${tidy(r.what).slice(0, 60)}`;
      count[base] = (count[base] || 0) + 1;
      out.push({ date: r.date, amount, what: r.what, cat: guessCat(r.what, data.spends), key: `${base}|${count[base]}` });
    }
    const keys = new Set(data.spends.map(s => s.key).filter(Boolean));
    const typed = data.spends.filter(s => !s.key).map(s => ({ s, used: false }));
    for (const r of out) {
      r.hist = r.date <= data.settings.start;
      if (keys.has(r.key)) r.why = 'Already imported';
      else {
        /* banks can post a purchase a few days after it was typed in */
        const near = typed.filter(t => !t.used && t.s.amount === r.amount && Math.abs(diff(t.s.date, r.date)) <= 3)
          .sort((a, b) => Math.abs(diff(a.s.date, r.date)) - Math.abs(diff(b.s.date, r.date)))[0];
        if (near) { near.used = true; r.why = 'Looks like one you logged'; }
        else if (NOT_SPENDING.test(r.what)) r.why = 'Looks like a transfer or payment';
      }
      r.on = !r.why;
    }
    out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    return { rows: out, moneyIn, unread, minus };
  }

  /* ---------- backups ---------- */
  const makeBackup = (data, day) => JSON.stringify({ app: 'my-money', version: 3, day, data });
  /* Every field is checked, so a damaged or edited file can't get into the app. */
  function readBackup(text) {
    let f; try { f = JSON.parse(text); } catch { f = null; }
    if (f?.app !== 'my-money' || !f.data) return { error: 'That isn’t a backup from this app.' };
    if (![1, 2, 3].includes(f.version)) return { error: 'That backup is from a newer version of the app. Open the app again to update it, then try once more.' };
    const no = () => { throw Error('bad'); };
    const day = v => typeof v === 'string' && isDate(v) && v >= '2000-01-01' && v < '2100-01-01' ? v : no();
    const int = v => Number.isSafeInteger(v) ? v : no(), up = v => int(v) >= 0 ? v : no();
    const str = v => typeof v === 'string' && v.length <= 200 ? v : no();
    const one = (...a) => v => a.includes(v) ? v : no(), maybe = g => v => v == null ? undefined : g(v);
    const id = v => typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : no(), KNOWN = ['allowance', 'savings', 'bills', 'jar', 'new', 'out', 'fix'];
    let mine; try { mine = new Set(Array.isArray(f.data.pots) ? f.data.pots.map(p => id(p?.id)) : []); } catch { return { error: 'That backup is damaged, so nothing was changed.' }; }
    const pot = (...a) => v => a.includes(v) || (mine.has(v) && !KNOWN.includes(v)) ? v : no(), main = pot('allowance', 'savings', 'bills');
    const pct = v => up(v) <= 100 ? v : no();
    const flag = v => typeof v === 'boolean' ? v : no(), at = v => Number.isFinite(v) ? v : no();
    const obj = shape => o => { if (!o || typeof o !== 'object') no(); const r = {}; for (const k in shape) { const v = shape[k](o[k]); if (v !== undefined) r[k] = v; } return r; };
    const list = shape => a => Array.isArray(a) ? a.map(obj(shape)) : no();
    const shapes = {
      pots: { id: pot(), name: str, color: v => up(v) < 6 ? v : no(), pct: maybe(pct), amt: maybe(up), gone: maybe(flag), at: maybe(at) },
      checks: { id, date: day, kind: maybe(one('regular', 'extra')), amount: up, bills: up, savings: up, allowance: up, jar: maybe(up), pots: maybe(list({ id: pot(), amount: up })), payback: maybe(list({ goalId: id, amount: up })), at: maybe(at) },
      spends: { id, date: day, what: str, cat: str, from: main, amount: up, hist: maybe(flag), key: maybe(str), billId: maybe(id), billDue: maybe(day), goalId: maybe(id), at: maybe(at) },
      bills: { id, name: str, amount: up, due: day, every: one('month', 'year') },
      goals: { id, name: str, kind: one('save', 'payback'), target: v => up(v) || no(), done: maybe(day), made: maybe(day), spendId: maybe(id) },
      moves: { id, date: day, from: pot('allowance', 'savings', 'bills', 'fix', 'jar', 'new'), to: pot('allowance', 'savings', 'bills', 'jar', 'out'), amount: int, goalId: maybe(id), at: maybe(at) },
    };
    try {
      const s = obj({ freq: one('weekly', 'biweekly', 'twice', 'monthly', 'irregular'), payday: v => v ? day(v) : '', savePct: pct, saveAmt: maybe(up), jarPct: maybe(pct), jarAmt: maybe(up), names: maybe(obj({ allowance: maybe(str), savings: maybe(str), bills: maybe(str) })), limits: maybe(list({ cat: str, amount: up })), start: day,
        days: v => Array.isArray(v) && v.length === 2 && v.every(d => int(d) >= 1 && d <= 31) ? [...v] : no(), open: obj({ allowance: int, savings: int, bills: int }) })(f.data.settings);
      if (!s.payday && !['twice', 'irregular'].includes(s.freq)) no();
      const all = { settings: s };
      for (const k in shapes) { all[k] = list(shapes[k])(f.data[k] ?? (k === 'pots' ? [] : undefined)); if (new Set(all[k].map(x => x.id)).size !== all[k].length) no(); }
      const jar = maybe(obj({ target: v => up(v) || no(), name: maybe(str), made: maybe(day) }))(f.data.jar);
      return { all: { ...all, ...(jar && { jar }) }, day: day(f.day) };
    } catch { return { error: 'That backup is damaged, so nothing was changed.' }; }
  }

  function toCSV(data) {
    const cell = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = [
      ...data.checks.map(c => [c.date, c.kind === 'extra' ? 'Extra money' : 'Paycheck', '', '', plain(c.amount)]),
      ...data.spends.map(s => [s.date, s.what, s.cat, data.settings?.names?.[s.from] || (data.pots || []).find(p => p.id === s.from)?.name || s.from, plain(-s.amount)]),
    ].sort((a, b) => a[0] < b[0] ? 1 : -1);
    return [['Date', 'Description', 'Category', 'Paid from', 'Amount'], ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  }

  return { parseMoney, fmt, plain, today, addDays, addMonths, diff, isDate, parts, nextPayday, period, balances, paybackTotal, goalSaved,
    freeSavings, openPots, potLevel, jarTotal, jarDate, limits, compare, regulars, status, series, occurrence, nextDue, unpaid, dueTotal, suggestSplit, byCategory, guessCat, parseCSV, parseDate,
    findColumns, readStatement, makeBackup, readBackup, toCSV, sum, GAP, dayPlan, goodDays, isDone, wins, milestone, advice };
})();
