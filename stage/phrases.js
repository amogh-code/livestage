// phrases.js: whole-phrase command matching in English, Hindi and Hinglish. A phrase inside a longer sentence never matches.
import DATA from './phrases-data.js';
const PRE = /^(?:okay|ok|please|can you|could you|actually|now|so|kripya|zara|ab|abhi|ek minute|accha|achha|arre|अब|अभी|एक मिनट|कृपया|ज़रा|जरा|अच्छा|ठीक है|theek hai|chalo|चलो)[,\s]+/i;
const clean = (s) => { let p = String(s).trim().toLowerCase().replace(/[“”"'’‘?!.।]/g, '').replace(/\s*,\s*/g, ' ').replace(/\s+/g, ' '); for (let i = 0; i < 3; i++) p = p.replace(PRE, ''); return p.replace(/\s+(?:please|na|ना|ज़रा|zara)$/, '').trim(); };
const fixed = new Map(), slots = [];
for (const [intent, list] of Object.entries(DATA)) for (const p of list) {
  if (!p.includes('{')) { if (!fixed.has(p)) fixed.set(p, intent); continue; }
  const vars = [...p.matchAll(/\{(x|y)\}/g)].map((m) => m[1]);
  const re = new RegExp('^' + p.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(?:x|y)\}/g, '(.{1,48}?)') + '$', 'u');
  slots.push({ re, intent, vars, lit: p.replace(/\{(?:x|y)\}/g, '').trim().split(/\s+/).filter(Boolean).length });
}
slots.sort((a, b) => b.lit - a.lit);
const ART = /^(?:the|a|an|that|this|my|our|is|us|woh|wo|yeh|ye|उस|इस|वह|यह)\s+/i;
/** Returns { intent, x, y } when the WHOLE utterance is a command phrase, else null. */
export function matchPhrase(text) {
  const t = clean(text); if (!t || t.split(' ').length > 12) return null;
  if (fixed.has(t)) return { intent: fixed.get(t) };
  for (const s of slots) {
    if (s.lit < 1) continue;
    const m = t.match(s.re); if (!m) continue;
    const out = { intent: s.intent }; let ok = true;
    s.vars.forEach((v, i) => { const val = m[i + 1].trim().replace(ART, ''); if (!val || val.split(' ').length > 5) ok = false; out[v] = val; });
    if (ok) return out;
  }
  return null;
}
