// lang.js: turning a spoken sentence into the few words worth showing. Pure functions, no DOM, runs in Node.
// English, Hindi (Devanagari) and romanised Hinglish, mixed freely. Verbatim-first: we cut the speaker's
// own sentence down to its payload, we never invent words.

export const norm = (s) => String(s || '').normalize('NFC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
export const words = (s) => norm(s).split(' ').filter(Boolean);
const bare = (w) => w.toLowerCase().replace(/^[^\p{L}\p{N}₹$%]+|[^\p{L}\p{N}%]+$/gu, '');
export const cap = (s) => String(s || '').replace(/^(\s*["'(]?)(\p{L})/u, (m, a, b) => a + b.toUpperCase());

const STOP_EN = new Set(('a an the and or but so if then than that this these those there here it its is are was were be been being am do does did have has had will would can could should may might must ' +
  'i me my mine we us our ours you your yours he him his she her hers they them their theirs who whom whose which what when where why how ' +
  'of in on at for to from by with about into over under after before between through during without within across per as up down out off again ' +
  'not no nor very really just also too only even still yet more most much many some any each every all both few lot lots such own same other another ' +
  'thing things stuff something anything everything nothing someone everyone people guys kind sort way ways bit part one ones got get gets getting go goes going went ' +
  "it's that's there's i'm we're they're you're he's she's i've we've don't doesn't didn't can't won't isn't aren't wasn't let's okay ok yeah yes well like basically actually literally").split(' '));
const STOP_HI = new Set(('hai hain tha thi the ho hota hoti hote hua hui hue hoga hogi honge ka ki ke ko mein me se par pe tak aur ya toh to bhi hi jo jab tab kya kyun kaise kahan kaun ' +
  'yeh ye woh wo is us in un iska iski iske uska uski uske unka unki unke hum ham main mai mujhe humein hume aap tum tu mera meri mere hamara hamari hamare humara humari humare apna apni apne ' +
  'kar karo karte karta karti karna kiya kiye kari raha rahi rahe gaya gayi gaye wala wali wale liye ek bahut kuch sab nahi nahin mat ab phir fir kyunki isliye lekin magar agar matlab yaani na haan ji ' +
  'और है हैं था थे थी हो होता होती होते हुआ हुई हुए को की का के में से पर तक यह वह ये वो इस उस इन उन हम आप मैं तुम जो कि तो भी ही एक कर करते करता करती करना किया रहा रही रहे गया गई गए वाला वाली वाले लिए बहुत कुछ सब नहीं मत अब फिर क्योंकि इसलिए लेकिन मगर अगर मतलब यानी ना हाँ हां जी क्या क्यों कैसे कहाँ कौन मेरा मेरी मेरे हमारा हमारी हमारे अपना अपनी अपने मुझे हमें').split(' '));
export const isStop = (w) => { const b = bare(w); return !b || STOP_EN.has(b) || STOP_HI.has(b); };

const HI_FN = new Set('hai hain tha thi ka ki ke ko mein se par aur toh bhi jo kya yeh ye woh wo hum main aap mera meri hamara humara apna kar karte karta karti karna kiya raha rahi rahe gaya wala wali liye bahut kuch nahi nahin kyunki isliye lekin magar matlab ab phir hota hoti hote hoga ne pe'.split(' '));
/** Is this sentence mostly Hindi (Devanagari, or romanised Hindi)? */
export function isHindi(text) {
  const t = norm(text); if (!t) return false;
  const dev = (t.match(/[\u0900-\u097F]/g) || []).length;
  if (dev / t.replace(/\s/g, '').length > 0.3) return true;
  const w = words(t).map(bare).filter(Boolean); if (w.length < 3) return false;
  return w.filter((x) => HI_FN.has(x)).length / w.length >= 0.22;
}

/** Content stems of a text: what it is "about". Used for overlap and links between moments. */
export function stems(text) {
  const out = new Set();
  for (const w of words(text)) { const b = bare(w); if (b.length > 2 && !isStop(b) && !/^\d+$/.test(b)) out.add(b.replace(/(ing|ed|es|s)$/, '').slice(0, 7) || b); }
  return out;
}
export function overlap(a, b) { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size); }

/* ---------------- what is not content at all ---------------- */
const GREET = /^(?:(?:hi+|hello+|hey+|hiya|good (?:morning|afternoon|evening|day)|namaste|namaskar|namaskaar|welcome|thanks?(?: you)?(?: (?:so|very) much)?|thank you|shukriya|dhanyavaad|dhanyawad|नमस्ते|नमस्कार|धन्यवाद|शुक्रिया)\b[\s,!.]*(?:(?:every(?:one|body)|guys|all|folks|friends|team|sir|ma'?am|dosto+|doston|sabko|sab log|ladies and gentlemen|and|to)\b[\s,!.]*)*)+/i;
const NOISE = /^(?:testing|test|check|mic check|mic testing|one two three|1 2 3|can (?:you|everyone|everybody) (?:all )?hear me|am i audible|is (?:this|it|the mic) (?:working|on)|hello hello|sorry|excuse me|one (?:second|sec|moment|minute)|just a (?:second|sec|moment|minute)|give me a (?:second|sec|moment|minute)|hold on|okay|ok|yes|yeah|yep|no|nope|hmm+|right|cool|great|nice|awesome|perfect|exactly|sure|done|fine|alright|that'?s it|that'?s all|that is it|any questions|so yeah|and yeah|you know|i mean|let'?s see|let me (?:see|think)|what else|where was i|as i (?:said|was saying)|i don'?t know|i think so|bas|theek hai|thik hai|accha|achha|haan|ji haan|chalo|ठीक है|अच्छा|हाँ|बस)[\s.!?,]*$/i;
const LEAD = /^(?:(?:and|so|but|now|well|okay|ok|alright|right|yeah|yes|see|look|listen|basically|actually|honestly|obviously|essentially|literally|also|then|plus|because|cause|cuz|like|anyway|anyways|you know|i mean|i think|i guess|i believe|i feel like|i feel|we think|we believe|we realised|we realized|i realised|i realized|we found(?: out)?|it turns out|turns out|the thing is|thing is|the point is|what happens is|what we do is|what i mean is|as you know|as i said|in fact|to be honest|of course|first of all|by the way|at the end of the day|long story short|the truth is|the reality is|the fact is|toh|to|aur|lekin|magar|matlab|dekho|dekhiye|ab|phir|fir|haan|ji|yaani|kyunki|asal mein|darasal|तो|और|लेकिन|मगर|मतलब|देखो|देखिए|अब|फिर|हाँ|जी|यानी|क्योंकि)(?=[\s,])[\s,]*)+/i;
const THAT = /^that\s+(?=(?:the|a|an|our|my|we|i|it|they|there|this|people|most|every|no)\b)/i;

/* ---------------- frames: where the payload of a sentence sits ---------------- */
const SUBJ = `(?:we|i|he|she|they|it|you|this|that|these|those|there|hum|main|mai|woh|wo|yeh|ye)`;
const AUX = `(?:are|is|am|was|were|have|has|had|do|does|did|will|would|can|could|should|'re|'m|'s|'ve|'ll|'d)`;
const ADV = `(?:just|also|really|actually|basically|simply|always|usually|currently|now|still|already|literally|kind of|sort of)`;
const FRAMES = [
  // "we're building X", "we built X", "I made X", "we have X", "there is X"  → X
  [new RegExp(`^(?:we|i|they|he|she)(?:\\s*${AUX})?(?:\\s+${ADV})*\\s+(?:${AUX}\\s+)?(?:${ADV}\\s+)*(?:building|built|build|making|made|creating|created|developing|developed|launching|launched|introducing|working on|have built|have made)\\s+(.+)$`, 'i'), (m) => m[1]],
  [new RegExp(`^(?:we|i|they|he|she|you)(?:\\s+${ADV})*\\s+(?:have|has|had|'ve got|have got|has got|got)\\s+(?:(?:${ADV})\\s+)*(?!to\\b|been\\b)(.+)$`, 'i'), (m) => m[1].replace(/^this\s+(?=\S+\s+\S)/i, 'a ').replace(/^these\s+/i, '')],
  [/^there(?:'s| is| are| was| were)\s+(.+)$/i, (m) => m[1]],
  // "it's called X", "we call it X", "the name is X"
  [/^(?:it'?s|it is|this is|that'?s|we'?re|they'?re)\s+called\s+(.+)$/i, (m) => m[1]],
  [/^(?:we|they|i)\s+call\s+(?:it|this|that|them)\s+(.+)$/i, (m) => m[1]],
  // "the problem is (that) X", "our solution is X", "the idea is X", "the goal is to X"
  [/^(?:the|our|my|one|another|the main|the real|the biggest|the big|the only|the first|the second|the third)\s+(?:problem|issue|challenge|solution|answer|idea|insight|point|goal|plan|mission|vision|reason|question|trick|secret|key|catch|difference|result|takeaway|lesson)\s+(?:here\s+)?(?:is|was)\s+(?:that\s+|to\s+)?(.+)$/i, (m) => m[1]],
  // "let's talk about X", "moving on to X", "this is about X", "coming to X"  → X is the topic (one word is enough)
  [/^(?:let'?s|let us|let me|i(?:'ll| will| want to| wanna|'d like to| would like to)|we(?:'ll| will)|now|next|next up|moving on to|coming to|on to|talking about)\s*(?:talk|speak|move|go|look|get|come|turn|jump|switch|tell you|start)?\s*(?:a (?:little |bit )+)?(?:about|on to|onto|into|to|at|over to|with)\s+(.+)$/i, (m) => m[1], 'topic'],
  [/^(?:this|it|today|this one|my talk|my story|this talk|this story|this scene)(?:'s| is| will be)\s+(?:all\s+)?about\s+(.+)$/i, (m) => m[1], 'topic'],
  [/^(?:the|my|our)\s+(?:first|second|third|fourth|next|other|last|final|main)\s+(?:thing|point|part|piece|topic)\s+is\s+(.+)$/i, (m) => m[1], 'topic'],
  // "don't have X" → "No X"; "there is no X" handled above
  [new RegExp(`^${SUBJ}\\s+(?:do|does|did)(?:n't| not)\\s+have\\s+(?:any\\s+|a\\s+|an\\s+)?(.+)$`, 'i'), (m) => 'No ' + m[1]],
  // "it is X", "he's X", "they are X" (pronoun subject) → X
  [new RegExp(`^(?:it|he|she|they|this|that|these|those|we|i|you)(?:\\s+(?:is|are|was|were|am)|'s|'re|'m)\\s+(?:${ADV}\\s+)*(?!n't|not\\b|going to\\b|gonna\\b)(.+)$`, 'i'), (m) => m[1]],
  // pronoun + aux + verb …  → verb …   ("he looks exactly like me" → "Looks exactly like me")
  [new RegExp(`^(?:we|i|he|she|they|it|you)(?:\\s+(?:will|would|can|could|should|do|does|did)|'ll|'d)?(?:\\s+${ADV})*\\s+(?!(?:is|are|was|were|am|have|has|had|do|does|did|will|would|can|could|should|don't|doesn't|didn't|can't|won't|not)\\b)(.+)$`, 'i'), (m) => m[1]],
];
const CUT = /\s*(?:[,;:—–]| - |\s(?:because|cause|since|which|so that|but|although|though|whereas|where|when|while|if|unless|until|and then|and so|so)\s|\sand\s+(?=(?:we|i|he|she|they|it|that|this|there|then|also|now|you)\b)|\s(?:kyunki|lekin|magar|isliye|aur phir|jab|agar|taki|jisse|क्योंकि|लेकिन|मगर|इसलिए|जब|अगर|ताकि)\s)/i;
const PREP = new Set('of in on at for with to from by across over under into through during without within than near around after before between per'.split(' '));
const TRAIL = new Set(('and or the a an to of is are was that which with for so but in on at very really just as by from it this than then also who when where if because our my your their its his her we i they he she you ' +
  'ka ki ke ko mein se par aur toh bhi hai hain jo ki का की के को में से पर और तो भी है हैं जो कि').split(' '));
const WEAK = /^(?:it works|that works|this works|you know|i know|we know|you see|let me|let us|thank you|so much|a lot|very much|of course|for sure|no idea|not sure|same thing|like this|like that|that one|this one|the thing|some thing|right now|as well|and stuff|and so on|et cetera|etc|kind of|sort of)$/i;

function trimTo(ws, max) {
  if (ws.length <= max) return ws;
  // back off to the last preposition boundary that leaves a sensible phrase
  for (let i = max; i >= 3; i--) if (PREP.has(bare(ws[i]))) return ws.slice(0, i);
  return ws.slice(0, max);
}

/**
 * distill(sentence) → { text, n, content, hindi } | null
 * The shortest faithful version of what was said: leading filler, subject pronoun and auxiliaries go,
 * the sentence is cut at its first clause break, and capped at a line that can be read from the back row.
 * Returns null when nothing is worth showing (greetings, mic checks, filler, a single common word).
 */
export function distill(sentence, { max = 8, min = 2 } = {}) {
  let t = norm(sentence).replace(/[.!?…]+$/g, '').trim();
  if (!t) return null;
  t = t.replace(GREET, '').trim();
  if (!t || NOISE.test(t)) return null;
  const hindi = isHindi(t);
  let prev, topic = false;
  do { prev = t; t = t.replace(LEAD, '').replace(THAT, '').trim(); } while (t !== prev && t);
  if (!t || NOISE.test(t)) return null;
  const question = /^(?:what|why|how|who|where|when|which|is|are|do|does|did|can|could|would|will|should|have|has|kya|kyun|kaise|kaun|kahan|क्या|क्यों|कैसे|कौन|कहाँ)\b/i.test(t) && /\?\s*$/.test(norm(sentence)) || /^(?:what if|why (?:do|does|is|are|did|can't|don't)|how (?:do|does|many|much|can|did|come)|who (?:is|are|here|wants)|have you ever|did you know|ever wondered)\b/i.test(t);
  if (!hindi && !question) {
    for (let pass = 0; pass < 2; pass++) for (const [re, pick, tag] of FRAMES) { const m = t.match(re); if (m) { t = pick(m).trim(); if (tag) topic = true; break; } }
  } else if (hindi) {
    t = t.replace(/^(?:hum|ham|main|mai|humne|hamne|maine|woh|wo|yeh|ye|unhone|inhone|हम|मैं|हमने|मैंने|वो|वह|यह|ये|उन्होंने)\s+(?=\S+\s+\S)/i, '');
  }
  // cut at the first clause break that leaves a real phrase in front of it
  let m, from = 0;
  const dream = /^(?:imagine|picture|what if|suppose|maan lo|मान लो)\b/i.test(t);
  const cutRe = new RegExp(dream ? CUT.source.replace('|where|when|while|if|', '|while|') : CUT.source, 'gi');
  while ((m = cutRe.exec(t))) { if (words(t.slice(0, m.index)).length >= 3 || (words(t.slice(0, m.index)).length >= 2 && /[,;:—–]/.test(m[0]))) { t = t.slice(0, m.index); break; } from = m.index + m[0].length; if (from >= t.length) break; }
  let ws = trimTo(words(t), question || dream ? max + 3 : hindi ? max + 1 : max);
  if (ws.length > 3 && /^(?:far|away|near|close|next|just|very|really|more|most|than|such|right|back|up|out)$/i.test(bare(ws[ws.length - 1])) && words(sentence).length > ws.length) ws.pop();
  while (ws.length && TRAIL.has(bare(ws[ws.length - 1])) && !(hindi && /^(?:hai|hain|है|हैं)$/.test(bare(ws[ws.length - 1])))) ws.pop();
  while (ws.length > 1 && /^(?:and|or|but|so|then|that|to)$/i.test(ws[0])) ws.shift();
  if (!ws.length) return null;
  const content = ws.filter((w) => !isStop(w)).length;
  const text0 = ws.join(' ').replace(/^[,.\s]+|[,.;:\s]+$/g, '');
  const proper = ws.length <= 2 && ws.some((w) => /^\p{Lu}[\p{L}\p{N}]+/u.test(w) && !isStop(w));
  if (WEAK.test(text0)) return null;
  const lone = content >= 1 && (topic || /\d/.test(text0) || /^no\s/i.test(text0));
  if (content < min && !proper && !lone) return null;
  if (ws.length < 2 && !proper && !(topic && content)) return null;
  return { text: cap(text0) + (question ? '?' : ''), n: ws.length, content, hindi, question, topic };
}

/* ---------------- sentences inside one breath ---------------- */
// Chrome rarely punctuates. Split a long final into the clauses a person would hear as separate thoughts.
export function clauses(text) {
  const t = norm(text); if (!t) return [];
  const parts = t.split(/(?<=[.!?।])\s+|\s+(?=(?:and|but|so|because|then|also|plus|aur|lekin|phir|toh)\s+(?:then\s+)?(?:we|i|he|she|they|it|there|this|that|the|our|my|you|hum|main|woh|yeh)\b)/i);
  const out = [];
  for (const p of parts) { const s = p.trim(); if (!s) continue; if (out.length && words(s).length < 3) out[out.length - 1] += ' ' + s; else out.push(s); }
  return out;
}

/* ---------------- numbers ---------------- */
const MAG = `(?:%|percent|per cent|pratishat|प्रतिशत|x|times|guna|गुना|k|lakhs?|lacs?|लाख|crores?|cr|करोड़|million|billion|trillion|thousand|hazaar|hazar|हज़ार|हजार|mn|bn)`;
const NUM_RE = new RegExp(`(?<![\\p{L}\\p{N}.,/:-])(?<cur>₹|\\$|€|£|rs\\.?\\s?|inr\\s?|usd\\s?)?(?<n>\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?:\\s?(?<mag>${MAG})(?![\\p{L}\\p{N}]))?(?:\\s(?<cur2>rupees|rupaye|rupay|dollars|bucks|रुपये|रुपए))?(?![\\p{N}:/]|(?:st|nd|rd|th)\\b)`, 'giu');
const NOT_STAT_NEXT = /^(?:am|pm|a\.m\.|p\.m\.|o'?clock|main|cross|floor|block|sector|phase|stage|th|st|nd|rd)$/i;
const NOT_STAT_PREV = /^(?:number|no|step|scene|slide|moment|chapter|part|phase|version|v|top|page|room|gate|level|grade|class|day|week|since|in|by|from|until|till|around|year|iphone|windows|gpt|web|section|sector|block|floor)$/i;
const UNIT_SHORT = { percent: '%', 'per cent': '%', pratishat: '%', 'प्रतिशत': '%', x: '×', times: '×', guna: '×', 'गुना': '×', k: 'K', mn: ' million', bn: ' billion', cr: ' crore', lac: ' lakh', lacs: ' lakh', lakhs: ' lakh', crores: ' crore', hazar: ' hazaar' };

/** findStats(text) → [{ value, label, at, end }] : numbers a keynote would put on screen by themselves. */
export function findStats(text) {
  const t = norm(text), out = [];
  let m; NUM_RE.lastIndex = 0;
  while ((m = NUM_RE.exec(t))) {
    const g = m.groups, raw = g.n, n = parseFloat(raw.replace(/,/g, ''));
    const before = words(t.slice(0, m.index)), after = words(t.slice(m.index + m[0].length));
    const prev = bare(before[before.length - 1] || ''), next = bare(after[0] || '');
    const mag = (g.mag || '').toLowerCase(), cur = (g.cur || '').trim().toLowerCase();
    const strong = !!(mag || cur || g.cur2);
    if (!strong) {
      if (n < 10 || (n >= 1900 && n <= 2100 && !/,/.test(raw))) continue;     // small counts, years
      if (raw.replace(/\D/g, '').length >= 7 && !/,/.test(raw)) continue;     // phone numbers, ids
      if (!next || NOT_STAT_NEXT.test(next) || isStop(next) && !/^(of|in)$/.test(next)) continue;
    }
    if (NOT_STAT_PREV.test(prev) && !mag && !cur) continue;
    let value = (cur ? (/^(rs|inr)/.test(cur) ? '₹' : /^usd/.test(cur) ? '$' : g.cur.trim()) : '') + raw;
    if (mag) value += UNIT_SHORT[mag] ?? ' ' + mag;
    if (g.cur2 && !cur) value = (/doll|buck/.test(g.cur2) ? '$' : '₹') + value;
    // label: what the number counts. Prefer what follows; fall back to what came just before.
    let lab = [];
    const tail = t.slice(m.index + m[0].length), cm = tail.match(CUT);
    for (const w of words(cm ? tail.slice(0, cm.index) : tail)) {
      if (lab.length >= 6) break;
      const b = bare(w);
      if (lab.length >= 1 && /^(?:and|but|so|because|which|while|when|aur|lekin|then|we|i|they|it|he|she)$/.test(b)) break;
      if (lab.length && /^(?:₹|\$)?\d/.test(w) && (parseFloat(w.replace(/[^\d.]/g, '')) >= 10 || /%/.test(w))) break;
      lab.push(w);
    }
    while (lab.length && (TRAIL.has(bare(lab[lab.length - 1])) || PREP.has(bare(lab[lab.length - 1])))) lab.pop();
    let label = lab.join(' ').replace(/[,;.]+$/g, '');
    if (!label || lab.every((w) => isStop(w))) {
      const pre = before.slice(-5); while (pre.length && (isStop(pre[0]) || LEAD.test(pre[0] + ' '))) pre.shift();
      const p = pre.join(' ').replace(/\b(?:is|are|was|were|by|at|to|of|about|around|nearly|almost|over|up to)$/i, '').trim();
      label = label && p ? `${p} ${label}` : (p || label);
    }
    out.push({ value, label: label.trim(), at: m.index, end: m.index + m[0].length, n, strong });
  }
  return out;
}

/* ---------------- quotes ---------------- */
const SAY = `(?:always |once |often |just |recently |famously )?(?:said|says|told (?:me|us|him|her|them)|used to say|keeps saying|put it|kehte hain|kehta hai|kehti hai|ne kaha|bola|boli|कहते हैं|ने कहा|कहा)`;
const Q1 = new RegExp(`^(?:as\\s+)?(.{2,40}?)\\s+${SAY}(?:\\s+that)?[,:]?\\s+(.{12,})$`, 'iu');
export function findQuote(text) {
  const t = norm(text).replace(LEAD, '');
  const m = t.match(Q1); if (!m) return null;
  let by = m[1].trim().replace(/^(?:as|like|and|so|but)\s+/i, '');
  if (/^(?:i|we|you|it|they|he|she|that|this|what|nobody|no one|someone|people|everyone)$/i.test(by)) by = /^(he|she|they|people|everyone)$/i.test(by) ? '' : null;
  if (by === null || words(by).length > 4) return null;
  const q = words(m[2].replace(/["“”]/g, '')).slice(0, 18).join(' ').replace(/[,;.\s]+$/, '');
  if (words(q).length < 3) return null;
  return { quote: cap(q), by: cap(by) };
}

/* ---------------- names ---------------- */
const NAME_STOP = /^(?:Going|Really|So|Very|Super|Here|Excited|Happy|Glad|Sure|Not|Just|Also|Now|Back|Done|Ready|Building|Working|Trying|Talking|Sorry|The|A|An|From|Part|One|Gonna|Thrilled|Delighted|Honoured|Honored|Proud|Pleased|Presenting|Today|Fine|Good|Great|Okay|Still|Actually|Basically|Kind|Sort|Like|Pretty|Quite|Currently|Originally|Based|Studying|Doing|Looking|Thinking|Starting|Coming|Calling)$/;
export function findSpeaker(text) {
  const t = norm(text);
  let m = t.match(/\b(?:[Mm]y name is|[Mm]yself|I am|I'm|[Tt]his is|[Mm]era naam|[Mm]ain hoon|[Mm]ain)\s+(\p{Lu}[\p{L}'-]{1,})(?:\s+(\p{Lu}[\p{L}'-]{1,}))?(?:\s+hai\b|\s+hoon\b)?/u);
  if (m && !NAME_STOP.test(m[1]) && !isStop(m[1])) return m[2] && !NAME_STOP.test(m[2]) && !/^(And|From|Here|With)$/.test(m[2]) ? `${m[1]} ${m[2]}` : m[1];
  m = t.match(/मेरा नाम\s+([\u0900-\u097F]+)/); if (m) return m[1];
  return null;
}
export function findProject(text) {
  const t = norm(text);
  const m = t.match(/\b(?:[Oo]ur (?:project|startup|company|product|app|platform|team) is(?: called)?|[Pp]roject name is|[Ww]e call it|[Ii]t'?s called|[Ww]e(?:'re| are) calling it|[Ww]e(?:'re| are) building|[Ww]e built|[Ii](?:'m| am) building|[Ww]elcome to|[Ii]ntroducing|[Pp]resenting|[Ww]e are|[Ww]e're|[Ff]ounder of|[Ff]rom team|[Tt]eam)\s+(\p{Lu}[\p{L}\p{N}'-]*(?:\s\p{Lu}[\p{L}\p{N}'-]*){0,2})/u);
  if (m && !NAME_STOP.test(m[1].split(' ')[0]) && !isStop(m[1].split(' ')[0])) return m[1];
  return null;
}

/* ---------------- shift markers: the speaker is starting a new thought ---------------- */
const SHIFT = /^(?:(?:so|and|okay|ok|alright|right|well|but)[\s,]+)*(?:now|next|next up|moving on|let'?s (?:talk|move|look|go|get|switch|turn|come|jump)|let me (?:tell|talk|explain|walk|show|start|begin|introduce)|coming to|on to|turning to|the (?:first|second|third|fourth|next|other|last|final|main|real|biggest|big) (?:thing|point|problem|part|reason|piece|question|step|idea)|first(?:ly)?[, ]|second(?:ly)?[, ]|third(?:ly)?[, ]|finally|lastly|last(?:ly)? but not least|another (?:thing|point|problem|reason)|one more thing|the (?:problem|solution|idea|question|answer|result|plan|goal|vision|ask|team|market|product|business model|competition) (?:is|was|here)|our (?:solution|product|team|plan|vision|mission|ask|market|business model|customers|users|story)\b|here'?s (?:the|what|how|why|where)|so (?:what|how|why) (?:do|did|does|is|are|can)|what (?:if|about)|why (?:does|do|is)|how (?:does|do) (?:it|this|we)|imagine|picture this|think about|for example|for instance|let'?s say|suppose|to (?:summarise|summarize|sum up|conclude|wrap up)|in (?:summary|conclusion|short)|anyway|ab (?:baat|hum|dekhte)|agla|doosri baat|dusri baat|pehli baat|teesri baat|ab baat karte|chaliye|maan lo|jaise|udaharan|अब|अगला|दूसरी बात|पहली बात|चलिए|मान लो|जैसे|उदाहरण)\b/i;
export const isShift = (text) => SHIFT.test(norm(text));
export const EXAMPLE = /^(?:(?:so|and|okay|like|now)[\s,]+)*(?:for example|for instance|as an example|take|consider|imagine|picture this|think of|let'?s say|suppose|say you(?:'re| are)|maan lo|jaise(?: ki)?|udaharan ke liye|example ke liye|मान लो|जैसे(?: कि)?|उदाहरण के लिए)\b[\s,:]*/i;
