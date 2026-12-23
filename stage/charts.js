// charts.js: the diagram kinds the map did not draw before (comparison, route, structure, cause, cycle),
// ported from the Fusion build's chart renderer and redrawn in the map's ink. Pure strings, no DOM: runs in Node.
// chartSVG(model, color) -> '<svg …>' for a model from modules/diagrams/grammar.js parse().
const INK = 'var(--ink)', SOFT = 'var(--soft)', PAPER = 'var(--board)';
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[k]));
const HAND = "Kalam, 'Chalkboard SE', 'Noto Sans Devanagari', cursive";

/** Is this parsed model worth drawing? Same gates as the Fusion build: never a half-empty diagram. */
export function drawable(m) {
  if (!m) return false;
  switch (m.kind) {
    case 'comparison': return !!(m.a && m.b && (m.rows || []).some((r) => r.a || r.b));
    case 'directions': return (m.legs || []).length >= 2;
    case 'hierarchy': return (m.root?.children || []).length >= 2;
    case 'cause': case 'cycle': return (m.nodes || []).length >= 3 || (m.kind === 'cause' && (m.nodes || []).length >= 2);
    default: return false;
  }
}

export function chartSVG(m, C = '#2b6fd6') {
  const w = 1000, h = 420; let s = '';
  const line = (d, col = INK, b = 3, f = 'none') => { s += `<path d="${d}" stroke="${col}" stroke-width="${b}" fill="${f}"/>`; };
  const circle = (x, y, r, f, b = 2.4, col = INK) => { s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${f}" stroke="${col}" stroke-width="${b}"/>`; };
  const label = (x, y, t, size = 28, color = INK, a = 'middle', max = w - 30) => {
    const str = String(t ?? ''); const n = Math.min(size, max / Math.max(1, str.length * 0.53));
    s += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${n.toFixed(1)}" font-family="${HAND}" fill="${color}" stroke="none" text-anchor="${a}">${esc(str)}</text>`;
  };
  const para = (x, y, t, limit, sz = 30, color = INK, maxLines = 3) => {
    const rows = [''];
    for (const wd of String(t || '').split(/\s+/)) { const j = rows.length - 1; if (rows[j] && (rows[j] + wd).length > limit && rows.length < maxLines) rows.push(wd); else rows[j] += (rows[j] ? ' ' : '') + wd; }
    rows.forEach((r, i) => label(x, y + (i - (rows.length - 1) / 2) * sz * 1.13, r, sz, color, 'middle', limit * sz * 0.59));
  };
  const arrow = (x, y, u, v) => {
    const a = Math.atan2(v - y, u - x);
    line(`M${x} ${y}Q${(x + u) / 2 + 2} ${(y + v) / 2 - 3} ${u} ${v}`, INK, 2.5);
    line(`M${u - 13 * Math.cos(a - 0.48)} ${v - 13 * Math.sin(a - 0.48)} L${u} ${v} ${u - 13 * Math.cos(a + 0.48)} ${v - 13 * Math.sin(a + 0.48)}`, INK, 2.5);
  };
  const tag = (x, y, t) => { circle(x, y, 30, PAPER, 2.6, C); label(x, y + 9, t, 26, C); };

  if (m.kind === 'comparison') {
    for (let j = 0; j < 2; j++) {
      const x = w * (j ? 0.75 : 0.25), y = 70, side = j ? 'b' : 'a';
      label(x, y, m[side], 50, j ? C : INK, 'middle', w * 0.42);
      line(`M${x - 150} ${y + 16} q150 -7 300 -2`, j ? C : INK, 3);
      (m.rows || []).map((r) => r[side]?.text || r[side]).filter((v) => typeof v === 'string' && v).slice(0, 5)
        .forEach((r, i) => label(x, y + 78 + i * 54, r, 30, INK, 'middle', w * 0.44));
    }
    line('M500 30q-5 172 2 340', SOFT, 2);
  } else if (m.kind === 'directions') {
    let pts = [[0, 0]];
    for (const l of m.legs) { const [x, y] = pts[pts.length - 1], len = l.len ? Math.min(2, Math.max(0.6, l.len / 200)) : 1, a = (l.heading || 0) * Math.PI / 180; pts.push([x + Math.sin(a) * len, y - Math.cos(a) * len]); }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), dx = Math.max(...xs) - Math.min(...xs), dy = Math.max(...ys) - Math.min(...ys);
    const f = Math.min((w - 260) / Math.max(0.1, dx), (h - 150) / Math.max(0.1, dy));
    pts = pts.map(([x, y]) => [w / 2 + (x - Math.min(...xs) - dx / 2) * f, h / 2 + (y - Math.min(...ys) - dy / 2) * f]);
    const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
    line(d, C, 5);
    pts.forEach(([x, y], i) => {
      circle(x, y, i === 0 || i === pts.length - 1 ? 11 : 6, i === pts.length - 1 ? C : PAPER, 2.4, i ? C : INK);
      if (!i) { label(x, y + 40, m.from || 'Start', 25); return; }
      const l = m.legs[i - 1], prior = pts[i - 1], v = Math.abs(prior[0] - x) < 1;
      label((x + prior[0]) / 2 + (v ? (x > w / 2 ? -70 : 70) : 0), (y + prior[1]) / 2 + (v ? 6 : -20), l.street || l.lenLabel || l.marks?.[0]?.name || '', 27, SOFT, 'middle', 150);
      if (i === pts.length - 1) label(x, y - 26, m.dest?.name || m.to || '', 28, C, 'middle', 240);
    });
  } else if (m.kind === 'hierarchy') {
    const a = m.root.children.slice(0, 6);
    label(w / 2, 58, m.root.label, 48);
    a.forEach((v, i) => {
      const x = (i + 0.5) * w / a.length;
      line(`M${w / 2} 82V112H${x.toFixed(1)}V160`, INK, 2); circle(x, 166, 8, C, 2, C);
      para(x, 220, v.label, Math.min(18, Math.floor(60 / a.length)), 30);
      (v.children || []).slice(0, 4).forEach((k, j) => label(x, 284 + j * 34, k.label, 28, SOFT, 'middle', w / a.length - 18));
    });
  } else {
    // cause and cycle: a row (or two) of numbered steps joined by arrows; a cycle closes back on itself
    const ev = m.nodes || [], n = ev.length, rows = n > 4 ? 2 : 1, cols = Math.ceil(n / rows), step = w / cols;
    ev.forEach((e, i) => {
      const row = Math.floor(i / cols), col = row ? cols - 1 - (i % cols) : i, x = step * (col + 0.5), y = rows === 1 ? 135 : row ? 267 : 58;
      if (i && col !== (row ? cols - 1 : 0)) { const sg = row ? -1 : 1; arrow(x - sg * (step - 57), y, x - sg * 58, y); }
      if (row && i === cols) arrow(x + 93, 84, x + 93, 239);
      tag(x, y, i + 1);
      para(x, y + (rows === 1 ? 110 : 88), e.label, Math.min(20, Math.floor(step / 18)), rows === 1 ? 32 : 27);
    });
    if (m.kind === 'cycle' && rows === 1) { line(`M${w - step / 2} 100 C${w - step / 2} 14 ${step / 2} 14 ${step / 2} 100`, C, 2.5); line(`M${step / 2 - 10} 88l10 13 10 -13`, C, 3); }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round" stroke-linejoin="round">${s}</svg>`;
}
