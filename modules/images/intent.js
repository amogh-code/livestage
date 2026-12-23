// intent.js: turns live speech into image commands. Pure functions, no deps, no AI, ~0.05 ms per call.
// English, Hindi (Devanagari) and Hinglish (romanised).
//
//   parseImageIntent('can you pull up a picture of a clown for me')  -> { kind:'show', subject:'clown', confidence:'strong' }
//   parseImageIntent('Gaza ki photo dikhao')                          -> { kind:'show', subject:'gaza',  confidence:'strong' }
//   parseImageIntent('I want to show you guys a joker')               -> { kind:'show', subject:'joker', confidence:'soft' }
//   parseImageIntent('close the picture')                             -> { kind:'dismiss' }
//   parseImageIntent('show another one') / 'doosri photo'             -> { kind:'next' }
//   parseImageIntent('make it bigger') / 'bada karo'                  -> { kind:'expand' }

const L = '\\p{L}\\p{M}\\p{N}';
const B = `(?<![${L}'])`;          // word start
const E = `(?![${L}])`;            // word end
const IMG = `(?:images?|pictures?|pics?|photos?|photographs?|snaps?|snapshots?|visuals?|tasveer(?:en)?|tasvir|tasweer|chitra|foto|फ़ोटो|फोटो|तस्वीर(?:ें)?|चित्र|इमेज|पिक्चर)`;
const VERB = `(?:pull(?:ing)?\\s+(?:up|out)|pull\\s+an?|bring(?:ing)?\\s+(?:up|out)|throw\\s+up|put\\s+up|show(?:ing)?|display|get|grab|find|fetch|open|search(?:\\s+for)?|google|load|give|see|look\\s+at)`;
const HVERB = `(?:dikhao|dikhaao|dikha(?:\\s+do)?|dikhaiye|dikhaye|dikhana|nikalo|nikaalo|nikal(?:\\s+do)?|lao|laao|le\\s+aao|kholo|dhundo|dhoondo|दिखाओ|दिखा(?:\\s+दो)?|दिखाइए|दिखाइये|दिखाना|निकालो|लाओ|खोलो|ढूंढो)`;
const POST = `(?:ki|kii|ka|ke|की|का|के)`;

const re = (s) => new RegExp(s, 'giu');
const R_OF = re(`${B}${VERB}${E}(?:\\s+[^\\s,.;!?]+){0,5}?\\s+${IMG}${E}\\s+(?:of|for|showing|from|about)\\s+([^,.;!?]+)`);
const R_PRE = re(`${B}${VERB}${E}\\s+(?:(?:me|us|you|everyone)\\s+)?(?:(?:guys|all)\\s+)?(?:(?:a|an|the|some|this)\\s+)?((?:[^\\s,.;!?]+\\s+){0,2}?[^\\s,.;!?]+)\\s+${IMG}${E}`);
const R_HI = re(`([^,.;!?]{1,60}?)\\s+${POST}\\s+(?:(?:ek|एक|koi|कोई|achhi|acchi|अच्छी|wali|वाली)\\s+)?${IMG}${E}`);
const R_HI_VERB = re(`${B}${HVERB}${E}`);
const R_EN_VERB = re(`${B}${VERB}${E}`);
const R_SOFT = re(`${B}(?:want\\s+to|wanna|let\\s+me|gonna|going\\s+to|i'?ll|i\\s+will|have\\s+to)\\s+show\\s+(?:you|y'?all|everyone|u)(?:\\s+(?:guys|all|folks|people))?\\s+([^,.;!?]+)`);

const R_DISMISS = re(`(?:${B}(?:close|hide|remove|clear|dismiss|get\\s+rid\\s+of|take\\s+(?:down|off|away)|kill|lose)\\s+(?:the\\s+|that\\s+|this\\s+|those\\s+|all\\s+(?:the\\s+)?)?(?:${IMG}|cards?)${E})|(?:${IMG}\\s+(?:hatao|hata\\s+do|band\\s+karo|हटाओ|हटा\\s+दो|बंद\\s+करो)${E})`);
const R_NEXT = re(`(?:${B}(?:another|different|next|other|better)\\s+(?:one|${IMG})${E})|(?:${B}(?:doosri|dusri|doosra|dusra|aur\\s+ek|दूसरी|दूसरा|और\\s+एक)\\s+(?:wali\\s+|वाली\\s+)?(?:${IMG}|dikhao|दिखाओ)${E})`);
const R_EXPAND = re(`(?:${B}(?:zoom\\s+in|enlarge|full\\s*screen|make\\s+(?:it|that|this|the\\s+${IMG})\\s+(?:bigger|larger|big|full\\s*screen))${E})|(?:${B}(?:bada|badi|bara)\\s+(?:karo|kar\\s+do)${E})|(?:बड़ा\\s+करो|बड़ी\\s+करो)`);

const CUT = new Set(('and so because cause coz which that who whom where when but then while please pls guys everyone everybody okay ok right now here there yaar na real quick quickly for you me us dikhao dikhaao dikha dikhaiye nikalo lao laao kholo just also like ' +
  'और ताकि क्योंकि जो जब लेकिन फिर प्लीज़ प्लीज यार दिखाओ दिखाइए निकालो लाओ खोलो').split(' '));
