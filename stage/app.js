// app.js: the page around the board. Opening screen, demo, microphone, controls, saving.
import { engine, layout, cam, N, snap, setRegion, wipe, bleed, moveThings, target, dgModel, hd, esc } from './map.js';
import { parseCommand } from './commands.js';
import { listen } from './listen.js';
import { findPhoto, nextPhoto, shrink, forget, stats as photoStats } from './photos.js';
import * as store from './store.js';
import * as share from './share.js';

const q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const body = document.body, root = document.documentElement;
const capEl = $('#cap'), qrEl = $('#qr'), sheet = $('#sheet'), turnEl = $('#turn'), typeEl = $('#type'), typeIn = typeEl.querySelector('input'), micEl = $('#mic');
const remember = (k, v) => { try { v === undefined ? 0 : localStorage.setItem('livestage.' + k, v); return localStorage.getItem('livestage.' + k); } catch { return null; } };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* ---------- the board itself: slate, with the ghosts of what was wiped off it ---------- */
const dust = $('#dust');
function paintDust(swipes = 26) {
  const w = dust.width = Math.ceil(innerWidth / 2), h = dust.height = Math.ceil(innerHeight / 2), g = dust.getContext('2d');
  if (root.dataset.surface !== 'board') return;
  g.lineCap = 'round'; g.strokeStyle = '#f3f0e6';
  for (let i = 0; i < swipes; i++) {
    const x = Math.random() * w, y = Math.random() * h, len = w * (0.12 + Math.random() * 0.3), tilt = (Math.random() - 0.65) * 0.5, bend = (Math.random() - 0.5) * 60;
    for (let k = 0; k < 9; k++) { g.globalAlpha = 0.004 + Math.random() * 0.012; g.lineWidth = 2 + Math.random() * 7; const o = (k - 4) * 6; g.beginPath(); g.moveTo(x - len / 2, y + o); g.quadraticCurveTo(x, y + o + bend, x + len / 2, y + o + len * tilt); g.stroke(); }
  }
}
// the tooth of the slate: tiny gaps chalk never fills. It lies over the drawing and does not move with it.
function paintTooth() {
  const c = document.createElement('canvas'); c.width = c.height = 220; const g = c.getContext('2d'); g.fillStyle = getComputedStyle(root).getPropertyValue('--board').trim();
  for (let i = 0; i < 5200; i++) { g.globalAlpha = 0.15 + Math.random() * 0.5; const s = Math.random() < 0.14 ? 1.7 : 0.9; g.fillRect(Math.random() * 220, Math.random() * 220, s, s); }
  root.style.setProperty('--tooth', root.dataset.surface === 'board' ? `url(${c.toDataURL()})` : 'none');
}
function setSurface(s) {
  root.dataset.surface = s; remember('surface', s); $('#surface').textContent = s === 'board' ? 'Paper' : 'Board';
  document.querySelector('meta[name=theme-color]').content = s === 'board' ? '#1c3a32' : '#f7f3ea'; paintDust(); paintTooth(); window.Amogh?.refresh();
}
let dustT = 0; addEventListener('resize', () => { clearTimeout(dustT); dustT = setTimeout(paintDust, 200); });

/* ---------- where the drawing may go: beside the opening words, or the whole screen ---------- */
setRegion(() => {
  const W = innerWidth, H = innerHeight, small = W < 760;
  if (body.classList.contains('intro')) { if (W >= 900) return { x: W * 0.47, y: 60, w: W * 0.5, h: H - 190 }; const top = $('#intro').getBoundingClientRect().bottom + 6; return { x: 0, y: top, w: W, h: Math.max(150, H - top - 100) }; }
  return { x: 0, y: 48, w: W - (W >= 1100 && !sheet.hidden ? 430 : 0), h: H - (turnEl.hidden ? (small ? 178 : 176) : turnEl.offsetHeight + (small ? 48 : 130)) };
});

