// engine.js: the story model. Speech in, scenes and moments out. No DOM, no network, runs in Node for replay tests.
//
//   Scene  = one founder's whole talk.            "next founder is Priya", "new scene", "go to scene 2"
//   Moment = one idea on screen: a headline in the speaker's own words (about six words) and at most ONE
//            hero: a number, a photo, a diagram, a quote, a question. Never a list of points.
//
// Rules the engine never breaks:
//   · speech aimed at the stage (commands, corrections, "can you…") is consumed and never shown;
//   · a picture is only ever asked for explicitly, and only exists once a real photo has loaded;
//   · when unsure, nothing changes on screen.
import { findRepair, align, alignStat, inlineRepair, numberish } from './repair.js';
import { matchPhrase } from './phrases.js';
import { norm, words, cap, distill, clauses, findStats, findQuote, findSpeaker, findProject, isShift, EXAMPLE, stems, overlap, isHindi } from './lang.js';
import { parseCommand, subjectQueries } from './commands.js';
import { detect as dgDetect, parse as dgParse } from '../modules/diagrams/grammar.js';

const VAGUE = new Set('time times idea ideas way ways line lines point points face hand hands head heart world home light step steps key keys table power star stars fire field fields bank wave screen window door tool tools leg arm eye eyes ear mouth plant plants game games bar bars note notes map maps office building'.split(' '));
const MIN_GAP = 2600;      // ms: a new moment never follows another faster than this unless it was asked for
const STALE = 16000;       // ms: after this long on one moment, an unrelated sentence starts the next one
let uid = 0;
const id = () => `m${Date.now().toString(36)}${(uid++).toString(36)}`;
const dgParts = (p) => (p.steps || p.events || p.legs || p.nodes || p.root?.children || p.rows || p.values || []).length;
const size = (o) => { try { return JSON.stringify(o).length; } catch { return 0; } };

// "Farmers lose 30% of their tomatoes": the words before the number carry the meaning, so they are kept above it
function statLead(before) {
  const ws = words((clauses(before).pop() || '').replace(/^.*[,;:]\s*/, '')).slice(-5);
  while (ws.length && /^(?:and|but|so|because|that|then|we|i|they|it|today|about|around|nearly|almost)$/i.test(ws[0])) ws.shift();
  while (ws.length && /^(?:about|around|nearly|almost|over|roughly|only|just|up|to|is|are)$/i.test(ws[ws.length - 1])) ws.pop();
  return ws.length >= 2 ? cap(ws.join(' ')) : '';
}

export class Engine {
  constructor({ now = () => Date.now(), canSketch = null } = {}) {
    this.now = now; this.canSketch = canSketch;
    this.scenes = []; this.si = -1; this.listeners = new Set();
    this.mode = 'live'; this.log = [];
    this.pendingPhoto = null; this.lastCmdAt = 0;
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data = {}) { this.log.push({ type, ...data }); if (this.log.length > 400) this.log.shift(); for (const fn of this.listeners) { try { fn(type, data); } catch (e) { console.warn('[engine listener]', e); } } }
  get scene() { return this.scenes[this.si] || null; }
  get moment() { const s = this.scene; return s ? s.moments[s.moments.length - 1] || null : null; }

  /* ---------------- scenes ---------------- */
  newScene({ name = '', project = '', silent = false } = {}) {
    const cur = this.scene;
    if (cur && !cur.moments.length && !cur.lines.length) { cur.name = name || cur.name; cur.project = project || cur.project; }   // reuse an empty scene
    else { this.scenes.push({ id: id(), n: this.scenes.length + 1, name, project, t0: this.now(), moments: [], lines: [], layout: {} }); this.si = this.scenes.length - 1; }
    const s = this.scene; this.mode = 'live';
    if (s.name) this.add({ kind: 'title', head: s.name, sub: s.project || '' }, { force: true });
    if (!silent) this.emit('scene', { scene: s });
    this.emit('change');
    return s;
  }
  ensureScene() { if (!this.scene) { this.scenes.push({ id: id(), n: 1, name: '', project: '', t0: this.now(), moments: [], lines: [], layout: {} }); this.si = 0; this.emit('scene', { scene: this.scene }); } return this.scene; }
  goScene({ n, name }) {
    let k = -1;
    if (name) k = this.scenes.findIndex((s) => (s.name || '').toLowerCase().startsWith(name.toLowerCase()));
    else if (n === -1) k = this.scenes.length - 1; else if (n) k = n - 1;
    if (k < 0 || k >= this.scenes.length) return false;
    this.si = k; this.mode = 'live'; this.emit('scene', { scene: this.scene, revisit: true }); this.emit('change');
    return true;
  }

