// commands.js: what the speaker says TO the stage, as opposed to what they say to the room.
// One rule above all: anything addressed to the stage is consumed and never drawn as content, whether or
// not we understood it. A wrong visual is worse than none. Pure functions, no DOM, runs in Node.
import { norm, words } from './lang.js';
import { parseImageIntent } from '../modules/images/intent.js';

const ORD = { first: 1, one: 1, '1': 1, '1st': 1, ek: 1, pehla: 1, pehli: 1, 'पहला': 1, 'पहली': 1, second: 2, two: 2, '2': 2, '2nd': 2, do: 2, doosra: 2, doosri: 2, dusra: 2, dusri: 2, 'दूसरा': 2, 'दूसरी': 2,
  third: 3, three: 3, '3': 3, '3rd': 3, teen: 3, teesra: 3, teesri: 3, 'तीसरा': 3, 'तीसरी': 3, fourth: 4, four: 4, '4': 4, '4th': 4, chaar: 4, char: 4, chautha: 4, fifth: 5, five: 5, '5': 5, '5th': 5, paanch: 5,
  sixth: 6, six: 6, '6': 6, seventh: 7, seven: 7, '7': 7, eighth: 8, eight: 8, '8': 8, ninth: 9, nine: 9, '9': 9, tenth: 10, ten: 10, '10': 10, last: -1, latest: -1, aakhri: -1, akhri: -1, 'आखिरी': -1 };

const POLITE = /^(?:(?:ok(?:ay)?|so|now|alright|right|hey|hi|please|pls|kindly|and|then|um+|uh+|yeah|yes|just|can you|could you|would you|will you|can we|could we|shall we|let'?s|let us|let me|i want to|i wanna|i'd like to|i would like to|we should|you can|go ahead and|chalo|chaliye|accha|achha|ab|zara|jara|please|अब|चलो|ज़रा)\b[\s,]*)+/i;
const TAILS = /[\s,]*(?:please|pls|now|for me|for us|for a second|for a moment|real quick|quickly|thanks|thank you|na|yaar|ok(?:ay)?|right|karo|kar do|kijiye|करो|कर दो)[\s.!?,]*$/i;