/* ---------- small talk ---------- */
let toastT = 0;
const toast = (t, ms = 3200) => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, ms); };
let capFinal = '';
const showCap = (now) => { capEl.textContent = `${capFinal} ${now}`.trim().split(/\s+/).slice(innerWidth < 760 ? -14 : -22).join(' '); };

/* ---------- the engine speaks, the board answers ---------- */
let queued = false, dirty = false, drawnScene = null;
const relayout = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; layout(); hud(); }); };
function hud() {
  const s = engine.scene;
  $('#who').textContent = !s || body.classList.contains('intro') ? '' : [[s.name, s.project].filter(Boolean).join(', '), engine.scenes.length > 1 ? `scene ${s.n} of ${engine.scenes.length}` : ''].filter(Boolean).join(', ');
  $('#story').textContent = engine.mode === 'live' ? 'Whole story' : 'Back to live';
}
engine.on((type, d) => {
  if (type === 'scene' && !d.named) { if (drawnScene && d.scene.id !== drawnScene) { wipe(); capFinal = ''; showCap(''); } drawnScene = d.scene.id; save(); }
  if (type === 'change' || type === 'live' || type === 'scene') relayout();
  if (type === 'moment' || type === 'nav' || type === 'scene' || (type === 'layout' && d.obj !== 'qr' && ['hide', 'smaller', 'reset'].includes(d.op))) bleed(false);
  if (type === 'mode') { showScenes(d.mode === 'scenes'); relayout(); }
  if (type === 'photo:warm') findPhoto(d.queries, d.lang);
  if (type === 'photo:want') findPhoto(d.queries, d.lang).then((ph) => {
    if (ph) { engine.photoReady(d, { ...ph, data: '' }); return; }
    if (!d.cancelled && !demoing && !body.classList.contains('intro')) toast(navigator.onLine === false ? `You are offline, so no photo of ${d.subject}. Drop your own onto the board.` : `No good photo of ${d.subject}. Drop your own onto the board to use it.`);
  });
  if (type === 'photo:next') { const mo = [...(engine.scene?.moments || [])].reverse().find((m) => m.photo); if (mo) nextPhoto(mo.photo).then((ph) => { if (ph) { mo.photo = { ...ph, q: mo.photo.q, at: Date.now() }; relayout(); } else toast('No other photo of that.'); }); }
  if (type === 'qr') showQr(d.show);
  if (type === 'layout') { if (d.obj === 'qr') { if (['left', 'right'].includes(d.op)) qrEl.classList.toggle('left', d.op === 'left'); if (['top', 'bottom'].includes(d.op)) qrEl.classList.toggle('top', d.op === 'top'); if (['show', 'bigger'].includes(d.op)) showQr(true); if (['hide', 'smaller', 'reset'].includes(d.op)) showQr(false); } else if (d.obj === 'captions') capEl.classList.toggle('off', d.op === 'hide'); else moveThings(d); }
  if (type === 'command') command(d);
});
function command(c) {
  if (c.type === 'picture_fill') bleed(true);
  else if (c.type === 'library') openSheet('keep');
  else if (c.type === 'save') save(true).then((id) => toast(id ? 'Saved in this browser.' : 'Nothing to save yet.'));
  else if (c.type === 'export') doPicture();
  else if (c.type === 'lang_hi') setLang('hi-IN');
  else if (c.type === 'lang_en') setLang('en-IN');
}
// spoken orders that are about the page, not the story
function pageCommand(t) {
  if (/^(?:please\s+)?(?:clean|clear|wipe|erase)\s+(?:the\s+|this\s+)?board(?:\s+clean)?[.!]?$/i.test(t) || /^board saaf karo[.!]?$/i.test(t)) { engine.newScene({}); return true; }
  const m = t.match(/^(?:please\s+)?(?:switch to|use|change to|go to)\s+(?:the\s+)?(?:(paper|light mode|whiteboard|white board)|(chalk ?board|black ?board|board|dark mode))[.!]?$/i);
  if (m) { setSurface(m[1] ? 'paper' : 'board'); return true; }
  return false;
}
function showScenes(on) {
  const el = $('#scenes'); el.hidden = !on; if (!on) return;
  el.innerHTML = engine.scenes.map((s, i) => `<button class="sc${i === engine.si ? ' cur' : ''}" data-n="${i + 1}" style="animation-delay:${i * 70}ms">${hd('frame', 'sc' + s.id)}<b>${esc(s.name || s.project || `Scene ${s.n}`)}</b>${s.name && s.project ? `<i>${esc(s.project)}</i>` : ''}${s.moments.filter((m) => m.kind === 'say' || m.kind === 'stat').slice(0, 4).map((m) => `<span>${esc(m.head)}</span>`).join('')}</button>`).join('');
}
$('#scenes').addEventListener('click', (e) => { const b = e.target.closest('.sc'); if (b) engine.goScene({ n: Number(b.dataset.n) }); });

