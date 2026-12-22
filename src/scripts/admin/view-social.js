// Kiểm soát tương tác: bình luận, đánh giá, tường chung, hòm thư, bảng tin.
import { $, $$, busy, confirmBox, fmtTime, html, mount, on, searchKey, toast } from './util.js';
import * as fb from './firebase.js';
import { store } from './store.js';
import { setDirty } from './router.js';

const TABS = { 'binh-luan': '💬 Bình luận', 'danh-gia': '⭐ Đánh giá', 'tuong-chung': '🌊 Tường chung', 'hom-thu': '✉️ Hòm thư', 'luot-tim': '❤️ Lượt tim', 'bang-tin': '📌 Bảng tin' };
const PAGE = 50;

export async function social(el, tab = 'binh-luan') {
  if (!TABS[tab]) tab = 'binh-luan';
  mount(el, html`<header class="head"><div><h1>Tương tác</h1><p>Bình luận, đánh giá và thư của độc giả.</p></div><div class="who"></div></header>
    <nav class="tabs">${Object.entries(TABS).map(([k, l]) => html`<a href="#/tuong-tac/${k}" ${k === tab ? html`class="on" aria-current="page"` : ''}>${l}</a>`)}</nav><div class="body"><p class="loading">Đang kết nối Firebase…</p></div>`);
  const body = $('.body', el);
  const fail = (e) => { console.error(e); mount(body, html`<p class="note bad">${e.message}</p><button class="btn">Thử lại</button>`); $('button', body).onclick = () => social(el, tab); };
  try {
    const user = await fb.adminUser();
    if (!body.isConnected) return;
    if (!user) {
      mount(body, html`<div class="card center"><h2>Đăng nhập Google để quản lý tương tác</h2><p>Bình luận và thư nằm ở Firebase, cần tài khoản <b>${fb.ADMIN_EMAIL}</b>.</p><button class="btn primary">Đăng nhập Google</button></div>`);
      $('button', body).onclick = (e) => busy(e.currentTarget, 'Đang mở…', async () => { await fb.signIn(); social(el, tab); });
      return;
    }
    mount($('.who', el), html`<button class="btn sm">Đăng xuất Google</button>`);
    $('.who button', el).onclick = async () => { await fb.signOutAdmin(); social(el, tab); };
    mount(body, html`<p class="loading">Đang tải…</p>`);
    if (tab === 'hom-thu') await inbox(body);
    else if (tab === 'bang-tin') await notices(body);
    else if (tab === 'luot-tim') await likes(body);
    else await feed(body, tab);
  } catch (e) { if (body.isConnected) fail(e); }
}

