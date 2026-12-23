
import fs from 'node:fs'; import { Engine } from '../stage/engine.js';
const items = JSON.parse(fs.readFileSync('./tests/data/test-transcripts.json'));
let n = 0; for (const it of items) { let T = 1e6; const e = new Engine({ now: () => T }); e.diagrams = new Set(['process','timeline','growth']);
  for (const s of it.transcript.match(/[^.?!।]+[.?!।]*/g)) { T += 3500; e.final(s.trim().replace(/[.!।]+$/, '')); }
  for (const m of e.scenes.flatMap(s => s.moments)) if (m.kind === 'diagram') { n++; console.log(it.id, m.dg.kind, '|', m.dg.text.slice(0, 110)); } }
console.log('diagrams drawn:', n);
