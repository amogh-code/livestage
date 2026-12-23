// sketch.js: say a noun, get a hand-drawn doodle of it, drawn stroke by stroke.
// Zero dependencies at runtime besides the vendored Rough.js next to this file. No network, no AI.
//
//   canSketch('pizzas')            -> true            (sync; plurals, synonyms, Hindi ok)
//   await sketchPaths('pizza')     -> { paths: [d, ...], key, source, label }  (0..256 box, stroke order kept)
//   findSketchables('we built a rocket for pizza') -> [{ word:'rocket', key:'rocket', ... }, ...]
//   await sketch('pizza', { target: svg, x, y, size, color, note })   // draws it live, resolves when done
import rough from './vendor/rough.esm.js';
import { QD, ICONS, ALIAS, AMBIGUOUS } from './sketch-data.js';

const NS = 'http://www.w3.org/2000/svg';
const AMB = new Set(AMBIGUOUS);
const QD_KEYS = new Map(Object.keys(QD).map((k) => [k.toLowerCase(), k]));
const MULTI = [...QD_KEYS.keys(), ...Object.keys(ALIAS)].filter((k) => /[\s-]/.test(k)).sort((a, b) => b.length - a.length);

const clean = (w) => String(w || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '').replace(/\s+/g, ' ').trim();

function direct(w) {
  if (!w) return null;
  if (ALIAS[w]) return ALIAS[w];
  if (QD_KEYS.has(w)) return QD_KEYS.get(w);
  const nospace = w.replace(/[\s-]/g, '');
  if (nospace !== w && ALIAS[nospace]) return ALIAS[nospace];
  return null;
}
function singulars(w) {
  const out = [];
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('ves')) out.push(w.slice(0, -3) + 'f', w.slice(0, -3) + 'fe');
  if (w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.endsWith('s') && !w.endsWith('ss')) out.push(w.slice(0, -1));
  const irregular = { mice: 'mouse', geese: 'goose', teeth: 'tooth', feet: 'foot', people: 'person', children: 'person', men: 'person', women: 'person', knives: 'knife', leaves: 'leaf' };
  if (irregular[w]) out.push(irregular[w]);
  return out;
}

/** Resolve a spoken word or phrase to a drawable entry: { key, source: 'doodle'|'icon' } or null. */
export function resolve(word) {
  const w = clean(word);
  let hit = direct(w);
  if (!hit) for (const s of singulars(w)) if ((hit = direct(s))) break;
  if (!hit && w.includes(' ')) { const last = w.split(' ').pop(); hit = direct(last) || singulars(last).map(direct).find(Boolean); }
  if (!hit) return null;
  return hit.startsWith('i:') ? { key: hit.slice(2), source: 'icon' } : { key: hit, source: 'doodle' };
}

export function canSketch(word) { return !!resolve(word); }

const toD = (flat) => { let d = `M${flat[0]} ${flat[1]}`; for (let i = 2; i < flat.length; i += 2) d += ` L${flat[i]} ${flat[i + 1]}`; return d; };
const toPts = (flat) => { const p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i], flat[i + 1]]); return p; };
const variantCounter = new Map();
function pickVariant(key, variant) {
  const list = QD[key];
  if (variant == null) { const n = variantCounter.get(key) || 0; variantCounter.set(key, n + 1); variant = n; }
  return list[variant % list.length];
}

/** Stroke data for a word, normalised to a 0..256 box. Returns null if nothing matches. */
export async function sketchPaths(word, { variant } = {}) {
  const r = resolve(word);
  if (!r) return null;
  if (r.source === 'icon') return { paths: ICONS[r.key].slice(), key: r.key, source: 'icon', label: clean(word) };
  const strokes = pickVariant(r.key, variant);
  return { paths: strokes.map(toD), points: strokes.map(toPts), key: r.key, source: 'doodle', label: clean(word) };
}

/** Find drawable nouns in a chunk of transcript, in spoken order. Figurative-prone words ("key", "line") are skipped unless includeAmbiguous. */
export function findSketchables(text, { includeAmbiguous = false } = {}) {
  let t = ' ' + clean(text) + ' ';
  const found = [];
  for (const m of MULTI) {
    let i = t.indexOf(' ' + m + ' ');
    while (i >= 0) { found.push({ word: m, index: i, ...resolve(m) }); t = t.slice(0, i + 1) + '_'.repeat(m.length) + t.slice(i + 1 + m.length); i = t.indexOf(' ' + m + ' '); }
  }
  let pos = 0;
  for (const tok of t.split(' ')) {
    const idx = pos; pos += tok.length + 1;
    if (!tok || tok.startsWith('_')) continue;
    if (!includeAmbiguous && (AMB.has(tok) || singulars(tok).some((s) => AMB.has(s)))) continue;
    const r = resolve(tok);
    if (r && tok.length > 1) found.push({ word: tok, index: idx, ...r });
  }
  return found.sort((a, b) => a.index - b.index).map(({ index, ...f }) => f);
}

/* ---------------- live renderer (optional; the data API above works without it) ---------------- */

const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
const rcCache = new WeakMap();
const rcFor = (svg) => { let rc = rcCache.get(svg); if (!rc) rcCache.set(svg, (rc = rough.svg(svg))); return rc; };

/**
 * Draw a word live on an SVG.
 * opts: target (svg or <g> inside one; default first <svg> on page), x, y (centre), size (px, default 180),
 *       color, note (string | false; default the word), speed (1 = normal, 2 = twice as fast),
 *       fallback (default true: unknown words become a thought bubble with the word in it).
 * Resolves to { group, key, source } after the last stroke lands (null if nothing drawn).
 */