/* ---------- hearing ---------- */
function onFinal(text, confidence = 0.9) {
  turnEl.hidden = true; let r = null;
  if (pageCommand(text.trim())) { capFinal = ''; showCap(''); return; }
  try { r = engine.final(text, { confidence }); } catch (e) { console.warn('[stage]', e); }
  capFinal = r && (r.command || r.repair) ? '' : text; showCap(''); dirty = true;
}
function onInterim(text) { let c = null; try { c = text && parseCommand(text, { mode: engine.mode }); } catch {} if (text && c) capFinal = ''; showCap(text); try { engine.interim(text); } catch (e) { console.warn('[stage]', e); } }
const cannot = 'This browser can’t listen. Open this page in Chrome, Edge or Safari to talk, or type here.';
const mic = listen({ lang: remember('lang') || 'en-IN', onFinal, onInterim, onState: (st) => {
  if (st === 'on') { micLook('on'); if (!capEl.textContent && !engine.scene?.moments.length) capEl.textContent = 'Listening. Say your name and what you are building.'; }
  else if (st === 'off') micLook('off');
  else if (st === 'blocked') { micLook('off'); capEl.textContent = ''; toast('The microphone is blocked. Allow it from the icon beside the address, then press Start mic.', 7000); typeLine(true); }
  else if (st === 'network') { micLook('off'); toast('This browser could not reach its speech service. Try Chrome, or type here.', 7000); typeLine(true); }
  else if (st === 'audio-capture') { micLook('off'); toast('No microphone found. Plug one in, or type here.', 7000); typeLine(true); }
} });
function micLook(s) { micEl.setAttribute('aria-pressed', String(s === 'on')); micEl.querySelector('span').textContent = s === 'on' ? 'Listening' : 'Start mic'; if (s !== 'on' && /^Listening\./.test(capEl.textContent)) capEl.textContent = ''; }
function startMic() { stopDemo(); if (!mic.supported) { toast(cannot, 7000); typeLine(true); return; } mic.start(); }
micEl.onclick = () => (mic.on ? (mic.stop(), micLook('off')) : startMic());
function setLang(l) { remember('lang', l); mic.setLang(l); $('#lang').textContent = l === 'hi-IN' ? 'हिंदी' : 'English'; root.lang = l === 'hi-IN' ? 'hi' : 'en'; if (!body.classList.contains('intro')) toast(l === 'hi-IN' ? 'Listening for Hindi and Hinglish' : 'Listening for English and Hinglish'); }

