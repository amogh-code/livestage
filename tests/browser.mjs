// browser.mjs: the whole page in headless Chrome. node tools/serve.mjs 3010 & node tests/browser.mjs [url] [screenshot folder]
import { launch, sleep } from '../tools/cdp.mjs';
const url = process.argv[2] || 'http://localhost:3010/', out = process.argv[3] || '/tmp/livestage-shots';
let bad = 0; const ok = (name, v, extra = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name} ${extra}`); };
const say = async (b, lines, gap = 500) => { for (const l of lines) { await b.eval(`LS.final(${JSON.stringify(l)})`); await sleep(gap); } };
const errors = (b) => b.logs.filter((l) => /exception|\[stage\]|\[save\]|\[engine/i.test(l));

async function desk() {
  const b = await launch(); await b.goto(`${url}?start&nomic`, 1500);
  // a photo of our own, made here, answers by name
  await b.eval(`(async()=>{const c=document.createElement('canvas');c.width=1200;c.height=800;const g=c.getContext('2d');for(let i=0;i<60;i++){g.fillStyle='hsl('+i*6+' 60% 50%)';g.fillRect(i*20,0,20,800)}const blob=await new Promise(r=>c.toBlob(r,'image/jpeg'));const s=await import('./stage/store.js');await s.putPhoto({name:'soil sensor',blob})})()`);
  await say(b, ['Hi everyone I am Asha and we are building KisanLink', 'We rent tractors to small farmers', 'They book a slot on WhatsApp', 'Farmers in India lose 40 percent of their produce after harvest', 'Show me a picture of a soil sensor'], 700); await sleep(2600);
  ok('own photo appears by name', await b.eval(`LS.engine.scene.moments.some(m=>m.photo&&m.photo.from==='mine')`));
  await b.shot(`${out}/t1.jpg`);
  await say(b, ['make it full screen'], 1200); ok('full screen photo', await b.eval(`document.querySelector('#bleed').classList.contains('on')`)); await b.shot(`${out}/t2.jpg`);
  await say(b, ['go back', 'In 2021 we started in Pune, in 2023 we opened in Delhi, and in 2025 we went national', 'The company has three teams: sales, product and operations', 'We have 15 stores', 'No, I meant 50 stores'], 900); await sleep(1500); await b.shot(`${out}/t3.jpg`);
  ok('spoken correction', await b.eval(`LS.engine.scene.moments.some(m=>m.stat&&m.stat.value==='50'&&m.stat.fix)`));
  await say(b, ['Show me the whole story'], 2200); await b.shot(`${out}/t4.jpg`);
  ok('no overlaps', await b.eval(`(()=>{const r=[...LS.N.values()].filter(v=>!v.gone).map(v=>({id:v.node.kind+':'+(v.node.text||''),b:v.el.firstChild.getBoundingClientRect()}));const o=[];for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i].b,c=r[j].b;const w=Math.min(a.right,c.right)-Math.max(a.left,c.left),h=Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top);if(w>3&&h>3)o.push(r[i].id+' x '+r[j].id)}return o.join('; ')})()`) === '');
  await say(b, ['Show the QR code'], 900);
  const link = await b.eval(`document.querySelector('#qr').dataset.link||''`); ok('QR carries the notes', link.includes('notes.html#') && link.length <= 900, `${link.length} characters`); await b.shot(`${out}/t5.png`);
  const png = await b.eval(`LS.share.picture(LS.title()).then(async x=>{const f=new FileReader();return new Promise(r=>{f.onload=()=>r(f.result);f.readAsDataURL(x)})})`); (await import('node:fs')).writeFileSync(`${out}/board.png`, Buffer.from(png.split(',')[1], 'base64')); ok('board saves as a picture', png.length > 50000, `${Math.round(png.length / 1370)} KB`);
  await say(b, ['hide the QR code', 'switch to paper'], 700); await b.shot(`${out}/t6.jpg`); await say(b, ['switch to board', 'Next founder is Rahul'], 330); await b.shot(`${out}/t7.jpg`); await sleep(1200);
  ok('eraser cleans up', await b.eval(`!document.querySelector('.erasing,#duster')`)); ok('new scene', await b.eval(`LS.engine.scenes.length===2&&LS.engine.scene.name==='Rahul'`));
  await say(b, ['हमारे पास 500 ग्राहक हैं', 'show all scenes'], 1200); await b.shot(`${out}/t8.jpg`);
  await b.eval(`LS.engine.setMode('live')`); await b.eval(`document.querySelector('#help').click()`); await sleep(500); await b.shot(`${out}/t9.jpg`);
  const id = await b.eval(`LS.save(true)`); ok('talk saved in the browser', !!id);
  await b.goto(url, 1500); ok('saved talk offered on return', await b.eval(`!document.querySelector('#past').hidden`)); await b.eval(`document.querySelector('#past').click()`); await sleep(500); await b.shot(`${out}/t10.jpg`);
  await b.eval(`document.querySelector('.talk .open').click()`); await sleep(1800); ok('saved talk reopens with its photo', await b.eval(`LS.engine.scenes.length===2&&LS.engine.scenes[0].moments.some(m=>m.photo&&m.photo.src.startsWith('data:'))`));
  await b.goto(link, 900); ok('phone notes page reads the QR', (await b.eval(`document.body.innerText`)).includes('KisanLink')); await b.shot(`${out}/t11.jpg`);
  ok('no errors', !errors(b).length, errors(b).join('\n')); await b.close();
}
async function blocked() {
  const b = await launch({ width: 390, height: 844, scale: 2, mobile: true });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'delete window.SpeechRecognition; delete window.webkitSpeechRecognition;' });
  await b.goto(url, 1200); ok('says so when the browser cannot listen', (await b.eval(`document.querySelector('#support').textContent`)).includes('type instead'));
  await b.eval(`document.querySelector('#begin').click()`); await sleep(500); ok('typing opens instead', await b.eval(`!document.querySelector('#type').hidden`));
  await b.eval(`(()=>{const f=document.querySelector('#type');f.firstElementChild.value='We have 1200 customers in 14 cities';f.requestSubmit()})()`); await sleep(1500); ok('typed words are drawn', await b.eval(`LS.engine.scene.moments.length>0`)); await b.shot(`${out}/p1.jpg`);
  ok('nothing wider than the phone', await b.eval(`document.documentElement.scrollWidth<=innerWidth`));
  ok('controls fit', await b.eval(`[...document.querySelectorAll('#bar button')].every(x=>{const r=x.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})`));
  ok('no errors on the phone', !errors(b).length, errors(b).join('\n')); await b.close();
}
await Promise.all([desk(), blocked()]); console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
