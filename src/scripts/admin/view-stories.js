// Tổng quan, danh sách truyện, thông tin truyện và danh sách chương.
import { $, $$, SITE, busy, confirmBox, fmtDate, html, mount, on, searchKey, slugify, splitTags, toast, wordCount } from './util.js';
import { DRAFT_DIR, LIVE_DIR, chaptersOf, draftPath, findStory, infoPath, livePath, moveChapter, save, store, toJson } from './store.js';
import { checkChapters, formatRange, missingNumbers } from './chapters.js';
import { shrinkImage } from './importers.js';
import { go, reload, setDirty } from './router.js';
import { fmtAt } from './schedule.js';

export const STATE = { ongoing: '🌊 Đang tiến hành', completed: '✅ Hoàn thành', upcoming: '🌤️ Sắp đào' };
const coverSrc = (c) => {
  if (!c) return `${SITE}/images/frontpage.png`;
  if (/^(https?|data):/.test(c)) return c;
  // Ảnh mới tải lên chưa kịp có trên web, nên lấy thẳng từ GitHub.
  return c.startsWith('/images/bia/') ? `https://raw.githubusercontent.com/dynamicduooq/dynamic-duo-web/main/public${c}` : SITE + c;
};

export function dashboard(el) {
  const sum = (k) => store.stories.reduce((n, s) => n + s[k], 0);
  mount(el, html`<header class="head"><div><h1>Tổng quan</h1><p>Chào nhà cá 𓆝 Hôm nay mình làm gì nào?</p></div></header>
    <div class="quick">
      <a class="card tap" href="#/nhap"><b>📥 Nhập chương tự động</b><span>Thả file Word/txt hoặc dán cả tập truyện, hệ thống tự tách chương</span></a>
      <a class="card tap" href="#/truyen"><b>📚 Quản lý truyện</b><span>Sửa thông tin, ảnh bìa, viết và sắp xếp chương</span></a>
      <a class="card tap" href="#/tuong-tac/binh-luan"><b>💬 Tương tác</b><span>Trả lời bình luận, đánh giá và thư của độc giả</span></a>
    </div>
    <div class="stats">
      <div class="card"><b>${store.stories.length}</b><span>truyện</span></div>
      <div class="card"><b>${sum('live')}</b><span>chương đã đăng</span></div>
      <div class="card"><b>${sum('drafts')}</b><span>chương nháp</span></div>
    </div>
    <h2>Tiến độ</h2>
    <div class="card list">${store.stories.map((s) => html`<a class="prog" href="#/truyen/${s.slug}">
      <span>${s.title}</span><progress max="${s.total || s.live || 1}" value="${s.live}"></progress><small>${s.live}/${s.total || '??'}</small></a>`)}</div>`);
}

export function stories(el) {
  mount(el, html`<header class="head"><h1>Quản lý truyện</h1><a class="btn primary" href="#/truyen/+moi">＋ Thêm truyện</a></header>
    <input class="search" type="search" placeholder="🔍 Tìm truyện hoặc tác giả…" aria-label="Tìm truyện">
    <div class="stories"></div>`);
  const draw = (q = '') => mount($('.stories', el), store.stories.filter((s) => searchKey(`${s.title} ${s.info.author}`).includes(searchKey(q))).map((s) => html`
    <article class="card story"><img src="${coverSrc(s.info.cover)}" alt="" loading="lazy">
      <div><h3>${s.title}</h3><p class="dim">${s.info.author || 'Chưa có tác giả'}</p>
      <p><span class="tag ${s.state}">${STATE[s.state]}</span></p>
      <p class="dim">${s.live}/${s.total || '??'} chương${s.drafts > 0 && html` · <b class="amber">${s.drafts} nháp</b>`}</p>
      <div class="row"><a class="btn primary sm" href="#/truyen/${s.slug}">Chương</a><a class="btn sm" href="#/truyen/${s.slug}/thong-tin">Thông tin</a></div></div>
    </article>`).join('') || '<p class="empty">Không tìm thấy truyện nào.</p>');
  $('.search', el).oninput = (e) => draw(e.target.value);
  draw();
}

