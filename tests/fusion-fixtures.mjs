// The 30 pitches from the Fusion build, with the stage actions each one must produce (and nothing else).
// Runs the real engine sentence by sentence with a fake clock. node tests/fusion-fixtures.mjs [-v]
import { Engine } from '../stage/engine.js';
import { fixtures } from './data/fusion-fixtures.mjs';
const V = process.argv.includes('-v');
const nm = (s) => String(s || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
let pass = 0, fail = 0;
for (const [i, [text, want]] of fixtures.entries()) {
  let t = 1e6; const e = new Engine({ now: () => t });
  e.diagrams = new Set(['process', 'timeline', 'growth']);
  const got = [];
  e.on((type, d) => {
    if (type === 'photo:want') got.push(['show_picture', d.subject]);
    if (type === 'qr') got.push([d.show ? 'show_qr' : 'hide_qr']);
    if (type === 'layout') { const op = d.op; const m = { left: 'move_left', right: 'move_right', top: 'move_up', bottom: 'move_down', bigger: 'enlarge', hide: 'hide', show: 'show' }[op] || 'layout_' + op; if (!(d.obj === 'qr' && (op === 'show' || op === 'hide'))) got.push([m, d.obj]); }
    if (type === 'nav') got.push([{ next: 'next', back: 'previous', up: 'show_all_scenes', scenes: 'show_all_scenes' }[d.dir || d.type] || 'nav_' + (d.dir || d.type)]);
    if (type === 'mode' && d.mode === 'scenes') got.push(['show_all_scenes']);
    if (type === 'scene' && !d.named && !d.revisit && e.scenes.length > 1) got.push(['new_scene']);
    if (type === 'repair' && d.fix) got.push(['correct', d.fix.neu || '', d.fix.old || '']);
  });
  e.newScene({ silent: true });
  const parts = text.split(/(?<=[.?!।])\s+/u);
  for (const p of parts) { t += 4000; try { const r = e.final(p); if (r?.repair && r.repair.was) got.push(['correct', r.repair.now, r.repair.was]); } catch (err) { got.push(['ERROR', err.message]); } }
  // compare intents (and the corrected word for corrections)
  const norm1 = (o) => o[0] === 'next_founder' ? 'new_scene' : o[0];
  const w = want.map(norm1), g = [...new Set(got.map((o) => o[0] + (o[0] === 'correct' ? ':' + nm(o[1]) : '')))];
  const wk = want.map((o) => norm1(o) + (o[0] === 'correct' ? ':' + nm(o[1]) : ''));
  const missing = wk.filter((x) => !g.some((y) => y === x || (y.startsWith('correct:') && x.startsWith('correct:') && (y.endsWith(x.slice(8)) || x.endsWith(y.slice(8))))));
  const extra = g.filter((y) => !wk.some((x) => x === y || x.split(':')[0] === y.split(':')[0]));
  const ok = !missing.length && !extra.length;
  ok ? pass++ : fail++;
  if (!ok || V) console.log(`${ok ? 'ok  ' : 'FAIL'} #${i + 1} ${text.slice(0, 60)}…\n      want ${JSON.stringify(wk)}\n      got  ${JSON.stringify(got)}${missing.length ? '\n      missing ' + missing.join(', ') : ''}${extra.length ? '\n      extra ' + extra.join(', ') : ''}`);
}
console.log(`\n${pass}/${pass + fail} Fusion pitches handled exactly`);
