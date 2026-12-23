// map.js: the live-drawn board. The drawing is the presentation.
// Every node is something the speaker said; every line is drawn as they say it; the topic being spoken about grows in place.
import { Engine } from './engine.js';
import { parse as dgParse } from '../modules/diagrams/grammar.js';
import { revealImage } from '../modules/images/reveal.js';
import { chartSVG, drawable } from './charts.js';
let sketchMod = null; import('../modules/sketch/sketch.js').then((m) => { sketchMod = m; engine.canSketch = m.canSketch; }).catch(() => {});

const $ = (s) => document.querySelector(s);
const view = $('#view'), world = $('#world'), edges = $('#edges'), tooth = $('#tooth');
const NS = 'http://www.w3.org/2000/svg';
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PALETTE = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
const INK = 'var(--ink)';
const paint = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* ---------- a steady hand: seeded wobble so a shape keeps its character ---------- */
function rng(seed) { let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const J = (r, a) => (r() - 0.5) * 2 * a;
const P = (r, x, y, a) => `${(x + J(r, a)).toFixed(1)},${(y + J(r, a)).toFixed(1)}`;
const hand = {
  under: (r) => `M${P(r, 1, 50, 6)} C${P(r, 30, 50, 22)} ${P(r, 68, 50, 22)} ${P(r, 99.5, 50, 8)}`,
  loop: (r) => { const k = 27.6, a = 1.8; return `M${P(r, 48, 4, a)} C${P(r, 50 + k, 2, a)} ${P(r, 98, 50 - k, a)} ${P(r, 98, 50, a)} C${P(r, 98, 50 + k, a)} ${P(r, 50 + k, 98, a)} ${P(r, 50, 98, a)} C${P(r, 50 - k, 98, a)} ${P(r, 2, 50 + k, a)} ${P(r, 2, 50, a)} C${P(r, 2, 50 - k, a)} ${P(r, 50 - k, 1, a)} ${P(r, 58, 6, a)}`; },
  strike: (r) => `M${P(r, -4, 60, 6)} C${P(r, 30, 44, 10)} ${P(r, 66, 66, 10)} ${P(r, 105, 44, 6)}`,
  frame: (r) => `M${P(r, 0.5, 1, 0.5)} L${P(r, 99.5, 0.5, 0.5)} L${P(r, 99.5, 99.5, 0.5)} L${P(r, 0.5, 99, 0.5)} L${P(r, 0.8, -1, 0.5)}`,
};
export const hd = (kind, seed, two = true) => { const r = rng(seed + kind); return `<svg class="hd ${kind}" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${hand[kind](r)}"/>${two ? `<path class="b" d="${hand[kind](r)}"/>` : ''}</svg>`; };

// a share drawn to scale: the wedge is the number
function pie(pct, seed) {
  const r = rng(seed + 'pie'), a = (Math.min(99.9, pct) / 100) * Math.PI * 2, x = 50 + 42 * Math.sin(a), y = 50 - 42 * Math.cos(a);
  const hatch = []; for (let i = -40; i <= 40; i += 9) hatch.push(`M${(50 + i - 44).toFixed(1)},${(94 + J(r, 1.5)).toFixed(1)} L${(50 + i + 44).toFixed(1)},${(6 + J(r, 1.5)).toFixed(1)}`);
  const id = 'w' + Math.abs(seed.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7));
  return `<svg class="pie" viewBox="0 0 100 100"><defs><clipPath id="${id}"><path d="M50,50 L50,8 A42,42 0 ${pct > 50 ? 1 : 0} 1 ${x.toFixed(1)},${y.toFixed(1)} Z"/></clipPath></defs><g clip-path="url(#${id})"><path class="ht" d="${hatch.join(' ')}"/></g><path d="M50,50 L50,8 A42,42 0 ${pct > 50 ? 1 : 0} 1 ${x.toFixed(1)},${y.toFixed(1)} Z"/><path class="ring" d="${hand.loop(r)}"/></svg>`;
}

/* ---------- text, with spoken corrections struck and rewritten ---------- */
function rich(text, fix, key, seed) {
  if (!fix || fix.key !== key) return esc(text);
  const fresh = Date.now() - (fix.seen || (fix.seen = Date.now())) < 2500;
  const pc = (x) => esc(key === 'value' ? String(x).replace(/\s+%/, '%') : x);
  return `${esc(fix.pre)} <span class="fx${fresh ? ' fresh' : ''}"><span class="old">${pc(fix.old)}${hd('strike', seed)}</span><span class="neu">${pc(fix.neu)}</span></span> ${esc(fix.post)}`;
}

