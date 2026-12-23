// grammar.js: speech → diagram model, with rule grammars only. Pure functions, no DOM, ~0.1–1 ms per call.
//
//   detect(text)  → { kind, score, scores }  which kind of explanation is this?
//   parse(kind, text) → model                 the diagram so far (re-parsed from the whole utterance every time,
//                                             so a half-heard clause just grows; ids stay stable across calls)
//
// Kinds: directions · process · timeline · comparison · growth · hierarchy · cause · cycle
// Languages: English, Hindi (Devanagari) and romanised Hinglish, mixed freely.

/* ------------------------------------------------------------------ helpers */
const L = '\\p{L}\\p{M}\\p{N}';
const B = `(?<![${L}'])`;                   // word start that also works for Devanagari (\b does not)
const E = `(?![${L}])`;                     // word end
const W = (src) => `${B}(?:${src})${E}`;
const rx = (src, f = 'giu') => new RegExp(src, f);
const count = (re, t) => (t.match(re) || []).length;
const cap = (s) => String(s || '').trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/* numbers: "300", "2.5", "1,000", "10k", "three hundred", "teen sau", "do lakh", "तीन सौ" */
const UNITS = {
  zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, bees: 20, pachaas: 50, pachas: 50,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20, 'पचास': 50,
  half: 0.5, aadha: 0.5, 'आधा': 0.5, dedh: 1.5, dhai: 2.5,
};
const SCALES = {
  hundred: 100, sau: 100, 'सौ': 100, thousand: 1e3, hazaar: 1e3, hazar: 1e3, 'हज़ार': 1e3, 'हजार': 1e3, k: 1e3,
  lakh: 1e5, lac: 1e5, 'लाख': 1e5, million: 1e6, mn: 1e6, m: 1e6, crore: 1e7, cr: 1e7, 'करोड़': 1e7, billion: 1e9, bn: 1e9, b: 1e9,
};
const NUMWORD = Object.keys(UNITS).filter((w) => w.length > 1 || /\d/.test(w)).join('|');
const SCALEWORD = Object.keys(SCALES).filter((w) => w.length > 2).join('|');
const NUM_SRC = `(?:\\d[\\d,]*(?:\\.\\d+)?|${NUMWORD})(?:[\\s-]+(?:${NUMWORD}|${SCALEWORD}))*`;
export function toNumber(s) {
  const toks = String(s).toLowerCase().replace(/,/g, '').split(/[\s-]+/).filter(Boolean);
  let total = 0, cur = 0, seen = false;
  for (const t of toks) {
    if (/^\d+(\.\d+)?$/.test(t)) { cur += parseFloat(t); seen = true; }
    else if (t in UNITS) { cur += UNITS[t]; seen = true; }
    else if (t in SCALES) { cur = (cur || 1) * SCALES[t]; if (SCALES[t] >= 1e3) { total += cur; cur = 0; } seen = true; }
  }
  return seen ? total + cur : null;
}

/* ------------------------------------------------------------------ directions lexicon */
const LEFT = `lefts?|baaye|baye|baayen|bayen|baaen|baen|baain|bain|baayi|bayi|baayein|ulta|बाएं|बाएँ|बायें|बाये|बाईं|बाएँ|बायीं|लेफ्ट`;
const RIGHT = `rights?|daaye|daye|daayen|dayen|daaen|daen|daain|dain|daayi|dayi|daayein|dahine|dahina|दाएं|दाएँ|दायें|दाये|दाईं|दायीं|राइट`;
const STRAIGHT = `straight(?:\\s+ahead)?|keep going|go ahead|carry on|continue|seedha|sidha|seedhe|sidhe|aage|सीधा|सीधे|आगे`;
const UTURN = `u-?\\s?turn|यू टर्न`;
const COUNTW = `two|three|four|2|3|4|do|teen|char|दो|तीन|चार`;
const DIST_UNIT = `km|kms|kilometers?|kilometres?|kilometer|m|mtrs?|meters?|metres?|feet|ft|yards?|minutes?|mins?|मीटर|किलोमीटर|कदम|steps`;
const STREET_TAIL = `road|rd|street|st|main|cross|avenue|ave|lane|marg|highway|circle|boulevard|blvd|block|sector|sadak|gali|chowk|सड़क|रोड|मार्ग|गली|चौक|मेन|क्रॉस`;
const ORD = `\\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|pehli|doosri|dusri|teesri|tisri|पहली|दूसरी|तीसरी|चौथी`;
const LANDMARK = `shop|store|showroom|temple|mandir|church|mosque|masjid|gurudwara|signal|traffic light|lights|petrol pump|gas station|pump|school|college|hospital|clinic|bank|atm|park|garden|mall|market|bus stop|bus stand|metro(?: station)?|station|bridge|flyover|junction|roundabout|tree|building|apartment|tower|gate|bakery|pharmacy|medical|restaurant|hotel|dhaba|bar|pub|office|statue|lake|ground|stadium|hall|theatre|theater|cinema|post office|police station|dukaan|dukan|mandir|दुकान|मंदिर|मस्जिद|स्कूल|अस्पताल|पार्क|पुल|सिग्नल|पेड़|बिल्डिंग`;
const DESTISH = `cafe|café|coffee shop|restaurant|home|house|office|hotel|airport|ghar|घर|कैफ़े|कैफे|ऑफिस`;
const PLACE = `cafe|café|coffee shop|restaurant|home|house|office|hotel|station|airport|school|college|mall|clinic|hospital|ghar|घर|कैफ़े|कैफे|ऑफिस|${LANDMARK}`;
const COLOR = `white|black|red|blue|green|yellow|orange|pink|purple|brown|grey|gray|big|small|large|tall|old|new|corner|safed|kaala|kala|laal|lal|neela|hara|peela|bada|badi|chhota|chhoti|सफ़ेद|सफेद|काला|लाल|नीला|हरा|पीला|बड़ा|बड़ी|छोटा|छोटी`;

