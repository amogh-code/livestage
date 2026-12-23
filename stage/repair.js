// repair.js: spoken self-correction. "this is XYZ ... no, I meant ABC" strikes XYZ and writes ABC above it.
// Pure rules: a cue, then align the replacement to what was just drawn. No cue, no strike.
import { norm, words, findStats } from './lang.js';

const TAIL = /\s+(?:tha|thi|the|hai|hain|ho|actually|sorry|i mean|i meant|please|okay|ok|yaar)$/i;
const LEAD = /^(?:to say|that|it'?s|it is|it was|that'?s|this is|is|was|ki|ke|yeh|ye|woh|wo|a|an|the)\s+/i;
const tidy = (s) => { let t = norm(s).replace(/^[\s,.:;-]+|[\s,.:;!?-]+$/g, ''); for (let i = 0; i < 3; i++) t = t.replace(TAIL, '').replace(LEAD, ''); return t.trim(); };

// explicit pairs: the speaker names both the wrong and the right word
const PAIRS = [
  /(?:^|[\s,.])i (?:did(?: not|n'?t)|do(?: not|n'?t)) mean (.+?)[,.\s]+(?:i (?:meant|mean)|but|it'?s|it is)\s+(.+)$/i,
  /(?:^|[\s,.])not (.+?)[,.]?\s+(?:but|i (?:meant|mean)|it'?s|it is|rather)\s+(.+)$/i,
  /(?:^|[\s,.])(?:it'?s|it is|that'?s|i said|i meant) not (.+?),\s*(.+)$/i,
  /^(?!(?:nahi+|no|arre|sorry)\b)(.{2,40}?) nahi+[,\s]+(?:balki |mera matlab |matlab )?(.+)$/i,
];
// strong cues: unmistakably a correction
const STRONG = /(?:^|[\s,.])(?:(?:no|nope|sorry|oops|wait|okay|ok|arre|nahi+)[,.\s]+){0,3}(?:i meant(?: to say)?|what i (?:meant|mean) (?:was|is)|i mean to say|correction[:,]?|let me correct (?:that|myself)[:,]?|make that|scratch that[,.]?|mera matlab(?: hai| tha| ye hai)?|matlab ye(?: hai)?)\s+(.+)$/i;
// weak cues: only count when the replacement lines up with what is on screen
const WEAK_START = /^(?:(?:okay|ok|oh|um|uh)[,.\s]+)?((?:no|nope|oops|nahi+|arre nahi+)[,.\s]+(?:(?:no|nahi+|sorry|wait|actually)[,.\s]+){0,2}|sorry[,.\s]+(?:sorry[,.\s]+)?|or rather[,\s]+|i mean[,\s]+|actually[,\s]+|rather[,\s]+)(.+)$/i;
const WEAK_MID = /[\s,.](sorry[,.\s]+(?:sorry[,.\s]+)?|or rather[,\s]+)(.+)$/i;

export function findRepair(text) {
  const t = norm(text); if (!t) return null;
  if (/\b(?:picture|photo|image|pic|tasveer|scene|slide)\b/i.test(t)) return null;      // "no, I meant a picture of..." is a command
  if (/^(?:(?:no|nope|nahi+|arre)[,.\s]+)*(?:not\s+)?(?:that|this|it|that one|this one|wrong|galat|ye nahi+|yeh nahi+|woh nahi+|wo nahi+)[.!\s]*$/i.test(t)) return null;   // "no, not that" rejects; it corrects nothing
  { const m = t.match(/(?:^|[\s,.])i (?:meant|mean) (.+?),?\s+not (.+)$/i); if (m) { const to = tidy(m[1]), from = tidy(m[2]); if (from && to && words(from).length <= 5 && words(to).length <= 6) return { from, to, strong: true, before: '' }; } }
  for (const re of PAIRS) { const m = t.match(re); if (m) { const from = tidy(m[1]), to = tidy(m[2]); if (from && to && words(from).length <= 6 && words(to).length <= 9 && from.toLowerCase() !== to.toLowerCase()) return { from, to, strong: true, before: tidy(t.slice(0, m.index)) }; } }
  let m = t.match(STRONG);
  if (m) { const to = tidy(m[1]); if (to && words(to).length <= 10) return { to, strong: true, before: tidy(t.slice(0, m.index)) }; }
  m = t.match(WEAK_START) || t.match(WEAK_MID);
  if (m) { const to = tidy(m[2]); const firm = /^(?:no|nope|oops|nahi|arre|sorry)/i.test(m[1].trim()); if (to && words(to).length <= 8) return { to, strong: false, firm, before: tidy(t.slice(0, m.index)) }; }
  return null;
}

const low = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}%₹$.]/gu, '');
const SMALL = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'to', 'for', 'and', 'is', 'are', 'ka', 'ki', 'ke', 'hai', 'hain', 'se', 'ko', 'me', 'mein']);