export async function sketch(word, opts = {}) {
  const target = opts.target || document.querySelector('svg');
  const svg = target.ownerSVGElement || target;
  const { x = 300, y = 300, size = 180, color = '#1d2433', speed = 1 } = opts;
  const rc = rcFor(svg);
  const data = await sketchPaths(word, { variant: opts.variant });
  if (!data && opts.fallback === false) return null;

  const s = size / 256;
  const group = el('g', { class: 'sketch', transform: `translate(${x - size / 2} ${y - size / 2})` }, target);
  const art = el('g', { transform: `scale(${s})` }, group);
  const sw = Math.max(2, Math.min(4.5, size / 55)) / s;
  const base = { stroke: color, strokeWidth: sw, roughness: 0.9, bowing: 0.6, maxRandomnessOffset: 2.2 / s, preserveVertices: true };
  const strokes = []; // each: array of <path>
  if (data && data.source === 'doodle') {
    for (const pts of data.points) {
      const node = pts.length < 3 ? rc.linearPath(pts, base) : rc.curve(pts, { ...base, curveTightness: 0.15 });
      art.appendChild(node); strokes.push([...node.querySelectorAll('path')]);
    }
  } else if (data) {
    for (const d of data.paths) { const node = rc.path(d, { ...base, roughness: 1.1, bowing: 1 }); art.appendChild(node); strokes.push([...node.querySelectorAll('path')]); }
  } else {
    const node = rc.path(cloudD(), { ...base, roughness: 1.3, fill: hexA(color, 0.08), fillStyle: 'hachure', hachureGap: 9 / s, fillWeight: sw * 0.4 });
    art.appendChild(node); strokes.push([...node.querySelectorAll('path')]);
    const t = el('text', { x: 128, y: 140, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': Math.min(56, 360 / Math.max(3, clean(word).length)), fill: color }, art);
    t.textContent = clean(word); strokes.push([t]);
  }

  // stroke-by-stroke timeline: each stroke takes time proportional to its length
  let t = 60;
  const rate = 1.1 * s * speed; // screen px per ms
  for (const paths of strokes) {
    let maxL = 0;
    for (const p of paths) {
      if (p.tagName === 'text') { p.style.opacity = 0; p.style.transition = `opacity 300ms ease ${t}ms`; maxL = Math.max(maxL, 120 / s); continue; }
      let L = 0; try { L = p.getTotalLength(); } catch {}
      if (!L) { p.style.opacity = 0; p.style.transition = `opacity 200ms ${t}ms`; continue; }
      p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L;
      maxL = Math.max(maxL, L);
    }
    const dur = Math.max(70, Math.min(700, (maxL * s) / rate));
    for (const p of paths) if (p.tagName !== 'text' && p.style.strokeDasharray) p.style.transition = `stroke-dashoffset ${dur}ms cubic-bezier(.45,.05,.35,1) ${t}ms`;
    t += dur * 0.85 + 25 / speed;
  }

  // handwritten note underneath
  const noteText = opts.note === false ? '' : (opts.note || (data ? data.label : ''));
  let noteEnd = t, noteRect = null;
  const underline = [];
  if (noteText) {
    const fs = Math.max(16, Math.min(34, size / 6));
    const ny = size + fs * 0.9;
    const clipId = 'skclip' + Math.random().toString(36).slice(2, 8);
    const clip = el('clipPath', { id: clipId }, group);
    const w = Math.max(size * 0.6, noteText.length * fs * 0.62);
    const rect = el('rect', { x: size / 2 - w / 2 - fs, y: ny - fs * 1.2, width: 0, height: fs * 1.8 }, clip);
    const tx = el('text', { x: size / 2, y: ny, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': fs, fill: color, 'clip-path': `url(#${clipId})`, transform: `rotate(${(Math.random() * 4 - 2).toFixed(1)} ${size / 2} ${ny})` }, group);
    tx.textContent = noteText;
    const ul = rc.line(size / 2 - w / 2 + 8, ny + fs * 0.28, size / 2 + w / 2 - 8, ny + fs * 0.22, { stroke: color, strokeWidth: 2, roughness: 1.4, bowing: 2 });
    group.appendChild(ul);
    const nDur = Math.min(900, 140 + noteText.length * 45) / speed;
    rect.style.width = '0px'; rect.style.transition = `width ${nDur}ms linear ${t}ms`; rect.dataset.w = w + 2 * fs;
    const ups = [...ul.querySelectorAll('path')]; underline.push(...ups);
    for (const p of ups) { const L = p.getTotalLength(); p.style.strokeDasharray = `${L} ${L}`; p.style.strokeDashoffset = L; p.style.transition = `stroke-dashoffset 260ms ease ${t + nDur * 0.7}ms`; }
    noteEnd = t + nDur * 0.7 + 260;
    noteRect = rect;
  }

  group.getBoundingClientRect(); // commit start state, then kick all transitions
  requestAnimationFrame(() => {
    for (const paths of strokes) for (const p of paths) { if (p.style.strokeDasharray) p.style.strokeDashoffset = 0; else p.style.opacity = 1; }
    if (noteRect) noteRect.style.width = noteRect.dataset.w + 'px';
    for (const p of underline) p.style.strokeDashoffset = 0;
  });
  await new Promise((r) => setTimeout(r, noteEnd + 80));
  return { group, key: data ? data.key : null, source: data ? data.source : 'bubble' };
}

const FONT = "'Kalam', 'Caveat', 'Comic Sans MS', cursive";
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const cloudD = () => 'M60 170 C20 170 20 115 60 112 C55 70 110 55 128 85 C145 50 205 60 200 105 C240 105 240 170 195 170 Z';