async function feed(body, tab) {
  const canReply = tab === 'binh-luan';
  const load = { 'binh-luan': fb.loadComments, 'danh-gia': fb.loadReviews, 'tuong-chung': fb.loadWall }[tab];
  let all = await load();
  if (!body.isConnected) return;
  const seenKey = `dd_seen:${tab}`, seen = Number(localStorage.getItem(seenKey)) || 0;
  localStorage.setItem(seenKey, Date.now());
  let limit = PAGE;
  mount(body, html`${fb.oldRules && html`<p class="note">Firebase vẫn đang dùng quy tắc cũ, ai cũng có thể xóa bình luận. Hãy dán quy tắc mới ở <a href="#/cai-dat">Cài đặt → Quy tắc Firebase</a>.</p>`}<div class="row filters"><input class="search" type="search" placeholder="🔍 Tìm nội dung hoặc tên…" aria-label="Tìm">
      ${tab !== 'tuong-chung' && html`<select name="story" aria-label="Lọc theo truyện"><option value="">Tất cả truyện</option>${store.stories.map((s) => html`<option value="${s.slug}">${s.title}</option>`)}</select>`}
      ${canReply && html`<label class="check"><input type="checkbox" name="wait"> Chưa trả lời</label>`}<button class="btn" data-reload>↻ Tải lại</button></div>
    ${tab === 'tuong-chung' && html`<form class="card row post"><input name="text" placeholder="Đăng lời nhắn lên tường chung với tên ${fb.ADMIN_NAME}…" aria-label="Lời nhắn" required><button class="btn primary">Gửi</button></form>`}
    <p class="dim sumline"></p><div class="msgs"></div>
    <div class="bulkbar" hidden><b></b><button class="btn sm danger" data-del-many>Xóa các mục đã chọn</button></div>`);
  const q = $('.search', body), story = $('[name=story]', body), wait = $('[name=wait]', body);
  const match = () => all.filter((m) => (!story?.value || m.slug === story.value) && (!wait?.checked || !m.answered)
    && (!q.value || searchKey([m.name, m.text, ...m.replies.flatMap((r) => [r.name, r.text])].join(' ')).includes(searchKey(q.value))));
  const badge = (m) => (m.isAdmin ? html` <span class="tag live">chủ nhà</span>` : '');
  const draw = () => {
    const rows = match();
    $('.sumline', body).textContent = `${rows.length} mục${canReply ? ` · ${all.filter((m) => !m.answered).length} chưa trả lời` : ''}${tab === 'danh-gia' && rows.length ? ` · trung bình ${(rows.reduce((n, r) => n + r.rating, 0) / rows.length).toFixed(1)}★` : ''}`;
    mount($('.msgs', body), rows.length ? html`${rows.slice(0, limit).map((m) => html`<article class="card msg" data-path="${m.path}">
      <header><input type="checkbox" class="pick" aria-label="Chọn"><b>${m.name}</b>${badge(m)}${m.ts > seen && seen > 0 && html` <span class="tag draft">mới</span>`}${m.rating > 0 && html` <span class="amber">${'★'.repeat(m.rating)}</span>`}<time>${fmtTime(m.ts)}</time></header>
      <p class="pre">${m.text}</p>
      <small>${m.url ? html`<a href="${m.url}" target="_blank" rel="noopener">${m.story}${m.chapter && ` · ${m.chapter}`} ↗</a>` : `${m.story} ${m.chapter || ''}`}${m.note && ` · ${m.note}`}</small>
      ${m.replies.map((r) => html`<div class="reply"><b>${r.name}</b>${badge(r)} <time>${fmtTime(r.ts)}</time><p class="pre">${r.text}</p><button class="link bad" data-del="${r.path}">Xóa</button></div>`)}
      ${canReply && html`<form class="row replybox"><input name="text" placeholder="Trả lời với tên ${fb.ADMIN_NAME}…" aria-label="Trả lời ${m.name}" required><button class="btn sm primary">Gửi</button></form>`}
      <button class="link bad" data-del="${m.path}">Xóa ${m.replies.length > 0 && `cùng ${m.replies.length} trả lời`}</button></article>`)}${rows.length > limit && html`<button class="btn" data-more>Xem thêm ${rows.length - limit} mục</button>`}`
      : html`<p class="empty">${all.length ? 'Không có mục nào khớp.' : 'Chưa có gì ở đây 𓆝'}</p>`);
    bar();
  };
  const picked = () => $$('.pick:checked', body).map((b) => b.closest('.msg').dataset.path);
  const bar = () => { const n = picked().length; $('.bulkbar', body).hidden = !n; $('.bulkbar b', body).textContent = `Đã chọn ${n}`; };
  const again = async () => { all = await load(); draw(); };
  body.addEventListener('input', (e) => { if (e.target.matches('.search,[name=story],[name=wait]')) { limit = PAGE; draw(); } });
  on(body, 'change', '.pick', bar);
  on(body, 'click', '[data-more]', () => { limit += PAGE; draw(); });
  on(body, 'click', '[data-reload]', (_, b) => busy(b, 'Đang tải…', again));
  on(body, 'click', '[data-del]', async (_, b) => {
    const m = all.find((x) => x.path === b.dataset.del) || all.flatMap((x) => x.replies).find((x) => x.path === b.dataset.del);
    if (!await confirmBox({ title: 'Xóa vĩnh viễn?', body: `${m.name}: ${m.text.slice(0, 200)}${m.replies?.length ? `\n\n${m.replies.length} trả lời bên trong cũng bị xóa.` : ''}`, ok: 'Xóa', danger: true })) return;
    busy(b, 'Đang xóa…', async () => { await fb.removeAt(m.path); await again(); toast('Đã xóa.'); });
  });
  on(body, 'click', '[data-del-many]', async (_, b) => {
    const paths = picked();
    if (!await confirmBox({ title: `Xóa vĩnh viễn ${paths.length} mục?`, body: 'Các trả lời bên trong cũng bị xóa. Không khôi phục được.', ok: 'Xóa hết', danger: true })) return;
    busy(b, 'Đang xóa…', async () => { try { for (const p of paths) await fb.removeAt(p); toast(`Đã xóa ${paths.length} mục.`); } finally { await again(); } });
  });
  on(body, 'submit', 'form', (e, f) => {
    e.preventDefault();
    const text = f.elements.text.value.trim(); if (!text) return;
    busy($('button', f), '…', async () => {
      if (f.matches('.post')) await fb.pushAt('public_messages', fb.adminMessage(text));
      else await fb.pushAt(`${f.closest('.msg').dataset.path}/replies`, fb.adminMessage(text));
      f.reset(); await again(); toast('Đã gửi.');
    });
  });
  draw();
}

