// Tag, cài đặt web và sao lưu.
import { $, busy, confirmBox, download, html, mount, on, toast, today } from './util.js';
import { INFO_DIR, chaptersOf, infoPath, save, store, toJson } from './store.js';
import { buildChapter } from './chapters.js';
import { readFolders } from './github.js';
import { setDirty } from './router.js';
import * as fb from './firebase.js';
import RULES from '../../../firebase/database.rules.json?raw';

const CONSOLE = 'https://console.firebase.google.com/project/dynamic-duo-comments';

const same = (a, b) => String(a).trim().toLowerCase() === b.trim().toLowerCase();

export async function tags(el) {
  mount(el, html`<header class="head"><div><h1>Quản lý tag</h1><p>Đổi tên, gộp hoặc xóa tag ở mọi truyện và chương cùng lúc.</p></div></header><p class="loading">Đang đọc toàn bộ chương…</p>`);
  const chapters = await chaptersOf(store.stories.map((s) => s.slug));
  if (!el.isConnected) return;
  const map = new Map();
  const add = (t, kind) => { const k = String(t).trim().toLowerCase(); if (!k) return; const x = map.get(k) || { label: String(t).trim(), story: 0, chap: 0 }; x[kind]++; map.set(k, x); };
  for (const s of store.stories) for (const t of s.info.tags || []) add(t, 'story');
  for (const c of chapters) for (const t of c.meta.tags || []) add(t, 'chap');
  const rows = [...map.values()].sort((a, b) => b.story - a.story || b.chap - a.chap || a.label.localeCompare(b.label, 'vi'));
  $('.loading', el).remove();
  const box = document.createElement('div'); el.append(box);
  mount(box, html`<p class="dim">Muốn thêm tag cho một truyện, hãy vào Thông tin truyện. Đổi thành tên một tag đang có thì hai tag được gộp lại.</p>
    <div class="card list">${rows.map((t) => html`<form class="tagrow" data-tag="${t.label}"><input name="to" value="${t.label}" aria-label="Tên tag ${t.label}"><small>${t.story} truyện · ${t.chap} chương</small><span class="row"><button class="btn sm">Đổi tên</button><button type="button" class="btn sm danger ghost" data-del>Xóa</button></span></form>`)}</div>`);

  const apply = (btn, from, to) => busy(btn, 'Đang lưu…', async () => {
    const swap = (list = []) => { const out = []; for (const t of list) { const v = same(t, from) ? to : t; if (v && !out.some((x) => same(x, v))) out.push(v); } return out; };
    const hit = (list) => (list || []).some((t) => same(t, from));
    const files = [], expect = {};
    for (const s of store.stories) if (hit(s.info.tags)) { files.push({ path: infoPath(s.slug), text: toJson({ ...s.info, tags: swap(s.info.tags) }) }); expect[infoPath(s.slug)] = s.sha; }
    for (const c of chapters) if (hit(c.meta.tags)) { files.push({ path: c.path, text: buildChapter(c.text, { tags: swap(c.meta.tags) }, c.body) }); expect[c.path] = c.sha; }
    await save(to ? `🏷️ Đổi tag "${from}" thành "${to}"` : `🏷️ Xóa tag "${from}"`, files, expect);
    toast(`Đã cập nhật ${files.length} mục.`); tags(el);
  });
  on(box, 'submit', 'form', async (e, f) => {
    e.preventDefault();
    const from = f.dataset.tag, to = f.to.value.replace(/,/g, ' ').trim();
    if (!to || to === from) return toast('Hãy gõ tên mới vào ô rồi bấm Đổi tên.', 'info');
    const merge = !same(to, from) && map.has(to.toLowerCase());
    if (await confirmBox({ title: `${merge ? 'Gộp' : 'Đổi'} “${from}” thành “${to}”?`, body: 'Áp dụng cho mọi truyện và chương.', ok: merge ? 'Gộp' : 'Đổi tên' })) apply($('button', f), from, to);
  });
  on(box, 'click', '[data-del]', async (_, b) => {
    const from = b.closest('form').dataset.tag;
    if (await confirmBox({ title: `Xóa tag “${from}”?`, body: 'Tag được gỡ khỏi mọi truyện và chương. Nội dung chương giữ nguyên.', ok: 'Xóa tag', danger: true })) apply(b, from, '');
  });
}

