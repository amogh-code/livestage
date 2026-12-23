// breaths.mjs: people say steps and dates one breath at a time. They must still end up as one diagram, with nothing left over.
import { Engine } from '../stage/engine.js';
const CASES = [
  [['so how does it work', 'first a farmer books a slot on WhatsApp', 'then they drop the crates', 'and finally they get paid', 'the market is huge'], ['process', 'say']],
  [['In 2021 we started in Pune', 'in 2023 we expanded to Delhi', 'and in 2025 we went national'], ['timeline']],
  [['In 2021 we started in Pune, in 2023 we opened in Delhi, and in 2025 we went national', 'The company has three teams: sales, product and operations', 'We have 15 stores'], ['timeline', 'hierarchy', 'stat']],
  [['We grew from 10 farmers to 500 farmers in one year', 'We started in six, no, I meant eight villages'], ['growth', 'say']],
  [['Farmers in India lose 30 percent of their tomatoes after the harvest'], ['stat']],
];
let bad = 0;
for (const [lines, want] of CASES) {
  let t = 1e6; const e = new Engine({ now: () => t }); e.diagrams = true; e.newScene({});
  for (const l of lines) { t += 3000; e.final(l); }
  const got = e.scene.moments.map((m) => m.dg?.kind || m.kind), ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${lines[0].slice(0, 50)} -> ${got.join(', ')}`);
}
process.exit(bad ? 1 : 0);
