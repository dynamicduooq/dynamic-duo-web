// Sửa nhiều chương cùng lúc: mở chung một màn hình, tìm và thay ở tất cả, lưu trong một lần.
import { $, $$, busy, confirmBox, html, mount, on, toast, wordCount } from './util.js';
import { chaptersOf, findStory, save } from './store.js';
import { buildChapter, checkChapters, cleanText, formatRange, parseRange, removeJunk } from './chapters.js';
import { enableRichPaste } from './importers.js';
import { go, reload, setDirty } from './router.js';

const MARK = /^=== \[(\d+)\] (.*?) ===[ \t]*$/;
const joinAll = (items) => items.map((x) => `=== [${x.c.num}] ${x.title} ===\n\n${x.body.trim()}\n`).join('\n');
// Tách văn bản gộp về từng chương. Báo lỗi nếu mất hoặc đổi chỗ dòng mốc, để không chương nào bị ghi nhầm.
function splitAll(text, items) {
  const parts = [];
  let before = '';
  for (const line of text.split('\n')) {
    const m = MARK.exec(line);
    if (m) parts.push({ num: Number(m[1]), title: m[2].trim(), lines: [] });
    else if (parts.length) parts.at(-1).lines.push(line);
    else before += line.trim();
  }
  if (before) throw new Error('Có nội dung nằm trước dòng mốc đầu tiên. Hãy chuyển nó xuống dưới dòng === […] ===.');
  items.forEach((x, i) => { if (parts[i]?.num !== x.c.num) throw new Error(`Dòng mốc "=== [${x.c.num}] … ===" bị mất, trùng hoặc đổi chỗ. Hãy đặt lại đúng thứ tự.`); });
  if (parts.length !== items.length) throw new Error(`Có dòng mốc thừa: === [${parts[items.length].num}] ===.`);
  return parts.map((p) => ({ title: p.title, body: p.lines.join('\n').trim() }));
}

