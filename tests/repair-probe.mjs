import { Engine } from '../stage/engine.js';
const cases = [ // [setup lines..., correction, expect substring in final head/leaf or null for "nothing struck"]
  [["our customers are restaurants"], "no I meant hotels", "hotels"],
  [["this is a marketplace for farmers"], "okay I did not mean marketplace I meant a network", "network"],
  [["we raised 2 million dollars last year"], "sorry 3 million dollars", "$3 million"],
  [["hum kisanon ke liye cold storage bana rahe hain"], "nahi nahi mera matlab warehouse tha", "warehouse"],
  [["we launched in Mumbai"], "not Mumbai but Pune", "Pune"],
  [["we launched in Mumbai"], "actually we are profitable now", null],
  [["we launched in Mumbai"], "I mean it is crazy how fast this grew", null],
  [["we launched in Mumbai"], "there is no competition in this market", null],
  [["we launched in Mumbai"], "rather than waiting we shipped it", null],
  [["we launched in Mumbai"], "sorry about the delay everyone", null],
  [["we launched in Mumbai"], "no one else does this", null],
  [["our app has 500 users"], "actually 5000 users", "5000"],
  [["we built a payments app"], "sorry a lending app", "lending"],
];
let pass = 0;
for (const [setup, fix, want] of cases) {
  let T = 1e6; const e = new Engine({ now: () => T });
  for (const l of setup) { T += 4000; e.final(l); }
  T += 3000; const r = e.final(fix);
  const all = JSON.stringify(e.scene.moments.map((m) => [m.head, m.stat?.value, (m.leaves || []).map((l) => l.text)]));
  const struck = !!(r && r.repair);
  const ok = want === null ? !struck : struck && all.toLowerCase().includes(want.toLowerCase());
  if (ok) pass++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} "${setup.at(-1)}" + "${fix}" -> ${struck ? `${r.repair.was} => ${r.repair.now}` : 'no strike'}  ${ok ? '' : all}`);
}
console.log(`${pass}/${cases.length}`);