  /* ---------------- moments ---------------- */
  add(m, { force = false } = {}) {
    const s = this.ensureScene(), t = this.now();
    const mo = { id: id(), kind: 'say', head: '', sub: '', kicker: '', stat: null, quote: '', by: '', photo: null, dg: null, art: null, t: t - s.t0, born: t, touched: t, ...m };
    mo.keys = stems(`${mo.head} ${mo.sub} ${mo.stat?.label || ''} ${mo.quote}`);
    // a thread back to the earlier moment this one returns to
    let best = null, bs = 0;
    for (const o of s.moments.slice(0, -1)) { const v = overlap(mo.keys, o.keys); if (v >= 0.5 && Math.min(mo.keys.size, o.keys.size) >= 2 && v > bs) { bs = v; best = o; } }
    mo.link = best ? best.id : null;
    s.moments.push(mo); s.lastAuto = force ? s.lastAuto || 0 : t;
    this.emit('moment', { moment: mo }); this.emit('change');
    return mo;
  }
  touch(mo, patch) { Object.assign(mo, patch, { touched: this.now() }); mo.keys = new Set([...mo.keys, ...stems(`${patch.head || ''} ${patch.sub || ''}`)]); this.emit('change'); return mo; }
  remove(mo) { const s = this.scene; const i = s.moments.indexOf(mo); if (i >= 0) { s.moments.splice(i, 1); this.emit('change'); } }

  /* ---------------- hearing ---------------- */
  // Interim speech: fast paths only. Nothing here is permanent.
  interim(text) {
    const t = norm(text); const s = this.scene;
    if (!t) { if (s && s.live) { s.live = ''; this.emit('live', { text: '' }); } return; }
    const cmd = parseCommand(t, { mode: this.mode });
    if (cmd) {
      if (cmd.type === 'picture') this.emit('photo:warm', { subject: cmd.subject, queries: subjectQueries(cmd.subject), lang: cmd.lang });
      if (s && s.live) { s.live = ''; this.emit('live', { text: '' }); }
      return;
    }
    const mo = this.moment;
    if (mo && mo.kind === 'diagram' && this.dgContinues(mo, t)) { this.emit('diagram:feed', { moment: mo, text: t, final: false }); return; }
    if (!s) return;
    // the line being spoken right now, already cut down: the screen keeps pace with the voice
    const cl = clauses(t); const d = distill(cl[cl.length - 1] || '');
    const live = d && d.content >= 2 && !findStats(t).some((x) => x.strong) ? d.text : '';
    if (live !== (s.live || '')) { s.live = live; this.emit('live', { text: live }); }
  }