let timer;
export async function bulkEditor(el, slug, range = '') {
  clearInterval(timer);
  const s = findStory(slug);
  if (!s) return mount(el, html`<p class="empty">Không có truyện này.</p>`);
  mount(el, html`<p class="loading">Đang tải chương…</p>`);
  const all = await chaptersOf(slug);
  if (!el.isConnected) return;
  const want = new Set(parseRange(range));
  const items = all.filter((c) => want.has(c.num)).map((c) => ({ c, title: c.title, body: c.body }));
  const picker = html`<form class="row range"><label>Chương <input name="r" value="${formatRange([...want])}" placeholder="vd: 60-71, 74" aria-label="Các chương cần mở" required></label><button class="btn">Mở</button></form>`;
  const head = html`<a class="back" href="#/truyen/${slug}">← ${s.title}</a><header class="head"><div><h1>Sửa nhiều chương cùng lúc</h1><p>${items.length ? `${items.length} chương đang mở. Lưu một lần cho tất cả.` : 'Gõ khoảng chương cần sửa, ví dụ 60-71.'}</p></div>${picker}</header>`;
  const wirePicker = () => { const r = $('.range', el); r.onsubmit = (e) => { e.preventDefault(); go(`/truyen/${slug}/nhieu/${formatRange(parseRange(r.r.value)) || '0'}`); }; };
  if (!items.length) { mount(el, html`${head}<p class="empty">Không có chương nào trong khoảng này.</p>`); return wirePicker(); }

  mount(el, html`${head}
    <div class="restore note" hidden></div>
    <div class="card together">
      <div class="row"><div class="seg" role="group" aria-label="Cách hiện"><button type="button" data-mode="parts" aria-pressed="true">Từng chương</button><button type="button" data-mode="merged" aria-pressed="false">Gộp một văn bản</button></div>
        <button type="button" class="btn sm" data-do="junk" title="Bỏ menu chọn chương, khung nhạc dính theo khi sao chép từ WordPress">🧹 Xóa rác WordPress</button><button type="button" class="btn sm" data-do="clean" title="Bỏ dòng trống thừa, mỗi dòng thành một đoạn">✨ Dọn dòng</button><button type="button" class="btn sm" data-do="undo" disabled>↶ Hoàn tác</button></div>
      <div class="find row"><input type="text" name="find" placeholder="Tìm trong tất cả chương…" aria-label="Tìm"><input type="text" name="rep" placeholder="Thay bằng…" aria-label="Thay bằng"><label class="check"><input type="checkbox" name="cs" checked> Phân biệt hoa thường</label><button type="button" class="btn sm" data-do="replace">Thay tất cả</button><span class="dim" role="status"></span></div>
      <nav class="jump" aria-label="Nhảy tới chương">${items.map((x, i) => html`<a href="#" data-jump="${i}">${x.c.num}</a>`)}</nav>
    </div>
    <div class="parts">${items.map((x, i) => html`<section class="card part" data-i="${i}"><header><b>${x.c.num}</b><input name="title" aria-label="Tên chương ${x.c.num}">${x.c.draft && html`<span class="tag draft">Nháp</span>`}<small class="count"></small></header>
      <p class="note" hidden></p><textarea aria-label="Nội dung chương ${x.c.num}" spellcheck="false"></textarea></section>`)}</div>
    <textarea class="merged card" aria-label="Nội dung các chương gộp lại" spellcheck="false" hidden></textarea>
    <div class="row end bar"><span class="saved dim grow"></span><button type="button" class="btn" data-reset disabled>Bỏ thay đổi</button><button type="button" class="btn primary" data-save disabled>Chưa có gì thay đổi</button></div>`);
  wirePicker();

  const parts = $$('.part', el), merged = $('.merged', el), find = $('[name=find]', el), note = $('.find [role=status]', el);
  let mode = 'parts', undo = [];
  const changed = (x) => x.title !== x.c.title || x.body !== x.c.body;
  const status = () => {
    const n = items.filter(changed).length, b = $('[data-save]', el);
    items.forEach((x, i) => {
      parts[i].classList.toggle('changed', changed(x)); $$('.jump a', el)[i].classList.toggle('changed', changed(x));
      $('.count', parts[i]).textContent = `${wordCount(x.body).toLocaleString('vi')} từ`;
    });
    b.disabled = !n; b.textContent = n ? `Lưu ${n} chương đã sửa` : 'Chưa có gì thay đổi';
    $('[data-reset]', el).disabled = !n; $('[data-do=undo]', el).disabled = !undo.length;
    setDirty(n > 0);
  };
  const problems = () => {
    const now = all.map((c) => { const x = items.find((y) => y.c === c); return x ? { ...c, title: x.title, body: x.body } : c; });
    const bad = new Map(checkChapters(now).map((p) => [p.chapter.path, p.problems]));
    items.forEach((x, i) => { const p = $('.note', parts[i]), list = bad.get(x.c.path); p.hidden = !list; p.textContent = list ? `⚠️ ${list.join(' · ')}` : ''; });
  };
  const fill = () => {
    items.forEach((x, i) => { const t = $('textarea', parts[i]), h = $('[name=title]', parts[i]); if (t.value !== x.body) t.value = x.body; if (h.value !== x.title) h.value = x.title; });
    if (mode === 'merged') merged.value = joinAll(items);
    status(); problems();
  };
  // Đọc lại từ ô gộp trước khi làm gì đó; trả về false nếu dòng mốc bị hỏng.
  const pull = () => {
    if (mode !== 'merged') return true;
    try { splitAll(merged.value, items).forEach((v, i) => Object.assign(items[i], v)); merged.removeAttribute('aria-invalid'); return true; }
    catch (e) { merged.setAttribute('aria-invalid', 'true'); toast(e.message, 'error'); return false; }
  };
  const applyAll = (fn) => {
    if (!pull()) return 0;
    const before = items.map(({ title, body }) => ({ title, body }));
    let n = 0;
    items.forEach((x) => { const v = fn(x); if (v !== x.body) { x.body = v; n++; } });
    if (n) { undo.push(before); if (undo.length > 20) undo.shift(); }
    fill(); return n;
  };
  const pattern = () => find.value && new RegExp(find.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $('[name=cs]', el).checked ? 'g' : 'gi');
  const countFound = () => {
    const re = pattern();
    if (!re) { note.textContent = ''; return; }
    const src = mode === 'merged' ? [merged.value] : items.map((x) => x.body);
    const hits = src.map((t) => (t.match(re) || []).length);
    const n = hits.reduce((a, b) => a + b, 0);
    note.textContent = n ? `${n} chỗ${mode === 'parts' ? ` trong ${hits.filter(Boolean).length} chương` : ''}` : 'Không tìm thấy';
  };
  const act = {
    junk: () => { const n = applyAll((x) => removeJunk(x.body)); toast(n ? `Đã dọn rác ở ${n} chương.` : 'Không thấy rác WordPress.', n ? 'success' : 'info'); },
    clean: () => { const n = applyAll((x) => cleanText(x.body)); toast(n ? `Đã dọn dòng ở ${n} chương.` : 'Các chương đã gọn sẵn.', n ? 'success' : 'info'); },
    replace: () => {
      const re = pattern(); if (!re) return find.focus();
      const to = $('[name=rep]', el).value; let hits = 0;
      const n = applyAll((x) => x.body.replace(re, () => { hits++; return to; }));
      note.textContent = n ? `Đã thay ${hits} chỗ trong ${n} chương` : 'Không tìm thấy';
    },
    undo: () => { const v = undo.pop(); if (!v) return; v.forEach((x, i) => Object.assign(items[i], x)); fill(); toast('Đã hoàn tác.'); },
  };
  on(el, 'click', '[data-do]', (_, b) => act[b.dataset.do]());
  on(el, 'click', '[data-mode]', (_, b) => {
    if (b.dataset.mode === mode || !pull()) return;
    mode = b.dataset.mode;
    $$('[data-mode]', el).forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('.parts', el).hidden = mode === 'merged'; merged.hidden = mode !== 'merged';
    fill(); countFound();
  });
  on(el, 'click', '[data-jump]', (e, a) => {
    e.preventDefault();
    const i = Number(a.dataset.jump);
    if (mode === 'parts') return parts[i].scrollIntoView({ behavior: 'smooth' });
    const at = merged.value.indexOf(`=== [${items[i].c.num}] `);
    if (at < 0) return;
    merged.focus(); merged.setSelectionRange(at, at);
    merged.scrollTop = merged.scrollHeight * (at / merged.value.length) - 40;
  });
  let wait;
  el.addEventListener('input', (e) => {
    if (e.target === find || e.target.name === 'cs') return countFound();
    const p = e.target.closest('.part');
    if (p) { const x = items[p.dataset.i]; if (e.target.name === 'title') x.title = e.target.value.trim(); else x.body = e.target.value; }
    else if (e.target === merged) { try { splitAll(merged.value, items).forEach((v, i) => Object.assign(items[i], v)); merged.removeAttribute('aria-invalid'); } catch { merged.setAttribute('aria-invalid', 'true'); setDirty(true); return; } }
    else return;
    status(); clearTimeout(wait); wait = setTimeout(problems, 600);
  });
  find.addEventListener('keydown', (e) => { if (e.key === 'Enter') countFound(); });
  $$('.part textarea', el).forEach(enableRichPaste); enableRichPaste(merged);

  // Tự lưu trên máy những chương đang sửa dở.
  const key = `dd_bulk:${slug}`;
  let last = '';
  timer = setInterval(() => {
    if (!merged.isConnected) return clearInterval(timer);
    const v = JSON.stringify(items.filter(changed).map((x) => ({ path: x.c.path, sha: x.c.sha, title: x.title, body: x.body })));
    if (v === last || (v === '[]' && !last)) return;
    try { if (v === '[]') localStorage.removeItem(key); else localStorage.setItem(key, v); last = v; $('.saved', el).textContent = v === '[]' ? '' : `Đã tự lưu trên máy lúc ${new Date().toLocaleTimeString('vi-VN', { timeStyle: 'short' })}`; }
    catch { $('.saved', el).textContent = 'Không tự lưu được: bộ nhớ trình duyệt đã đầy'; }
  }, 3000);
  let old = [];
  try { old = JSON.parse(localStorage.getItem(key)) || []; } catch { /* bản tự lưu hỏng thì bỏ qua */ }
  old = old.map((o) => ({ ...o, x: items.find((x) => x.c.path === o.path) })).filter((o) => o.x && (o.body !== o.x.body || o.title !== o.x.title));
  if (old.length) {
    const stale = old.some((o) => o.sha !== o.x.c.sha);
    const box = mount($('.restore', el), html`Có ${old.length} chương đang sửa dở trên máy này${stale && ', một số dựa trên phiên bản cũ'}. <button type="button" class="btn sm primary">Khôi phục</button> <button type="button" class="btn sm">Bỏ đi</button>`);
    box.hidden = false;
    const [yes, no] = $$('button', box);
    yes.onclick = () => { if (!pull()) return; undo.push(items.map(({ title, body }) => ({ title, body }))); for (const o of old) Object.assign(o.x, { title: o.title, body: o.body }); box.hidden = true; fill(); };
    no.onclick = () => { localStorage.removeItem(key); box.hidden = true; };
  }

  $('[data-reset]', el).onclick = async () => {
    if (!await confirmBox({ title: 'Bỏ mọi thay đổi?', body: 'Các chương trở về như lúc mới mở.', ok: 'Bỏ thay đổi', danger: true })) return;
    items.forEach((x) => { x.title = x.c.title; x.body = x.c.body; }); undo = [];
    localStorage.removeItem(key); fill();
  };
  $('[data-save]', el).onclick = async (e) => {
    const btn = e.currentTarget;
    if (!pull()) return;
    const list = items.filter(changed);
    const empty = list.find((x) => !x.body.trim() || !x.title);
    if (empty) return toast(`Chương ${empty.c.num} đang trống nội dung hoặc tên.`, 'error');
    const names = list.slice(0, 12).map((x) => `• ${x.title} (${wordCount(x.c.body).toLocaleString('vi')} → ${wordCount(x.body).toLocaleString('vi')} từ)`).join('\n') + (list.length > 12 ? `\n… và ${list.length - 12} chương nữa` : '');
    if (!await confirmBox({ title: `Lưu ${list.length} chương?`, body: names, ok: 'Lưu tất cả' })) return;
    busy(btn, 'Đang lưu…', async () => {
      const files = list.map(({ c, title, body }) => ({ path: c.path, text: buildChapter(c.text, title === c.title ? {} : { title }, body) }));
      await save(`✏️ Sửa ${list.length} chương (${formatRange(list.map((x) => x.c.num))}): ${s.title}`, files, Object.fromEntries(list.map((x) => [x.c.path, x.c.sha])));
      localStorage.removeItem(key); setDirty(false);
      toast(`Đã lưu ${list.length} chương. Web sẽ cập nhật sau khoảng 1–2 phút.`);
      reload();
    });
  };
  fill();
}