const RE_TURN = rx(`(?:${W(COUNTW)}\\s+(?:more\\s+|aur\\s+|और\\s+)?)?(?:${W('sharp|slight|hard|halka')}\\s+)?${W(`${LEFT}|${RIGHT}|${UTURN}`)}`);
const RE_FALSE_TURN = rx(`${W('right')}\\s+(?:now|away|here|there|then|so|guys)${E}|${W("all|that's|thats|you're|youre|is that|exactly|okay|ok")}\\s+right${E}|${W('right')}\\s*\\?|${W('nothing|i|we|he|she|they|is|was|anything')}\\s+left${E}|${W('left')}\\s+(?:over|with|behind)${E}|${W('right')}\\s+(?:to|of)\\s+(?:be|the)${E}|${W('left')}\\s+(?:wing|hand side of the)${E}`);
const RE_STRAIGHT = rx(W(STRAIGHT));
const RE_DIST = rx(`${B}(${NUM_SRC})\\s*(${DIST_UNIT})${E}(?!\\s+(?:road|rd|street|marg|ring road))`);
const RE_STREET = rx(`(?:${W('on|onto|into|in|at|down|along|up|from')}\\s+(?:the\\s+)?|^|(?<=[\\s,]))((?:${ORD}|\\d+|[\\p{Lu}][\\p{L}\\p{M}.]*)(?:\\s+[\\p{L}\\p{M}\\d.]+){0,2}?\\s+(?:${STREET_TAIL})(?:\\s+(?:road|rd|street))?)${E}`);
const RE_LANDMARK = rx(`(?:${W('a|an|the|ek|one')}\\s+)?((?:(?:${COLOR})(?:\\s+(?:colou?r(?:ed)?|rang\\s+ki|rang\\s+ka|wala|wali|वाला|वाली|रंग\\s+की|रंग\\s+का))?\\s+){0,2}(?:${LANDMARK}))${E}`);
const RE_DEST = rx(`(?:${W("you(?:'ll|\\s+will)?\\s+(?:find|reach|get\\s+to|arrive\\s+at|see)|you\\s+reach|reach|arrive\\s+at|destination\\s+is|that's|there's|is\\s+the")}\\s+(?:the\\s+|a\\s+|an\\s+|my\\s+|our\\s+)?((?:[\\p{L}\\p{M}]+\\s+){0,2}?(?:${PLACE}))${E})|((?:${PLACE}))\\s+${W('milega|milegi|mil\\s+jayega|mil\\s+jaayega|aa\\s+jayega|pahunch\\s+jaoge|मिलेगा|मिलेगी|मिल\\s+जाएगा|आ\\s+जाएगा|पहुँच\\s+जाओगे|पहुंच\\s+जाओगे')}`);
const RE_FROMTO = rx(`${W('from')}\\s+(?:my\\s+|the\\s+|our\\s+|a\\s+)?([\\p{L}\\p{M}]+(?:\\s+[\\p{L}\\p{M}]+)?)\\s+to\\s+(?:my\\s+|the\\s+|a\\s+|an\\s+|our\\s+)?([\\p{L}\\p{M}]+(?:\\s+[\\p{L}\\p{M}]+)?)|([\\p{L}\\p{M}]+)\\s+(?:se|से)\\s+([\\p{L}\\p{M}]+)\\s+(?:tak|तक)`, 'iu');
const RE_SIDE = rx(`on\\s+(?:your|the)\\s+(left|right)|(left|right)\\s+(?:side|hand)|(baaye|daaye|बाएं|दाएं)\\s+(?:taraf|तरफ)`, 'iu');
const isLeft = (w) => /^(l|ba|बा|ले|ul)/i.test(w);
const ROUTE_WORDS = rx(W(`directions?|route|way to|how to get|how to reach|rasta|raasta|रास्ता|turn|mudo|mudna|mud|मुड़|मोड़|signal|junction|cross|block|blocks`));

function cleanPlace(s) {
  return cap(squash(String(s || '').replace(/\b(colou?r(ed)?|rang ki|rang ka|wala|wali|वाला|वाली)\b/gi, '').replace(/^(the|a|an|my|our|one|ek)\s+/i, '')));
}