/* ---------- the engine's moments, read as a tree ---------- */
export const engine = new Engine();
engine.diagrams = true;          // every explanation the grammar knows draws itself inside the map
engine.autoArt = true;           // concept doodles: a topic about farmers or a delivery van gets a small drawing
engine.dgOk = (kind, text) => { if (['process', 'timeline', 'growth'].includes(kind)) return true; try { return drawable(dgParse(kind, text)); } catch { return false; } };
const tidy = (x) => String(x || '').replace(/[\s.,;]+$/, '');
export function dgModel(mo) {
  try {
    const p = dgParse(mo.dg.kind, mo.dg.text);
    if (p.kind === 'process' && p.steps?.length >= 2) return { type: 'chain', rows: p.steps.slice(0, 6).map((x, i) => ({ mark: String(i + 1), label: tidy(x.label) })) };
    if (p.kind === 'timeline' && p.events?.length >= 2) return { type: 'chain', wide: true, rows: p.events.slice(0, 6).map((x) => ({ mark: x.label, label: tidy(x.what) })) };
    if (p.kind === 'growth' && p.values?.length >= 2) { const a = p.values[0], b = p.values[p.values.length - 1]; if (a.v > 0 && b.v > 0 && a.v !== b.v) return { type: 'bars', a: { v: a.v, raw: a.raw, noun: a.unit ? '' : a.noun }, b: { v: b.v, raw: b.raw, noun: b.unit ? '' : b.noun || a.noun }, factor: b.v / a.v }; }
    if (drawable(p)) return { type: 'svg', model: p };
  } catch {}
  return null;
}
const HERO = new Set(['stat', 'picture', 'diagram']);      // two of these under one topic is plenty; the next one starts its own branch
const sides = new Map(), colors = new Map();
function tree() {
  const s = engine.scene; if (!s) return { root: null, list: [] };
  const titleMo = s.moments.find((m) => m.kind === 'title');
  const name = s.name || s.project || '';
  const root = { id: `root-${s.id}`, kind: 'root', text: name || (s.moments.length ? 'This talk' : document.body.classList.contains('intro') ? 'here' : 'Say your name'), sub: s.name && s.project ? s.project : '', empty: !name, fix: titleMo?.fix, kids: [] };
  const list = [root]; let topic = null, active = 0, ci = 0;
  for (const mo of s.moments) {
    if (mo.kind === 'title') continue;
    const isTopic = mo.kind === 'say' || mo.kind === 'question' || !topic || mo.born - active > 22000 || (HERO.has(mo.kind) && topic.heroes >= 2);
    let n;
    if (mo.kind === 'stat') n = { id: mo.id, kind: 'stat', pct: /%$/.test(mo.stat.value) && parseFloat(mo.stat.value) > 0 && parseFloat(mo.stat.value) <= 100 ? parseFloat(mo.stat.value) : null, value: mo.stat.value.replace(/\s+%/, '%'), label: mo.stat.label, lead: mo.stat.lead || '', fix: mo.stat.fix };
    else if (mo.kind === 'quote') n = { id: mo.id, kind: 'quote', text: mo.quote, by: mo.by };
    else if (mo.kind === 'picture') n = { id: mo.id, kind: 'pic', photo: mo.photo, text: mo.head };
    else if (mo.kind === 'diagram') { const dg = dgModel(mo); if (!dg) continue; n = { id: mo.id, kind: 'dg', dg }; }
    else n = { id: mo.id, kind: isTopic ? 'topic' : 'leaf', text: mo.head || mo.quote, fix: mo.fix, kick: mo.kind === 'question' ? 'Question' : mo.kicker };
    n.mo = mo; n.kids = [];
    if (isTopic) {
      if (!colors.has(mo.id)) colors.set(mo.id, PALETTE[ci % PALETTE.length]);
      n.color = colors.get(mo.id); n.parent = root; n.top = true; root.kids.push(n); topic = n; n.heroes = HERO.has(mo.kind) ? 1 : 0; ci++;
    } else { n.parent = topic; n.color = topic.color; topic.kids.push(n); if (HERO.has(mo.kind)) topic.heroes++; }
    list.push(n); active = Math.max(active, mo.touched || mo.born);
    const host = isTopic ? n : topic;
    for (const lf of mo.leaves || []) { const k = { id: lf.id, kind: 'leaf', text: lf.text, fix: lf.fix, parent: host, color: host.color, kids: [], mo }; host.kids.push(k); list.push(k); }
    if (mo.art) { const k = { id: `${mo.id}-art`, kind: 'art', word: mo.art, parent: host, color: host.color, kids: [], mo }; host.kids.push(k); list.push(k); }
    if (mo.photo && mo.kind !== 'picture') { const k = { id: `${mo.id}-ph`, kind: 'pic', photo: mo.photo, text: mo.photo.q, parent: host, color: host.color, kids: [], mo }; host.kids.push(k); list.push(k); }
  }
  if (s.live && engine.mode === 'live') { const host = topic || root; const k = { id: `ghost-${host.id}`, kind: 'ghost', text: s.live, parent: host, color: host.color || INK, kids: [], top: host === root }; host.kids.push(k); list.push(k); }
  return { root, list, current: topic };
}

