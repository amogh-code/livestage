import { distill, findStats, findQuote, findSpeaker, findProject, isShift, clauses, isHindi } from '../stage/lang.js';
const S = [
 "so this is about my dad", "he looks exactly like me", "he has this secret recipe", "it's a red sauce pasta",
 "Good morning guys", "Hi everyone I'm Priya and we're building KisanLink",
 "farmers in India lose 40% of their produce after harvest because there is no cold storage near the farm",
 "so we built a network of solar powered micro cold rooms",
 "a farmer books a slot on WhatsApp drops the crates and gets paid when the buyer picks up",
 "we have 120 cold rooms across 3 states and we're growing 30% month on month",
 "the problem is that nobody trusts online reviews anymore",
 "let's talk about pricing", "they don't have any insurance", "there are 63 million small businesses in India",
 "my dad always said never trust a skinny chef", "it costs ₹5 lakh per unit and pays back in 14 months",
 "hum kisanon ke liye cold storage bana rahe hain", "kisan apni fasal ka 40% kho dete hain kyunki cold storage nahi hai",
 "हम किसानों के लिए कोल्ड स्टोरेज बना रहे हैं", "thank you so much", "okay", "you know", "it works",
 "what if every farmer had a fridge", "our customers are small restaurants in tier 2 cities",
 "I think the biggest insight was that people don't want another app", "we raised 2 million dollars last year",
 "revenue grew 10x in 2024", "we were founded in 2019", "call me at 9876543210", "we are at 3rd main road",
 "now the second thing is distribution", "imagine a world where no food is wasted",
 "this is the important part", "and that is why we win", "delivery in 10 minutes",
];
for (const s of S) { const d = distill(s); const st = findStats(s); console.log(JSON.stringify(s), '\n   →', d ? `"${d.text}"` : null, st.length ? ' STATS ' + st.map(x => `[${x.value} | ${x.label}]`).join(' ') : '', isShift(s) ? ' SHIFT' : '', isHindi(s) ? ' HI' : '', findQuote(s) ? ' QUOTE ' + JSON.stringify(findQuote(s)) : '', findSpeaker(s) ? ' NAME ' + findSpeaker(s) : '', findProject(s) ? ' PROJ ' + findProject(s) : ''); }
console.log(clauses("farmers lose 40% of their produce and we built cold rooms so they can store it and then they get paid when the buyer picks up"));
