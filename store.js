/* Keeps everything in this browser, on this device. Nothing is sent anywhere.
   It offers the same small set of calls the app uses for reading and saving. */
window.localMoney = (() => {
  const KEY = 'my-money-data', ROOT = 'data/users/me', LISTS = ['checks', 'spends', 'bills', 'goals', 'moves', 'pots'];
  const subs = new Set(); let raw = null, docs = {}, asked = false;

  /* read again each time, in case another tab saved something */
  function read() {
    const t = localStorage.getItem(KEY);
    if (t !== raw) { const d = t ? JSON.parse(t) : {}; if (!d || typeof d !== 'object' || Array.isArray(d)) throw Error('damaged'); docs = d; raw = t; }
    return docs;
  }
  const tell = () => setTimeout(() => subs.forEach(f => f()));
  function write(next) {
    const t = JSON.stringify(next);
    try { localStorage.setItem(KEY, t); } catch (e) { throw { code: e?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unavailable' }; }
    raw = t; docs = next; tell();
    if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); }
  }
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) tell(); });

  function trouble() {
    try { localStorage.setItem(KEY + '-test', '1'); localStorage.removeItem(KEY + '-test'); } catch { return 'blocked'; }
    try { read(); } catch { return 'damaged'; }
    return null;
  }
  const watch = f => { const g = () => { try { f(); } catch (e) { console.error(e); } }; subs.add(g); setTimeout(g); return () => subs.delete(g); };
  const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v && structuredClone(v), metadata: { fromCache: false, hasPendingWrites: false } });
  const doc = path => ({
    id: path.split('/').pop(), path,
    set: async v => write({ ...read(), [path]: JSON.parse(JSON.stringify(v)) }),
    delete: async () => { const { [path]: gone, ...rest } = read(); write(rest); },
    onSnapshot: f => watch(() => f(snap(path.split('/').pop(), read()[path]))),
  });
  const collection = path => ({
    doc: id => doc(`${path}/${id || crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`),
    onSnapshot: f => watch(() => { const d = Object.entries(read()).filter(([k]) => k.startsWith(path + '/')).map(([k, v]) => snap(k.slice(path.length + 1), v)); f({ docs: d, size: d.length, empty: !d.length, metadata: { fromCache: false } }); }),
  });

  const touch = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  /* phones get the share sheet, which can save to Files; computers get a normal download */
  async function save({ filename, data }) {
    const file = new File([data], filename, { type: filename.endsWith('.json') ? 'application/json' : 'text/csv' });
    if (touch && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = filename;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  return {
    trouble, save,
    /* iPhone Home Screen apps keep their own data, apart from Safari's */
    needsIcon: /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone,
    replace(all) {
      const next = {};
      for (const k of ['settings', 'jar']) if (all[k]) next[`${ROOT}/${k}`] = all[k];
      for (const l of LISTS) for (const { id, ...v } of all[l] || []) next[`${ROOT}/lists/${l}/${id}`] = v;
      write(next);
    },
    use: async n => n === 'db' ? (trouble() ? null : { doc, collection }) : n === 'user' ? { id: async () => 'me' } : n === 'downloads' ? { save } : null,
  };
})();