/* ---------- typing ---------- */
function typeLine(on) { typeEl.hidden = !on; body.classList.toggle('typing', on); if (on) { stopDemo(); typeIn.value = ''; typeIn.focus(); } else typeIn.blur(); }
typeEl.addEventListener('submit', (e) => { e.preventDefault(); const v = typeIn.value.trim(); typeIn.value = ''; if (v) feed([v]); });
typeIn.addEventListener('keydown', (e) => { if (e.key === 'Escape') typeLine(false); });
typeIn.addEventListener('paste', (e) => { const t = e.clipboardData?.getData('text') || ''; if (/\n/.test(t)) { e.preventDefault(); feed(t.split(/\n+/), 1400); } });
let feeding = 0;
async function feed(lines, gap = 650) { const my = ++feeding; for (const l of lines.map((x) => x.trim()).filter(Boolean)) { if (my !== feeding) return; onFinal(l); await wait(gap); } }

/* ---------- the demo: a short pitch, spoken aloud and drawn by the same engine that hears you ---------- */
const PITCH = ['Hi everyone, I’m Priya and we’re building Krishi Cold.', 'Farmers in India lose 30 percent of their tomatoes after the harvest.', 'Show me a picture of tomatoes.', 'Our solution is a solar powered cold room in every village.',
  'First the farmer drops the crates, then we cool them overnight, finally the trucks take them to the market.', 'We grew from 10 farmers to 500 farmers in one year.', 'We started in six, no, I meant eight villages.', 'हर किसान रोज़ दो घंटे बचाता है।', 'Show me the whole story.'];
const LOOP = [0, 1, 3, 4, 5].map((i) => PITCH[i]);
let run = 0, demoing = false, voices = [];
const synth = window.speechSynthesis; const loadVoices = () => { voices = synth?.getVoices() || []; }; loadVoices(); synth?.addEventListener?.('voiceschanged', loadVoices);
function pickVoice(lang) { const v = voices.filter((x) => x.lang.replace('_', '-').startsWith(lang.slice(0, 2))); return v.find((x) => x.lang.replace('_', '-') === lang && /google|natural|premium|enhanced|siri|veena|rishi|lekha/i.test(x.name)) || v.find((x) => x.lang.replace('_', '-') === lang) || v[0] || null; }
function say(text) {
  const lang = /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN', voice = synth && pickVoice(lang); if (!voice) return null;
  const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; u.rate = 1.02; say.keep = u;       // held, or Chrome may collect it mid-sentence
  const done = new Promise((ok) => { u.onend = () => ok(true); u.onerror = () => ok(false); }); synth.speak(u); return done;
}
async function speakInto(text, my, aloud) {
  const voice = aloud ? say(text) : null, w = text.split(' '), pace = aloud ? 330 : 190;
  for (let i = 1; i < w.length; i++) { if (my !== run) return false; onInterim(w.slice(0, i).join(' ')); await wait(pace + w[i - 1].length * 9 + (/[,.]$/.test(w[i - 1]) ? 160 : 0)); }
  if (voice) await Promise.race([voice, wait(6000)]);
  if (my !== run) return false; onFinal(text); return true;
}
function clearBoard() { engine.scenes = []; engine.si = -1; engine.lastRaw = ''; engine.mode = 'live'; engine.pendingPhoto = null; capFinal = ''; capEl.textContent = ''; $('#scenes').hidden = true; bleed(false); showQr(false); engine.newScene({}); }
async function demo() {
  enter(); mic.stop(); typeLine(false); turnEl.hidden = true; clearBoard(); talkId = newId(); const my = ++run; demoing = true; body.classList.add('demo'); await wait(700);
  const aloud = !q.has('silent');
  for (const l of PITCH) { if (!(await speakInto(l, my, aloud))) return; await wait(/picture/.test(l) ? 3000 : /First/.test(l) ? 2100 : 1300); if (my !== run) return; }
  await wait(1200); if (my !== run) return; demoing = false; capEl.textContent = ''; turnEl.hidden = false; layout();
}
function stopDemo() { run++; feeding++; synth?.cancel(); if (demoing) demoing = false; }
async function attract() {
  const my = ++run; await document.fonts.ready; await wait(900);
  while (my === run) {
    for (const l of LOOP) { if (!(await speakInto(l, my, false))) return; await wait(1500); if (my !== run) return; }
    engine.setMode('story'); await wait(6500); if (my !== run) return; clearBoard(); await wait(900);
  }
}

