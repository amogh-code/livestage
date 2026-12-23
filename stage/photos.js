// photos.js: find one real photograph for a spoken subject. Nothing is shown unless a photo actually loads.
//
// The ladder, first hit wins:
//   1. your own photos, dropped onto the board. "soil sensor.jpg" answers "show me a picture of a soil sensor".
//   2. the starter set in /photos, so common subjects are instant and work with no network.
//   3. Wikipedia and Wikimedia Commons, straight from the browser.
//   4. Openverse, only when those have nothing.
// Hindi and Hinglish subjects are searched in English first ("टंकी" -> "water tank"), then as spoken.
import { allPhotos } from './store.js';
import { toEnglish, isDevanagari } from './hindi-en.js';

const cache = new Map();
// what a speaker never means by "a picture of": drawings, logos, maps, charts, scans
const BAD = /\.(?:svg|gif|tiff?|pdf|webm|og[gv]|png)(?:$|[?/])|logo|icon|flag|\bmap\b|diagram|chart|coat[_ ]of[_ ]arms|\bseal\b|symbol|locator|wordmark|banner|cartoon|caricature|drawing|illustration|clip ?art|stamp|poster|screenshot|painting|engraving|woodcut|etching|lithograph|sketch|label|manuscript|allegor|emblem|render(?:ing)?\b|3d model|vector|\bpsm v\d|popular science monthly|scan of/i;
const STOP = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'and', 'for', 'with', 'some', 'my', 'our']);
const toks = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => w.replace(/(?:es|s)$/, ''));
export const stats = { near: 0, web: 0, miss: 0, last: null };

/* ---------- 1 and 2. your own photos, then the starter set ---------- */
const every = (q, name) => { const qt = toks(q), nt = new Set(toks(name)); return qt.length && qt.every((w) => nt.has(w)); };
async function mine(queries) {
  let list = []; try { list = await allPhotos(); } catch { return null; }
  for (const q of queries) {
    const hit = list.filter((p) => every(q, p.name)).sort((x, y) => x.name.length - y.name.length)[0];
    if (hit) { const src = URL.createObjectURL(hit.blob), img = await load({ src }, 0); if (img) return { src, img, title: hit.name, page: '', by: '', license: '', from: 'mine' }; }
  }
  return null;
}
let starter = null;
const starterSet = () => starter ||= fetch(new URL('../photos/index.json', import.meta.url)).then((r) => (r.ok ? r.json() : [])).catch(() => []);
async function bundled(queries) {
  const list = await starterSet();
  for (const q of queries) {
    const hit = list.find((p) => p.say.some((n) => toks(n).join(' ') === toks(q).join(' ')));
    if (hit) { const src = new URL(`../photos/${hit.file}`, import.meta.url).href, img = await load({ src }); if (img) return { src, img, title: hit.title, page: hit.page, by: hit.by, license: hit.license, from: 'starter' }; }
  }
  return null;
}