/* ---------- nodes on the page ---------- */
export const N = new Map();     // id -> { el, x, y, vx, vy, tx, ty, w, h, sig, edge }
const credit = (p) => (p && (p.by || p.license) ? `<small>${esc([p.by, p.license].filter(Boolean).join(', '))}</small>` : '');
function body(n) {
  const fx = n.fix;
  if (n.kind === 'root') return `${hd('loop', n.id)}<div class="tx">${rich(n.text, fx, 'head', n.id)}</div>${n.sub ? `<div class="sb">${esc(n.sub)}</div>` : ''}`;
  if (n.kind === 'stat') return `${n.pct ? pie(n.pct, n.id) : ''}<div class="num">${n.lead ? `<div class="ld">${esc(n.lead)}</div>` : ''}<div class="val">${hd('loop', n.id)}${rich(n.value, fx, 'value', n.id)}</div></div>${n.label ? `<div class="lb">${rich(n.label, fx, 'label', n.id)}</div>` : ''}`;
  if (n.kind === 'quote') return `<div class="tx">\u201c${esc(n.text)}\u201d</div>${n.by ? `<div class="by">${esc(n.by)}</div>` : ''}${hd('under', n.id)}`;
  if (n.kind === 'dg' && n.dg.type === 'chain') return `<div class="chain${n.dg.wide ? ' wide' : ''}">${n.dg.rows.map((r, i) => `<div class="st" style="--i:${i}"><div class="mk">${hd('loop', n.id + i, false)}${esc(r.mark)}</div><div class="lb">${esc(r.label)}</div>${i ? `<svg class="link" viewBox="0 0 20 100" preserveAspectRatio="none"><path d="M${P(rng(n.id + 'l' + i), 10, 2, 2)} C${P(rng(n.id + 'm' + i), 10, 35, 5)} ${P(rng(n.id + 'n' + i), 10, 65, 5)} ${P(rng(n.id + 'o' + i), 10, 98, 2)}"/></svg>` : ''}</div>`).join('')}</div>`;
  if (n.kind === 'dg' && n.dg.type === 'svg') return `<div class="dgsvg">${chartSVG(n.dg.model, n.color)}</div>`;
  if (n.kind === 'dg') { const mx = Math.max(n.dg.a.v, n.dg.b.v), h = (v) => Math.max(5, Math.round((v / mx) * 170)), f = n.dg.factor; const bar = (x, i) => `<div class="bar" style="--i:${i}"><div class="col" style="height:${h(x.v)}px">${hd('frame', n.id + 'b' + i, false)}</div><div class="lb">${esc([x.raw, x.noun].filter(Boolean).join(' '))}</div></div>`; return `<div class="bars">${bar(n.dg.a, 0)}${bar(n.dg.b, 1)}<div class="fac">${f >= 2 ? `${f >= 10 ? Math.round(f) : Math.round(f * 10) / 10}×` : ''}</div></div>`; }
  if (n.kind === 'art') return `<svg class="sk" viewBox="0 0 200 200" width="170" height="170"></svg>`;
  if (n.kind === 'pic') return `<div class="media"></div>${hd('frame', n.id)}<div class="cap"><span>${esc(n.text || '')}</span>${credit(n.photo)}</div>`;
  return `${n.kick ? `<div class="kick">${esc(n.kick)}</div>` : ''}<div class="tx">${rich(n.text, fx, n.kind === 'leaf' && n.id !== n.mo?.id ? 'text' : 'head', n.id)}</div>${hd('under', n.id, n.kind === 'topic')}`;
}
function upsert(n) {
  let v = N.get(n.id);
  if (!v) {
    const el = document.createElement('div'); el.innerHTML = '<div class="in"></div>'; el.dataset.solid = ''; world.append(el);
    const p = n.parent && N.get(n.parent.id);
    v = { el, x: p ? p.x : 0, y: p ? p.y : 0, vx: 0, vy: 0, tx: 0, ty: 0, w: 0, h: 0, sig: '', born: performance.now() };
    N.set(n.id, v);
  }
  const side = n.kind === 'root' ? 'c' : n.side;
  const sig = JSON.stringify([n.kind, n.dg, n.word, n.text, n.pct, n.value, n.label, n.lead, n.sub, n.by, n.kick, n.fix && [n.fix.old, n.fix.neu, n.fix.key], n.photo?.src, side, n.empty]);
  v.el.className = `n ${n.kind} ${side}${n.empty ? ' empty' : ''}${n.dim ? ' dim' : ''}${n.kind === 'stat' && n.top ? ' big' : ''}`;
  v.el.style.setProperty('--c', n.color || INK); v.el.style.setProperty('--ox', side === 'l' ? '100%' : side === 'c' ? '50%' : '0%');
  if (sig !== v.sig) {
    const first = !v.sig; v.sig = sig;
    const inn = v.el.firstChild;
    if (n.kind === 'pic' && !first && v.photoSrc === n.photo?.src) { inn.querySelector('.cap span').textContent = n.text || ''; }
    else { inn.innerHTML = body(n); if (!first) { inn.style.animation = 'none'; if (!n.fix || Date.now() - (n.fix.seen || 0) > 2500) inn.querySelectorAll('.tx').forEach((t) => { if (n.kind !== 'ghost') t.style.animation = 'none'; }); inn.querySelectorAll('.hd:not(.strike)').forEach((h) => { h.style.animation = 'none'; }); } }
    if (n.kind === 'pic' && n.photo && v.photoSrc !== n.photo.src) mountPhoto(v, n);
    if (n.kind === 'art' && !v.drawn && sketchMod) { v.drawn = true; const svg = inn.querySelector('svg.sk'); sketchMod.sketch(n.word, { target: svg, x: 100, y: 100, size: 176, color: INK, note: false, fallback: false }).catch(() => {}); }
    v.w = inn.offsetWidth; v.h = inn.offsetHeight;
  }
  v.kind = n.kind; v.side = side; v.node = n;
  return v;
}
function mountPhoto(v, n) {
  v.photoSrc = n.photo.src; const media = v.el.querySelector('.media'); if (!media) return;
  const img = n.photo.img || Object.assign(new Image(), { crossOrigin: 'anonymous', src: n.photo.data || n.photo.src });
  const ar = (n.photo.w || 3) / (n.photo.h || 2); v.el.style.setProperty('--ar', Math.max(1.1, Math.min(1.9, ar)).toFixed(3));
  img.alt = n.text || ''; media.innerHTML = ''; media.append(img);
  const go = () => { requestAnimationFrame(() => revealImage(media, img, { ink: paint('--ink'), paper: paint('--panel'), duration: 1500, drift: false }).catch(() => { img.style.opacity = 1; }).then(() => { img.style.opacity = 1; })); };
  if (img.complete && img.naturalWidth) go(); else { img.onload = go; img.onerror = () => { v.el.classList.add('out'); }; }
}