/* ---------- opening screen ---------- */
function enter() { if (!body.classList.contains('intro')) return; stopDemo(); body.classList.replace('intro', 'live'); aimSoon(); idle(); }
/* ---------- weight: pull anything on the board and it swings back. On the opening screen, tapping the board starts you off ---------- */
const view = $('#view'); let tug = null;
function swing(el, x, y) {
  const heavy = Math.min(1, (el.offsetWidth * el.offsetHeight) / 260000), feel = { stiffness: 210 - heavy * 110, damping: 13 }, at = { x, y };
  const put = () => { el.style.translate = Math.abs(at.x) + Math.abs(at.y) < 0.2 ? '' : `${at.x}px ${at.y}px`; };
  if (!window.Amogh) { el.style.translate = ''; return null; }
  return ['x', 'y'].map((k) => Amogh.spring({ from: at[k], to: 0, ...feel, onUpdate: (v) => { at[k] = v; put(); } }));
}
view.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('.n'); tug = { el, x: e.clientX, y: e.clientY, far: 0 }; if (!el) return;
  view.setPointerCapture(e.pointerId); el.swing?.forEach((s) => s.stop()); el.style.translate = ''; tug.k = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1; tug.springs = swing(el, 0, 0);
});
view.addEventListener('pointermove', (e) => {
  if (!tug) return; const dx = e.clientX - tug.x, dy = e.clientY - tug.y, d = Math.hypot(dx, dy); tug.far = Math.max(tug.far, d);
  const give = d ? (Math.tanh(d / 160) * 120) / d / (tug.k || 1) : 0; tug.springs?.[0].to(dx * give); tug.springs?.[1].to(dy * give);
});
const letGo = (e) => { if (!tug) return; const t = tug; tug = null; t.springs?.forEach((s) => s.to(0)); if (t.el) t.el.swing = t.springs; if (e.type === 'pointerup' && t.far < 6 && body.classList.contains('intro')) begin(); };
view.addEventListener('pointerup', letGo); view.addEventListener('pointercancel', letGo);
addEventListener('amogh:hit', (e) => { const el = e.target.closest?.('.n'); if (!el) return; const b = el.getBoundingClientRect(), a = Math.atan2(b.top + b.height / 2 - e.detail.y, b.left + b.width / 2 - e.detail.x), f = Math.min(26, e.detail.speed / 45); el.swing?.forEach((s) => s.stop()); el.swing = swing(el, Math.cos(a) * f, Math.sin(a) * f); });

/* on a phone the name would sit under the controls, so during a talk only the dot stays */
const corner = () => window.Amogh?.tuck(innerWidth < 760 && !body.classList.contains('intro') && turnEl.hidden);
new MutationObserver(corner).observe(body, { attributes: true, attributeFilter: ['class'] }); new MutationObserver(corner).observe(turnEl, { attributes: true, attributeFilter: ['hidden'] }); addEventListener('resize', corner); addEventListener('load', corner);

function aimSoon() { layout(); hud(); }
function begin() { enter(); stopDemo(); body.classList.remove('demo'); turnEl.hidden = true; clearBoard(); talkId = newId(); if (!q.has('nomic')) startMic(); }
$('#begin').onclick = begin; $('#watch').onclick = demo;
turnEl.querySelector('.solid').onclick = begin; turnEl.querySelector('.link').onclick = demo;
$('#home').onclick = async () => { await save(); stopDemo(); mic.stop(); location.href = location.pathname; };
$('#past').onclick = () => openSheet('keep');