export function parseDirections(text) {
  const t = squash(text);
  const ev = [];
  const blocked = [];
  for (const m of t.matchAll(RE_FALSE_TURN)) blocked.push([m.index, m.index + m[0].length]);
  const inBlocked = (i) => blocked.some(([a, b]) => i >= a && i < b);
  for (const m of t.matchAll(RE_TURN)) {
    const w = m[0].trim(); if (inBlocked(m.index + m[0].search(/\S+$/u))) continue;
    const last = w.split(/\s+/).pop();
    const n = toNumber(w.split(/\s+/)[0]) || 1;
    const side = /u.?\s?turn|यू/i.test(w) ? 'U' : (new RegExp(`^(?:${LEFT})$`, 'iu').test(last) ? 'L' : 'R');
    ev.push({ i: m.index, end: m.index + m[0].length, type: 'turn', side, n: Math.min(4, Math.max(1, n)), raw: w });
  }
  for (const m of t.matchAll(RE_STRAIGHT)) ev.push({ i: m.index, end: m.index + m[0].length, type: 'straight' });
  for (const m of t.matchAll(RE_DIST)) {
    let v = toNumber(m[1]); if (v == null) continue;
    const u = m[2].toLowerCase();
    let meters = v, label;
    if (/^k|किलो/.test(u)) { meters = v * 1000; label = `${+v.toFixed(2)} km`; }
    else if (/^(feet|ft)/.test(u)) { meters = v * 0.3048; label = `${v} ft`; }
    else if (/^yard/.test(u)) { meters = v * 0.9144; label = `${v} yd`; }
    else if (/^min/.test(u)) { meters = v * 80; label = `${v} min`; }
    else if (/^(steps|कदम)/.test(u)) { meters = v * 0.75; label = `${v} steps`; }
    else label = `${v} m`;
    ev.push({ i: m.index, end: m.index + m[0].length, type: 'dist', meters, label });
  }
  for (const m of t.matchAll(RE_STREET)) {
    let nm = m[1], was; do { was = nm; nm = nm.replace(/^(?:\S+\s+)*?(?:on|onto|into|at|down|along|up|from|phir|fir|then|and|par|pe|take|lefts?|rights?)\s+(?=\S+\s+\S)/i, ''); } while (nm !== was);
    const name = cap(nm.replace(/\b(\d+)(st|nd|rd|th)\b/gi, (a, d, s) => d + s.toLowerCase()).replace(/\b\p{Ll}/gu, (c) => c.toUpperCase()));
    const k = m.index + m[0].indexOf(m[1]);
    const after = t.slice(k + m[1].length, k + m[1].length + 8);
    ev.push({ i: k, end: k + m[1].length, type: 'street', name, before: /^\s*(pe|par|पर|पे|se)\b/i.test(after) });
  }
  const destSpans = [];
  for (const m of t.matchAll(RE_DEST)) {
    const name = cleanPlace(m[1] || m[2]);
    const see = /\bsee\b/i.test(m[0]);
    ev.push({ i: m.index, end: m.index + m[0].length, type: 'dest', name, see }); destSpans.push([m.index, m.index + m[0].length]);
  }
  for (const m of t.matchAll(RE_LANDMARK)) {
    const k = m.index; if (destSpans.some(([a, b]) => k >= a && k < b)) continue;
    // a landmark noun that is really part of a street name ("Bus Stand road") is skipped
    if (ev.some((e) => e.type === 'street' && k >= e.i && k < e.end)) continue;
    const tail = t.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const sm = tail.match(RE_SIDE);
    const side = sm && sm.index < 4 ? (isLeft(sm[1] || sm[2] || sm[3]) ? 'L' : 'R') : null;
    ev.push({ i: k, end: k + m[0].length, type: 'mark', name: cleanPlace(m[1]), side });
  }
  ev.sort((a, b) => a.i - b.i || (a.type === 'street') - (b.type === 'street'));

  let from = null, to = null;
  const ft = t.match(RE_FROMTO);
  if (ft) { from = cleanPlace(ft[1] || ft[3]); to = cleanPlace(ft[2] || ft[4]); }
  if (from && /^(here|there)$/i.test(from)) from = null;

  // turtle program
  const legs = [];
  let heading = 0;                                   // 0 = up, 90 = right
  const leg = () => legs[legs.length - 1];
  const newLeg = (h, src) => { legs.push({ id: `leg${legs.length}`, heading: h, len: null, lenLabel: null, street: null, marks: [], src }); return leg(); };
  let dest = null;
  for (let k = 0; k < ev.length; k++) {
    const e = ev[k], prev = ev[k - 1];
    if (e.type === 'straight') {
      if (!legs.length) newLeg(heading, 'straight');
      else if (leg().marks.length && !(prev && prev.type === 'dist' && e.i - prev.end < 14)) newLeg(heading, 'straight');
    } else if (e.type === 'turn') {
      if (!legs.length) newLeg(heading, 'start');
      for (let r = 0; r < e.n; r++) {
        heading = (heading + (e.side === 'L' ? -90 : e.side === 'R' ? 90 : 180) + 360) % 360;
        const l = newLeg(heading, 'turn'); l.turn = e.side;
      }
    } else if (e.type === 'dist') {
      if (!legs.length) newLeg(heading, 'dist');
      if (leg().len != null) newLeg(heading, 'dist');
      leg().len = e.meters; leg().lenLabel = e.label;
    } else if (e.type === 'street') {
      // "left on 3rd Main" names the leg the turn created; "4th Main pe right" names the next one
      if (e.before) { const nx = ev.slice(k + 1).find((x) => x.type === 'turn'); if (nx && nx.i - e.end < 30) { nx.street = e.name; continue; } }
      if (legs.length && !leg().street) leg().street = e.name;
      else if (!legs.length) { newLeg(heading, 'street').street = e.name; }
    } else if (e.type === 'mark') {
      if (!legs.length) newLeg(heading, 'mark');
      if (to && e.name.toLowerCase() === to.toLowerCase()) { dest = { name: e.name, leg: legs.length - 1 }; continue; }
      leg().marks.push({ id: `${leg().id}m${leg().marks.length}`, name: e.name, side: e.side });
    } else if (e.type === 'dest') {
      if (!legs.length) continue;
      // "you'll see a white shop" is a landmark; "you'll see the cafe" (the place we're going) is the pin
      if (e.see && !(to && e.name.toLowerCase().includes(to.toLowerCase())) && !new RegExp(`(?:${DESTISH})$`, 'iu').test(e.name)) { leg().marks.push({ id: `${leg().id}m${leg().marks.length}`, name: e.name, side: null }); continue; }
      dest = { name: e.name, leg: legs.length - 1 };
    }
    if (e.type === 'turn' && e.street) leg().street = e.street;
  }
  if (dest && to && dest.name.toLowerCase().includes(to.toLowerCase())) dest.name = to;
  return { kind: 'directions', from: from || 'Start', to, legs, dest };
}