/* ---------- layout: a tidy board. Topics either side of the name, each topic's points hang beneath it on a rail ---------- */
const GAP_T = 62, GAP_K = 16, ARM = 110, INDENT = 46, ROW_W = 660;
const SOLID = new Set(['stat', 'pic', 'art', 'dg']);
export const cam = { x: 0, y: 0, z: 1, tx: 0, ty: 0, tz: 1 };
let focusBox = null, allBox = null, currentId = null;
const portrait = () => { const r = region(); return r.w < r.h * 1.15 || (innerWidth < 900 && innerHeight > innerWidth); };

// where a topic and everything under it sits, measured from the topic's own corner: x grows away from the name
function block(t) {
  const v = N.get(t.id), at = new Map(); let w = v.w, y = v.h, above = 0;
  const art = t.kids.find((k) => k.kind === 'art');
  if (art) { const a = N.get(art.id); at.set(art.id, { x: v.w + 26, y: v.h / 2 - a.h / 2, bare: true }); w += 26 + a.w; above = Math.max(0, a.h / 2 - v.h / 2); y = Math.max(y, v.h / 2 + a.h / 2); }
  const lines = t.kids.filter((k) => !SOLID.has(k.kind)), solids = t.kids.filter((k) => k !== art && SOLID.has(k.kind));
  for (const k of lines) { const c = N.get(k.id); y += GAP_K; at.set(k.id, { x: INDENT, y }); y += c.h; w = Math.max(w, INDENT + c.w); }
  // pictures, numbers and diagrams go in rows, as many as fit side by side
  const rowW = portrait() ? 520 : ROW_W; let row = [];
  const flush = () => {
    if (!row.length) return; const h = Math.max(...row.map((k) => N.get(k.id).h)); y += 34; let x = INDENT;
    row.forEach((k, i) => { const c = N.get(k.id); at.set(k.id, { x, y: y + (h - c.h) / 2, rowTop: y, i }); x += c.w + 54; });
    y += h; w = Math.max(w, x - 54); row = [];
  };
  let used = INDENT;
  for (const k of solids) { const c = N.get(k.id); if (row.length && used + c.w > rowW) { flush(); used = INDENT; } row.push(k); used += c.w + 54; }
  flush();
  return { t, v, at, w, h: y + above, above };
}