/* ---------- controls: there when a hand reaches for them, gone when it doesn't ---------- */
let idleT = 0;
function idle() { body.classList.remove('quiet'); clearTimeout(idleT); idleT = setTimeout(() => { if (!body.classList.contains('intro') && sheet.hidden && typeEl.hidden && (mic.on || demoing) && !$('#bar').matches(':focus-within, :hover')) body.classList.add('quiet'); }, 3800); }
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(ev, idle, { passive: true });
$('#typeb').onclick = () => typeLine(typeEl.hidden);
$('#story').onclick = () => engine.setMode(engine.mode === 'live' ? 'story' : 'live');
$('#keep').onclick = () => openSheet('keep'); $('#help').onclick = () => openSheet('help');
$('#lang').onclick = () => setLang(mic.lang === 'hi-IN' ? 'en-IN' : 'hi-IN');
$('#surface').onclick = () => setSurface(root.dataset.surface === 'board' ? 'paper' : 'board');
$('#bleed').onclick = () => bleed(false); qrEl.onclick = () => showQr(false);

/* ---------- side sheet: what to say, and what to keep ---------- */
const SAY = [
  ['Just talk', ['We rent tractors to small farmers.', 'We have 1200 customers in 14 cities.', 'My father always said, never trust a middleman.']],
  ['Ask for a photo', ['Show me a picture of the Taj Mahal.', 'चाय की फोटो दिखाओ', 'Make it full screen.', 'Go back.']],
  ['Explain something', ['First you book a slot, then you drop the crates, finally you get paid.', 'In 2021 we started in Pune, in 2023 we opened in Delhi, and in 2025 we went national.', 'We grew from 10 customers to 500 customers.', 'The company has three teams: sales, product and operations.']],
  ['Correct yourself', ['We have 15 stores.', 'No, I meant 50 stores.', 'No, not that.']],
  ['Move around', ['Show me the whole story.', 'Next founder is Rahul.', 'Show all scenes.', 'Clean the board.', 'Show the QR code.']],
];
async function openSheet(which) {
  const box = sheet.querySelector('.in'); sheet.dataset.which = which;
  if (which === 'help') box.innerHTML = `<h2>What to say</h2><p>Talk the way you normally would. Press any line to try it now.</p>${SAY.map(([h, l]) => `<h3>${h}</h3>${l.map((x) => `<button class="try">${esc(x)}</button>`).join('')}`).join('')}
    <h3>Use your own photos</h3><p>Drop pictures onto the board. A file named “soil sensor.jpg” appears when you say “show me a picture of a soil sensor”.</p><label class="pick">Choose photos<input type="file" accept="image/*" multiple></label><div id="mine"></div>
    <h3>Keys</h3><p class="keys"><kbd>Space</kbd> mic, <kbd>/</kbd> type, <kbd>↑</kbd> <kbd>↓</kbd> whole story and back, <kbd>N</kbd> new scene, <kbd>Z</kbd> undo, <kbd>Q</kbd> QR, <kbd>B</kbd> board or paper, <kbd>L</kbd> language, <kbd>F</kbd> full screen</p>
    <h3>Where your voice goes</h3><p>Your browser turns speech into text. Chrome does that on Google’s servers. Everything after that, including your saved talks, stays in this browser.</p>`;
  else {
    const any = engine.scenes.some((s) => s.moments.length) && !body.classList.contains('intro');
    box.innerHTML = `<h2>Save</h2>${any ? `<p>This talk is saved in this browser as you go.</p><button class="act" data-do="png">Save the board as a picture</button><button class="act" data-do="md">Save the notes as text</button><button class="act" data-do="qr">Show a QR code of the notes</button><button class="act" data-do="new">Start a new talk</button>` : '<p>Talks save themselves here, in this browser, as you speak.</p>'}<h3>Saved talks</h3><div id="talks"></div>`;
    await listTalks();
  }
  sheet.hidden = false; body.classList.add('sheeted'); if (!body.classList.contains('intro')) layout(); sheet.scrollTop = 0; sheet.querySelector('.shut').focus(); if (which === 'help') listMine();
}
const shut = () => { sheet.hidden = true; body.classList.remove('sheeted'); layout(); };
async function listTalks() {
  let l = []; try { l = await store.allTalks(); } catch {}
  const el = $('#talks'); if (!el) return;
  el.innerHTML = l.length ? l.map((t) => `<div class="talk"><button class="open" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><span>${new Date(t.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></button><button class="link del" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.title)}">Delete</button></div>`).join('') : '<p>None yet.</p>';
}
async function listMine() { let l = []; try { l = await store.allPhotos(); } catch {} const el = $('#mine'); if (el) el.innerHTML = l.map((p) => `<div class="talk"><span>${esc(p.name)}</span><button class="link del" data-photo="${esc(p.name)}" aria-label="Remove ${esc(p.name)}">Remove</button></div>`).join(''); }
sheet.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('shut')) return shut();
  if (b.classList.contains('try')) { if (body.classList.contains('intro')) { enter(); clearBoard(); talkId = newId(); } stopDemo(); turnEl.hidden = true; if (innerWidth < 1100) shut(); onFinal(b.textContent); return; }
  if (b.dataset.photo) { await store.dropPhoto(b.dataset.photo); forget(); return listMine(); }
  if (b.classList.contains('del')) {      // two presses, so a talk is never lost to a slip
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Really delete?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; } }, 3000); return; }
    if (b.dataset.id === talkId) { talkId = newId(); dirty = false; } await store.dropTalk(b.dataset.id); return listTalks();
  }
  if (b.classList.contains('open')) { await save(); return openTalk(b.dataset.id); }
  if (b.dataset.do === 'png') { shut(); doPicture(); } else if (b.dataset.do === 'md') share.saveNotes(title(), notes(), lines()); else if (b.dataset.do === 'qr') { shut(); showQr(true); } else if (b.dataset.do === 'new') { await save(true); shut(); begin(); }
});
sheet.addEventListener('change', (e) => { if (e.target.type === 'file') takePhotos(e.target.files); });
async function openTalk(id) {
  const t = await store.getTalk(id).catch(() => null); if (!t) return toast('That talk could not be opened.');
  shut(); stopDemo(); mic.stop(); enter(); body.classList.remove('demo'); turnEl.hidden = true; clearBoard(); talkId = t.id; engine.load(structuredClone(t.data)); engine.setMode('story'); relayout(); dirty = false;
}
const title = () => { const s = engine.scenes[0] || {}; return [s.name, s.project].filter(Boolean).join(', ') || engine.scenes.flatMap((x) => x.moments).find((m) => m.head)?.head || 'Untitled talk'; };
const notes = () => share.outline(engine.scenes, dgModel);
const lines = () => engine.scenes.flatMap((s) => s.lines.filter((l) => !l.cmd).map((l) => l.text));
async function doPicture() { toast('Drawing the picture…', 8000); try { const m = engine.mode; if (m === 'scenes') engine.setMode('story'); await share.savePicture(title()); toast('Picture saved to your downloads.'); } catch { toast('This browser could not make the picture. Chrome can.'); } }
let qrN = 0;
async function showQr(on) {
  const my = ++qrN; if (!on) { qrEl.hidden = true; return; }
  if (!notes().some((s) => s.rows.length)) return toast('Nothing to share yet. Say something first.');
  try { const r = await share.qrFor(title(), notes()); if (my !== qrN) return; qrEl.querySelector('img').src = r.src; qrEl.dataset.link = r.link; qrEl.hidden = false; } catch { toast('This browser could not make the QR code. Chrome can.'); }
}