/* ------------------------------------------------------------------ generic clause tools */
const PRONOUN_MODAL = rx(`^(?:(?:and|so|but|also|toh|aur|और|तो)\\s+)*(?:(?:you|we|i|they|one|it|he|she|aap|hum|tum|आप|हम)\\s+)?(?:(?:have to|has to|need to|needs to|should|must|will|can|would|gotta|just|then|actually|basically|will be|are going to|is going to|go and)\\s+)*`, 'iu');
const STEP_MARK = `first(?:ly)?|second(?:ly)?|third(?:ly)?|then|next|after that|afterwards|finally|lastly|and then|step (?:one|two|three|four|five|\\d+)|to start|start by|begin by|once (?:that's|that is) done|pehle|phir|fir|uske baad|iske baad|aakhir mein|akhir me|ant mein|पहले|फिर|उसके बाद|इसके बाद|आखिर में|अंत में`;
const RE_STEP = rx(W(STEP_MARK));
export function phrase(s, max = 6) {
  let p = squash(String(s || '').replace(/[“”"()]/g, '').replace(/^[\s,.;:–—-]+|[\s,.;:–—-]+$/g, ''));
  p = p.split(/\s*[,;:]\s*(?=\S)/)[0].replace(PRONOUN_MODAL, '');
  p = p.replace(/^(?:to|the|a|an|is|are|that|which|it)\s+/i, '');
  const w = p.split(/\s+/).filter(Boolean);
  if (!w.length) return '';
  const cut = w.slice(0, max).join(' ').replace(/[,;:]+$/, '').replace(/\s+(?:and|the|a|an|to|of|for|with|in|on|ki|ka|ke|ko|se|में|की|का|के)$/, '');
  return cap(cut) + (w.length > max ? '…' : '');
}

export function parseProcess(text) {
  const t = squash(text);
  const parts = t.split(RE_STEP);
  const steps = [];
  const marks = [...t.matchAll(RE_STEP)];
  // text before the first marker is the title if it states a goal ("how to make tea")
  let title = null;
  const head = parts[0] && parts[0].match(/(?:how (?:to|do you|we)|process (?:of|for)|steps? (?:to|for))\s+(.{3,60}?)(?:[,.:]|$)/i);
  if (head) title = cap(head[1]);
  for (let i = 1; i < parts.length; i++) {
    for (const piece of parts[i].split(/[.;]|,\s*(?=and\s)/)) {
      const p = phrase(piece);
      if (p && p.length > 1) { steps.push({ id: `n${steps.length}`, label: p, mark: marks[i - 1] && marks[i - 1][0] }); break; }
    }
  }
  return { kind: 'process', title, steps };
}

/* ------------------------------------------------------------------ timeline */
const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
const RE_WHEN = rx(`${W(`(?:in\\s+|by\\s+|since\\s+|around\\s+)?(?:(?:${MONTHS})\\s+)?(?:19|20)\\d{2}|q[1-4]\\s+(?:19|20)\\d{2}|last year|this year|next year|today|right now|now|currently|in\\s+(?:${NUM_SRC})\\s+years?|(?:${NUM_SRC})\\s+years?\\s+ago|pichle saal|is saal|agle saal|aaj|ab|पिछले साल|इस साल|अगले साल|आज|अब`)}`);
export function parseTimeline(text, now = new Date().getFullYear()) {
  const t = squash(text);
  const hits = [...t.matchAll(RE_WHEN)];
  const events = [];
  for (let i = 0; i < hits.length; i++) {
    const m = hits[i], s = m[0].toLowerCase();
    let year = null, label = m[0].replace(/^(in|by|since|around)\s+/i, '');
    const y = s.match(/(19|20)\d{2}/);
    if (y) year = +y[0];
    else if (/last year|pichle|पिछले/.test(s)) year = now - 1;
    else if (/next year|agle|अगले/.test(s)) year = now + 1;
    else if (/this year|is saal|इस साल/.test(s)) year = now;
    else if (/ago/.test(s)) year = now - (toNumber(s.replace(/years?\s+ago/, '')) || 0);
    else if (/^in\s/.test(s)) year = now + (toNumber(s.replace(/^in\s+|\s+years?$/g, '')) || 0);
    else year = now;
    if (!y) label = String(year) + (/^(today|now|right now|currently|aaj|ab|आज|अब)$/.test(s) ? ' · now' : '');
    if (/q[1-4]/i.test(s)) year += (+s.match(/q([1-4])/i)[1] - 1) / 4;
    const mo = s.match(new RegExp(MONTHS, 'i')); if (mo && y) year += (MONTHS.split('|').indexOf(mo[0].toLowerCase()) % 12) / 12;
    const before = t.slice(i ? hits[i - 1].index + hits[i - 1][0].length : 0, m.index);
    const after = t.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : t.length);
    let what = phrase(after.replace(/^\s*[,:-]?\s*/, ''), 5);
    if (!what || what.length < 3) what = phrase(before.split(/[.,;]/).pop(), 5);
    events.push({ id: `n${events.length}`, year, label: cap(label), what });
  }
  return { kind: 'timeline', events };
}

/* ------------------------------------------------------------------ comparison */
const RE_VS = rx(`([\\p{L}\\p{M}\\d][\\p{L}\\p{M}\\d\\s.]{0,30}?)\\s+(?:vs\\.?|versus|or|v/s|बनाम|ya)\\s+([\\p{L}\\p{M}\\d][\\p{L}\\p{M}\\d\\s.]{0,30}?)(?=[,.;:?]|$|\\s+(?:is|are|which|kaun|—))`, 'iu');
const RE_UNLIKE = rx(`${W('unlike|compared to|compared with|as opposed to|instead of|ke mukable|ke muqable|की तुलना में|के मुकाबले')}\\s+([\\p{L}\\p{M}\\d][\\p{L}\\p{M}\\d\\s.]{0,30}?)\\s*[,]\\s*([\\p{L}\\p{M}]+(?:\\s+[\\p{L}\\p{M}]+)?)`, 'iu');
const RE_THAN = rx(`([\\p{L}\\p{M}\\d]+(?:\\s+[\\p{L}\\p{M}\\d]+)?)\\s+(?:is|are|was|feels|runs|gets)\\s+((?:much\\s+|way\\s+|\\d+x\\s+)?(?:[\\p{L}\\p{M}]+er|more\\s+[\\p{L}\\p{M}]+|less\\s+[\\p{L}\\p{M}]+|better|worse))\\s+than\\s+([\\p{L}\\p{M}\\d]+(?:\\s+[\\p{L}\\p{M}\\d]+)?)`);
const NEG = /^(?:much\s+|way\s+)?(?:slower|worse|costlier|pricier|harder|heavier|weaker|riskier|older|bigger|more\s+(?:expensive|complex|complicated|difficult|painful)|less\s+(?:accurate|reliable|secure|private))$/i;
const VERBISH = /^(?:is|are|was|were|has|have|had|runs?|works?|needs?|uses?|costs?|takes?|gives?|does|do|can|will|gets?|feels?|makes?|lets?|keeps?|requires?|only|just|also|chalta|hai|हैं|है)$/i;
const entity = (s) => {
  const w = squash(s).replace(/^(?:the|a|an|our|their|so|and|but)\s+/i, '').split(/\s+/);
  const out = []; for (const x of w) { if (VERBISH.test(x) || out.length >= 3) break; out.push(x); }
  return cap(out.join(' '));
};
export function parseComparison(text) {
  const t = squash(text);
  let a = null, b = null; const rows = [];
  let m;
  if ((m = t.match(RE_UNLIKE))) { a = entity(m[1]); b = entity(m[2] + ' ' + t.slice(m.index + m[0].length, m.index + m[0].length + 40)); }
  else if ((m = t.match(RE_VS))) { a = entity(m[1].split(/\s+/).slice(-3).join(' ')); b = entity(m[2]); }
  RE_THAN.lastIndex = 0;
  if (!a) { const th = RE_THAN.exec(t); RE_THAN.lastIndex = 0; if (th) { a = entity(th[1]); b = entity(th[3]); } }
  if (!a || !b) return { kind: 'comparison', a: a || '', b: b || '', rows };
  const key = (n) => n.toLowerCase().split(/\s+/)[0];
  const ka = key(a), kb = key(b);
  const sideOf = (s) => {
    const sl = s.toLowerCase().trim();
    const ia = sl.indexOf(ka), ib = sl.indexOf(kb);
    if (/^(?:we|our|us|hum|hamara|हम|हमारा)\b/i.test(sl)) return 'b';
    if (ia < 0 && ib < 0) return null;
    if (ia < 0) return 'b'; if (ib < 0) return 'a';
    return ia < ib ? 'a' : 'b';           // the subject (mentioned first) owns the attribute
  };
  const put = (side, label, good) => {
    if (!label || label.length < 3) return;
    const free = rows.find((r) => !r[side]);
    const cell = { text: label, good };
    if (free) free[side] = cell; else rows.push({ id: `r${rows.length}`, a: side === 'a' ? cell : null, b: side === 'b' ? cell : null });
  };
  const clauses = t.split(/[.;:]|,|\b(?:but|whereas|while|however|lekin|jabki|लेकिन|जबकि)\b/i);
  for (const c of clauses) {
    if (!c.trim()) continue;
    if (/^\s*(?:unlike|compared|as opposed|instead of)\b|\s(?:vs\.?|versus|v\/s)\s|के मुकाबले|की तुलना/i.test(c)) continue;
    const th = c.match(/^(.*?)\s+(?:is|are|was|feels|runs|gets)\s+((?:much\s+|way\s+|\d+x\s+)?(?:[\p{L}]+er|more\s+[\p{L}]+|less\s+[\p{L}]+|better|worse))\s+than\s+(.+)$/iu);
    const side = sideOf(c); if (!side) continue;
    if (th) { put(side, cap(th[2]), !NEG.test(th[2])); continue; }
    let attr = c;
    for (const n of [a, b]) attr = attr.replace(new RegExp(`^\\s*(?:the\\s+)?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'), '').replace(new RegExp(`^\\s*${n.split(/\s+/)[0]}\\s+\\S+`, 'i'), '');
    put(side, phrase(attr, 5), null);
  }
  return { kind: 'comparison', a, b, rows: rows.slice(0, 6) };
}

/* ------------------------------------------------------------------ quantities and growth */
const RE_QTY = rx(`(?:(₹|\\$|rs\\.?|inr|usd)\\s*)?${B}(${NUM_SRC})\\s*(%|percent|x|times|guna|गुना)?(?:\\s+(${SCALEWORD}))?(?:\\s+(users?|customers?|people|students?|downloads?|orders?|schools?|cities|stores?|crore|rupees?|dollars?|units?|members?|log|लोग|यूज़र|ग्राहक))?${E}`);
export function parseGrowth(text) {
  const t = squash(text);
  const vals = [];
  for (const m of t.matchAll(RE_QTY)) {
    const raw = m[0].trim();
    let v = toNumber(m[2] + (m[4] ? ' ' + m[4] : '')); if (v == null) continue;
    if (/^(19|20)\d{2}$/.test(m[2]) && !m[1] && !m[3] && !m[5]) continue;          // a year, not a quantity
    if (!m[1] && !m[3] && !m[4] && !m[5] && v < 2 && !/\d/.test(m[2])) continue;   // "one", "a"
    const mult = m[3] && /x|times|guna|गुना/i.test(m[3]);
    const pre = t.slice(Math.max(0, m.index - 40), m.index);
    const post = t.slice(m.index + m[0].length, m.index + m[0].length + 14);
    const yr = post.match(/^\s*(?:in|for|by|mein|में)\s+((?:19|20)\d{2})/i) ? [post.match(/(19|20)\d{2}/)[0]] : pre.match(/(19|20)\d{2}(?!.*(19|20)\d{2})/);
    const prev = t.slice(Math.max(0, m.index - 25), m.index).split(/\s+/).filter(Boolean).slice(-2).join(' ');
    vals.push({ id: `q${vals.length}`, v, raw: raw.replace(/\s+/g, ' '), mult: !!mult, pct: /%|percent/i.test(m[3] || ''), unit: (m[5] || '').toLowerCase().replace(/s$/, ''), cur: m[1] || '', when: yr ? yr[0] : null, ctx: prev, noun: (t.slice(m.index + m[0].length).match(/^\s+(\p{L}{3,})/u)?.[1] || '').replace(/^(?:and|the|then|now|per|for|from|with|last|this|every|over|within|today|months?|years?)$/i, '') });
  }
  const series = vals.filter((x) => !x.mult && !x.pct);
  const fromTo = /\bfrom\b[^.]{0,40}\bto\b|\bse\b[^.]{0,30}\b(tak|ho gaye|ho gya|ho gaya)\b|से[^.]{0,30}(तक|हो गए)/i.test(t);
  const growth = series.length >= 2 && (fromTo || /\b(grew|growth|increased|rose|went up|jumped|doubled|tripled|scaled|badh|बढ़)/i.test(t));
  const factor = growth ? series[series.length - 1].v / (series[0].v || 1) : null;
  const multQ = vals.find((x) => x.mult);
  return { kind: 'growth', values: series, growth, factor: factor || (multQ ? multQ.v : null), pct: vals.filter((x) => x.pct) };
}

/* ------------------------------------------------------------------ hierarchy */
const RE_HAS = rx(`([\\p{L}\\p{M}\\d][\\p{L}\\p{M}\\d\\s]{0,30}?)\\s+(?:has|have|contains|consists of|is made (?:up )?of|is divided into|is split into|includes|comprises|breaks down into|can be divided into|is organi[sz]ed into|mein|में)\\s+(?:(?:${NUM_SRC})\\s+(?:main\\s+|key\\s+)?(?:parts?|types?|kinds?|layers?|teams?|pieces?|components?|categories|branches|departments|levels|groups|modules|hisse|हिस्से)\\s*(?:[:,—-]|namely|which are|ki|:)?\\s*)?([^.]{2,200})`);
const RE_UNDER = rx(`${W('under|inside|within|in')}\\s+(?:the\\s+)?([\\p{L}\\p{M}\\d][\\p{L}\\p{M}\\d\\s]{0,20}?)\\s*[,]?\\s*(?:there (?:is|are)|we have|you have|you'?ll find|hai|hain|है|हैं)\\s+([^.]{2,160})`);
const listItems = (s) => squash(s).split(/\s*(?:,|;|\band\b|\baur\b|और|\bplus\b|\bas well as\b)\s*/i).map((x) => phrase(x, 4)).filter((x) => x && x.length > 1).slice(0, 7);
export function parseHierarchy(text) {
  const t = squash(text);
  const nodes = new Map(); const kids = new Map();
  let root = null;
  const add = (p, c) => {
    const pk = p.toLowerCase(), ck = c.toLowerCase(); if (pk === ck) return;
    if (!nodes.has(pk)) nodes.set(pk, p); if (!nodes.has(ck)) nodes.set(ck, c);
    if (!kids.has(pk)) kids.set(pk, []); if (!kids.get(pk).includes(ck)) kids.get(pk).push(ck);
  };
  for (const m of t.matchAll(RE_HAS)) {
    const p = phrase(m[1].split(/[,.]/).pop(), 3); if (!p) continue;
    if (!root) root = p.toLowerCase();
    for (const c of listItems(m[2])) add(p, c);
  }
  for (const m of t.matchAll(RE_UNDER)) { const p = phrase(m[1], 3); for (const c of listItems(m[2])) add(p, c); }
  if (!root) return { kind: 'hierarchy', root: null };
  const build = (k, d = 0, seen = new Set()) => { seen.add(k); return { id: `h_${k.replace(/\W+/g, '_')}`, label: nodes.get(k), children: d > 3 ? [] : (kids.get(k) || []).filter((c) => !seen.has(c)).map((c) => build(c, d + 1, seen)) }; };
  // attach orphan subtrees (their parent appears as a child somewhere) automatically via the map
  return { kind: 'hierarchy', root: build(root) };
}

/* ------------------------------------------------------------------ cause and effect, cycle */
const FWD = `so that|so|therefore|thus|hence|which (?:leads|led) to|which means|which causes|which results in|leads to|led to|results in|resulting in|causes|caused|that's why|as a result|which makes|which brings|which gives|and that drives|drives|isliye|toh|jisse|jis se|is wajah se|इसलिए|जिससे|जिस से|इस वजह से|तो`;
const BACK = `because(?: of)?|since|due to|as|kyunki|kyonki|ki wajah se|ke karan|क्योंकि|की वजह से|के कारण`;
const RE_FWD = rx(W(FWD)), RE_BACK = rx(W(BACK));
const RE_CYCLE = rx(W(`cycle|loop|flywheel|repeats?|repeat itself|and again|over and over|back to (?:the )?(?:start|beginning|step one|square one)|starts? again|all over again|and so on|vicious circle|virtuous circle|chakra|chakkar|phir se|dobara|फिर से|दोबारा|चक्र|चक्कर`));
export function parseChain(text, kind = 'cause') {
  const t = squash(text);
  // tokenise into clauses, then order them: "A because B" → B → A; "A so B" → A → B
  const toks = t.split(rx(`(${W(FWD)}|${W(BACK)}|${W(STEP_MARK)}|[.;])`)).map((x) => x && x.trim()).filter(Boolean);
  const items = [];
  let pendingBack = null, lastCon = null;
  const whole = (re, tok) => { re.lastIndex = 0; const m = tok.match(re); re.lastIndex = 0; return m && m[0].length === tok.length; };
  for (const tok of toks) {
    if (whole(RE_FWD, tok)) { lastCon = tok.toLowerCase(); continue; }
    if (whole(RE_BACK, tok)) { pendingBack = true; lastCon = tok.toLowerCase(); continue; }
    if (/^[.;]$/.test(tok) || whole(RE_STEP, tok)) { lastCon = null; continue; }
    const p = phrase(tok.replace(RE_CYCLE, ''), 5); if (!p || p.length < 2) continue;
    if (pendingBack && items.length) {
      // "A because B": B goes in front of A
      const eff = items[items.length - 1];
      items.splice(items.length - 1, 0, { label: p, con: eff.con }); eff.con = '';
      pendingBack = null; lastCon = null; continue;
    }
    items.push({ label: p, con: lastCon && !/^(then|phir|fir|फिर)$/.test(lastCon) ? lastCon : '' }); lastCon = null;
  }
  const list = items.slice(0, 8);
  const nodes = list.map((x, i) => ({ id: `n${i}`, label: x.label }));
  const links = list.slice(1).map((x, i) => ({ from: `n${i}`, to: `n${i + 1}`, label: x.con }));
  const closed = kind === 'cycle' && nodes.length >= 3;
  if (closed) links.push({ from: nodes[nodes.length - 1].id, to: nodes[0].id, label: '', close: true });
  return { kind, nodes, links, closed };
}

/* ------------------------------------------------------------------ detection */
function realTurns(t) { // turns minus "right now", "that's right", "nothing left"…
  const blocked = [...t.matchAll(RE_FALSE_TURN)].map((m) => [m.index, m.index + m[0].length]);
  return [...t.matchAll(RE_TURN)].filter((m) => { const i = m.index + m[0].search(/\S+$/u); return !blocked.some(([a, b]) => i >= a && i < b); }).length;
}
const C = (src) => rx(W(src));
const CUE = {
  directions: [[realTurns, 2], [RE_STRAIGHT, 1.2], [RE_DIST, 1.2], [ROUTE_WORDS, 1.5], [rx(`(?:${STREET_TAIL})${E}`), 1], [C('directions|rasta|raasta|रास्ता'), 3]],
  process: [[RE_STEP, 1.2], [C('steps?|process|how to|procedure|recipe|workflow|pipeline|tarika|तरीका'), 1.5]],
  timeline: [[RE_WHEN, 1.3], [C('timeline|history|founded|started in|launched|roadmap|journey|by then|milestone'), 1.5]],
  comparison: [[C('vs\\.?|versus|unlike|compared|comparison|whereas|better than|worse than|instead of|on the other hand|difference|mukable|muqable|तुलना|मुकाबले|बनाम'), 2.2], [rx(`[\\p{L}\\p{M}]+er\\s+than${E}`), 2]],
  growth: [[RE_QTY, 0.9], [C('grew|growth|increased|doubled|tripled|went up|jumped|scaled|revenue|users|from .{1,20} to|badh|बढ़|गुना|percent|crore|lakh'), 1.2]],
  hierarchy: [[RE_HAS, 2], [RE_UNDER, 2], [C('consists of|made up of|made of|divided into|split into|types of|kinds of|categories|comprises|includes|is organi[sz]ed|parts?|layers|branches|departments|under (?:that|it|this)|hisse|प्रकार|हिस्से'), 2],
    // "has three teams, sales, product and operations": a count, a kind of part, then the parts
    [(t) => (/\b(?:has|have)\s+(?:two|three|four|five|six|[2-6])\s+(?:\S+\s+)?(?:teams|parts|layers|departments|divisions|products|branches|verticals|pillars|units|modules|groups)\b.{6,}\band\b/i.test(t) ? 1 : 0), 1.5]],
  cause: [[RE_FWD, 1.1], [RE_BACK, 1.3], [C('cause|effect|leads to|results in|consequence|impact|wajah|karan|वजह|कारण'), 1.6]],
  cycle: [[RE_CYCLE, 4]],
};
// cheap structural checks so a single stray word doesn't flip the kind
const GATE = {
  directions: (t) => { const n = realTurns(t); return n >= 1 && (n + count(RE_STRAIGHT, t) >= 2 || count(RE_DIST, t) >= 1); },
  process: (t) => count(RE_STEP, t) >= 2,
  timeline: (t) => count(RE_WHEN, t) >= 2,
  comparison: (t) => RE_VS.test(t) || RE_UNLIKE.test(t) || RE_THAN.test(t) || /\b(whereas|on the other hand)\b/i.test(t),
  growth: (t) => [...t.matchAll(RE_QTY)].filter((m) => !/^(19|20)\d{2}$/.test(m[2]) && /\d|hundred|thousand|lakh|crore|million|sau|hazaar/i.test(m[0])).length >= 2,
  hierarchy: (t) => RE_HAS.test(t) && /,|\band\b|\baur\b|और/.test(t),
  cause: (t) => count(RE_FWD, t) + count(RE_BACK, t) >= 1 && t.split(/\s+/).length > 6,
  cycle: (t) => count(RE_CYCLE, t) >= 1 && (count(RE_STEP, t) + count(RE_FWD, t)) >= 2,
};
export const KINDS = Object.keys(CUE);
export function detect(text, prior = null) {
  const t = squash(text);
  const scores = {};
  for (const k of KINDS) {
    let s = 0; for (const [re, w] of CUE[k]) { if (typeof re === 'function') { s += re(t) * w; continue; } re.lastIndex = 0; s += count(re, t) * w; }
    for (const re of [RE_VS, RE_UNLIKE, RE_THAN, RE_HAS]) re.lastIndex = 0;
    if (!GATE[k](t)) s *= 0.25;
    for (const re of [RE_VS, RE_UNLIKE, RE_THAN, RE_HAS]) re.lastIndex = 0;
    if (prior && prior[k]) s += prior[k];
    scores[k] = +s.toFixed(2);
  }
  // a loop is a process or a causal chain that comes back round: it wins whenever it gates
  if (GATE.cycle(t)) scores.cycle += Math.max(scores.process, scores.cause) * 0.5;
  // directions vocabulary is very specific; "right" alone shouldn't steal a comparison
  let kind = null, score = 0;
  for (const k of KINDS) if (scores[k] > score) { kind = k; score = scores[k]; }
  return { kind: score >= 3 ? kind : null, score, scores };
}

export function parse(kind, text) {
  switch (kind) {
    case 'directions': return parseDirections(text);
    case 'process': return parseProcess(text);
    case 'timeline': return parseTimeline(text);
    case 'comparison': return parseComparison(text);
    case 'growth': return parseGrowth(text);
    case 'hierarchy': return parseHierarchy(text);
    case 'cause': return parseChain(text, 'cause');
    case 'cycle': { const m = parseChain(text, 'cycle'); m.closed = true; if (m.nodes.length >= 3 && !m.links.some((l) => l.close)) m.links.push({ from: m.nodes[m.nodes.length - 1].id, to: 'n0', label: '', close: true }); return m; }
    default: return null;
  }
}
