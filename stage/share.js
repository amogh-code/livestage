// share.js: take the board with you. A picture (PNG), notes (Markdown), and a QR code that carries the notes inside itself.
import qrcode from '../vendor/qrcode.js';
import { boardBox, esc } from './map.js';

const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); };
const slug = (s) => one(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'talk';

/* ---------- the talk as an outline: [{ name, project, rows: [[kind, text, [points]]] }] ---------- */
export function outline(scenes, dgModel) {
  return scenes.filter((s) => s.moments.length).map((s) => ({
    name: s.name || s.project || `Scene ${s.n}`, project: s.name && s.project ? s.project : '',
    rows: s.moments.filter((m) => m.kind !== 'title').map((m) => {
      const points = (m.leaves || []).map((l) => one(l.text));
      if (m.kind === 'stat') return ['#', one(`${m.stat.lead || ''} ${m.stat.value} ${m.stat.label || ''}`), points];
      if (m.kind === 'quote') return ['"', one(m.quote) + (m.by ? ` (${one(m.by)})` : ''), points];
      if (m.kind === 'picture') return ['p', one(m.head), points];
      if (m.kind === 'diagram') {
        const g = dgModel(m); if (!g) return null;
        if (g.type === 'chain') return ['-', g.wide ? 'Timeline' : 'Steps', g.rows.map((r) => one(`${r.mark}${g.wide ? ':' : '.'} ${r.label}`))];
        if (g.type === 'bars') return ['#', one(`From ${g.a.raw} to ${g.b.raw} ${g.b.noun || ''}`), points];
        return ['-', one(m.dg.text), points];
      }
      return ['-', one(m.head || m.quote), points];
    }).filter(Boolean),
  }));
}
export function markdown(title, scenes, lines) {
  const out = [`# ${title}`, '', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), ''];
  for (const s of scenes) {
    out.push(`## ${s.name}${s.project ? `, ${s.project}` : ''}`, '');
    for (const [k, t, pts] of s.rows) { out.push(`- ${k === '#' ? `**${t}**` : k === '"' ? `“${t}”` : k === 'p' ? `Photo: ${t}` : t}`); for (const p of pts) out.push(`  - ${p}`); }
    out.push('');
  }
  if (lines.length) out.push('## Transcript', '', lines.join('\n\n'), '');
  return out.join('\n');
}
export const saveNotes = (title, scenes, lines) => save(new Blob([markdown(title, scenes, lines)], { type: 'text/markdown' }), `${slug(title)}.md`);

/* ---------- QR: the notes travel inside the code, so no server is involved ---------- */
const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function pack(obj) { return b64(new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())); }
export async function qrFor(title, scenes) {
  const base = new URL('notes.html', location.href.split(/[?#]/)[0]).href;
  let list = scenes.map((s) => [s.name, s.project, s.rows.map(([k, t, p]) => [k, t.slice(0, 90), p.slice(0, 6).map((x) => x.slice(0, 80))])]), link = '';
  // a code that is too dense cannot be scanned from the back row: drop detail, oldest first, until it fits
  for (let i = 0; i < 40; i++) {
    link = `${base}#${await pack([title, Date.now(), list])}`; if (link.length <= 900) break;
    const s = list.find((x) => x[2].some((r) => r[2].length)); if (s) { s[2].find((r) => r[2].length)[2] = []; continue; }
    const big = list.reduce((a, b) => (b[2].length > a[2].length ? b : a)); if (big[2].length > 2) big[2].splice(0, 1); else if (list.length > 1) list = list.slice(1); else break;
  }
  const q = qrcode(0, 'L'); q.addData(link); q.make();
  return { link, src: `data:image/svg+xml,${encodeURIComponent(q.createSvgTag({ cellSize: 4, margin: 12 }))}` };
}

/* ---------- picture: the board exactly as drawn, as a PNG ---------- */
const asData = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
let sheets = null;
async function styles() {
  if (sheets) return sheets;
  const here = new URL('.', import.meta.url), fdir = new URL('../fonts/', here);
  let [css, fonts] = await Promise.all([fetch(new URL('map.css', here)).then((r) => r.text()), fetch(new URL('fonts.css', fdir)).then((r) => r.text())]);
  for (const m of [...fonts.matchAll(/url\(([^)]+)\)/g)]) fonts = fonts.replace(m[1], await fetch(new URL(m[1], fdir)).then((r) => r.blob()).then(asData));
  return (sheets = fonts + css + '*{animation:none!important;transition:none!important}.n .in,.n .tx{clip-path:none!important;opacity:1!important}.n.dim,#edges g.dim{opacity:1!important}');
}
export async function picture(title) {
  const b = boardBox(); if (!b) throw new Error('empty');
  const pad = 90, W = Math.ceil(b.x1 - b.x0 + pad * 2), H = Math.ceil(b.y1 - b.y0 + pad * 2), k = Math.min(2, 5000 / Math.max(W, H));
  const w = document.querySelector('#world').cloneNode(true); w.style.transform = `translate(${pad - b.x0}px,${pad - b.y0}px)`; w.classList.remove('moving');
  w.querySelectorAll('.media canvas, .out, .ghost').forEach((e) => e.remove());
  const live = [...document.querySelectorAll('#world .media img')];
  await Promise.all([...w.querySelectorAll('.media img')].map(async (im, i) => {
    const o = live[i]; im.style.opacity = 1;
    try { const c = document.createElement('canvas'); c.width = Math.min(1280, o.naturalWidth); c.height = Math.round(c.width * o.naturalHeight / o.naturalWidth); c.getContext('2d').drawImage(o, 0, 0, c.width, c.height); im.src = c.toDataURL('image/jpeg', 0.88); } catch { im.remove(); }
  }));
  const surface = document.documentElement.dataset.surface;
  const xml = new XMLSerializer().serializeToString(w);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" data-surface="${surface}" width="${W * k}" height="${H * k}" viewBox="0 0 ${W} ${H}"><style>${esc(await styles())}</style><rect width="100%" height="100%" style="fill:var(--board)"/><foreignObject width="${W}" height="${H}">${xml}</foreignObject><text x="${W - 24}" y="${H - 22}" text-anchor="end" style="font:400 16px Mukta,sans-serif;fill:var(--soft)">LiveStage. Built by Amogh Sai Krishnan</text></svg>`;
  const img = new Image(); const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
  await new Promise((ok) => setTimeout(ok, 250));          // embedded fonts and photos settle a beat after load
  const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((blob) => (blob ? ok(blob) : no(new Error('blocked'))), 'image/png'));
}
export async function savePicture(title) { save(await picture(title), `${slug(title)}.png`); }