/* ---------- your own photos ---------- */
async function takePhotos(files) {
  let n = 0;
  for (const f of files) {
    if (!/^image\//.test(f.type)) continue;
    try { const bmp = await createImageBitmap(f), k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = bmp.width * k; c.height = bmp.height * k; c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88)); await store.putPhoto({ name: f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim(), blob }); n++; } catch {}
  }
  forget(); listMine(); toast(n ? `${n === 1 ? 'Photo' : `${n} photos`} ready. Ask for ${n === 1 ? 'it' : 'them'} by name.` : 'Those files are not pictures this browser can open.');
}
let over = 0;
addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { over++; $('#drop').hidden = false; } });
addEventListener('dragleave', () => { if (--over <= 0) { over = 0; $('#drop').hidden = true; } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); over = 0; $('#drop').hidden = true; if (e.dataTransfer?.files.length) takePhotos(e.dataTransfer.files); });

/* ---------- saving: every talk is kept, without being asked ---------- */
function newId() { return `${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 8)}`; }
let talkId = newId();
async function save(force = false) {
  if (q.has('nosave') || body.classList.contains('intro') || body.classList.contains('demo') || (!force && !dirty)) return null;
  if (!engine.scenes.some((s) => s.moments.length)) return null; dirty = false;
  const id = talkId, data = engine.toJSON();
  // photos are kept as small copies, so a saved talk opens with no network
  for (const s of data.scenes) for (const m of s.moments) if (m.photo) { const p = m.photo; if (!p.data && p.img) p.data = shrink(p.img); m.photo = { src: p.data || p.src, data: p.data || '', q: p.q, title: p.title, page: p.page, by: p.by, license: p.license, w: p.w, h: p.h, at: p.at }; }
  try { await store.putTalk({ id, title: title(), savedAt: Date.now(), data: JSON.parse(JSON.stringify(data)) }); return id; } catch (e) { console.warn('[save]', e); return null; }
}
setInterval(save, 5000); addEventListener('pagehide', () => save()); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