export function layout() {
  const { root, list, current } = tree(); if (!root) return;
  const tall = portrait();
  // sides are chosen once and kept, so nothing ever jumps across the board
  for (const t of root.kids) { if (tall) { t.side = 'r'; for (const k of t.kids) k.side = 'r'; continue; } if (!sides.has(t.id)) { const load = { r: 0, l: 0 }; for (const o of root.kids) if (o !== t && sides.has(o.id)) load[sides.get(o.id)] += N.get(o.id)?.bh || 200; sides.set(t.id, load.r <= load.l ? 'r' : 'l'); } t.side = sides.get(t.id); for (const k of t.kids) k.side = t.side; }
  currentId = current?.id || null;
  const live = new Set(list.map((n) => n.id));
  for (const n of list) { n.dim = false; upsert(n); }
  for (const [id, v] of N) if (!live.has(id) && !v.gone) { v.gone = true; v.el.classList.add('out'); v.edge?.classList.add('out'); setTimeout(() => { v.el.remove(); v.edge?.remove(); if (N.get(id) === v) N.delete(id); }, 650); }

  const rv = N.get(root.id); rv.tx = 0; rv.ty = 0; rv.ax = -50; rv.ay = -50;
  const boxes = [{ x0: -rv.w / 2, y0: -rv.h / 2, x1: rv.w / 2, y1: rv.h / 2 }]; let cur = null;
  for (const side of tall ? ['r'] : ['r', 'l']) {
    const sg = side === 'r' ? 1 : -1;
    const blocks = root.kids.filter((t) => t.side === side && t.kind !== 'ghost').map(block);
    if (!blocks.length) continue;
    const total = blocks.reduce((a, b) => a + b.h + GAP_T, -GAP_T);
    let y = tall ? rv.h / 2 + 54 : -total / 2;
    // a single short topic sits level with the name, so the first line drawn is a clean one
    for (const b of blocks) {
      const v = b.v, solid = SOLID.has(v.kind), x = tall ? -rv.w / 2 + 40 : sg * (rv.w / 2 + ARM), top = y + b.above;
      v.bh = b.h; v.tx = x; v.ty = solid ? top + v.h / 2 : top + v.h; v.ax = side === 'r' ? 0 : -100; v.ay = solid ? -50 : -100; v.route = tall ? 'trunk' : 'arm';
      const bx = { x0: Math.min(x, x + sg * b.w), x1: Math.max(x, x + sg * b.w), y0: y, y1: y + b.h };
      for (const k of b.t.kids) {
        const c = N.get(k.id), p = b.at.get(k.id), s2 = SOLID.has(k.kind);
        c.tx = x + sg * p.x; c.ty = top + p.y + (s2 ? c.h / 2 : c.h); c.ax = v.ax; c.ay = s2 ? -50 : -100;
        c.route = p.bare ? 'none' : p.i || k.dg?.type === 'svg' ? 'row' : 'rail'; c.rowTop = p.rowTop != null ? top + p.rowTop : 0;
      }
      boxes.push(bx); if (b.t.id === currentId) cur = bx;
      y += b.h + GAP_T;
    }
  }
  // the first words, before any topic exists, hang straight off the name
  for (const k of root.kids) if (k.kind === 'ghost') { const c = N.get(k.id); c.route = tall ? 'trunk' : 'arm'; c.ax = 0; c.ay = -100; c.side = 'r'; if (tall) { c.tx = -rv.w / 2 + 40; c.ty = rv.h / 2 + 100; } else { c.tx = rv.w / 2 + ARM; c.ty = 0; } boxes.push({ x0: c.tx, y0: c.ty - c.h, x1: c.tx + c.w, y1: c.ty }); }
  allBox = boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
  focusBox = cur;
  // what is being talked about stays sharp; the rest recedes but stays connected
  const z = engine.mode === 'live' && cur && fit(allBox).z < readable();
  for (const t of root.kids) { const dim = z && t.id !== currentId; for (const n of [t, ...t.kids]) { const v = N.get(n.id); v.el.classList.toggle('dim', dim); v.edge?.classList.toggle('dim', dim); v.dim = dim; } }
  for (const n of list) if (n.parent) edgeFor(n);
  aim(); kick();
}

