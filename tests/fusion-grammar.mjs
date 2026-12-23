// Every command phrasing from the Fusion build (15 intents x English, Hindi, Hinglish), run through the live engine.
// node tests/fusion-grammar.mjs [-v]
import fs from 'node:fs';
import { Engine } from '../stage/engine.js';
const G = JSON.parse(fs.readFileSync(new URL('./data/fusion-grammar.json', import.meta.url)));
const V = process.argv.includes('-v');
const fill = { X: 'tractor', Y: 'six' };
const fillHi = { X: 'ट्रैक्टर', Y: 'छह' };
const want = { next: ['nav:next'], previous: ['nav:back'], new_scene: ['scene'], next_founder: ['scene'], show_all_scenes: ['mode:scenes', 'mode:story'], show_qr: ['qr:true'], hide_qr: ['qr:false'],
  move_left: ['layout:left'], move_right: ['layout:right'], move_up: ['layout:top'], move_down: ['layout:bottom'], enlarge: ['layout:bigger'], hide: ['layout:hide'], show_picture: ['photo'], correct: ['repair'] };
let tot = 0, ok = 0; const byIntent = {};
for (const [intent, langs] of Object.entries(G)) for (const [lang, list] of Object.entries(langs)) for (const tpl of list) {
  const f = lang === 'hindi' ? fillHi : fill;
  let text = tpl.replace(/\{(\w)\}/g, (m, k) => f[k] || k);
  let T = 1e6; const e = new Engine({ now: () => T }); e.newScene({ silent: true });
  if (intent === 'correct') { T += 4000; e.final(lang === 'hindi' ? 'हमारे पास छह ट्रैक्टर हैं' : 'We have six tractors in the village'); }
  const ev = []; e.on((t, d) => ev.push(t === 'nav' ? 'nav:' + d.dir : t === 'mode' ? 'mode:' + d.mode : t === 'qr' ? 'qr:' + d.show : t === 'layout' ? 'layout:' + d.op : t === 'photo:want' ? 'photo' : t));
  T += 4000; let r; try { r = e.final(text); } catch (err) { r = { err: err.message }; }
  const hit = want[intent].some((w) => ev.includes(w));
  const k = intent + '/' + lang; byIntent[k] ||= [0, 0]; byIntent[k][1]++; tot++;
  if (hit) { ok++; byIntent[k][0]++; } else if (V) console.log('MISS', k, JSON.stringify(text), '=>', JSON.stringify(r), ev.join(','));
}
for (const [k, [a, b]] of Object.entries(byIntent)) if (a < b) console.log(k.padEnd(28), `${a}/${b}`);
console.log(`\n${ok}/${tot} Fusion command phrasings understood`);
