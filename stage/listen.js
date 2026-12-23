// listen.js: Chrome's speech recogniser, kept alive, with long unbroken speech committed clause by clause.
const JOIN = /^(?:and|but|so|because|then|which|also|now|aur|lekin|toh|to|kyunki|phir|par)$/i;
// Chrome on Android repeats finals when it runs continuously, so there it listens one sentence at a time.
const ONE_SHOT = /android/i.test(globalThis.navigator?.userAgent || '');
export function listen({ lang = 'en-IN', onInterim = () => {}, onFinal = () => {}, onState = () => {} } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onState('unsupported'); return { start() {}, stop() {}, setLang() {}, get on() { return false; }, supported: false }; }
  let rec = null, want = false, last = Date.now(), cur = lang, done = 0, on = false;
  const make = () => {
    rec = new SR(); rec.lang = cur; rec.continuous = !ONE_SHOT; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onstart = () => { on = true; onState('on'); };
    rec.onresult = (e) => {
      last = Date.now(); let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], text = r[0].transcript.trim();
        if (r.isFinal) { const w = text.split(/\s+/); const rest = w.slice(Math.min(done, w.length)).join(' '); done = 0; if (rest) onFinal(rest, r[0].confidence || 0.9); }
        else interim += ' ' + text;
      }
      interim = interim.trim(); if (!interim) { onInterim(''); return; }
      const w = interim.split(/\s+/); if (done > w.length) done = 0;
      const open = w.length - done;
      if (open >= 12) {                       // a long run without a pause: commit up to the last clause break
        let cut = -1; for (let i = w.length - 4; i > done + 5; i--) if (JOIN.test(w[i]) || /[,.;?!]$/.test(w[i - 1])) { cut = i; break; }
        if (cut < 0 && open >= 24) cut = w.length - 4;
        if (cut > done) { const part = w.slice(done, cut).join(' '); done = cut; onFinal(part, 0.8); }
      }
      onInterim(w.slice(done).join(' '));
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want = false; onState('blocked'); } else if (e.error === 'network' || e.error === 'audio-capture') { want = false; onState(e.error); } else if (e.error !== 'no-speech' && e.error !== 'aborted') onState('err:' + e.error); };
    rec.onend = () => { on = false; done = 0; if (want) setTimeout(() => { try { make(); rec.start(); } catch {} }, 120); else onState('off'); };
  };
  setInterval(() => { if (want && Date.now() - last > 50000) { last = Date.now(); try { rec.abort(); } catch {} } }, 5000);
  return {
    start() { if (want) return; want = true; last = Date.now(); try { make(); rec.start(); } catch (e) { onState('err:' + e.message); } },
    stop() { want = false; try { rec.stop(); } catch {} },
    setLang(l) { if (l === cur) return; cur = l; if (want) { try { rec.abort(); } catch {} } },
    supported: true, get on() { return want; }, get lang() { return cur; },
  };
}