const HVERB = new Set(['hai', 'hain', 'ho', 'tha', 'thi', 'the', 'raha', 'rahe', 'rahi', 'bana', 'banate', 'banaya', 'karte', 'karta', 'karti', 'kar', 'kiya', 'diya', 'dete', 'deta', 'hota', 'hoti', 'hote', 'gaya', 'gayi']);
// Align a replacement against an existing line. Returns { pre, old, neu, post, shared } or null.
export function align(oldText, r) {
  const A = words(oldText), B = words(r.to); if (!A.length || !B.length) return null;
  const a = A.map(low), b = B.map(low);
  if (r.from) {
    const f = words(r.from).map(low); let at = -1;
    for (let i = 0; i + f.length <= a.length && at < 0; i++) if (f.every((w, k) => a[i + k] === w)) at = i;
    if (at < 0) { const k = a.findIndex((w) => f.includes(w) && !SMALL.has(w)); if (k < 0) return null; return { pre: A.slice(0, k).join(' '), old: A[k], neu: r.to, post: A.slice(k + 1).join(' '), shared: 2 }; }
    return { pre: A.slice(0, at).join(' '), old: A.slice(at, at + f.length).join(' '), neu: r.to, post: A.slice(at + f.length).join(' '), shared: 2 };
  }
  // slide the replacement across the line; the best offset is where most words agree
  let best = { score: 0, off: 0 };
  for (let off = -(b.length - 1); off < a.length; off++) {
    let sc = 0; for (let k = 0; k < b.length; k++) { const i = off + k; if (i >= 0 && i < a.length && a[i] === b[k]) sc += SMALL.has(b[k]) ? 0.25 : 1; }
    if (sc > best.score) best = { score: sc, off };
  }
  if (best.score < 1) {
    // nothing in common. A short replacement swaps the last thing said (before any Hindi verb tail); a long one replaces the line.
    let end = A.length; while (end > 1 && HVERB.has(a[end - 1])) end--;
    const n = Math.min(B.length, end);
    if (B.length <= 2 && end - n >= 1) return { pre: A.slice(0, end - n).join(' '), old: A.slice(end - n, end).join(' '), neu: r.to, post: A.slice(end).join(' '), shared: 0 };
    return { pre: '', old: oldText, neu: r.to, post: '', shared: 0 };
  }          // nothing in common: the whole line is replaced
  const lo = Math.max(0, best.off), hi = Math.min(a.length, best.off + b.length);              // window of A covered by B
  let first = -1, last = -1;
  for (let i = lo; i < hi; i++) if (a[i] !== b[i - best.off]) { if (first < 0) first = i; last = i; }
  const extraHead = best.off < 0 ? B.slice(0, -best.off) : [], extraTail = best.off + b.length > a.length ? B.slice(a.length - best.off) : [];
  if (first < 0 && !extraHead.length && !extraTail.length) return null;                        // said the same thing again
  if (first < 0) { first = extraHead.length ? lo : hi; last = first - 1; }
  const neu = [...(first === lo ? extraHead : []), ...B.slice(first - best.off, last + 1 - best.off), ...(last + 1 >= hi ? extraTail : [])].join(' ');
  if (!neu) return null;
  return { pre: A.slice(0, first).join(' '), old: A.slice(first, last + 1).join(' '), neu, post: A.slice(last + 1).join(' '), shared: best.score };
}

// A number said again replaces the number on screen: "40 percent... sorry, 30 percent"
export function alignStat(stat, r) {
  const st = findStats(r.to)[0]; let neu = st?.value;
  if (!neu) { const m = r.to.match(/^[\s\S]*?(\d[\d,.]*)/); if (!m || words(r.to).length > 3) return null; neu = stat.value.replace(/\d[\d,.]*/, m[1]); }
  if (r.from && !stat.value.replace(/[^\d.]/g, '').includes(r.from.replace(/[^\d.]/g, '') || '~')) return null;
  if (!neu || neu === stat.value) return null;
  return { pre: '', old: stat.value, neu, post: '', shared: 2 };
}