export async function settings(el) {
  mount(el, html`<header class="head"><h1>Cài đặt và sao lưu</h1></header><p class="loading">Đang tải…</p>`);
  const path = 'src/data/settings.json';
  const file = (await readFolders(['src/data'])).get(path);
  if (!el.isConnected) return;
  let data = null;
  try { data = JSON.parse(file.text); } catch { /* hiện thông báo bên dưới */ }
  mount(el, html`<header class="head"><h1>Cài đặt và sao lưu</h1></header>
    ${data ? html`<form class="card"><h2>Thông tin web</h2>
      <label class="field">Tên web<input name="site_name" value="${data.site_name}" required><small>Hiện trên tab trình duyệt và kết quả tìm kiếm.</small></label>
      <label class="field">Câu giới thiệu<input name="tagline" value="${data.tagline}"><small>Mô tả mặc định khi chia sẻ link trang chủ.</small></label>
      <div class="row end"><button class="btn primary">Lưu</button></div></form>` : html`<p class="note bad">File ${path} bị lỗi cú pháp, hãy sửa trực tiếp trên GitHub.</p>`}
    <section class="card"><h2>📦 Sao lưu</h2><p>Tải toàn bộ chương (cả nháp), thông tin truyện, bình luận, đánh giá và tin nhắn về máy thành một file ZIP. Ảnh không nằm trong file này.</p>
      <label class="check"><input type="checkbox" name="social" checked> Kèm bình luận và tin nhắn (cần đăng nhập Google)</label>
      <p class="dim">File có cả thư riêng của độc giả, bạn hãy giữ cẩn thận.</p>
      <div class="row"><button class="btn primary" data-zip>Tải file sao lưu</button><label class="btn">Khôi phục bình luận từ file<input type="file" accept=".zip,.json" data-restore hidden></label></div></section>
    <section class="card"><h2>🔐 Quy tắc Firebase</h2><p>Quy tắc này chỉ cho bạn và chính người viết xóa bình luận, đồng thời khóa thư riêng. Làm một lần là xong:</p>
      <ol class="steps"><li>Mở <a href="${CONSOLE}/authentication/providers" target="_blank" rel="noopener">Authentication → Sign-in method ↗</a>, chọn <b>Anonymous</b>, bật lên rồi lưu. Nhờ vậy độc giả tự xóa được bài của mình.</li>
        <li><button class="btn sm" data-rules>Sao chép quy tắc mới</button></li>
        <li>Mở <a href="${CONSOLE}/database/dynamic-duo-comments-default-rtdb/rules" target="_blank" rel="noopener">Realtime Database → Rules ↗</a>, xóa hết nội dung cũ, dán vào rồi bấm <b>Publish</b>.</li></ol></section>`);
  $('[data-rules]', el).onclick = async () => {
    try { await navigator.clipboard.writeText(RULES); toast('Đã sao chép. Giờ bạn dán vào Firebase nhé.'); }
    catch { download('database.rules.json', new Blob([RULES], { type: 'application/json' })); toast('Trình duyệt không cho sao chép nên quy tắc đã được tải về thành file.', 'info'); }
  };
  const google = async () => { if (!await fb.adminUser()) await fb.signIn(); };
  const f = $('form', el);
  if (f) {
    f.oninput = () => setDirty(true);
    f.onsubmit = (e) => { e.preventDefault(); busy($('button', f), 'Đang lưu…', async () => {
      await save('⚙️ Cập nhật cài đặt web', [{ path, text: toJson({ ...data, site_name: f.site_name.value.trim(), tagline: f.tagline.value.trim() }) }], { [path]: file.sha });
      setDirty(false); toast('Đã lưu cài đặt.'); settings(el);
    }); };
  }
  $('[data-zip]', el).onclick = (e) => busy(e.currentTarget, 'Đang gom dữ liệu…', async () => {
    // Đăng nhập trước tiên, vì trình duyệt chỉ cho mở cửa sổ ngay sau khi bấm.
    const social = $('[name=social]', el).checked;
    if (social) await google();
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const chapters = await chaptersOf(store.stories.map((s) => s.slug));
    for (const c of chapters) zip.file(c.path, c.text);
    for (const [p, { text }] of await readFolders([INFO_DIR, 'src/data'])) zip.file(p, text);
    let n = 0;
    if (social) { const all = await fb.exportAll(); n = fb.countMessages(all); zip.file('tuong-tac.json', JSON.stringify(all, null, 2)); }
    download(`dynamic-duo-${today()}.zip`, await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }));
    toast(`Đã sao lưu ${chapters.length} chương${social ? ` và ${n} bình luận, tin nhắn` : ''}.`);
  });
  $('[data-restore]', el).onchange = async (e) => {
    const input = e.target, file = input.files[0];
    if (!file) return;
    try {
      const { default: JSZip } = await import('jszip');
      const text = /\.json$/i.test(file.name) ? await file.text() : await (await JSZip.loadAsync(file)).file('tuong-tac.json')?.async('string');
      if (!text) throw new Error('File này không có bình luận. Hãy chọn file sao lưu có kèm bình luận và tin nhắn.');
      let old; try { old = JSON.parse(text); } catch { throw new Error('File sao lưu bị hỏng, không đọc được.'); }
      const roots = ['comments', 'inline_comments', 'novel_reviews', 'public_messages', 'private_messages', 'chapter_likes'];
      old = Object.fromEntries(Object.entries(old).filter(([k, v]) => roots.includes(k) && v && typeof v === 'object'));
      await google();
      const add = fb.missingFrom(await fb.exportAll(), old), n = fb.countMessages(add);
      if (!Object.keys(add).length) return toast('Firebase đang có đủ mọi thứ trong file này, không cần khôi phục.', 'info');
      if (!await confirmBox({ title: `Khôi phục ${n} bình luận, tin nhắn?`, body: 'Chỉ thêm lại những gì đang thiếu, không sửa hay xóa thứ đang có. Những bình luận bạn đã cố ý xóa sau lần sao lưu này cũng sẽ quay lại.', ok: 'Khôi phục' })) return;
      await fb.restore(add); toast(`Đã khôi phục ${n} bình luận, tin nhắn.`);
    } catch (err) { console.error(err); toast(err.message, 'error'); } finally { input.value = ''; }
  };
}