/* ---------- the camera ---------- */
const WIDE = 0.54;            // below this zoom the whole board is too small to read from the back row, so it follows the speaker
const readable = () => (document.body.classList.contains('intro') ? (innerWidth < 900 ? 0.42 : 0.2) : WIDE);
let region = () => ({ x: 0, y: 0, w: innerWidth, h: innerHeight });
export function setRegion(fn) { region = fn; }
export const boardBox = () => allBox;
function fit(b, pad = 0.88, maxZ = 1.45) {
  const r = region(), bw = Math.max(260, b.x1 - b.x0), bh = Math.max(140, b.y1 - b.y0);
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: Math.max(0.16, Math.min(maxZ, (r.w * pad) / bw, (r.h * pad) / bh)) };
}
export function aim() {
  if (!allBox) return;
  let t = fit(allBox);
  if (engine.mode === 'live' && focusBox && t.z < readable()) {
    const b = { ...focusBox };
    // lean toward the centre so the line back to the story is always in view
    if (!portrait()) { if (b.x0 > 0) b.x0 -= 190; else b.x1 += 190; }
    t = fit(b, 0.84, 1.1);
    // a very tall topic: keep its newest part in view rather than shrinking it to nothing
    if (t.z < 0.5) { const r = region(); t.z = Math.min(0.62, (r.w * 0.9) / (b.x1 - b.x0)); t.y = b.y1 - (r.h * 0.44) / t.z; }
  }
  cam.tx = t.x; cam.ty = t.y; cam.tz = t.z;
}
export function snap() { cam.x = cam.tx; cam.y = cam.ty; cam.z = cam.tz; cam.vx = cam.vy = cam.vz = 0; kick(); }