export function storyTabs(s, active) {
  const tab = (id, href, label) => html`<a href="${href}" ${active === id ? html`class="on" aria-current="page"` : ''}>${label}</a>`;
  return html`<a class="back" href="#/truyen">← Tất cả truyện</a>
    <header class="head"><div><h1>${s.title}</h1><p>${STATE[s.state]} · ${s.live}/${s.total || '??'} chương đã đăng</p></div>
      <a class="btn" href="${SITE}/truyen/${s.slug}/" target="_blank" rel="noopener">Xem trên web ↗</a></header>
    <nav class="tabs">${tab('chaps', `#/truyen/${s.slug}`, 'Chương')}${tab('info', `#/truyen/${s.slug}/thong-tin`, 'Thông tin truyện')}${tab('check', `#/truyen/${s.slug}/kiem-tra`, 'Kiểm tra lỗi')}</nav>`;
}

export function storyForm(el, slug) {
  const s = slug && findStory(slug);
  if (slug && !s) return mount(el, html`<p class="empty">Không có truyện này.</p>`);
  if (s?.info.broken) return mount(el, html`${storyTabs(s, 'info')}<p class="note bad">File ${infoPath(slug)} bị lỗi cú pháp nên không mở được. Hãy sửa trực tiếp trên GitHub.</p>`);
  const i = s?.info || { editor: 'Dynamic Duo', status: 'auto', tags: ['đam mỹ'] };
  const c = i.characters || {};
  let newCover = null;
  const input = (name, label, value, extra = '') => html`<label class="field">${label}<input name="${name}" value="${value ?? ''}" ${extra}></label>`;
  const area = (name, label, value, rows, hint) => html`<label class="field wide">${label}<textarea name="${name}" rows="${rows}">${value ?? ''}</textarea>${hint && html`<small>${hint}</small>`}</label>`;
  const known = [...new Set(store.stories.flatMap((x) => x.info.tags || []))];

  mount(el, html`${s ? storyTabs(s, 'info') : html`<a class="back" href="#/truyen">← Tất cả truyện</a><header class="head"><h1>Thêm truyện mới</h1></header>`}
    <form class="card form">
      <div class="cover"><img src="${coverSrc(i.cover)}" alt="Ảnh bìa hiện tại">
        <label class="btn sm">Chọn ảnh bìa<input type="file" accept="image/*" hidden></label><small>Ảnh được tự động thu nhỏ cho nhẹ trang.</small></div>
      <div class="grid">
        ${input('title', 'Tên truyện *', i.title, html`required`)}
        ${input('slug', 'Đường dẫn', slug, s ? html`readonly` : html`required pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Chỉ gồm chữ thường không dấu, số và dấu gạch ngang"`)}
        ${input('author', 'Tác giả', i.author)}
        ${input('editor', 'Editor', i.editor)}
        ${input('originalTitle', 'Tên gốc', i.originalTitle)}
        ${input('total', 'Tổng số chương', i.total || '', html`type="number" min="0" placeholder="Để trống nếu chưa rõ"`)}
        <label class="field">Tình trạng<select name="status">${[['auto', 'Tự động theo số chương'], ...Object.entries(STATE)].map(([v, l]) => html`<option value="${v}" ${v === (i.status || 'auto') ? 'selected' : ''}>${l}</option>`)}</select></label>
        ${input('tags', 'Tag (cách nhau bằng dấu phẩy)', (i.tags || []).join(', '))}
        <div class="chips wide">${known.map((t) => html`<button type="button" class="chip" data-tag="${t}">+ ${t}</button>`)}</div>
        ${area('description', 'Câu giới thiệu ngắn', i.description, 2, 'Hiện ở danh sách truyện và khi chia sẻ link.')}
        ${input('topName', 'Tên công', c.top?.name)}${input('bottomName', 'Tên thụ', c.bottom?.name)}
        ${input('topDesc', 'Mô tả công', c.top?.desc)}${input('bottomDesc', 'Mô tả thụ', c.bottom?.desc)}
        ${area('intro', 'Văn án', i.intro, 9, 'Để một dòng trống giữa các đoạn. **đậm**, *nghiêng*.')}
        ${area('warning', 'Góc dò mìn', i.warning, 4, 'Để trống nếu không có.')}
      </div>
      <div class="row end bar">${s && html`<button type="button" class="btn danger ghost" data-del>Xóa truyện</button><span class="grow"></span>`}<button class="btn primary">${s ? 'Lưu và cập nhật web' : 'Tạo truyện'}</button></div>
    </form>`);

  const f = $('form', el);
  f.addEventListener('input', () => setDirty(true));
  if (!s) {
    let touched = false;
    f.slug.oninput = () => { touched = true; };
    f.elements.title.addEventListener('input', () => { if (!touched) f.slug.value = slugify(f.elements.title.value); });
  }
  on(el, 'click', '.chip', (_, b) => { f.tags.value = splitTags(`${f.tags.value},${b.dataset.tag}`).join(', '); setDirty(true); });
  $('[type=file]', f).onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { newCover = await shrinkImage(file); $('.cover img', f).src = newCover.url; setDirty(true); } catch (err) { toast(err.message, 'error'); }
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = (n) => f.elements[n].value.trim();
    const id = s ? slug : v('slug');
    busy($('.primary', f), 'Đang lưu…', async () => {
      const files = [];
      const info = { ...i, title: v('title'), originalTitle: v('originalTitle'), shortId: i.shortId || id, author: v('author'), editor: v('editor'), status: v('status'), total: Number(v('total')) || 0, cover: i.cover || '',
        description: v('description'), tags: splitTags(v('tags')), characters: { top: { name: v('topName'), desc: v('topDesc') }, bottom: { name: v('bottomName'), desc: v('bottomDesc') } }, intro: v('intro'), warning: v('warning') };
      if (newCover) {
        info.cover = `/images/bia/${id}-${Date.now().toString(36)}.${newCover.ext}`;
        files.push({ path: `public${info.cover}`, base64: newCover.base64 });
      }
      files.push({ path: infoPath(id), text: toJson(info) });
      await save(s ? `📝 Cập nhật thông tin: ${info.title}` : `📚 Thêm truyện: ${info.title}`, files, { [infoPath(id)]: s ? s.sha : null });
      setDirty(false);
      toast(s ? 'Đã lưu thông tin truyện.' : 'Đã tạo truyện mới. Giờ bạn có thể thêm chương.');
      go(s ? `/truyen/${id}/thong-tin` : `/truyen/${id}`);
    });
  };
  const del = $('[data-del]', el);
  if (del) del.onclick = async () => {
    const n = s.live + s.drafts;
    if (!await confirmBox({ title: `Xóa truyện "${s.title}"?`, body: `Trang truyện và ${n} chương (cả nháp) sẽ biến mất khỏi web. Bình luận trong Firebase không bị xóa.\nChỉ khôi phục được từ lịch sử GitHub hoặc file sao lưu.`, ok: 'Xóa hẳn', danger: true, typed: slug })) return;
    busy(del, 'Đang xóa…', async () => {
      const files = [...store.files.keys()].filter((p) => p === infoPath(slug) || p.startsWith(`${LIVE_DIR}/${slug}/`) || p.startsWith(`${DRAFT_DIR}/${slug}/`));
      await save(`🗑 Xóa truyện: ${s.title}`, files.map((path) => ({ path, remove: true })), { [infoPath(slug)]: s.sha });
      setDirty(false); toast('Đã xóa truyện.'); go('/truyen');
    });
  };
}

const waits = (c) => c.draft && c.meta.publish_at;
const view = { q: '', filter: 'all', desc: false };
export async function chapterList(el, slug) {
  const s = findStory(slug);
  if (!s) return mount(el, html`<p class="empty">Không có truyện này.</p>`);
  mount(el, html`${storyTabs(s, 'chaps')}<p class="loading">Đang tải chương…</p>`);
  const all = await chaptersOf(slug);
  if (!el.isConnected) return;
  view.q = '';
  const miss = missingNumbers(all.map((c) => c.num));
  const dup = [...new Set(all.map((c) => c.num).filter((n, k, a) => a.indexOf(n) !== k))];
  mount(el, html`${storyTabs(s, 'chaps')}
    <div class="row"><a class="btn primary" href="#/truyen/${slug}/soan/+moi">✍️ Viết chương mới</a><a class="btn" href="#/nhap/${slug}">📥 Nhập nhiều chương</a>${all.length > 1 && html`<form class="row range"><label>Sửa cùng lúc chương <input name="r" placeholder="vd: ${all[0].num}-${all[Math.min(9, all.length - 1)].num}" aria-label="Các chương cần sửa cùng lúc" required></label><button class="btn">✏️ Mở</button></form>`}</div>
    ${miss.length > 0 && html`<p class="note">Đang thiếu chương: ${miss.slice(0, 20).join(', ')}${miss.length > 20 && '…'}</p>`}
    ${dup.length > 0 && html`<p class="note">Trùng số chương: ${dup.join(', ')}</p>`}
    <div class="row filters"><input class="search" type="search" placeholder="🔍 Tìm số hoặc tên chương…" aria-label="Tìm chương">
      <select aria-label="Lọc trạng thái"><option value="all">Tất cả (${all.length})</option><option value="live">Đã đăng (${all.filter((c) => !c.draft).length})</option><option value="draft">Nháp (${all.filter((c) => c.draft).length})</option></select>
      <button class="btn" data-sort>⇅ Đảo thứ tự</button></div>
    <div class="card list chaps"></div>
    <div class="bulkbar" hidden><b></b><button class="btn sm" data-together>✏️ Sửa cùng lúc</button><button class="btn sm" data-bulk="live">Đăng lên web</button><button class="btn sm" data-bulk="draft">Chuyển về nháp</button><button class="btn sm danger" data-bulk="del">Xóa</button></div>`);
  $('select', el).value = view.filter;

  const shown = () => all.filter((c) => (view.filter === 'all' || c.draft === (view.filter === 'draft')) && (!view.q || String(c.num) === view.q.trim() || searchKey(c.title).includes(searchKey(view.q))));
  const picked = () => $$('.pick:checked', el).map((b) => all.find((c) => c.path === b.value));
  const syncBar = () => { const n = picked().length; $('.bulkbar', el).hidden = !n; $('.bulkbar b', el).textContent = `Đã chọn ${n}`; };
  const draw = () => {
    const rows = shown(); if (view.desc) rows.reverse();
    mount($('.chaps', el), rows.length ? html`<label class="chap all"><input type="checkbox" class="pickall"> Chọn tất cả ${rows.length} chương đang hiện</label>${rows.map((c) => html`
      <div class="chap"><input type="checkbox" class="pick" value="${c.path}" aria-label="Chọn ${c.title}"><b class="num">${c.num}</b>
        <a class="grow" href="#/truyen/${slug}/soan/${c.file}">${c.title}<small>${wordCount(c.body).toLocaleString('vi')} từ${c.meta.date && ` · ${fmtDate(String(c.meta.date))}`}</small></a>
        ${waits(c) ? html`<span class="tag upcoming">⏰ ${fmtAt(c.meta.publish_at)}</span>` : c.draft ? html`<span class="tag draft">Nháp</span>` : html`<a class="tag live" href="${SITE}/truyen/${slug}/${c.file.replace('.md', '/')}" target="_blank" rel="noopener">Đã đăng ↗</a>`}</div>`)}`
      : html`<p class="empty">${all.length ? 'Không có chương nào khớp.' : 'Chưa có chương nào. Hãy viết chương đầu tiên hoặc nhập từ file nhé.'}</p>`);
    syncBar();
  };
  $('.search', el).oninput = (e) => { view.q = e.target.value; draw(); };
  $('select', el).onchange = (e) => { view.filter = e.target.value; draw(); };
  $('[data-sort]', el).onclick = () => { view.desc = !view.desc; draw(); };
  on($('.chaps', el), 'change', 'input', (_, b) => { if (b.matches('.pickall')) $$('.pick', el).forEach((x) => { x.checked = b.checked; }); syncBar(); });
  const range = $('.range', el);
  if (range) range.onsubmit = (e) => { e.preventDefault(); go(`/truyen/${slug}/nhieu/${range.r.value.trim().replace(/\s*([-–,;])\s*/g, '$1')}`); };
  $('[data-together]', el).onclick = () => go(`/truyen/${slug}/nhieu/${formatRange(picked().map((c) => c.num))}`);
  on(el, 'click', '[data-bulk]', async (_, b) => {
    const list = picked(), kind = b.dataset.bulk;
    const change = kind === 'del' ? list : list.filter((c) => c.draft !== (kind === 'draft'));
    if (!change.length) return toast('Các chương đã chọn đang ở đúng trạng thái đó rồi.', 'info');
    const text = { live: ['Đăng', 'Đăng lên web'], draft: ['Chuyển về nháp', 'Chuyển về nháp'], del: ['Xóa', 'Xóa hẳn'] }[kind];
    const names = change.slice(0, 6).map((c) => `• ${c.title}`).join('\n') + (change.length > 6 ? `\n… và ${change.length - 6} chương nữa` : '');
    if (!await confirmBox({ title: `${text[0]} ${change.length} chương?`, body: names + (kind === 'del' ? '\n\nChỉ khôi phục được từ lịch sử GitHub hoặc file sao lưu.' : ''), ok: text[1], danger: kind === 'del' })) return;
    busy(b, 'Đang xử lý…', async () => {
      const files = change.flatMap((c) => (kind === 'del' ? [{ path: c.path, remove: true }] : moveChapter(c, kind === 'draft')));
      const expect = Object.fromEntries(change.map((c) => [c.path, c.sha]));
      if (kind !== 'del') for (const c of change) { const to = (kind === 'draft' ? draftPath : livePath)(slug, c.file); if (to !== c.path) expect[to] = null; }
      await save(`${kind === 'del' ? '🗑 Xóa' : kind === 'draft' ? '📝 Chuyển nháp' : '🚀 Đăng'} ${change.length} chương: ${s.title}`, files, expect);
      toast(`Xong ${change.length} chương.`);
      reload();
    });
  });
  draw();
}

export async function checkStory(el, slug) {
  const s = findStory(slug);
  if (!s) return mount(el, html`<p class="empty">Không có truyện này.</p>`);
  mount(el, html`${storyTabs(s, 'check')}<p class="loading">Đang đọc từng chương…</p>`);
  const all = await chaptersOf(slug);
  if (!el.isConnected) return;
  const bad = checkChapters(all);
  mount(el, html`${storyTabs(s, 'check')}
    ${bad.length ? html`<div class="row"><p class="grow">Tìm thấy <b>${bad.length}</b> chương cần xem lại trong ${all.length} chương.</p><a class="btn primary" href="#/truyen/${slug}/nhieu/${formatRange(bad.map((x) => x.chapter.num))}">✏️ Sửa cùng lúc ${bad.length} chương này</a></div>
      <div class="card list issues">${bad.map(({ chapter: c, problems }) => html`<div class="chap"><b class="num">${c.num}</b><a class="grow" href="#/truyen/${slug}/soan/${c.file}">${c.title}${problems.map((p) => html`<small class="amber">• ${p}</small>`)}</a></div>`)}</div>`
      : html`<p class="empty">${all.length ? `Đã xem ${all.length} chương, không thấy lỗi thường gặp nào 𓆝` : 'Truyện chưa có chương nào.'}</p>`}
    <p class="dim">Máy chỉ tìm được lỗi thường gặp: sót rác WordPress, sai số chương, trùng nội dung, chương quá ngắn, lỗi định dạng. Lỗi chính tả và nội dung vẫn cần bạn đọc lại.</p>`);
}
