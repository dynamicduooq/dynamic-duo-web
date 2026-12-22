// Trang đọc: nhớ chỗ đang đọc, đánh dấu chương đã đọc, ẩn thanh menu khi cuộn xuống, cuộn tự động và báo lỗi.
import { get, markRead, update } from './library.js';
import { ready } from './comments.js';

/** Thanh nhắn nhỏ ở cuối màn hình, có thể kèm một nút. */
export function snack(text, action, run, ms = 9000) {
  document.querySelector('.snack')?.remove();
  const el = document.createElement('div');
  el.className = 'snack'; el.setAttribute('role', 'status');
  el.append(Object.assign(document.createElement('span'), { textContent: text }));
  if (action) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: action }); b.onclick = () => { el.remove(); run(); }; el.append(b); }
  const x = Object.assign(document.createElement('button'), { type: 'button', textContent: '✕', className: 'x' }); x.setAttribute('aria-label', 'Đóng'); x.onclick = () => el.remove();
  el.append(x); document.body.append(el);
  setTimeout(() => el.remove(), ms);
}

const paras = (content) => [...content.querySelectorAll('p[data-p]')];
// Bong bóng đếm bình luận nằm trong đoạn văn nên phải bỏ ra khi lấy chữ.
export const textOf = (p) => { const c = p.cloneNode(true); c.querySelectorAll('.ic-trigger,.dd-ref').forEach((x) => x.remove()); return c.textContent.trim(); };
/** Đoạn văn đang nằm ở mép trên màn hình. */
export const topPara = (content) => paras(content).find((p) => p.getBoundingClientRect().bottom > 80);

export function trackReading(content, { slug, num, count }) {
  const before = get(slug);
  const jump = (n) => { const p = content.querySelector(`p[data-p="${n}"]`); if (p) window.scrollTo({ top: p.getBoundingClientRect().top + scrollY - 90, behavior: 'instant' }); };
  const same = before.num === num && before.p > 2 && before.pct < 90;
  if (same && location.hash === '#tiep') document.fonts.ready.then(() => jump(before.p));
  else if (same && scrollY < 200) snack(`Lần trước bạn đọc tới ${before.pct}% chương này.`, 'Đọc tiếp', () => jump(before.p));
  if (location.hash === '#tiep') history.replaceState(null, '', location.pathname);

  // Giữ nguyên chỗ cũ cho tới khi độc giả thật sự cuộn, để lỡ mở lại chương không làm mất dấu.
  if (!same) update(slug, { num, p: 0, pct: 0, ts: Date.now(), seen: count, hidden: false });
  else update(slug, { ts: Date.now(), seen: count, hidden: false });
  let timer;
  const save = () => {
    clearTimeout(timer); timer = null;
    const box = content.getBoundingClientRect(), pct = Math.max(0, Math.min(100, Math.round(((innerHeight - box.top) / box.height) * 100)));
    if (scrollY < 200) return;
    update(slug, { num, p: Number(topPara(content)?.dataset.p || 0), pct });
    if (pct >= 90) markRead(slug, num);
  };
  addEventListener('scroll', () => { timer ??= setTimeout(save, 800); }, { passive: true });
  addEventListener('pagehide', () => { if (timer) save(); });
  document.querySelectorAll('[data-next]').forEach((a) => a.addEventListener('click', () => markRead(slug, num)));
}

export function hideNavOnScroll() {
  let last = scrollY;
  addEventListener('scroll', () => {
    if (Math.abs(scrollY - last) < 12) return;
    const reading = document.querySelector('.auto-audio-player.live'); // đang nghe thì chỗ trên cùng dành cho nút nghe
    document.body.classList.toggle('nav-away', (reading ? scrollY > 60 : scrollY > last && scrollY > 300) && !document.getElementById('mobileMenu')?.classList.contains('open'));
    last = scrollY;
  }, { passive: true });
}

export function autoScroll(btn, speedBtns) {
  let on = false, lock = null, frame, prev, rest = 0;
  const speed = () => Number(localStorage.getItem('dd_scroll_speed')) || 45; // điểm ảnh mỗi giây
  const step = (t) => {
    if (!on) return;
    rest += (speed() * Math.min(100, t - (prev ?? t))) / 1000; prev = t;
    const px = Math.floor(rest); // cuộn từng điểm ảnh nguyên, phần lẻ để dành cho khung hình sau
    if (px) { rest -= px; window.scrollBy({ top: px, behavior: 'instant' }); }
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) return set(false);
    frame = requestAnimationFrame(step);
  };
  const set = async (v) => {
    on = v; btn.classList.toggle('on', v); btn.setAttribute('aria-pressed', v); cancelAnimationFrame(frame);
    if (v) { prev = null; frame = requestAnimationFrame(step); try { const got = await navigator.wakeLock?.request('screen'); if (on) lock = got; else got?.release(); } catch { /* máy không cho giữ sáng màn hình */ } }
    else { lock?.release(); lock = null; }
  };
  btn.addEventListener('click', () => { document.getElementById('toolFabWrap')?.classList.remove('open'); set(!on); });
  const stop = (e) => { if (on && !e.target.closest?.('.tool-fab-wrap,.rs-popup')) set(false); };
  addEventListener('touchstart', stop, { passive: true }); addEventListener('wheel', stop, { passive: true });
  const sync = () => speedBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === speed()));
  speedBtns.forEach((b) => b.addEventListener('click', () => { localStorage.setItem('dd_scroll_speed', b.dataset.speed); sync(); }));
  sync();
}

/** Báo lỗi: tự kèm tên truyện, số chương và đoạn đang đọc, rồi gửi vào hộp thư riêng của chủ nhà. */
export function reportError(btn, dialog, content, { story, title }) {
  const form = dialog.querySelector('form'), quote = dialog.querySelector('.rp-quote');
  let spot = '', seen = '';
  // Nút nằm cuối chương, nên nhớ đoạn đang đọc gần nhất thay vì đoạn cuối cùng.
  document.querySelectorAll('[data-report]').forEach((b) => b.addEventListener('click', () => {
    const p = b === btn ? null : topPara(content);
    spot = p ? textOf(p).slice(0, 120) : ''; seen = p ? `đoạn ${Number(p.dataset.p) + 1}` : '';
    quote.hidden = !spot; quote.textContent = spot ? `Gần đoạn: “${spot}…”` : '';
    dialog.showModal();
  }));
  dialog.querySelector('.rp-cancel').onclick = () => dialog.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const send = form.querySelector('[type=submit]'), text = form.text.value.trim();
    send.disabled = true;
    try {
      const fb = await Promise.race([ready(), new Promise((_, no) => setTimeout(() => no(new Error('chưa kết nối được, bạn thử lại sau nhé')), 8000))]);
      await fb.post(fb.inbox(), { name: localStorage.getItem('dd_commenter_name') || '', text: [`🚩 Báo lỗi: ${form.kind.value}`, `${story} · ${title}`, spot && `Gần ${seen}: “${spot}…”`, text, location.origin + location.pathname].filter(Boolean).join('\n') });
      form.reset(); dialog.close(); snack('Đã gửi, cảm ơn bạn! Trả lời của tụi mình sẽ hiện ở mục Lời nhắn trên trang chủ.');
    } catch (err) { alert(window.__ddFirebase?.explain?.(err) || `Có lỗi: ${err.message}`); } finally { send.disabled = false; }
  };
}
