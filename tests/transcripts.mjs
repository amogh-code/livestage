// Replays the 30 sample pitches sentence by sentence and checks: nothing forbidden is drawn, corrections land, commands are consumed.
import fs from 'node:fs';
import { Engine } from '../stage/engine.js';
const items = JSON.parse(fs.readFileSync(new URL('./data/test-transcripts.json', import.meta.url)));
const verbose = process.argv.includes('-v'); const only = Number(process.argv.find((a) => /^\d+$/.test(a))) || 0;
let bad = 0, leak = 0, corrMiss = 0, cmdMiss = 0, total = { leak: 0, corr: 0, cmd: 0 };
for (const it of items) {
  if (only && it.id !== only) continue;
  let T = 1e6; const e = new Engine({ now: () => T }); const ev = []; e.on((t, d) => ev.push(t));
  const sents = it.transcript.match(/[^.?!।]+[.?!।]*/g).map((s) => s.trim()).filter(Boolean);
  const res = []; for (const s of sents) { T += 3500; res.push([s, e.final(s.replace(/[.!।]+$/, ''))]); }
  const shown = e.scenes.flatMap((s) => [s.name, s.project, ...s.moments.flatMap((m) => [m.head, m.stat?.value, m.stat?.label, m.quote, ...(m.leaves || []).map((l) => l.text)])]).filter(Boolean);
  const all = shown.join(' | ');
  const has = (p) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}\\p{N}])`, 'iu').test(all);
  const leaks = (it.expected.must_not_appear || []).filter(has);
  const corr = (it.expected.corrections || []).filter((c) => !has(String(c.to)));
  const cmds = (it.expected.commands || []).filter((c) => c.intent !== 'correct');
  const consumed = res.filter(([, r]) => r && (r.command || r.repair)).length;
  const cmdLeft = cmds.filter((c) => has(c.spoken));
  total.leak += (it.expected.must_not_appear || []).length; total.corr += (it.expected.corrections || []).length; total.cmd += cmds.length;
  leak += leaks.length; corrMiss += corr.length; cmdMiss += cmdLeft.length;
  if (leaks.length || corr.length || cmdLeft.length) { bad++; console.log(`#${it.id} [${it.language}] leaks: ${JSON.stringify(leaks)}  corrections missed: ${JSON.stringify(corr)}  commands drawn: ${JSON.stringify(cmdLeft.map((c) => c.spoken))}`); }
  if (verbose || only) { for (const [s, r] of res) console.log(`   > ${s}  => ${JSON.stringify(r)}`); console.log('   MAP: ' + all); }
}
console.log(`pitches with a problem: ${bad}/${only ? 1 : items.length}   forbidden text drawn: ${leak}/${total.leak}   corrections missed: ${corrMiss}/${total.corr}   commands drawn as text: ${cmdMiss}/${total.cmd}`);
