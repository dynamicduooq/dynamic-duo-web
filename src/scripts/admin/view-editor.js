// Soạn và sửa từng chương.
import { marked } from 'marked';
import { $, SITE, busy, confirmBox, html, mount, on, splitTags, toast, today, wordCount } from './util.js';
import { chaptersOf, draftPath, findStory, livePath, save } from './store.js';
import { buildChapter, chapterFile, cleanText, parseChapter, withHeading } from './chapters.js';
import { ACCEPT, enableRichPaste, fileToMd } from './importers.js';
import { go, setDirty } from './router.js';
import { fileAt, history } from './github.js';
import { askSchedule, fmtAt } from './schedule.js';
import { convertNotes } from '../reader/notes.js';

const PREVIEW_CSS = `body{font:18px/1.9 Georgia,serif;color:#1e3a5f;margin:0;padding:20px 24px;overflow-wrap:anywhere}h1,h2,h3{text-align:center;color:#0369a1;line-height:1.4}p{text-align:justify;margin:0 0 1.1em}
blockquote{margin:20px 0;padding:12px 18px;border-left:3px solid #bae6fd;background:#f0f9ff}hr{border:0;text-align:center;margin:32px 0}hr:after{content:"𓆝 𓆟 𓆞 𓆝 𓆟";color:#7dd3fc}img{max-width:100%}
.dd-note{margin:14px 0;padding:0 16px;background:#f0f9ff;border-left:3px solid #0ea5e9;font-size:.85em}.dd-note summary{padding:9px 0;cursor:pointer;font-weight:600;color:#0369a1}.dd-note>div{padding:9px 0 12px;border-top:1px dashed #bae6fd;font-style:italic}.dd-ref{border:0;background:none;padding:0 3px;font:inherit;font-weight:700;color:#0284c7}`;
// sandbox không có quyền chạy mã, nên nội dung dán từ nơi khác không thể đụng tới GitHub token.
export const previewFrame = html`<iframe class="preview" sandbox="" title="Xem trước"></iframe>`;
export function setPreview(frame, md) {
  const { body } = new DOMParser().parseFromString(marked.parse(md), 'text/html');
  convertNotes(body); // hiện chú thích giống hệt trên web
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>${PREVIEW_CSS}</style>${body.innerHTML}`;
}

// Xem và lấy lại nội dung của những lần lưu trước.
async function pastVersions(c, use) {
  const list = (await history(c.path)).slice(1);
  if (!list.length) return toast('Chương này chưa có bản cũ nào.', 'info');
  const d = document.createElement('dialog');
  d.className = 'modal wide';
  mount(d, html`<h3>Bản cũ của ${c.title}</h3><label class="field">Chọn lần lưu<select>${list.map((v) => html`<option value="${v.sha}">${new Date(v.date).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })} · ${v.message}</option>`)}</select></label>
    ${previewFrame}<div class="row end"><button class="btn" data-no>Đóng</button><button class="btn primary" data-yes disabled>Dùng bản này</button></div>`);
  const sel = $('select', d), yes = $('[data-yes]', d);
  let old;
  const show = async () => {
    const sha = sel.value; yes.disabled = true;
    try { const v = parseChapter(await fileAt(c.path, sha)); if (sha !== sel.value) return; old = v; setPreview($('iframe', d), old.body); yes.disabled = false; }
    catch (e) { toast(e.message, 'error'); }
  };
  sel.onchange = show;
  $('[data-no]', d).onclick = () => d.close();
  yes.onclick = () => { d.close(); use(old); };
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal(); show();
}

let timer;
export async function editor(el, slug, file) {
  clearInterval(timer);
  const s = findStory(slug);
  if (!s) return mount(el, html`<p class="empty">Không có truyện này.</p>`);
  mount(el, html`<p class="loading">Đang tải chương…</p>`);
  const all = await chaptersOf(slug);
  if (!el.isConnected) return;
  const isNew = file === '+moi';
  const c = isNew ? null : all.find((x) => x.file === file);
  if (!isNew && !c) return mount(el, html`<p class="empty">Không tìm thấy chương này. <a href="#/truyen/${slug}">Về danh sách chương</a></p>`);
  const at = c ? all.indexOf(c) : -1;
  const m = c?.meta || {};
  const start = {
    title: c ? c.title : '', num: c ? c.num : Math.max(0, ...all.map((x) => x.num)) + 1, date: String(m.date || today()).slice(0, 10),
    tags: (m.tags || (c ? [] : s.info.tags) || []).join(', '), desc: m.description || '', note: m.editor_note || '', body: c?.body || '',
  };
  mount(el, html`<a class="back" href="#/truyen/${slug}">← ${s.title}</a>
    <header class="head"><div><h1>${c ? `Sửa: ${c.title}` : 'Viết chương mới'}</h1><p>${c ? (c.draft ? (m.publish_at ? `⏰ Sẽ tự lên web lúc ${fmtAt(m.publish_at)}` : '📝 Đang là bản nháp, độc giả chưa thấy') : html`🌐 Đã đăng · <a href="${SITE}/truyen/${slug}/${c.file.replace('.md', '/')}" target="_blank" rel="noopener">xem trên web ↗</a>`) : 'Nội dung được tự lưu trên máy này trong lúc bạn viết.'}</p></div>
      <div class="row">${at > 0 && html`<a class="btn sm" href="#/truyen/${slug}/soan/${all[at - 1].file}">← Trước</a>`}${c && at < all.length - 1 && html`<a class="btn sm" href="#/truyen/${slug}/soan/${all[at + 1].file}">Sau →</a>`}</div></header>
    <div class="restore note" hidden></div>
    <form class="editor">
      <div class="card grid three">
        <label class="field span2">Tên chương *<input name="t" required placeholder="Chương ${start.num}: Tên chương"></label>
        <label class="field">Số chương *<input name="num" type="number" min="1" step="1" required></label>
        <details class="wide"><summary>Tùy chọn thêm (ngày đăng, tag, mô tả, lời editor)</summary><div class="grid">
          <label class="field">Ngày đăng<input name="date" type="date"></label>
          <label class="field">Tag (cách nhau bằng dấu phẩy)<input name="tags"></label>
          <label class="field wide">Mô tả khi chia sẻ link<input name="desc"></label>
          <label class="field wide">Lời editor (hiện cuối chương)<textarea name="note" rows="2"></textarea></label></div></details>
      </div>
      <div class="card pad0">
        <div class="tools" role="toolbar" aria-label="Định dạng">
          <button type="button" data-f="b" title="In đậm (Ctrl+B)"><b>B</b></button><button type="button" data-f="i" title="In nghiêng (Ctrl+I)"><i>I</i></button><button type="button" data-f="u" title="Gạch chân"><u>U</u></button>
          <button type="button" data-f="center">Căn giữa</button><button type="button" data-f="quote">Trích dẫn</button><button type="button" data-f="hr">Ngắt cảnh 𓆝</button>
          <button type="button" data-f="note" title="Đặt con trỏ ngay sau chữ cần giải thích rồi bấm">📝 Chú thích</button>
          <button type="button" data-f="clean" title="Bỏ dòng trống thừa, mỗi dòng thành một đoạn">✨ Dọn dòng</button><button type="button" data-f="find">🔍 Tìm và thay</button>
          <label class="file">📄 Lấy từ file<input type="file" accept="${ACCEPT}" hidden></label>
          ${c && html`<button type="button" data-f="past">🕘 Bản cũ</button>`}
          <span class="grow"></span><button type="button" data-f="view" aria-pressed="false">👁 Xem trước</button>
        </div>
        <div class="find row" hidden><input name="find" placeholder="Tìm…" aria-label="Tìm"><input name="rep" placeholder="Thay bằng…" aria-label="Thay bằng"><button type="button" class="btn sm" data-f="replace">Thay tất cả</button><span class="dim"></span></div>
        <div class="panes"><textarea name="body" aria-label="Nội dung chương" placeholder="Viết hoặc dán nội dung vào đây. Dán từ Word và Google Docs vẫn giữ được in đậm, in nghiêng."></textarea>${previewFrame}</div>
        <div class="status"><span class="count"></span><span class="saved"></span></div>
      </div>
      <div class="row end bar">${c && html`<button type="button" class="btn danger ghost" data-del>Xóa chương</button><span class="grow"></span>`}
        <button type="button" class="btn" data-save="draft">${c && !c.draft ? 'Gỡ xuống, lưu nháp' : '💾 Lưu nháp'}</button>${(!c || c.draft) && html`<button type="button" class="btn" data-save="later">⏰ ${m.publish_at ? 'Đổi giờ hẹn' : 'Hẹn giờ'}</button>`}<button class="btn primary" data-save="live">${c && !c.draft ? 'Cập nhật chương' : '🚀 Đăng lên web'}</button></div>
    </form>`);

  const f = $('form', el), ta = f.elements.body, frame = $('iframe', el);
  const get = () => ({ title: f.t.value.trim(), num: f.num.value, date: f.date.value, tags: f.tags.value, desc: f.desc.value.trim(), note: f.note.value.trim(), body: ta.value });
  const fill = (v) => { f.t.value = v.title; f.num.value = v.num; f.date.value = v.date; f.tags.value = v.tags; f.desc.value = v.desc; f.note.value = v.note; ta.value = v.body; sync(); };
  let previewTimer;
  const sync = () => {
    $('.count', el).textContent = `${wordCount(ta.value).toLocaleString('vi')} từ`;
    if (!$('.panes', el).classList.contains('split')) return;
    clearTimeout(previewTimer); previewTimer = setTimeout(() => setPreview(frame, ta.value), 250);
  };
  fill(start);

  // Tự lưu trên máy, chỉ khi thật sự có thay đổi.
  const key = `dd_draft:${slug}:${file}`;
  let changed = false, lastSaved = '';
  const backup = () => {
    const v = JSON.stringify({ ...get(), base: c?.sha || '' });
    if (!changed || v === lastSaved) return;
    try { localStorage.setItem(key, v); lastSaved = v; $('.saved', el).textContent = `Đã tự lưu trên máy lúc ${new Date().toLocaleTimeString('vi-VN', { timeStyle: 'short' })}`; }
    catch { $('.saved', el).textContent = 'Không tự lưu được: bộ nhớ trình duyệt đã đầy'; }
  };
  timer = setInterval(() => { if (el.isConnected && f.isConnected) backup(); else clearInterval(timer); }, 3000);
  f.addEventListener('input', () => { changed = true; setDirty(true); sync(); });
  let old = null;
  try { old = JSON.parse(localStorage.getItem(key)); } catch { /* bản tự lưu hỏng thì bỏ qua */ }
  if (old && old.body !== start.body) {
    const box = mount($('.restore', el), html`Có bản đang viết dở trên máy này (${wordCount(old.body).toLocaleString('vi')} từ)${old.base !== (c?.sha || '') && ', dựa trên phiên bản cũ của chương'}. <button type="button" class="btn sm primary">Khôi phục</button> <button type="button" class="btn sm">Bỏ đi</button>`);
    box.hidden = false;
    const [yes, no] = box.querySelectorAll('button');
    yes.onclick = () => { fill(old); changed = true; setDirty(true); box.hidden = true; };
    no.onclick = () => { localStorage.removeItem(key); box.hidden = true; };
  }

  // Dùng insertText để Ctrl+Z vẫn hoàn tác được.
  const insert = (text) => { ta.focus(); document.execCommand('insertText', false, text); };
  const wrap = (a, b, hint) => {
    const { selectionStart: x, selectionEnd: y } = ta; const sel = ta.value.slice(x, y) || hint;
    insert(a + sel + b); ta.setSelectionRange(x + a.length, x + a.length + sel.length);
  };
  const setAll = (text) => { ta.focus(); ta.select(); insert(text); };
  const act = {
    b: () => wrap('**', '**', 'chữ đậm'), i: () => wrap('*', '*', 'chữ nghiêng'), u: () => wrap('<u>', '</u>', 'chữ gạch chân'),
    center: () => wrap('\n<div style="text-align:center">\n\n', '\n\n</div>\n', 'nội dung căn giữa'),
    quote: () => insert(`\n${(ta.value.slice(ta.selectionStart, ta.selectionEnd) || 'Trích dẫn').split('\n').map((l) => `> ${l}`).join('\n')}\n`),
    note: () => {
      const at = ta.selectionEnd, hint = 'Nội dung chú thích';
      const stop = ta.value.indexOf('\n\n', at), end = stop < 0 ? ta.value.length : stop;
      ta.setSelectionRange(end, end); insert(`\n\nChú thích\n\n(\\*) ${hint}`);
      ta.setSelectionRange(at, at); insert('\\*');
      const x = ta.value.indexOf(hint, end); ta.setSelectionRange(x, x + hint.length);
    },
    past: (b) => busy(b, 'Đang tải…', () => pastVersions(c, (old) => { f.t.value = String(old.meta.title || f.t.value); setAll(old.body); toast('Đã đưa bản cũ vào ô soạn. Bấm Cập nhật chương để lưu, hoặc Ctrl+Z để quay lại.'); })),
    hr: () => insert('\n\n---\n\n'),
    clean: () => { setAll(cleanText(ta.value)); toast('Đã dọn dòng. Nhấn Ctrl+Z nếu muốn quay lại.'); },
    find: () => { const b = $('.find', el); b.hidden = !b.hidden; if (!b.hidden) f.find.focus(); },
    replace: () => {
      const q = f.find.value; if (!q) return;
      const n = ta.value.split(q).length - 1;
      if (n) setAll(ta.value.split(q).join(f.rep.value));
      $('.find span', el).textContent = n ? `Đã thay ${n} chỗ` : 'Không tìm thấy';
    },
    view: (b) => { const onNow = $('.panes', el).classList.toggle('split'); b.setAttribute('aria-pressed', onNow); if (onNow) setPreview(frame, ta.value); },
  };
  on(el, 'click', '[data-f]', (_, b) => act[b.dataset.f](b));
  ta.addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && (k === 'b' || k === 'i')) { e.preventDefault(); act[k](); } });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.find input')) { e.preventDefault(); act.replace(); } });
  enableRichPaste(ta);
  $('.file input', el).onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const text = await fileToMd(file);
      if (ta.value.trim() && !await confirmBox({ title: 'Thay nội dung đang có?', body: `Nội dung trong ô soạn thảo sẽ được thay bằng file ${file.name}.`, ok: 'Thay' })) return;
      setAll(/\.md$/i.test(file.name) ? parseChapter(text).body : cleanText(text));
    } catch (err) { toast(err.message, 'error'); }
  };

  // Lưu nháp thường thì giữ nguyên giờ đã hẹn trước đó; đăng ngay thì bỏ hẹn.
  const submit = (btn, draft, at = draft ? m.publish_at : undefined) => {
    if (!f.reportValidity()) return;
    const v = get(), num = Number(v.num);
    if (!v.body.trim()) return toast('Chương chưa có nội dung.', 'error');
    const clash = all.find((x) => x !== c && x.num === num);
    if (clash) return toast(`Số chương ${num} đã dùng cho "${clash.title}". Hãy chọn số khác.`, 'error');
    busy(btn, 'Đang lưu…', async () => {
      let name = c?.file || chapterFile(num);
      const path = (draft ? draftPath : livePath)(slug, name);
      const text = buildChapter(c?.text, { title: v.title, truyen_id: m.truyen_id || s.info.shortId || slug, chuong: num, date: v.date || today(), tags: splitTags(v.tags), description: v.desc, draft, editor_note: v.note, publish_at: at || undefined }, c ? v.body : withHeading(v.title, v.body));
      const files = [{ path, text }], expect = {};
      if (c) expect[c.path] = c.sha;
      if (path !== c?.path) { expect[path] = null; if (c) files.push({ path: c.path, remove: true }); }
      await save(`${at ? '⏰ Hẹn giờ' : draft ? '📝 Nháp' : c && !c.draft ? '✏️ Sửa' : '🚀 Đăng'}: ${s.title} · ${v.title}`, files, expect);
      localStorage.removeItem(key); changed = false; setDirty(false);
      toast(at ? `Đã lưu. Chương sẽ tự lên web lúc ${fmtAt(at)}.` : draft ? 'Đã lưu nháp. Độc giả chưa thấy chương này.' : 'Đã lưu. Web sẽ cập nhật sau khoảng 1–2 phút.');
      go(`/truyen/${slug}/soan/${name}`);
    });
  };
  f.onsubmit = (e) => { e.preventDefault(); submit($('[data-save=live]', el), false); };
  const later = $('[data-save=later]', el);
  if (later) later.onclick = async () => {
    if (!f.reportValidity()) return;
    const at = await askSchedule({ current: m.publish_at });
    if (at === 'clear') submit(later, true, ''); else if (at) submit(later, true, at[0]);
  };
  $('[data-save=draft]', el).onclick = async (e) => {
    const btn = e.currentTarget;
    if (c && !c.draft && !await confirmBox({ title: 'Gỡ chương khỏi web?', body: 'Chương sẽ chuyển về nháp và độc giả không đọc được nữa cho tới khi bạn đăng lại.', ok: 'Gỡ xuống' })) return;
    submit(btn, true);
  };
  const del = $('[data-del]', el);
  if (del) del.onclick = async () => {
    if (!await confirmBox({ title: `Xóa "${c.title}"?`, body: 'Chỉ khôi phục được từ lịch sử GitHub hoặc file sao lưu.', ok: 'Xóa hẳn', danger: true })) return;
    busy(del, 'Đang xóa…', async () => {
      await save(`🗑 Xóa: ${s.title} · ${c.title}`, [{ path: c.path, remove: true }], { [c.path]: c.sha });
      localStorage.removeItem(key); setDirty(false); toast('Đã xóa chương.'); go(`/truyen/${slug}`);
    });
  };
}