// [type, regex, strong?]  strong = unmistakable even at the end of a longer sentence.
const NAV = [
  ['next', /\b(?:next (?:slide|one|moment|part|page|point|section)|go (?:to (?:the )?)?next|go forward|move forward|move on|moving on|let'?s move on|skip (?:this|ahead|forward)|aage (?:chalo|badho|badhte hain|chalte hain|badhiye)|agl[aie] (?:slide|page|moment|wala|wali)?)\b|अगली स्लाइड|आगे चलो|आगे बढ़ो|अगला/i, /next (?:slide|moment)/i],
  ['back', /\b(?:go back|previous (?:slide|one|moment|part|page|point|section)?|back (?:one|a slide|a moment)|last (?:slide|moment)|one back|pichhl[aie] (?:slide|page|moment|wala|wali)?|pichl[aie] (?:slide|page|moment|wala|wali)?|peeche (?:jao|chalo)|piche (?:jao|chalo)|wapas (?:jao|chalo))\b|पिछली स्लाइड|पीछे जाओ|वापस जाओ|पिछला/i, /previous (?:slide|moment)/i],
  ['up', /\b(?:go up|move up|zoom (?:all the way )?out|pull back|show (?:me )?the (?:whole )?(?:story|map|graph|journey|big picture|thread)|whole (?:story|picture|map)|the big picture|story so far|bird'?s eye(?: view)?|overview|upar (?:jao|chalo)|poori kahani|pura map|sab dikhao)\b|ऊपर जाओ|पूरी कहानी/i, /zoom out|show (?:me )?the (?:whole )?(?:story|map|graph)/i],
  ['down', /\b(?:go down|move down|zoom (?:back )?in|dive (?:back )?in|back to (?:the )?(?:moment|slide|talk|story|stage|live|present)|go live|back to live|catch up|continue|resume|neeche (?:jao|chalo)|wapas live)\b|नीचे जाओ/i, /zoom in|go live|back to live/i],
  ['left', /\b(?:(?:go|move|pan|shift)(?: to the)? left|left (?:jao|chalo)|baaye?n? (?:jao|chalo))\b|बाएं जाओ/i],
  ['right', /\b(?:(?:go|move|pan|shift)(?: to the)? right|right (?:jao|chalo)|daaye?n? (?:jao|chalo))\b|दाएं जाओ/i],
  ['first', /\b(?:go to (?:the )?(?:start|beginning|first (?:slide|moment|one))|(?:back|jump) to (?:the )?(?:start|beginning|top)|start over|from the (?:top|start|beginning)|shuru se)\b/i],
  ['moment_new', /\b(?:(?:start|create|make|add|open|begin)(?: me)? (?:a |an )?(?:new|fresh|another|blank|clean) (?:slide|moment|page|chapter|point|section|topic|thought)|new (?:slide|moment|page|chapter|topic)|fresh (?:slide|page|start)|clean (?:slide|slate)|nay[ai] (?:slide|page|moment))\b|नई स्लाइड|नया पेज/i, /new (?:slide|moment)/i],
  ['scenes_all', /\b(?:show (?:me |us )?(?:all|every)(?: of)?(?: the)? (?:scenes|founders|startups|talks|speakers|teams|presenters)|all (?:the )?(?:scenes|founders)|every scene|every founder|sab scenes?(?: dikhao)?|saare (?:scenes?|founders?)(?: dikhao)?)\b|सारे सीन/i, /all (?:the )?scenes|every scene/i],
  ['library', /\b(?:(?:open|show|go to)(?: me)? (?:the |my |all (?:my |the )?)?(?:library|home(?: page)?|(?:past|old|previous|saved|earlier) (?:talks|presentations|scenes))|purani (?:presentations?|talks?) (?:dikhao|kholo))\b|पुरानी प्रेजेंटेशन/i, /past presentations|saved (?:talks|presentations)/i],
  ['save', /\b(?:save (?:this|the|my) (?:talk|presentation|scene)|save it|save everything)\b/i],
  ['export', /\b(?:export|download)(?: (?:this|the|my|it))?(?: (?:talk|presentation|scene|notes))?(?: (?:as|to|in))? ?(markdown|pdf|html|notes)?\b/i],
  ['qr_show', /\b(?:(?:show|display|reveal|bring (?:up|out)|put up|pull up)(?: (?:them|us|me|everyone))? (?:the |a |that |my )?q ?r(?: code)?|make (?:the )?q ?r(?: code)? (?:visible|appear|show|bigger and visible)|q ?r(?: code)? (?:dikhao|dikha do|visible karo)|scan (?:this|the (?:qr|code)|here)|take (?:this|the notes|it) with you|notes ka q ?r)\b|क्यूआर(?: कोड)?(?: फिर से)? (?:दिखाओ|दिखा दो|दिखाइए|दिखाइये)/i, /q ?r(?: code)?/i],
  ['qr_hide', /\b(?:(?:hide|close|remove|lose|kill|dismiss|take (?:away|down|off))(?: the| that)? q ?r(?: code)?|make (?:the )?q ?r(?: code)? (?:invisible|disappear|go away|hidden)|q ?r(?: code)? (?:(?:screen se )?hatao|hata do|band karo|chhupao|chhipao|hide kar(?:o|do| do|iye)|hide kijiye))\b|क्यूआर(?: कोड)?(?: स्क्रीन से)? (?:हटाओ|हटा दो|छिपाओ|छुपाओ|बंद करो)/i, /q ?r(?: code)?/i],
  ['clear', /\b(?:clear (?:the |this )?(?:screen|stage|slide|moment|everything)|wipe (?:it|the (?:screen|stage))|erase (?:everything|this|that|it)|start (?:this (?:scene|one) )?(?:again|over))\b/i],
  ['undo', /^(?:undo(?: (?:that|it|this))?|(?:remove|delete|erase|scratch|strike|drop|lose|kill|cancel|forget) (?:that|this|it|the last (?:one|line|thing|point|bit))|take that (?:back|off|out|away)|not that(?: one)?|never ?mind|ignore that|wo hatao|woh hatao|ye hatao|yeh hatao|hata do|hatao)\b/i, /./],
  ['fun_off', /\b(?:no (?:more )?jokes|stop (?:the )?(?:jokes|easter eggs|gags)|be serious|serious mode)\b/i],
  ['fun_on', /\b(?:have (?:some )?fun|jokes on|easter eggs on|fun mode)\b/i],
  ['lang_hi', /\b(?:(?:switch|change) to hindi|speak(?:ing)? (?:in )?hindi now|hindi mein (?:bol|baat|suno)|ab hindi mein)\b|हिंदी में/i],
  ['lang_en', /\b(?:(?:switch|change) to english|speak(?:ing)? (?:in )?english now|english mein (?:bol|baat|suno)|ab english mein)\b/i],
  ['voice_enrol', /\b(?:learn my voice(?: again)?|(?:re-?)?enrol+ (?:my voice|me)|this is my voice|meri awaaz (?:seekho|yaad karo))\b/i],
  ['qa_open', /\b(?:any questions|questions\?|open (?:it up )?for questions|time for (?:questions|q ?(?:and|&|n) ?a)|koi sawaal|koi sawal|sawaal poochiye)\b|कोई सवाल/i, /any questions/i],
  ['qa_next', /\b(?:next question|another question|agla sawaal|agla sawal)\b/i, /next question/i],
  ['qa_fix', /^(?:(?:that'?s a |very |really )?(?:good|great|nice|fair|excellent|interesting) question|accha sawaal|achha sawaal|badhiya sawaal)\b/i, /./],
  ['picture_fill', /\b(?:make (?:it|that|this|the (?:picture|photo|image)) (?:full ?screen|fill the screen|the background)|full ?screen (?:picture|photo|image))\b/i],
  ['replay', /\b(?:play (?:it|this|the (?:talk|scene|story))(?: back)?|replay(?: (?:it|this|the (?:talk|scene|story)))?)\b/i],
];

// Things on the stage you can address by voice, and where they can go.
const OBJ = [
  ['qr', /\b(?:q ?r(?: code)?|the code|scan code|barcode)\b|क्यूआर/i],
  ['picture', /\b(?:picture|photo|photograph|image|pic|tasveer|tasvir|background)\b|तस्वीर|फोटो/i],
  ['captions', /\b(?:captions?|subtitles?|transcript|caption text)\b|कैप्शन/i],
  ['thread', /\b(?:thread|trail|map|graph|nodes|dots|story line|storyline|breadcrumbs?|path)\b/i],
  ['diagram', /\b(?:diagram|chart|route|drawing|sketch|doodle|timeline)\b/i],
  ['label', /\b(?:scene (?:label|name|title)|name tag|corner (?:text|label))\b/i],
  ['text', /\b(?:title|heading|headline|text|words|type|line|lines|number|quote)\b/i],
  ['that', /\b(?:that|it|this|them)\b/i],
];
const VERB = /\b(?:move|put|shift|push|take|drag|slide|place|keep|make|hide|show|remove|bring(?: it)? back|bring back|restore|reset|pin|centre|center|enlarge|shrink|grow|scale|nudge|raise|lower|dim|brighten|le jao|karo|kar do|rakho|chhupao|hatao|dikhao|bada|chhota|chota)\b|हटाओ|दिखाओ|बड़ा|छोटा/i;
const PLACE = [
  ['top-left', /\b(?:top|upper) left\b/i], ['top-right', /\b(?:top|upper) right\b/i], ['bottom-left', /\b(?:bottom|lower) left\b/i], ['bottom-right', /\b(?:bottom|lower) right\b/i],
  ['left', /\b(?:left|baaye?n?|bayen)\b|बाएं|बाएँ/i], ['right', /\b(?:right|daaye?n?|dayen)\b|दाएं|दाएँ/i],
  ['top', /\b(?:top|up|upar|upwards?|higher)\b|ऊपर/i], ['bottom', /\b(?:bottom|down|neeche|niche|downwards?|lower)\b|नीचे/i],
  ['center', /\b(?:cent(?:er|re)|middle|beech|bich)\b|बीच/i], ['corner', /\b(?:corner|kona|kone)\b/i],
  ['bigger', /\b(?:bigger|larger|big|large|huge|enlarge|grow|bada|badi|bara)\b|बड़ा|बड़ी/i], ['smaller', /\b(?:smaller|small|tiny|shrink|little|chhota|chhoti|chota|choti)\b|छोटा|छोटी/i],
  ['full', /\b(?:full ?screen|fill (?:the )?screen|everywhere|whole screen|full)\b/i],
  ['dim', /\b(?:dim(?:mer)?|darker|fade)\b/i], ['bright', /\b(?:bright(?:er|en)?|lighter|clearer)\b/i],
];
function parseLayout(t) {
  const w = words(t).length; if (w > 13) return null;
  const v = t.match(VERB); if (!v) return null;
  let obj = null; for (const [k, re] of OBJ) if (re.test(t)) { obj = k; break; }
  if (!obj) return null;
  const verb = v[0].toLowerCase();
  let place = null; for (const [k, re] of PLACE) if (re.test(t)) { place = k; break; }
  const amount = /\b(?:a (?:little|bit|touch|tad)|slightly|thoda|thodi|zara)\b|थोड़ा/i.test(t) ? 0.5 : /\b(?:a lot|much|way|far|all the way|bahut|kaafi)\b|बहुत/i.test(t) ? 2 : 1;
  const op = /hide|remove|chhupao|hatao|हटाओ/.test(verb) ? 'hide' : /show|bring|restore|dikhao|दिखाओ/.test(verb) ? (place && !/bigger|smaller/.test(place) ? place : 'show') : /reset/.test(verb) ? 'reset'
    : /enlarge|grow/.test(verb) ? 'bigger' : /shrink/.test(verb) ? 'smaller' : /cent/.test(verb) ? 'center' : /dim/.test(verb) ? 'dim' : /brighten/.test(verb) ? 'bright' : /raise/.test(verb) ? 'top' : /lower/.test(verb) ? 'bottom' : place;
  if (!op) return null;
  if (obj === 'that' && /^(?:make|keep|take)\b/.test(verb) && !place) return null;
  return { type: 'layout', obj, op, amount };
}

// Speech that is aimed at the stage or at the speaker's own setup, not at the audience.
const META = new RegExp('^(?:' + [
  `(?:can|could|would|will) (?:you|we|i|someone|somebody)\\b`, `(?:please|pls|kindly)\\b`,
  `(?:pull|bring|throw|put) (?:up|out|back|that|this|it|the|a|an|me|in|on)\\b`, `(?:show|display|give|get|fetch|find|grab|load|search|google) (?:me|us|them|everyone|the|a|an|that|this|it|some|another|my)\\b`,
  `(?:hide|remove|delete|erase|clear|undo|close|dismiss|open|move|shift|drag|nudge|zoom|scroll|resize|enlarge|shrink)\\b`,
  `make (?:it|that|this|the (?:picture|photo|image|text|title|heading|qr|captions?|map|thread|diagram)|them)\\b`,
  `go (?:back|to|up|down|left|right|forward|next|live|home)\\b`, `(?:switch|change) (?:to|the|back|it)\\b`,
  `(?:start|create|add|begin) (?:a |an )?(?:new|fresh|another|blank)\\b`, `(?:take|bring) (?:me|us|it|that|this)\\b`,
  `i (?:want|need|would like|'d like)(?: you)? to (?:see|show|pull|put|bring|move|go|get|have|make|hide|remove|change|open|close|zoom)\\b`,
  `i (?:want|need|would like|'d like) (?:a|an|the|that|this|some|another) (?:picture|photo|image|pic|qr|new|next|previous|different)\\b`,
  `(?:let me|let'?s|let us) (?:see|go (?:back|to|up|down)|have|get|pull|bring|open|close|zoom|move|hide|try (?:that|this|again))\\b`,
  `(?:next|previous|new|another|different|last|first) (?:slide|moment|scene|founder|picture|photo|image|one|page|question)\\b`,
  `(?:stop|wait|hold on|hang on|pause|scratch that|never ?mind|not that|ignore that|forget (?:that|it)|my bad|sorry)\\b`,
  `(?:no+|nope|nahi+|nahin|arre nahi|wrong|galat)(?:$|[\\s,.!]+(?:no+|not|i|that|it|wait|sorry|actually|go|remove|delete|the (?:picture|photo|image|other|next|previous|wrong|first|second|last)|this is(?: wrong| not)|that'?s (?:wrong|not)|don'?t|stop|undo|yaar|wo|woh|ye|yeh|aise nahi|galat))`,
  `i (?:said|meant|mean|was saying|didn'?t (?:say|mean|ask)|did not (?:say|mean|ask)|asked for|told you)\\b`,
  `(?:that'?s|that is|this is|it'?s|it is) (?:not (?:what|right|it|the)|wrong|incorrect|the wrong)\\b`,
  `(?:is (?:this|it|the (?:mic|screen|thing)) (?:working|on|recording|listening)|can (?:you|everyone|everybody) (?:all )?(?:hear|see)|am i (?:audible|visible)|are you (?:listening|there|getting this))\\b`,
  `(?:dikhao|dikha do|hatao|hata do|band karo|kholo|nikalo|lao|bada karo|chhota karo|wapas (?:jao|lao)|aage (?:chalo|badho)|peeche (?:jao|chalo)|ruko|rukiye|ek minute|ek second)\\b`,
  `(?:दिखाओ|हटाओ|बंद करो|खोलो|निकालो|लाओ|रुको|नहीं नहीं|गलत)`,
].join('|') + ')', 'i');

const NAME_STOP = /^(?:Going|Really|So|Very|Is|Will|Please|The|A|An|Now|Here|Up|On|One|Two|Three|Number|Scene|Founder|Startup|Team|And|Is|Called|Named)$/;

function sceneIntent(t) {
  let m = t.match(/\b(?:new scene|next scene|change (?:the )?scene|next founder|next startup|next team|next speaker|next presenter|next pitch|next up(?: is)?|new founder|naya scene|agl[ai] (?:founder|scene|speaker|team|startup))\b|नया सीन|अगला फाउंडर|अगली टीम/i);
  if (m) {
    const rest = t.slice(m.index + m[0].length);
    const lead = words(t.slice(0, m.index)).pop() || '';
    const restN = words(rest.replace(/[.!?]+$/, '')).length;
    // "the next founder in our cohort was our first customer", "humare batch ka next founder bhi...": narrated
    if (/^(?:the|our|my|your|their|his|her|its|a|an|ka|ki|ke|का|की|के|is|this|that|every|each)$/i.test(lead) && restN >= 2) return null;
    if (words(t.slice(0, m.index).replace(POLITE, '')).length >= 3 && restN >= 4 && !/^\s*(?:is|will be|hai|,|:)/i.test(rest)) return null;
    const nm = rest.match(/^\s*(?:is|will be|we have|,|:|-|hai|hain)?\s*(?:called\s+|named\s+)?(\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?)/u);
    const from = rest.match(/\b(?:from|of|with|building|presenting)\s+(\p{Lu}[\p{L}\p{N}'-]+(?:\s\p{Lu}[\p{L}\p{N}'-]+)?)/u);
    const name = nm && !NAME_STOP.test(nm[1].split(' ')[0]) ? nm[1] : '';
    return { type: 'scene_new', name, project: from ? from[1] : '', at: m.index, len: t.length - m.index, strong: true };
  }
  m = t.match(/\b(?:over to|hand(?:ing)?(?: it)? over to|please welcome|let'?s welcome|welcome to the stage|up next is|next we have|now we have)\s+(\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+)?)/u);
  if (m && !NAME_STOP.test(m[1].split(' ')[0])) return { type: 'scene_new', name: m[1], project: '', at: m.index, len: t.length - m.index, strong: true };
  m = t.match(/\b(?:go to|open|show(?: me)?|back to|take me to|jump to|switch to)\s+(?:the\s+)?scene\s+(?:number\s+)?([\p{L}\p{N}]+)/iu) || t.match(/\b(first|second|third|fourth|fifth|sixth|last|pehla|doosra|teesra) (?:scene|founder)\b/i) || t.match(/\bscene\s+(?:number\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i);
  if (m) { const k = ORD[m[1].toLowerCase()] ?? (+m[1] || null); if (k) return { type: 'scene_go', n: k, at: m.index, len: m[0].length, strong: true }; }
  m = t.match(/\b(?:go (?:back )?to|open|show(?: me)?|back to|take me to|jump to|switch to)\s+(\p{Lu}[\p{L}'-]+)(?:'s)?\s+(?:scene|talk|pitch|presentation|story)\b/u);
  if (m) return { type: 'scene_go', name: m[1], at: m.index, len: m[0].length, strong: true };
  return null;
}

const DRAW = /\b(?:draw|sketch|doodle)(?: (?:me|us|it|out))?(?: (?:a|an|the|some))?\s+([\p{L}][\p{L}\s-]{1,24})|([\p{L}]{2,18})\s+(?:draw karo|banao|bana do|ka sketch|ki drawing)\b/iu;

/**
 * parseCommand(text, ctx) → { type, ..., rest } | null
 *   rest = the part of the utterance that is still content for the room (may be '').
 *   ctx.mode: 'live' | 'story' | 'scenes'  (bare picks like "the second one" only work outside live)
 */
export function parseCommand(text, ctx = {}) {
  const raw = norm(text); if (!raw) return null;
  const t = raw.replace(/[.!?]+$/g, '');
  const total = words(t).length;
  const core = t.replace(POLITE, '').replace(TAILS, '').trim();
  const coreN = words(core).length;
  const done = (o, m, src = t) => {
    const idx = m ? src.indexOf(m[0]) : -1;
    let rest = '';
    if (m && src === t) { const a = t.slice(0, idx).replace(POLITE, '').trim(), b = t.slice(idx + m[0].length).replace(TAILS, '').trim(); rest = words(a).length >= 4 ? a : words(b).length >= 4 ? b : ''; }
    return { ...o, rest };
  };

  // scenes first: "next founder is Priya" must never be read as "next"
  const sc = sceneIntent(t);
  if (sc) { const before = t.slice(0, sc.at).replace(POLITE, '').trim(); return { type: sc.type, name: sc.name, project: sc.project, n: sc.n, rest: words(before).length >= 4 ? before : '' }; }

  // pictures: only ever on an explicit ask for a picture / photo / image
  const img = parseImageIntent(t) || wantPicture(t);
  if (img) {
    if (img.kind === 'show') return { type: 'picture', subject: img.subject, lang: img.lang || 'en', rest: '' };
    if (img.kind === 'next' && coreN <= 6) return { type: 'picture_next', rest: '' };
    if (img.kind === 'dismiss') return { type: 'layout', obj: 'picture', op: 'hide', amount: 1, rest: '' };
    if (img.kind === 'expand' && coreN <= 8 && /full ?screen|fill (?:the )?screen|poori screen|पूरी स्क्रीन/i.test(t)) return { type: 'picture_fill', rest: '' };
    if (img.kind === 'expand' && coreN <= 7 && !/\b(?:text|title|heading|qr|captions?|map|thread|diagram)\b/i.test(t)) return { type: 'layout', obj: /\b(?:picture|photo|image)\b/i.test(t) ? 'picture' : 'that', op: 'bigger', amount: 1, rest: '' };
  }

  for (const [type, re, strong] of NAV) {
    const m = t.match(re); if (!m) continue;
    const extra = total - words(m[0]).length;                       // words that are not the command itself
    const before = words(t.slice(0, m.index).replace(POLITE, '')).length, after = words(t.slice(m.index + m[0].length).replace(TAILS, '')).length;
    const lead = words(t.slice(0, m.index)).pop() || '';
    const narrated = /^(?:our|the|my|this|that|a|an|your|their|his|her|its|every|each|hamara|hamari|is|was)$/i.test(lead) || (before >= 1 && after >= 1);   // "our next slide explains revenue" is speech
    const whole = before + after <= 2 && !narrated;
    const edge = strong && strong.test(m[0]) && (before === 0 || after === 0) && extra <= 14 && !narrated;
    if (!whole && !edge) continue;
    if (type === 'export') return done({ type, format: (m[1] || 'markdown').toLowerCase() }, m);
    return done({ type }, m);
  }

  // "the second one", "open Priya's" while looking at the story or at all scenes
  if (ctx.mode && ctx.mode !== 'live' && coreN <= 6) {
    const m = core.match(/\b(?:open|show|go to|pick|choose|select|take me to|jump to|kholo|dikhao)?\s*(?:the\s+|number\s+)?([\p{L}\p{N}]+)(?:\s+(?:one|moment|scene|wala|wali))?$/iu);
    const k = m && ORD[m[1].toLowerCase()];
    if (k) return { type: 'pick', n: k, rest: '' };
    if (/^(?:open|zoom in|this one|that one|select|enter|yes|go|kholo)$/i.test(core)) return { type: 'down', rest: '' };
  }

  const lay = parseLayout(core);
  if (lay && coreN <= 11) {
    if (lay.obj === 'qr' && (lay.op === 'show' || lay.op === 'hide')) return { type: lay.op === 'show' ? 'qr_show' : 'qr_hide', rest: '' };
    return { ...lay, rest: '' };
  }

  const d = core.match(DRAW);
  if (d && coreN <= 8) return { type: 'draw', subject: norm(d[1] || d[2]).toLowerCase(), rest: '' };

  if (META.test(core)) return { type: /^(?:no+|nope|nahi+|nahin|arre nahi|wrong|galat|not that|i (?:said|meant|didn)|that'?s (?:not|wrong)|scratch|never)/i.test(core) ? 'reject' : 'meta', rest: '' };
  return null;
}

// "I want the picture of X", "we need a photo of X", "X ki photo chahiye": asks the stock grammar misses.
const IMG = `(?:images?|pictures?|pics?|photos?|photographs?|tasveer|tasvir|foto|फ़ोटो|फोटो|तस्वीर)`;
const WANT = new RegExp(`\\b(?:i|we)(?:'d| would)? (?:want|need|like|wanna see|want to see|need to see)(?: to have| to get)? (?:a|an|the|that|some|one|another)? ?${IMG} (?:of|for|showing|about|with)\\s+([^,.;!?]+)|\\b(?:how about|what about|maybe|let'?s (?:have|get|see|try)|give me|need) (?:a|an|the|that|some)? ?${IMG} (?:of|for|showing)\\s+([^,.;!?]+)|([^,.;!?]{2,40}?)\\s+(?:ki|ka|की|का)\\s+${IMG}\\s+(?:chahiye|chahie|do|de do|laga do|lagao|चाहिए|दो|लगाओ)`, 'iu');
const FLUFF = new Set('some crazy good great amazing awesome nice beautiful lovely cool best really very super delicious tasty yummy epic insane sick dope proper actual real quick little big huge random kind sort of that this the a an my our your type'.split(' '));
function wantPicture(t) {
  const m = norm(t).toLowerCase().match(WANT); if (!m) return null;
  const s = cleanSubject(m[1] || m[2] || m[3]); return s ? { kind: 'show', subject: s, lang: /[\u0900-\u097F]/.test(s) ? 'hi' : 'en' } : null;
}
export function cleanSubject(s) {
  let w = words(String(s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s'&-]/gu, ' '));
  const cut = w.findIndex((x, i) => i > 0 && /^(?:and|so|because|which|that|please|for|i|we|it|it's|its|is|was|here|there|now|then|okay|ok|right|na|yaar|dikhao|chahiye)$/.test(x));
  if (cut > 0) w = w.slice(0, cut);
  while (w.length > 1 && (FLUFF.has(w[0]) || /^(?:of|mujhe|muje|humein|hume|hamein|hamko|humko|मुझे|हमें|हमको|ek|एक|koi|कोई)$/.test(w[0]))) w.shift();
  while (w.length > 1 && /^(?:of|for|the|a|an|please|now)$/.test(w[w.length - 1])) w.pop();
  w = w.slice(0, 5);
  const out = w.join(' ');
  return out.length >= 2 && !/^(?:it|this|that|them|something|anything|one|me|us|you)$/.test(out) ? out : '';
}
/** Query ladder for a spoken subject: the phrase as said, then with opinion words dropped, then shorter tails. */
export function subjectQueries(subject) {
  const base = cleanSubject(subject); if (!base) return [];
  const w = words(base), core = w.filter((x) => !FLUFF.has(x));
  const out = [core.join(' ')];
  // shorter tails only while they still name the thing: "mumbai local train" -> "local train", never just "room" for "cold storage room"
  for (let i = 1; i < core.length; i++) { const tail = core.slice(i); if (tail.length >= 2) out.push(tail.join(' ')); }   // never a lone last word: "soil sensor" is not "sensor"
  return [...new Set(out.filter((q) => q.length >= 2))].slice(0, 4);
}