/* ---------- lines that draw themselves ---------- */
function edgeFor(n) {
  const v = N.get(n.id); if (!v) return;
  if (v.route === 'none') { v.edge?.remove(); v.edge = null; v.parentId = null; return; }
  if (!v.edge) {
    const g = document.createElementNS(NS, 'g'); const r = rng(n.id + 'e');
    v.j = Array.from({ length: 12 }, () => J(r, 1));
    const top = n.parent.kind === 'root', w = top ? 3.6 : 2.4;
    g.innerHTML = `<path pathLength="1" stroke-width="${w}"/><path class="b" pathLength="1" stroke-width="${w * 0.55}"/><circle r="${top ? 6.5 : 4.5}"/>`;
    edges.append(g); v.edge = g; requestAnimationFrame(() => requestAnimationFrame(() => g.classList.add('on')));
  }
  v.edge.style.color = n.color || INK;
  v.edge.classList.toggle('ghost', n.kind === 'ghost');
  v.parentId = n.parent.id;
}
function drawEdge(v) {
  const p = N.get(v.parentId); if (!p || !v.edge) return;
  const sg = v.side === 'l' ? -1 : 1, solid = v.ay === -50, f = (n) => n.toFixed(1), j = v.j;
  let d, x2 = v.x, y2 = v.y - (solid ? 0 : 6);
  if (v.route === 'arm') {
    const dy = Math.max(-0.62, Math.min(0.62, (v.y - p.y) * 0.24 / p.h)), y1 = p.y + dy * p.h / 2, x1 = p.x + sg * (p.w / 2) * Math.sqrt(1 - dy * dy) * 0.98; if (solid) x2 -= sg * 8;
    const dx = x2 - x1, c = Math.max(36, Math.abs(dx) * 0.55) * sg, a = Math.min(9, Math.abs(dx) * 0.06 + Math.abs(y2 - y1) * 0.03);
    d = (o) => `M${f(x1)},${f(y1)} C${f(x1 + c + j[o] * a)},${f(y1 + j[o + 1] * a)} ${f(x2 - c + j[o + 2] * a)},${f(y2 + j[o + 3] * a)} ${f(x2)},${f(y2)}`;
  } else {
    // a rail drops from the parent's near edge, then turns to meet the point
    const trunk = v.route === 'trunk', x1 = trunk ? p.x - p.w / 2 + 18 : p.x + sg * 14, y1 = trunk ? p.y + p.h * 0.28 : p.y + (p.ay === -50 ? p.h / 2 + 4 : -4), k = Math.min(20, Math.abs(y2 - y1) / 2);
    if (v.route === 'row') {
      const ry = v.rowTop - 17, up = v.x + sg * (v.node.dg?.type === 'svg' ? v.w / 2 : Math.min(60, v.w / 2)); y2 = v.y - v.h / 2 - 5; x2 = up;
      d = (o) => `M${f(x1 + j[o])},${f(y1)} L${f(x1 + j[o + 1])},${f(ry - 14)} Q${f(x1)},${f(ry)} ${f(x1 + sg * 14)},${f(ry + j[o + 2])} L${f(up - sg * 14)},${f(ry + j[o + 3])} Q${f(up)},${f(ry)} ${f(up)},${f(y2)}`;
    } else { x2 -= solid ? sg * 9 : 0; d = (o) => `M${f(x1 + j[o])},${f(y1)} L${f(x1 + j[o + 1] * 1.6)},${f(y2 - k)} Q${f(x1)},${f(y2)} ${f(x1 + sg * k)},${f(y2 + j[o + 2])} L${f(x2)},${f(y2)}`; }
  }
  const k = v.edge.children; k[0].setAttribute('d', d(0)); k[1].setAttribute('d', d(4)); k[2].setAttribute('cx', f(x2)); k[2].setAttribute('cy', f(y2));
}

/* ---------- springs: alive, never jumpy ---------- */
const still = matchMedia('(prefers-reduced-motion: reduce)');
let running = false, lastT = 0;
function kick() { if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(step); } }
function step(now) {
  const dt = Math.min(0.032, (now - lastT) / 1000) || 0.016; lastT = now; let moving = false;
  if (still.matches) { for (const v of N.values()) { v.x = v.tx; v.y = v.ty; v.vx = v.vy = 0; } cam.x = cam.tx; cam.y = cam.ty; cam.z = cam.tz; cam.vx = cam.vy = cam.vz = 0; }
  for (const v of N.values()) {
    const ax = (v.tx - v.x) * 150 - v.vx * 21, ay = (v.ty - v.y) * 150 - v.vy * 21;
    v.vx += ax * dt; v.vy += ay * dt; v.x += v.vx * dt; v.y += v.vy * dt;
    if (Math.abs(v.tx - v.x) + Math.abs(v.ty - v.y) + Math.abs(v.vx) + Math.abs(v.vy) > 0.15) moving = true; else { v.x = v.tx; v.y = v.ty; v.vx = v.vy = 0; }
    v.el.style.transform = `translate(${v.x.toFixed(1)}px,${v.y.toFixed(1)}px) translate(${v.ax ?? 0}%,${v.ay ?? -100}%)`;
  }
  for (const v of N.values()) if (v.parentId) drawEdge(v);
  const k = 46, c = 13.5;
  for (const [p, t, v] of [['x', 'tx', 'vx'], ['y', 'ty', 'vy'], ['z', 'tz', 'vz']]) { cam[v] = (cam[v] || 0) + ((cam[t] - cam[p]) * k - (cam[v] || 0) * c) * dt; cam[p] += cam[v] * dt; if (Math.abs(cam[t] - cam[p]) > (p === 'z' ? 0.0008 : 0.2) || Math.abs(cam[v]) > 0.05) moving = true; }
  const r = region(); world.style.transform = `translate(${(r.x + r.w / 2 - cam.x * cam.z).toFixed(1)}px,${(r.y + r.h / 2 - cam.y * cam.z).toFixed(1)}px) scale(${cam.z.toFixed(4)})`;
  // the tooth covers chalk, not photographs: leave a window over each one
  const holes = [...N.values()].filter((v) => v.kind === 'pic' && !v.gone).map((v) => { const b = v.el.querySelector('.media')?.getBoundingClientRect(); return b ? `M${b.left | 0} ${b.top | 0}h${b.width | 0}v${b.height | 0}h${-(b.width | 0)}z` : ''; }).join('');
  tooth.style.clipPath = holes ? `path(evenodd, 'M0 0H${innerWidth}V${innerHeight}H0Z${holes}')` : '';
  world.classList.toggle('moving', moving);   // at rest the text is redrawn at its final size, so it is sharp
  if (moving) requestAnimationFrame(step); else running = false;
}
addEventListener('resize', () => { if (N.size) layout(); });