/* ---------- 3 and 4. the open web ---------- */
function score(c, q) {
  const qt = toks(q), tt = new Set(toks(c.title)); if (!qt.length) return -9;
  const frac = qt.filter((w) => tt.has(w)).length / qt.length;
  let s = frac * 3 - c.index * 0.08;
  // a Wikipedia page whose title has words you did not say is usually about something else: "Albert Fish", "Gary Farmer"
  if (c.from === 'wiki') { if (frac === 1 && tt.size === qt.length) s += 2.5; else if (frac < 1) s -= 1.2; else s -= 1.5; }
  if (/^list of|disambiguation|^category|^template/i.test(c.title)) s -= 6;
  if (BAD.test(c.name || '') || BAD.test(c.title)) s -= 6;
  const ar = c.w / Math.max(1, c.h); if (ar >= 1.15 && ar <= 2.1) s += 1; else if (ar < 0.85) s -= 0.8;
  if (c.w && c.w < 500) s -= 3;
  return s;
}
async function api(host, params, tries = 2) {
  const u = new URL(`https://${host}/w/api.php`); u.search = new URLSearchParams({ action: 'query', format: 'json', origin: '*', ...params });
  const r = await fetch(u, { signal: AbortSignal.timeout(7000) });
  if ((r.status === 429 || r.status >= 500) && tries > 1) { await new Promise((ok) => setTimeout(ok, 700)); return api(host, params, tries - 1); }
  if (!r.ok) throw new Error(String(r.status)); return r.json();
}
async function wiki(q, lang) {
  const j = await api(`${lang === 'hi' ? 'hi' : 'en'}.wikipedia.org`, { generator: 'search', gsrsearch: q, gsrlimit: 8, prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: 1280, pilicense: 'any' });
  return Object.values(j.query?.pages || {}).filter((p) => p.thumbnail).map((p) => ({ from: 'wiki', title: p.title, name: p.pageimage || '', src: p.thumbnail.source, w: p.thumbnail.width, h: p.thumbnail.height, index: p.index, page: `https://${lang === 'hi' ? 'hi' : 'en'}.wikipedia.org/wiki/${encodeURIComponent(p.title)}` }));
}
const plain = (h) => new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
async function commons(q) {
  const j = await api('commons.wikimedia.org', { generator: 'search', gsrnamespace: 6, gsrsearch: `${q} filetype:bitmap`, gsrlimit: 14, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', iiurlwidth: 1280 });
  return Object.values(j.query?.pages || {}).filter((p) => p.imageinfo?.[0]?.thumburl && p.imageinfo[0].mime === 'image/jpeg').map((p) => { const ii = p.imageinfo[0]; return { from: 'commons', title: p.title.replace(/^File:|\.\w+$/g, '').replace(/[_-]+/g, ' '), name: p.title, src: ii.thumburl, w: ii.thumbwidth, h: ii.thumbheight, index: p.index, page: ii.descriptionurl, by: plain(ii.extmetadata?.Artist?.value), license: ii.extmetadata?.LicenseShortName?.value || '' }; });
}
// Wikipedia's search does not say who took the photo; Commons does
async function credit(c) {
  try { const j = await api('commons.wikimedia.org', { titles: `File:${c.name}`, prop: 'imageinfo', iiprop: 'extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName' }, 1), m = Object.values(j.query?.pages || {})[0]?.imageinfo?.[0]?.extmetadata; c.by = plain(m?.Artist?.value); c.license = m?.LicenseShortName?.value || ''; } catch {}
}
const rank = (list, q) => list.map((c) => ({ ...c, score: score(c, q) })).filter((c) => c.score >= 2).sort((x, y) => y.score - x.score);
async function search(q, lang) {
  const [a, b] = await Promise.allSettled([wiki(q, lang), commons(q)]);
  const seen = new Set(), all = rank([...(a.value || []), ...(b.value || [])], q).filter((c) => !seen.has(c.src) && seen.add(c.src));
  return all.length ? all : rank(await openverse(q).catch(() => []), q);
}
async function openverse(q) {
  const u = new URL('https://api.openverse.org/v1/images/'); u.search = new URLSearchParams({ q, page_size: 12, category: 'photograph', aspect_ratio: 'wide' });
  const r = await fetch(u, { signal: AbortSignal.timeout(6000) }); if (!r.ok) return [];
  // the thumbnail address is served with open CORS headers, the original often is not
  return ((await r.json()).results || []).map((x, i) => ({ from: 'openverse', title: x.title || '', name: x.url || '', src: x.thumbnail, w: x.width || 0, h: x.height || 0, index: i, page: x.foreign_landing_url || '', by: x.creator || '', license: `CC ${String(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim() }));
}

const load1 = (c, min, open = true) => new Promise((ok) => {
  const img = new Image(); if (open && !c.src.startsWith('blob:')) img.crossOrigin = 'anonymous'; img.decoding = 'async';
  const t = setTimeout(() => ok(null), 9000);
  img.onload = () => { clearTimeout(t); ok(img.naturalWidth >= min ? img : null); };
  img.onerror = () => { clearTimeout(t); ok(null); };
  img.src = c.src;
});
// The two Wikimedia image hosts serve the same files, so one stands in for the other. Last resort: show the picture even
// if its host does not allow it to be copied (it then cannot be part of a saved board, but it still appears).
async function load(c, min = 400) {
  const img = await load1(c, min); if (img || !/^https:/.test(c.src)) return img;
  const twin = c.src.replace('//thumb.wikimedia.org/', '//upload.wikimedia.org/');
  if (twin !== c.src) { const i2 = await load1({ src: twin }, min); if (i2) { c.src = twin; return i2; } }
  return load1(c, min, false);
}

/** The search ladder for a spoken subject: English first for Hindi/Hinglish words, then the words as spoken. */
export function ladder(queries, lang) {
  // Devanagari: English first ("टंकी" -> "water tank"), then as spoken. Roman script: as spoken first ("taj mahal"),
  // then a Hinglish translation only if every word is known ("tanki" -> "water tank", never "taj palace").
  const out = [];
  for (const q of queries) { if (!isDevanagari(q)) continue; const en = toEnglish(q); if (en) out.push([en, 'en']); }
  for (const q of queries) out.push([q, isDevanagari(q) ? 'hi' : 'en']);
  for (const q of queries) { if (isDevanagari(q)) continue; const en = toEnglish(q, true); if (en && en.toLowerCase() !== q.toLowerCase()) out.push([en, 'en']); }
  const seen = new Set(); return out.filter(([q]) => !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase())).slice(0, 5);
}

// Resolves to { src, img, label, title, page, from, cands } or null.
export function findPhoto(queries, lang = 'en') {
  const key = `${lang}:${queries[0]}`.toLowerCase();
  if (!cache.has(key)) cache.set(key, (async () => {
    const t0 = performance.now();
    const steps = ladder(queries, lang);
    const near = (await mine(steps.map(([q]) => q))) || (await bundled([...queries, ...steps.map(([q]) => q)]));
    if (near) { stats.near++; stats.last = { q: queries[0], from: near.from, ms: Math.round(performance.now() - t0) }; return { ...near, label: queries[0], w: near.img.naturalWidth, h: near.img.naturalHeight, cands: [] }; }
    for (const [q, lg] of steps) {
      let cands = []; try { cands = await search(q, lg); } catch {}
      for (let i = 0; i < Math.min(3, cands.length); i++) {
        const c = cands[i], img = await load(c);
        if (img && c.from === 'wiki' && c.name) await Promise.race([credit(c), new Promise((ok) => setTimeout(ok, 1200))]);
        if (img) { stats.web++; stats.last = { q, from: c.from, ms: Math.round(performance.now() - t0), title: c.title }; return { src: c.src, img, label: queries[0], title: c.title, page: c.page, by: c.by || '', license: c.license || '', from: c.from, w: img.naturalWidth, h: img.naturalHeight, cands: cands.slice(i + 1) }; }
      }
    }
    stats.miss++; stats.last = { q: queries[0], from: 'none', ms: Math.round(performance.now() - t0) };
    return null;
  })().catch(() => null));
  const p = cache.get(key); p.then((r) => { if (r) stats.last = { q: queries[0], from: r.from, ms: 0, title: r.title }; else setTimeout(() => cache.delete(key), 15000); });
  return p;
}
export async function nextPhoto(ph) {
  const list = ph?.cands || []; while (list.length) { const c = list.shift(); const img = await load(c); if (img) return { ...ph, src: c.src, img, title: c.title, page: c.page, by: c.by || '', license: c.license || '', w: img.naturalWidth, h: img.naturalHeight, cands: list }; }
  return null;
}
// a small copy that survives without the network, for saved talks
export function shrink(img, max = 960) { try { const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8); } catch { return ''; } }
/** Forget what was not found, so a photo added a moment ago is picked up. */
export const forget = () => cache.clear();