async function inbox(body) {
  let threads = await fb.loadInbox(), open = null;
  if (!body.isConnected) return;
  const draw = () => {
    const t = threads.find((x) => x.token === open);
    mount(body, threads.length ? html`<div class="inbox ${t ? 'open' : ''}"><div class="card list threads">${threads.map((x) => html`<button class="thread ${x.token === open ? 'on' : ''}" data-t="${x.token}"><b>${x.name}</b>${x.waiting && html` <span class="tag draft">chờ trả lời</span>`}${x.old && html` <span class="tag">thư cũ</span>`}<time>${fmtTime(x.last.ts)}</time><span>${x.last.text}</span></button>`)}</div>
      <div class="card chat">${t ? html`<header class="row"><button class="btn sm backbtn">←</button><b class="grow">${t.name}</b><button class="link bad" data-delall>Xóa cả cuộc trò chuyện</button></header>
        <div class="bubbles">${t.list.map((m) => html`<div class="bubble ${m.isAdmin ? 'me' : ''}"><p class="pre">${m.text}</p>${m.oldReply && html`<p class="pre dim">↳ Trả lời cũ (độc giả không thấy): ${m.oldReply}</p>`}<small>${fmtTime(m.ts)} · <button class="link" data-del="${m.path}">xóa</button></small></div>`)}</div>
        ${t.old && html`<p class="note">Thư này được gửi trước khi hộp thư đổi sang mã bí mật. Khi quy tắc Firebase mới đã bật, độc giả không mở lại được thư cũ nên có thể không thấy câu trả lời.</p>`}
        <form class="row"><input name="text" placeholder="Trả lời ${t.name}…" aria-label="Trả lời" autocomplete="off" required><button class="btn primary">Gửi</button></form>` : html`<p class="empty">Chọn một cuộc trò chuyện để đọc và trả lời.</p>`}</div></div>`
      : html`<p class="empty">Hòm thư trống 𓆝</p>`);
    const b = $('.bubbles', body); if (b) b.scrollTop = b.scrollHeight;
  };
  const again = async () => { threads = await fb.loadInbox(); draw(); };
  on(body, 'click', '[data-t]', (_, b) => { open = b.dataset.t; draw(); });
  on(body, 'click', '.backbtn', () => { open = null; draw(); });
  on(body, 'click', '[data-del],[data-delall]', async (_, b) => {
    const whole = 'delall' in b.dataset;
    if (!await confirmBox({ title: whole ? 'Xóa cả cuộc trò chuyện?' : 'Xóa tin nhắn này?', body: 'Không khôi phục được.', ok: 'Xóa', danger: true })) return;
    busy(b, '…', async () => { await fb.removeAt(whole ? `private_messages/${open}` : b.dataset.del); if (whole) open = null; await again(); toast('Đã xóa.'); });
  });
  on(body, 'submit', 'form', (e, f) => {
    e.preventDefault();
    const text = f.elements.text.value.trim(); if (!text) return;
    busy($('button', f), '…', async () => { await fb.pushAt(`private_messages/${open}`, fb.adminMessage(text)); await again(); toast('Đã gửi.'); });
  });
  draw();
}

async function likes(body) {
  const list = await fb.loadLikes();
  if (!body.isConnected) return;
  const by = new Map();
  for (const x of list) by.set(x.story, (by.get(x.story) || 0) + x.n);
  mount(body, list.length ? html`<div class="stats">${[...by].sort((a, b) => b[1] - a[1]).map(([s, n]) => html`<div class="card"><b>${n}</b><span>${s}</span></div>`)}</div>
    <h2>Chương được thả tim nhiều nhất</h2><div class="card list">${list.slice(0, 30).map((x) => html`<a class="prog" href="${x.url}" target="_blank" rel="noopener"><span>${x.story} · ${x.chapter}</span><progress max="${list[0].n}" value="${x.n}"></progress><small>${x.n} ❤️</small></a>`)}</div>`
    : html`<p class="empty">Chưa có lượt tim nào 𓆝</p>`);
}

async function notices(body) {
  const [site, chat] = await Promise.all([fb.readOne('site_notice'), fb.readOne('chat_notice')]);
  if (!body.isConnected) return;
  const box = (path, title, hint, v) => html`<form class="card" data-path="${path}"><h2>${title}</h2><p class="dim">${hint}</p><label class="field">Nội dung<textarea name="content" rows="6">${(v.content || '').replace(/<br\s*\/?>\n?/gi, '\n')}</textarea><small>Xuống dòng bình thường. Dùng được &lt;b&gt;đậm&lt;/b&gt; và link &lt;a href="…"&gt;.</small></label><div class="row end"><button class="btn primary">Lưu</button></div></form>`;
  mount(body, html`${box('site_notice', '📌 Bảng tin trang chủ', 'Hiện ở cột bên phải trang chủ.', site)}${box('chat_notice', '🌊 Thông báo ghim ở Tường chung', 'Hiện phía trên khung chat chung.', chat)}`);
  body.addEventListener('input', () => setDirty(true));
  on(body, 'submit', 'form', (e, f) => { e.preventDefault(); busy($('button', f), 'Đang lưu…', async () => { await fb.updateAt(f.dataset.path, { content: f.content.value.trim(), ts: Date.now() }); setDirty(false); toast('Đã cập nhật, độc giả thấy ngay.'); }); });
}