/* ---- a correction inside one sentence: "we started with six, no, I meant eight bakeries" ---- */
const NUMW = new Set('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand ek do teen char chaar paanch panch chhe che cheh saat aath nau das gyarah barah baarah terah chaudah pandra pandrah solah satrah atharah unnis bees pachees tees chalis chaalis pachaas pachas saath sattar assi nabbe sau hazaar hazar एक दो तीन चार पाँच पांच छह छः सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह पन्द्रह सोलह सत्रह अठारह उन्नीस बीस पच्चीस तीस बत्तीस चालीस पचास साठ सत्तर अस्सी नब्बे सौ हज़ार हजार'.split(' '));
const bare = (w) => w.toLowerCase().replace(/^[^\p{L}\p{N}₹$]+|[^\p{L}\p{N}%]+$/gu, '');
const numberish = (w) => /^[₹$]?\d/.test(bare(w)) || NUMW.has(bare(w));
const NOTWORD = new Set(['hai', 'hain', 'tha', 'thi', 'the', 'ho', 'hota', 'hoti', 'hote', 'hoga', 'hogi', 'kar', 'karta', 'karti', 'karte', 'kiya', 'milta', 'milti', 'mila', 'mili', 'aata', 'aati', 'pata', 'chahiye', 'sakta', 'sakti', 'sakte', 'raha', 'rahi', 'rahe', 'to', 'toh', 'bhi', 'ki', 'ke', 'ka', 'है', 'हैं', 'था', 'थी', 'थे', 'हो', 'होता', 'होती', 'होते', 'होगा', 'कर', 'करता', 'करती', 'करते', 'किया', 'मिलता', 'मिलती', 'मिला', 'आता', 'आती', 'पता', 'चाहिए', 'सकता', 'सकती', 'सकते', 'रहा', 'रही', 'रहे', 'तो', 'भी', 'कि', 'की', 'के', 'का']);
const MID = /^(.*?\S)[,;]?\s+(?:(?:no|nope|sorry|wait|oops|nahi+n?|arre|नहीं|सॉरी)[,;]?\s+){0,2}(?:i meant(?: to say)?|i mean to say|what i meant (?:was|is)|mera matlab(?: hai| tha)?|मेरा मतलब(?: है| था)?)[,;:]?\s+(\S.*)$/i;
const COMMA_NO = /^(.*?)(\S+),\s+(?:no|nope|sorry)[,;]\s+(\S+)(.*)$/i;
const NAHI = /^(.*?)(\S+)\s+(nahi+n?|नहीं)([,;]?)\s+(?:balki\s+|बल्कि\s+)?(\S+)(.*)$/iu;
/** Returns { text, from, to } where text is the sentence as the speaker meant it, or null. */
export function inlineRepair(text) {
  const t = String(text || '').trim(); if (!t) return null;
  let m = t.match(MID);
  if (m && words(m[1]).length >= 2 && !/\bnot\s+\S+\s*$/i.test(m[2]) && !/\b(?:did not|didn'?t|do not|don'?t) mean\b/i.test(m[1])) {
    const A = m[1].split(/\s+/), B = m[2].split(/\s+/);
    let n = 1; if (numberish(A[A.length - 1]) && A.length >= 2 && numberish(A[A.length - 2])) n = 2;
    let k = 1; if (numberish(B[0]) && B[1] && numberish(B[1])) k = 2;
    const from = A.slice(-n).join(' ').replace(/[,;]$/, ''), to = B.slice(0, k).join(' ').replace(/[,;.]$/, '');
    if (bare(from) && bare(to) && bare(from) !== bare(to)) return { text: [...A.slice(0, -n), ...B].join(' '), from, to };
  }
  m = t.match(COMMA_NO);
  if (m && bare(m[2]) && bare(m[3]) && words(m[1]).length >= 1 && (numberish(m[2]) === numberish(m[3]))) return { text: `${m[1]}${m[3]}${m[4]}`, from: m[2], to: m[3] };
  m = t.match(NAHI);
  if (m && bare(m[2]) && bare(m[5]) && !NOTWORD.has(bare(m[5])) && !NOTWORD.has(bare(m[2]))) {
    const cap = (w) => /^\p{Lu}/u.test(w);
    if ((m[4] && words(m[1]).length >= 1) || (numberish(m[2]) && numberish(m[5])) || (cap(m[2]) && cap(m[5]) && words(m[1]).length >= 1)) return { text: `${m[1]}${m[5]}${m[6]}`, from: m[2], to: m[5].replace(/[,;.]$/, '') };
  }
  return null;
}
export { numberish };
