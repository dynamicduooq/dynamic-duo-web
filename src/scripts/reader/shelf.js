// Kệ "Tủ của bạn", ô tìm kiếm, bộ lọc và nút "Đọc tiếp" trên các thẻ truyện.
import { all, fresh, migrate, resume, stories, update } from './library.js';

const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };

function drawShelf(data) {
  const box = document.getElementById('shelf');
  if (!box) return;
  const list = Object.entries(all()).filter(([slug, e]) => data[slug] && !e.hidden && (e.num || e.saved)).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
  box.hidden = !list.length;
  box.querySelector('.shelf-row').replaceChildren(...list.map(([slug, e]) => {
    const s = data[slug], next = resume(s, e), more = fresh(s, e);
    const card = make('div', 'shelf-card'), a = make('a', 'shelf-link');
    a.href = next?.url || s.url;
    const pic = make('img'); pic.src = s.cover; pic.alt = ''; pic.width = 52; pic.height = 78; pic.loading = 'lazy';
    const body = make('span', 'shelf-body');
    body.append(make('b', '', s.title), make('small', '', !next ? 'Đã lưu, chưa đọc' : next.finished ? 'Đã đọc hết chương hiện có' : `Đọc tiếp chương ${next.num}/${s.chapters.length}`));
    if (next) { const bar = make('i', 'shelf-bar'), fill = make('i'); fill.style.width = `${Math.round(((e.read?.length || 0) / Math.max(1, s.chapters.length)) * 100)}%`; bar.append(fill); body.append(bar); }
    if (more) body.append(make('em', '', `+${more} chương mới`));
    a.append(pic, body);
    const x = make('button', 'shelf-x', '✕'); x.type = 'button'; x.title = 'Ẩn khỏi tủ (vẫn giữ các chương đã đọc)'; x.setAttribute('aria-label', `Ẩn ${s.title} khỏi tủ`);
    x.onclick = () => { update(slug, { hidden: true, saved: false }); drawShelf(data); };
    card.append(a, x);
    return card;
  }));
}

function setupFilter() {
  const chips = document.getElementById('filterChips'), search = document.getElementById('storySearch');
  if (!chips) return;
  const cards = [...document.querySelectorAll('#storiesGrid .sc')].map((el) => ({ el, cat: el.dataset.cat, tags: el.dataset.tags.toLowerCase().split(','), text: fold(el.dataset.search) }));
  const tags = new Set();
  let cat = '';
  const apply = () => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    let n = 0;
    for (const c of cards) {
      const ok = (!cat || c.cat === cat) && [...tags].every((t) => c.tags.includes(t)) && words.every((w) => c.text.includes(w));
      c.el.classList.toggle('hidden', !ok); if (ok) n++;
    }
    document.getElementById('flCount').textContent = `${n} truyện`;
    document.getElementById('noRes').classList.toggle('show', !n);
    const any = cat || tags.size || words.length;
    chips.querySelectorAll('.chip').forEach((b) => {
      const on = b.dataset.all ? !cat && !tags.size : b.dataset.cat ? b.dataset.cat === cat : tags.has(b.dataset.tag);
      if (b.id !== 'chipClear') { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); }
    });
    document.getElementById('chipClear').hidden = !any;
  };
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.dataset.cat) cat = cat === b.dataset.cat ? '' : b.dataset.cat;
    else if (b.dataset.tag) { if (!tags.delete(b.dataset.tag)) tags.add(b.dataset.tag); }
    else { cat = ''; tags.clear(); if (b.id === 'chipClear') search.value = ''; }
    apply();
  });
  search.addEventListener('input', apply);
}

const data = stories();
migrate(data);
setupFilter();
const refresh = () => {
  drawShelf(data);
  const lib = all();
  document.querySelectorAll('[data-read]').forEach((a) => {
    const next = resume(data[a.dataset.read], lib[a.dataset.read]);
    if (next) { a.href = next.url; a.textContent = next.finished ? 'Đọc lại →' : `Đọc tiếp C${next.num} →`; }
  });
  // "Mới" chỉ hiện với chương đăng trong 7 ngày gần đây, tính theo lúc độc giả mở trang.
  document.querySelectorAll('[data-date]').forEach((el) => {
    const days = Math.floor((Date.now() - new Date(`${el.dataset.date}T00:00:00`)) / 864e5);
    el.querySelector('.badge-new').hidden = !(days < 7);
    el.querySelector('.ri-when').textContent = days < 1 ? 'hôm nay' : days < 30 ? `${days} ngày trước` : el.dataset.date.split('-').reverse().join('/');
  });
};
refresh();
window.addEventListener('pageshow', (e) => { if (e.persisted) refresh(); }); // bấm Quay lại từ trang đọc
