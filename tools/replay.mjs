// replay.mjs: speak a transcript into the stage in headless Chrome and take screenshots along the way.
import { launch, sleep } from './cdp.mjs';
import fs from 'node:fs';
const [, , file, out = (await import('node:os')).tmpdir() + '/livestage-shots', port = '3009', gap = '1500'] = process.argv;
const lines = fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const b = await launch({ width: 1440, height: 900 });
await b.goto(`http://localhost:${port}/?nomic&nosave&start`, 1500);
let n = 0;
for (const l of lines) {
  if (l.startsWith('#shot')) { await sleep(1800); console.log(await b.shot(`${out}/${l.split(' ')[1] || 'shot' + (++n)}.jpg`)); continue; }
  if (l.startsWith("#eval")) { await b.eval(l.slice(6)); continue; }
  if (l.startsWith("#wait")) { await sleep(Number(l.split(' ')[1]) || 1000); continue; }
  const w = l.split(' '); for (let i = 3; i < w.length; i += 3) { await b.eval(`LS.interim(${JSON.stringify(w.slice(0, i).join(' '))})`); await sleep(90); }
  await b.eval(`LS.final(${JSON.stringify(l)})`); await sleep(Number(gap));
}
await sleep(1500);
console.log(await b.shot(`${out}/end.jpg`));
console.log(await b.eval(`JSON.stringify(LS.engine.scenes.map(s => ({ name: s.name, project: s.project, moments: s.moments.map(m => m.kind + ': ' + m.head + (m.leaves ? ' [' + m.leaves.map(l => l.text).join(' | ') + ']' : '') + (m.photo ? ' (photo)' : '')) })), null, 1)`));
console.log(b.logs.filter((l) => /exception|error|\[stage\]/i.test(l)).slice(-12).join('\n'));
await b.close();