/* ---------- the eraser: a new scene wipes the old one off the board ---------- */
export function wipe() {
  if (!N.size) return;
  const old = view.cloneNode(true); old.removeAttribute('id'); old.className = 'erasing'; old.setAttribute('aria-hidden', 'true');
  old.querySelectorAll('[id]').forEach((e) => { if (e.tagName !== 'clipPath') e.removeAttribute('id'); });
  for (const v of N.values()) { v.el.remove(); v.edge?.remove(); } N.clear(); sides.clear(); colors.clear();
  view.after(old);
  if (still.matches) { old.remove(); return; }
  const duster = document.createElement('div'); duster.id = 'duster'; old.after(duster);
  const o = { duration: 900, easing: 'cubic-bezier(.5,.05,.4,1)', fill: 'forwards' };
  old.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], o).onfinish = () => old.remove();
  view.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 900, easing: o.easing });
  duster.animate([{ transform: 'translateX(-20vw)' }, { transform: 'translateX(104vw)' }], o).onfinish = () => duster.remove();
}

/* ---------- moving things by voice ---------- */
const MOVES = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
// "move the picture left", "map ko left karo", "move the fish crate up": the newest thing of that kind, else the newest picture/diagram/drawing
export function target(obj) {
  const all = [...N.values()].filter((x) => !x.gone).reverse();
  const want = obj === 'picture' ? ['pic'] : obj === 'diagram' || obj === 'thread' ? ['dg', 'art'] : ['pic', 'dg', 'art'];
  return all.find((x) => want.includes(x.kind)) || null;
}
/* ---------- full-bleed picture: "make it full screen" ---------- */
const bleedEl = $('#bleed');
export function bleed(on) {
  if (!bleedEl) return;
  if (!on) { bleedEl.classList.remove('on'); return; }
  const v = target('picture'); const ph = v?.node?.photo; if (!ph) return;
  bleedEl.querySelector('img').src = ph.data || ph.src; bleedEl.querySelector('.t').textContent = v.node.text || '';
  bleedEl.classList.add('on');
}
export function moveThings(c) {
  if (MOVES[c.op]) { const v = target(c.obj); if (!v) return; const [dx, dy] = MOVES[c.op], k = 140 * (c.amount || 1); v.off = [(v.off?.[0] || 0) + dx * k, (v.off?.[1] || 0) + dy * k]; v.el.firstChild.style.translate = `${v.off[0]}px ${v.off[1]}px`; return; }
  if (c.obj !== 'picture' && c.obj !== 'that') return;
  if (c.op === 'full') return bleed(true);
  const v = [...N.values()].reverse().find((x) => x.kind === 'pic' && !x.gone); if (!v) return;
  if (c.op === 'hide') { const mo = v.node.mo; if (mo.kind === 'picture') engine.remove(mo); else { mo.photo = null; layout(); } return; }
  const now = parseFloat(v.el.style.getPropertyValue('--pw')) || 420, next = { bigger: now * 1.5, smaller: now / 1.5, reset: 420 }[c.op] || now;
  v.el.style.setProperty('--pw', Math.max(220, Math.min(1100, next)) + 'px'); const inn = v.el.firstChild; v.w = inn.offsetWidth; v.h = inn.offsetHeight; layout();
}