  // A finished utterance. who = { role: 'presenter' | 'audience', label }
  final(text, { who = null, confidence = 1, inl = false } = {}) {
    const raw = norm(text); if (!raw) return null;
    const s0 = this.ensureScene();
    if (s0.live) { s0.live = ''; this.emit('live', { text: '' }); }
    const line = { t: this.now() - s0.t0, text: raw, role: who?.role || 'presenter' }; if (who?.label) line.label = who.label;

    if (who && who.role === 'audience') { s0.lines.push(line); return this.question(raw, who); }

    if (raw === this.lastRaw && this.now() - (this.lastRawAt || 0) < 1500) return null;          // the recogniser sometimes says a final twice
    this.lastRaw = raw; this.lastRawAt = this.now();
    if (/^(?:please\s+)?(?:do not|don'?t|never|mat|abhi nahi)\b.{0,40}\b(?:next|previous|slide|picture|photo|image|scene|qr|captions?)\b/i.test(raw)) { line.cmd = 'ignored'; s0.lines.push(line); return { command: 'ignored' }; }
    // a correction inside the sentence: draw what was meant, with the slip struck through
    if (!inl && !(who && who.role === 'audience')) {
      const fixd = inlineRepair(raw);
      if (fixd) { this.lastRaw = ''; const r = this.final(fixd.text, { who, confidence, inl: true }); const marked = this.markFix(fixd); return { ...(r || {}), repair: { was: fixd.from, now: fixd.to, marked } }; }
    }
    let cmd = parseCommand(raw, { mode: this.mode });
    if (!cmd || cmd.type === 'meta') { const ph = matchPhrase(raw); if (ph) { const c = this.fromPhrase(ph); if (c === true) { line.cmd = 'repair'; s0.lines.push(line); return { repair: true }; } if (c) cmd = c; } }
    if (!cmd || cmd.type === 'reject' || cmd.type === 'meta') {
      const rp = findRepair(raw);
      if (rp) {
        const done = this.repair(rp);
        if (done) { line.cmd = 'repair'; s0.lines.push(line); return { repair: done }; }
        if (!rp.strong && cmd && cmd.type === 'reject' && words(rp.to).length >= 3) cmd = null;      // "no, the real problem is trust": speech, not an order
      }
    }
    let content = raw;
    if (cmd) {
      line.cmd = cmd.type; s0.lines.push(line);
      this.lastCmdAt = this.now();
      this.command(cmd, raw);
      content = cmd.rest || '';
      if (!content) return { command: cmd.type };
    } else s0.lines.push(line);

    content = content.replace(/(^|[\s,])(?:u+m+|u+h+|e+rm?|h+m+|you know|yaar|उम्+|अम्+|actually|basically|literally|दरअसल|असल में)(?=$|[\s,.])[,]?/giu, '$1').replace(/^[\s,]*(?:(?:so|well|okay|ok|accha|achha|bas|dekhiye|dekho|अच्छा|तो|बस|देखिए|देखो|मतलब|matlab)[,\s]+)+/iu, '').replace(/\s+/g, ' ').trim();
    // stage words told as part of a story are never drawn: "the next founder in our cohort..." keeps its meaning without the trigger phrase
    content = content.replace(/\b(?:the |our |a |humare batch ka |batch ka )?(?:next (?:slide|founder|speaker|scene)|previous slide|(?:hide|show) the q ?r(?: code)?)\b[,]?/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    if (!content) return null;
    const s = this.scene;                         // a command may have changed the scene
    if (this.mode !== 'live') { this.mode = 'live'; this.emit('mode', { mode: 'live' }); }

    // who is speaking, what is it called
    const young = this.now() - s.t0 < 60000 || s.moments.length <= 2;
    if (young) {
      const nm = findSpeaker(content), pj = findProject(content) || content.match(/\bhum\s+(\p{Lu}[\p{L}\p{N}]+)\s+(?:bana|banaa?)\s+rahe/u)?.[1] || null;
      if (nm && !s.name) { s.name = nm; const tm = s.moments.find((m) => m.kind === 'title'); if (tm) this.touch(tm, { head: nm }); else this.add({ kind: 'title', head: nm, sub: s.project || '' }, { force: true }); this.emit('scene', { scene: s, named: true }); }
      if (pj && !s.project && pj !== s.name) { s.project = pj; const tm = s.moments.find((m) => m.kind === 'title'); if (tm) this.touch(tm, { sub: pj }); else this.add({ kind: 'title', head: pj }, { force: true }); this.emit('scene', { scene: s, named: true }); }
      if (nm || pj) {
        content = content.replace(/\b(?:hi+|hello|hey|good (?:morning|afternoon|evening))\b[\s,]*(?:every(?:one|body)|guys|all|folks)?[\s,]*/i, '')
          .replace(/\b(?:aur\s+)?hum\s+\p{Lu}[\p{L}\p{N}]+\s+bana+\s+rahe\s+(?:hain|hai)?/u, '')
          .replace(/\b(?:and\s+)?(?:my name is|myself|i am|i'm|this is|mera naam)\s+\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?(?:\s+hai)?/iu, '')
          .replace(/\b(?:and\s+)?(?:our (?:project|startup|company|product|app|platform|team) is(?: called)?|project name is|we call it|it'?s called|we(?:'re| are) calling it|we(?:'re| are) building|we built|i(?:'m| am) building|welcome to|introducing|presenting|we are|we're|founder of|from team)\s+\p{Lu}[\p{L}\p{N}'-]*(?:\s\p{Lu}[\p{L}\p{N}'-]*){0,2}/u, '').replace(/^\s*(?:and|,)\s*/i, '').trim();
        if (words(content).length < 4) return { named: nm || pj };
      }
    }

    // an explanation that draws itself
    const cur = this.moment;
    if (cur && cur.kind === 'diagram' && this.dgContinues(cur, content, true)) {
      cur.dg.text = `${cur.dg.text.replace(/[.\s]+$/, '')}. ${content}`.trim(); cur.touched = this.now();
      this.emit('diagram:feed', { moment: cur, text: content, final: true }); this.emit('change');
      return { diagram: cur.dg.kind };
    }
    if (s.dgWin && this.now() - s.dgWin.at >= 12000) s.dgWin = null;
    const win = s.dgWin ? `${s.dgWin.text}, ${content}` : content, early = s.dgWin?.early || [];
    let det = null; try { det = this.diagrams ? dgDetect(win) : null; } catch {}
    if (det && det.kind && (this.diagrams === true || this.diagrams.has?.(det.kind)) && this.dgWorth(det.kind, win) && (!this.dgOk || this.dgOk(det.kind, win))) {
      s.dgWin = null; this.takeBack(early);
      const mo = this.add({ kind: 'diagram', head: '', dg: { kind: det.kind, text: win } });
      this.emit('diagram:feed', { moment: mo, text: win, final: true, fresh: true });
      return { diagram: det.kind };
    }
    // steps and dates are usually said one breath at a time: remember the opening until the rest arrives
    const opens = /^(?:so |and |well )?(?:first(?:ly)?|to start|step one|pehle|sabse pehle|पहले|सबसे पहले|in (?:19|20)\d\d)\b/i.test(content);
    s.dgWin = this.diagrams && (opens || early.length || det && det.score >= 1.5) ? { text: win.split(' ').slice(-40).join(' '), at: this.now(), early } : null;

    // someone's words
    const q = findQuote(content);
    if (q) { this.add({ kind: 'quote', quote: q.quote, by: q.by, head: q.quote }); return { quote: true }; }

    // numbers stand alone
    const stats = findStats(content).filter((x) => x.strong || x.label);
    if (stats.length) {
      const hindi = isHindi(content);
      let made = 0;
      for (const st of stats.slice(0, 2)) {
        const label = hindi ? cap((distill(content, { max: 9 })?.text || '').replace(/\s*[₹$]?\d[\d,.]*\s*(?:million|billion|crore|lakh|thousand|hazaar|percent|%)?/i, ' ').replace(/\s+/g, ' ').trim()) : cap(st.label);
        const last = this.moment;
        if (last && last.kind === 'stat' && last.stat.value === st.value) { this.touch(last, { stat: { ...last.stat, label: label || last.stat.label } }); continue; }
        const lead = hindi || !/^(?:of|in|from|on)\b/i.test(st.label) ? '' : statLead(content.slice(0, st.at));
        this.add({ kind: 'stat', head: `${lead} ${st.value} ${st.label}`.trim(), stat: { value: st.value, label: lead ? st.label : label, lead, n: st.n } }); made++;
      }
      if (made || stats.length) return { stat: stats.map((x) => x.value) };
    }

    // plain speech: the first clause worth showing
    const ex = EXAMPLE.test(content);
    const body = ex ? content.replace(EXAMPLE, '') : content;
    let d = null, src = '';
    for (const c of clauses(body)) { d = distill(c); if (d) { src = c; break; } }
    if (!d) return null;
    const r = this.say(d, { shift: isShift(content) || d.topic || ex, example: ex, source: src, confidence });
    if (s.dgWin) { const mo = this.moment; s.dgWin.early.push(r.moment ? { mo } : { mo, leaf: mo.leaves?.[mo.leaves.length - 1] }); }
    return r;
  }
  // the first steps were drawn as plain lines before it was clear they were steps; the diagram now says them
  takeBack(early) {
    const s = this.scene;
    for (const { mo, leaf } of early.slice().reverse()) {
      if (leaf) { mo.leaves = (mo.leaves || []).filter((x) => x !== leaf); mo.sub = ''; mo.subs = Math.max(0, (mo.subs || 1) - 1); }
      else if (!mo.leaves?.length && !mo.photo && !mo.fix) s.moments = s.moments.filter((x) => x !== mo);
    }
  }

  // Decide: does this sentence open a new moment, or does it belong to the one on screen?
  say(d, { shift = false, example = false, confidence = 1 } = {}) {
    const s = this.scene, cur = this.moment, t = this.now();
    const keys = stems(d.text);
    const sinceAuto = t - (s.lastAuto || 0);
    let open = !cur || shift || cur.kind === 'title' || cur.kind === 'stat' || cur.kind === 'quote' || cur.kind === 'diagram' || cur.kind === 'question' && (cur.answers || 0) >= 2;
    if (!open && cur) {
      const related = overlap(keys, cur.keys) >= 0.34;
      const age = t - cur.born, quiet = t - cur.touched;
      if (!related && (age > STALE || quiet > 9000)) open = true;                 // the talk has moved on
      if (!related && (cur.subs || 0) >= 3) open = true;                          // three sentences on one idea is plenty
    }
    if (open && cur && !shift && sinceAuto < MIN_GAP && cur.kind === 'say') open = false;   // hysteresis: never flicker
    if (confidence > 0 && confidence < 0.45 && !shift) open = false;                           // mumbled: don't commit a headline to it
    if (open) {
      const mo = this.add({ kind: 'say', head: d.text, kicker: example ? 'For example' : '' });
      if ((example || this.autoArt) && this.canSketch) { const k = this.sketchable(d.text, !example); if (k) { mo.art = k; this.emit('change'); } }
      return { moment: mo.id };
    }
    if (cur.kind === 'question') cur.answers = (cur.answers || 0) + 1;
    cur.subs = (cur.subs || 0) + 1;
    (cur.leaves ||= []).push({ id: id(), text: d.text, t });
    this.touch(cur, { sub: d.text });
    return { sub: cur.id };
  }
  // concept doodles (from the Fusion build): a topic about farmers, delivery vans or a bakery gets a small drawing of it.
  // strict = only concrete things, never words that are mostly figures of speech.
  sketchable(text, strict = false) {
    if (!this.canSketch) return null;
    for (const w of words(text).reverse()) {
      const k = w.toLowerCase().replace(/[^\p{L}\p{M}]/gu, '');
      if (strict && (k.length < 4 || VAGUE.has(k))) continue;
      try { if (k.length > 2 && this.canSketch(k)) return k; } catch {}
    }
    return null;
  }

  question(text, who) {
    const d = words(text).slice(0, 22).join(' ').replace(/[.?!,\s]+$/, '');
    const cur = this.moment;
    if (cur && cur.kind === 'question' && this.now() - cur.touched < 6000 && !(cur.answers > 0)) { this.touch(cur, { quote: `${cur.quote.replace(/\?$/, '')} ${d}?`, head: cur.head }); return { question: cur.id }; }
    const mo = this.add({ kind: 'question', quote: cap(d) + '?', head: cap(d) + '?', by: who.label && !/^audience/i.test(who.label) ? who.label : '', kicker: 'Question' }, { force: true });
    return { question: mo.id };
  }

  /* ---------------- diagrams ---------------- */
  dgWorth(kind, text) { try { const p = dgParse(kind, text); return size(p) > 60; } catch { return false; } }
  dgContinues(mo, text, final = false) {
    if (this.now() - mo.touched > 25000) return false;
    try {
      if (mo.dg.kind === 'growth' && dgParse('growth', mo.dg.text).values?.length >= 2) return !!dgParse('growth', text).growth;
      const d = dgDetect(text); if (d.kind) return d.kind === mo.dg.kind;
      // otherwise it must add a step, a date or a node of its own, not just more words
      return dgParts(dgParse(mo.dg.kind, `${mo.dg.text}. ${text}`)) > dgParts(dgParse(mo.dg.kind, mo.dg.text));
    } catch { return false; }
  }

  /* ---------------- commands ---------------- */
  command(c, raw) {
    const s = this.ensureScene();
    switch (c.type) {
      case 'scene_new': this.newScene({ name: c.name, project: c.project }); break;
      case 'scene_go': if (!this.goScene(c)) this.emit('miss', { why: 'no such scene' }); break;
      case 'scenes_all': this.setMode('scenes'); break;
      case 'up': this.setMode(this.mode === 'story' ? 'scenes' : 'story'); break;
      case 'down': this.setMode(this.mode === 'scenes' ? 'story' : 'live'); if (this.mode === 'live') this.emit('nav', { dir: 'live' }); break;
      case 'next': case 'back': case 'left': case 'right': case 'first': this.emit('nav', { dir: c.type }); break;
      case 'pick': this.emit('nav', { dir: 'pick', n: c.n }); break;
      case 'moment_new': s.lastAuto = 0; this.emit('nav', { dir: 'live' }); s.forceNext = true; break;
      case 'picture': this.wantPhoto(c.subject, c.lang); break;
      case 'picture_next': this.emit('photo:next', {}); break;
      case 'layout': this.emit('layout', c); break;
      case 'qr_show': case 'qr_hide': this.emit('qr', { show: c.type === 'qr_show' }); break;
      case 'undo': case 'reject': this.undo(c.type === 'reject'); break;
      case 'clear': if (s.moments.length) { const keep = s.moments.filter((m) => m.kind === 'title'); s.moments = keep; this.emit('change'); } break;
      case 'draw': { const k = this.canSketch && this.canSketch(c.subject) ? c.subject : this.sketchable(c.subject); if (k) { const cur = this.moment; if (cur && !cur.art && !cur.photo && cur.kind === 'say') { cur.art = k; cur.touched = this.now(); this.emit('change'); } else this.add({ kind: 'say', head: cap(c.subject), art: k }, { force: true }); } break; }
      default: this.emit('command', c);     // library, save, export, lang, fun, voice, qa, replay, meta
    }
  }
  // Spoken self-correction: strike what was wrong, write what was meant. Returns the fix or null.
  repair(r) {
    const s = this.scene; if (!s) return null; const t = this.now();
    const cands = [];                                        // most recent first
    for (const mo of s.moments.slice(-3).reverse()) {
      if (t - mo.touched > 30000 && !r.from) break;
      for (const lf of (mo.leaves || []).slice().reverse()) cands.push({ mo, item: lf, key: 'text', at: lf.t || mo.touched });
      if (mo.stat) cands.push({ mo, item: mo.stat, key: 'value', stat: true, at: mo.touched });
      if (mo.kind === 'say' || mo.kind === 'title') cands.push({ mo, item: mo, key: 'head', at: mo.leaves?.length ? mo.born : mo.touched });
      if (mo.stat && mo.stat.label) cands.push({ mo, item: mo.stat, key: 'label', at: mo.touched });
    }
    if (!cands.length) return null;
    const hasNum = /\d/.test(r.to);
    let pick = null, fx = null;
    for (const c of cands) {
      let f = null;
      if (c.stat) { if (hasNum) f = alignStat(c.item, r); }
      else if (!(hasNum && words(r.to).length <= 2 && cands.some((x) => x.stat))) f = align(c.item[c.key], r);
      if (!f) continue;
      if (!f.old && !c.stat) continue;                        // only additions: that is new speech, not a correction
      if (!r.strong && f.shared >= 1 && words(r.to).length > words(c.item[c.key]).length + 1) continue;
      if (f.shared >= 1) { pick = c; fx = f; break; }       // lines up with something on screen
      if (!pick && !r.from) { pick = c; fx = f; }           // otherwise the most recent line, whole
    }
    if (!pick) return null;
    if (fx.shared < 1) {
      const fresh = t - pick.at < (r.same ? 60000 : 7000);
      if (!(r.strong ? t - pick.at < 20000 || r.same : fresh && r.firm && words(r.to).length <= 3)) return null;   // a bare "actually..." is just speech
      if (cands[0] !== pick) { pick = cands[0]; fx = align(pick.item[pick.key], r) || fx; }
    }
    const oldText = pick.item[pick.key];
    const neuText = [fx.pre, fx.pre ? fx.neu : cap(fx.neu), fx.post].filter(Boolean).join(' ');
    pick.item[pick.key] = neuText;
    pick.item.fix = { ...fx, neu: fx.pre ? fx.neu : cap(fx.neu), key: pick.key, was: oldText, at: t };
    if (pick.key === 'head' && pick.mo.kind === 'title') { if (s.name === oldText) s.name = neuText; else if (s.project === oldText) s.project = neuText; }
    if (pick.item === pick.mo.stat) pick.mo.head = `${pick.mo.stat.value} ${pick.mo.stat.label || ''}`.trim();
    if (pick.mo.sub === oldText) pick.mo.sub = neuText;
    pick.mo.touched = t; pick.mo.keys = stems(`${pick.mo.head} ${pick.mo.sub} ${pick.mo.stat?.label || ''}`);
    this.emit('repair', { moment: pick.mo, item: pick.item, fix: pick.item.fix }); this.emit('change');
    return { was: oldText, now: neuText };
  }

  // A matched command phrase, turned into the engine's own command. Returns true when it was a correction that landed.
  fromPhrase(ph) {
    const dir = { move_left: 'left', move_right: 'right', move_up: 'top', move_down: 'bottom', enlarge: 'bigger', hide: 'hide' }[ph.intent];
    const obj = (x) => (/\bqr\b|क्यूआर/i.test(x) ? 'qr' : /picture|photo|image|tasveer|तस्वीर|फोटो/i.test(x) ? 'picture' : /caption|subtitle/i.test(x) ? 'captions' : 'that');
    if (dir) return { type: 'layout', obj: obj(ph.x || ''), op: dir, amount: 1, rest: '' };
    if (ph.intent === 'next') return { type: 'next', rest: '' };
    if (ph.intent === 'previous') return { type: 'back', rest: '' };
    if (ph.intent === 'new_scene' || ph.intent === 'next_founder') return { type: 'scene_new', name: '', project: '', rest: '' };
    if (ph.intent === 'show_all_scenes') return { type: 'scenes_all', rest: '' };
    if (ph.intent === 'show_qr') return { type: 'qr_show', rest: '' };
    if (ph.intent === 'hide_qr') return { type: 'qr_hide', rest: '' };
    if (ph.intent === 'show_picture' && ph.x) return { type: 'picture', subject: ph.x, lang: 'en', rest: '' };
    if (ph.intent === 'correct' && ph.x) return this.repair({ from: ph.y || '', to: ph.x, strong: true }) ? true : { type: 'meta', rest: '' };
    return null;
  }
  // After a sentence with an inline correction has been drawn, show the slip struck through where the right word now stands.
  markFix({ from, to }) {
    const s = this.scene; if (!s) return false; const t = this.now();
    const lowc = (w) => w.toLowerCase().replace(/^[^\p{L}\p{N}₹$]+|[^\p{L}\p{N}%]+$/gu, '');
    const tw = words(to).map(lowc);
    for (const mo of s.moments.slice(-2).reverse()) {
      if (t - mo.touched > 200) continue;
      const items = [...(mo.leaves || []).slice().reverse().map((l) => [l, 'text']), [mo, 'head'], ...(mo.stat ? [[mo.stat, 'label']] : [])];
      for (const [it, key] of items) {
        const ws = words(it[key] || ''); const i = ws.findIndex((w, k) => tw.every((x, j) => lowc(ws[k + j] || '') === x));
        if (i < 0) continue;
        it.fix = { pre: ws.slice(0, i).join(' '), old: from, neu: ws.slice(i, i + tw.length).join(' '), post: ws.slice(i + tw.length).join(' '), key, was: from, at: t };
        this.emit('repair', { moment: mo, item: it, fix: it.fix }); this.emit('change'); return true;
      }
      if (mo.stat && numberish(words(to)[0] || '')) { mo.stat.fix = { pre: '', old: from, neu: mo.stat.value, post: '', key: 'value', was: from, at: t }; this.emit('repair', { moment: mo, item: mo.stat, fix: mo.stat.fix }); this.emit('change'); return true; }
    }
    return false;
  }

  setMode(mode) { if (this.mode !== mode) { this.mode = mode; this.emit('mode', { mode }); this.emit('change'); } }

  // "no", "remove that", "not that": take back the newest thing if it is still fresh
  undo(soft = false) {
    const cur = this.moment; if (!cur) { const p0 = this.pendingPhoto; if (p0) { p0.cancelled = true; this.pendingPhoto = null; } return; }
    const fresh = this.now() - cur.touched < (soft ? 9000 : 60000);
    this.emit('reject', { moment: cur });
    const pp = this.pendingPhoto; if (pp && !pp.done && this.now() - pp.at < 15000) { pp.cancelled = true; this.pendingPhoto = null; return; }   // the photo that was on its way is no longer wanted
    if (!fresh) return;
    if (cur.photo && this.now() - (cur.photo.at || 0) < 20000) { cur.photo = null; if (cur.kind === 'picture') this.remove(cur); else this.emit('change'); return; }
    if (cur.sub && cur.kind === 'say') { cur.leaves?.pop(); cur.sub = ''; cur.subs = Math.max(0, (cur.subs || 1) - 1); this.emit('change'); return; }
    if (cur.kind !== 'title') this.remove(cur);
  }

  /* ---------------- photos: asked for, searched elsewhere, attached only when real ---------------- */
  wantPhoto(subject, lang = 'en') {
    const req = { id: id(), subject, queries: subjectQueries(subject), lang, at: this.now(), sceneId: this.scene.id };
    this.pendingPhoto = req; this.emit('photo:want', req);
    return req;
  }
  // The view calls this once a real photo has decoded. Until then nothing about the request is on screen.
  photoReady(req, photo) {
    if (req.cancelled) return null; req.done = true;
    const s = this.scenes.find((x) => x.id === req.sceneId) || this.scene; if (!s) return null;
    const cur = s.moments[s.moments.length - 1];
    const keys = stems(req.subject);
    const ph = { ...photo, q: req.subject, at: this.now() };
    if (cur && (cur.kind === 'say' || cur.kind === 'picture') && (overlap(keys, cur.keys) >= 0.5 || cur.kind === 'picture' && cur.photo && this.now() - cur.photo.at < 15000 && overlap(keys, stems(cur.photo.q)) >= 0.5)) {
      cur.photo = ph; cur.touched = this.now(); this.emit('change'); return cur;
    }
    const was = this.si; this.si = this.scenes.indexOf(s);
    const mo = this.add({ kind: 'picture', head: cap(photo.label || req.subject), photo: ph }, { force: true });
    this.si = was; return mo;
  }

  /* ---------------- save / restore ---------------- */
  toJSON() { return { v: 9, si: this.si, scenes: this.scenes.map((s) => ({ ...s, live: undefined, dgWin: undefined, moments: s.moments.map((m) => ({ ...m, keys: undefined })) })) }; }
  load(j) {
    if (!j || !Array.isArray(j.scenes)) return false;
    this.scenes = j.scenes.map((s) => ({ ...s, moments: (s.moments || []).map((m) => ({ ...m, keys: stems(`${m.head} ${m.sub} ${m.stat?.label || ''} ${m.quote || ''}`) })), lines: s.lines || [], layout: s.layout || {} }));
    this.si = Math.min(j.si ?? this.scenes.length - 1, this.scenes.length - 1); this.mode = 'live';
    this.emit('scene', { scene: this.scene, restored: true }); this.emit('change');
    return true;
  }
}