const LEAD = new Set(('a an the some this that one any ek koi mujhe muje humein hume hamein zara jara please pls bhai yaar aap tum hey ok okay so um uh like actually just quickly real ' +
  'एक कोई मुझे हमें ज़रा जरा भाई यार आप').split(' '));
const TRAIL = new Set('a an the some of for to in on at with from please now here there ki ka ke की का के ek एक'.split(' '));
const BLOCK = new Set(('it this that these those them him her something anything everything nothing me us you one same latest last first next other another my our your their his its how what why where when which who whether if exactly quickly some more few things thing stuff way ' +
  'yeh ye woh wo kuch kya kaise kyun यह ये वो वह कुछ क्या कैसे क्यों').split(' '));
const SOFT_BLOCK = new Set('how what why where when that this our my your the around some something a few exactly quickly real just why'.split(' '));

export function norm(t) { return String(t || '').normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim(); }

/** Clean a raw captured subject: drop fillers, cut at clause breaks, cap length. Returns '' if not a usable subject. */
export function cleanSubject(raw, { hindiPre = false } = {}) {
  let w = norm(raw).replace(/[^\p{L}\p{M}\p{N}\s'&-]/gu, ' ').split(/\s+/).filter(Boolean);
  if (hindiPre) {
    // Hinglish captures run from sentence start ("mujhe zara gaza strip"): keep the tail after the last verb/filler.
    let cut = -1;
    w.forEach((x, i) => { if (LEAD.has(x) || CUT.has(x) || /^(dikh|nikal|show|pull|get|bring|can|could|will|would|please)/.test(x)) cut = i; });
    w = w.slice(cut + 1).slice(-4);
  } else {
    const out = [];
    for (const x of w) { if (out.length && CUT.has(x)) break; if (!out.length && CUT.has(x) && !LEAD.has(x)) break; out.push(x); }
    w = out;
  }
  while (w.length && LEAD.has(w[0])) w.shift();
  w = w.slice(0, 5);
  while (w.length && TRAIL.has(w[w.length - 1])) w.pop();
  const s = w.join(' ').replace(/'s$/, '');
  if (!s || s.length < 2 || BLOCK.has(s) || BLOCK.has(w[0])) return '';
  return s;
}

function lastMatch(r, t) { r.lastIndex = 0; let m, last = null; while ((m = r.exec(t))) { last = m; if (m[0] === '') r.lastIndex++; } return last; }

/** Parse one utterance (interim or final). Returns the LAST intent spoken in it, or null. */
export function parseImageIntent(text) {
  const t = norm(text);
  if (!t) return null;
  const hits = [];
  const push = (kind, m, extra) => m && hits.push({ kind, at: m.index + m[0].length, ...extra });
  push('dismiss', lastMatch(R_DISMISS, t));
  push('next', lastMatch(R_NEXT, t));
  push('expand', lastMatch(R_EXPAND, t));

  let m = lastMatch(R_OF, t);
  if (m) { const s = cleanSubject(m[1]); if (s) push('show', m, { subject: s, confidence: 'strong', at: m.index + m[0].length }); }
  m = lastMatch(R_PRE, t);
  if (m) { const s = cleanSubject(m[1]); if (s && !/^(of|for)$/.test(s)) push('show', m, { subject: s, confidence: 'strong' }); }
  m = lastMatch(R_HI, t);
  if (m && (lastMatch(R_HI_VERB, t) || lastMatch(R_EN_VERB, t))) { const s = cleanSubject(m[1], { hindiPre: true }); if (s) push('show', m, { subject: s, confidence: 'strong' }); }
  m = lastMatch(R_SOFT, t);
  if (m && !new RegExp(`${B}${IMG}${E}`, 'u').test(m[1])) {
    const first = norm(m[1]).split(' ')[0];
    const s = SOFT_BLOCK.has(first) && !/^(a|an|the)$/.test(first) ? '' : cleanSubject(m[1]);
    if (s && s.split(' ').length <= 3) push('show', m, { subject: s, confidence: 'soft' });
  }
  if (!hits.length) return null;
  // Latest-spoken wins; on a tie prefer show (a subject is more specific than a command word inside it).
  hits.sort((a, b) => a.at - b.at || (a.kind === 'show') - (b.kind === 'show'));
  const h = hits[hits.length - 1];
  const out = { kind: h.kind };
  if (h.kind === 'show') { out.subject = h.subject; out.confidence = h.confidence; out.lang = /[\u0900-\u097F]/.test(h.subject) ? 'hi' : 'en'; }
  return out;
}

/** Cheap pre-check for hot paths: does this text even mention an image word or a show-you phrase? */
export function mightBeImageIntent(text) { return new RegExp(`${IMG}|bigger|larger|full\\s*screen|cards?|another|next|different|show\\s+(?:you|y'?all)|zoom|enlarge|bada|बड़ा|another|doosri|dusri|दूसरी`, 'iu').test(text || ''); }