/* ---------- keys ---------- */
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target === typeIn) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, onButton = e.target.closest?.('button, input, a');
  if (k === 'Escape') { if (!sheet.hidden) return shut(); if (!qrEl.hidden) return showQr(false); if ($('#bleed').classList.contains('on')) return bleed(false); engine.setMode('live'); return; }
  if (onButton && (k === ' ' || k === 'Enter')) return;
  if (body.classList.contains('intro')) { if (k === ' ' || k === 'Enter') { e.preventDefault(); begin(); } else if (k === 'd') demo(); else if (k === '?') openSheet('help'); else if (k === 'b') $('#surface').click(); return; }
  if (k === '/' || k === 't') { e.preventDefault(); typeLine(true); }
  else if (k === '?') openSheet('help'); else if (k === 's') openSheet('keep'); else if (k === 'd') demo();
  else if (k === 'b') $('#surface').click(); else if (k === 'l') $('#lang').click();
  else if (k === ' ') { e.preventDefault(); micEl.click(); }
  else if (k === 'ArrowUp') engine.setMode(engine.mode === 'story' ? 'scenes' : 'story');
  else if (k === 'ArrowDown') engine.setMode(engine.mode === 'scenes' ? 'story' : 'live');
  else if (k === 'n') engine.newScene({}); else if (k === 'z') engine.undo();
  else if (k === 'q') showQr(qrEl.hidden);
  else if (k === 'f') { document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.().catch(() => {}); }
  else if (/^[1-9]$/.test(k)) engine.goScene({ n: Number(k) });
});

/* ---------- start ---------- */
setSurface(q.get('surface') || remember('surface') || 'board');
$('#lang').textContent = mic.lang === 'hi-IN' ? 'हिंदी' : 'English';
if (!mic.supported) $('#support').textContent = 'This browser can’t listen, so you can type instead. To talk, open this page in Chrome, Edge or Safari.';
store.allTalks().then((l) => { $('#past').hidden = !l.length; }).catch(() => {});
engine.newScene({}); layout(); snap();
document.fonts.ready.then(() => { for (const v of N.values()) v.sig = ''; layout(); if (!engine.scene?.moments.length) snap(); });
if (q.has('demo')) demo(); else if (q.has('start')) begin(); else attract();
window.LS = { engine, final: onFinal, interim: onInterim, mic, N, cam, layout, save, feed, demo, begin, target, photoStats, share, notes, title };
