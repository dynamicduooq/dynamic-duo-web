// Nghe truyện: đọc từng câu, tô sáng đoạn đang đọc, nhớ giọng và tốc độ, hết chương thì tự sang chương sau.
import { snack, textOf } from './chapter.js';
const NEXT = 'dd_tts_next';

export function setupTts(content, nextUrl) {
  const $ = (id) => document.getElementById(id), synth = window.speechSynthesis;
  const play = $('btnPlayTTS'), pause = $('btnPauseTTS'), stop = $('btnStopTTS'), pick = $('aaVoiceSelect'), rate = $('aaRateRange'), auto = $('aaAutoNext'), warn = $('aaWarn');
  if (!play) return;
  if (!synth) { play.closest('.auto-audio-player').hidden = true; return; }
  let list = [], at = 0, voices = [], state = 'idle', turn = 0, marked = null;

  rate.value = localStorage.getItem('dd_tts_rate') || 1;
  auto.checked = localStorage.getItem('dd_tts_auto') !== '0';
  const showRate = () => { $('aaRateValue').textContent = `${Number(rate.value).toFixed(1)}x`; };
  showRate();

  const loadVoices = () => {
    const every = synth.getVoices();
    if (!every.length) return;
    voices = every.filter((v) => /^vi/i.test(v.lang) || /viet/i.test(v.name));
    // Giọng nước ngoài đọc tiếng Việt không thể nghe được, nên nói rõ thay vì phát ra tiếng vô nghĩa.
    warn.hidden = voices.length > 0;
    if (!voices.length) voices = every;
    const saved = localStorage.getItem('dd_tts_voice');
    pick.replaceChildren(...voices.map((v, i) => new Option(`${v.name} (${v.lang})`, i, false, v.voiceURI === saved)));
  };
  loadVoices(); synth.addEventListener?.('voiceschanged', loadVoices);

  const mark = (p) => {
    if (p === marked) return;
    marked?.classList.remove('tts-now'); marked = p;
    if (!p) return;
    p.classList.add('tts-now');
    const r = p.getBoundingClientRect();
    if (r.top < 80 || r.top > innerHeight * 0.75) p.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const ui = (s) => {
    state = s;
    play.hidden = s === 'on'; pause.hidden = s !== 'on'; stop.hidden = s === 'idle';
    play.closest('.auto-audio-player').classList.toggle('live', s !== 'idle'); // ghim ở trên cùng để lúc nào cũng tắt được
    play.textContent = s === 'paused' ? '▶ Tiếp tục' : '▶ Nghe';
  };
  const halt = () => { turn++; synth.cancel(); };
  const reset = () => { halt(); at = 0; mark(null); ui('idle'); };
  const build = () => {
    list = [...content.querySelectorAll('h1,h2,h3,p[data-p]')].filter((p) => !p.closest('.dd-note,.editor-note-box')).flatMap((p) =>
      (textOf(p).match(/[^.?!…\n]+[.?!…”"’]*/g) || []).map((t) => t.trim()).filter((t) => /[\p{L}\p{N}]/u.test(t)).map((text) => ({ text, p })));
  };
  function speak() {
    halt();
    if (at >= list.length) return finish();
    const mine = turn, { text, p } = list[at], u = new SpeechSynthesisUtterance(text), v = voices[pick.value];
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'vi-VN';
    u.rate = Number(rate.value) || 1;
    // `turn` đổi mỗi khi dừng hoặc nhảy câu, nên câu bị cắt ngang không kéo theo câu kế tiếp.
    u.onend = () => { if (mine === turn) { at++; speak(); } };
    u.onerror = (e) => {
      if (mine !== turn) return;
      if (e.error === 'not-allowed') { ui('paused'); snack('Trình duyệt cần bạn chạm một lần để đọc tiếp chương này.', '▶ Nghe', () => start()); } else reset();
    };
    mark(p); ui('on'); synth.speak(u);
  }
  function finish() {
    reset();
    if (nextUrl && auto.checked) { sessionStorage.setItem(NEXT, nextUrl); location.href = nextUrl; }
  }
  const start = () => { if (!list.length) build(); if (list.length) speak(); };
  play.onclick = start;
  pause.onclick = () => { halt(); ui('paused'); };
  stop.onclick = reset;
  const jump = (d) => { if (!list.length) build(); if (!list.length) return; at = Math.max(0, Math.min(list.length - 1, at + d)); speak(); };
  $('btnNextSent').onclick = () => jump(1); $('btnPrevSent').onclick = () => jump(-1);
  $('btnToggleAudioSet').onclick = (e) => e.currentTarget.setAttribute('aria-expanded', $('aaSettings').classList.toggle('open'));
  rate.oninput = showRate;
  rate.onchange = () => { localStorage.setItem('dd_tts_rate', rate.value); if (state === 'on') speak(); };
  pick.onchange = () => { localStorage.setItem('dd_tts_voice', voices[pick.value]?.voiceURI || ''); if (state === 'on') speak(); };
  auto.onchange = () => localStorage.setItem('dd_tts_auto', auto.checked ? '1' : '0');
  addEventListener('pagehide', halt);

  const came = sessionStorage.getItem(NEXT); sessionStorage.removeItem(NEXT);
  if (came && new URL(came, location.href).pathname === location.pathname) setTimeout(start, 600);
}
