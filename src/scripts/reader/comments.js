// Danh sách bình luận dùng chung cho cuối chương và cho từng đoạn văn.
// Chỉ tải bình luận mới nhất, bấm "Xem thêm" mới tải tiếp. Không bao giờ tự xóa bình luận.
const PAGE = 30;
const ADMIN_NAME = 'dynamic duo 𓆝';
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const ago = (ts) => {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (!ts) return '';
  return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.floor(m / 60)} giờ trước` : `${Math.floor(m / 1440)} ngày trước`;
};
const savedName = () => localStorage.getItem('dd_commenter_name') || '';
const saveName = (n) => { if (n) localStorage.setItem('dd_commenter_name', n); };
const avatar = (n) => esc([...(n || 'K').trim()][0]?.toUpperCase() || 'K');

export const pageKey = () => location.pathname.replace(/[^a-zA-Z0-9]/g, '_').replace(/^_+|_+$/g, '').substring(0, 120);
export const ready = () => new Promise((ok) => {
  if (window.__ddFirebase?.db) ok(window.__ddFirebase);
  else window.addEventListener('dd-firebase-ready', () => window.__ddFirebase?.db && ok(window.__ddFirebase), { once: true });
});

const threadHtml = {
  chapter: (r, inner) => `<div class="reply-item"><div class="reply-avatar">${avatar(r.name)}</div><div class="reply-body">
    <div class="reply-name">${esc(r.name || 'Khách')} ${r.isAdmin === true ? '<span class="reply-admin-badge">chủ nhà</span>' : ''} <span class="reply-time">${ago(r.ts)}</span></div>
    <div class="reply-text">${esc(r.text)}</div>${inner}</div></div>`,
  inline: (r, inner) => `<div class="ic-reply-item"><div class="ic-reply-body">
    <div class="ic-reply-name">${esc(r.name || 'Khách')} ${r.isAdmin === true ? '<span class="ic-item-admin-badge">chủ nhà</span>' : ''} <span class="reply-time">${ago(r.ts)}</span></div>
    <div class="ic-reply-text">${esc(r.text)}</div>${inner}</div></div>`,
};
const rootHtml = {
  chapter: (c, inner) => `<div class="comment-card"><div class="comment-card-header"><div class="comment-card-avatar">${avatar(c.name)}</div><div>
    <span class="comment-card-name">${esc(c.name || 'Khách')} ${c.isAdmin === true ? '<span class="comment-admin-badge">chủ nhà</span>' : ''}</span> <span class="comment-card-time">${ago(c.ts)}</span></div></div>
    <p class="comment-card-text">${esc(c.text)}</p>${inner}</div>`,
  inline: (c, inner) => `<div class="ic-item"><div class="ic-item-header"><span class="ic-item-name">${esc(c.name || 'Khách')} ${c.isAdmin === true ? '<span class="ic-item-admin-badge">chủ nhà</span>' : ''}</span><span class="ic-item-time">${ago(c.ts)}</span></div>
    <div class="ic-item-text">${esc(c.text)}</div>${inner}</div>`,
};
const CLS = {
  chapter: { thread: 'reply-thread', empty: 'comment-empty', reply: 'cmt-reply-btn', del: 'cmt-del-btn show' },
  inline: { thread: 'ic-replies', empty: 'ic-empty', reply: 'ic-reply-toggle', del: 'ic-del-btn show' },
};

/** Gắn một danh sách bình luận vào `el`. Trả về { show(path), stop() }. */
export function commentList(fb, el, { skin, empty, onCount }) {
  const cls = CLS[skin];
  let path = '', size = PAGE, items = null, more = false, stop = () => {};
  const open = new Set();

  const actions = (v, root, id) => `<div class="cmt-acts"><button type="button" class="${id === root ? cls.reply : 'reply-at-btn'}" data-act="reply" data-id="${esc(id)}" data-name="${id === root ? '' : esc(v.name || 'Khách')}">💬 Trả lời</button>
    ${window.__ddIsAdmin || fb.mine(v) ? `<button type="button" class="${id === root ? cls.del : 'reply-del'}" data-act="del" data-root="${esc(root)}" data-id="${esc(id)}">✕ Xóa</button>` : ''}</div>`;
  const form = (root, id) => `<div class="chat-form-modern cmt-form" data-form="${esc(id)}" hidden>
    <input class="cfm-name reply-inp" maxlength="80" placeholder="Tên..." aria-label="Tên" value="${esc(window.__ddIsAdmin ? ADMIN_NAME : savedName())}" ${window.__ddIsAdmin ? 'disabled' : ''}>
    <div class="cfm-bottom"><textarea class="cfm-text" maxlength="5000" placeholder="Phản hồi..." aria-label="Phản hồi" rows="1"></textarea><button type="button" class="cfm-send" data-act="send" data-root="${esc(root)}" data-id="${esc(id)}" aria-label="Gửi">➤</button></div>
    <button type="button" class="cmt-cancel" data-act="cancel">Hủy</button></div>`;
  const label = (n, on) => (on ? 'Ẩn câu trả lời ▴' : `Hiển thị ${n} câu trả lời ▾`);
  const branch = (list, root, id) => {
    // Trả lời cho một phản hồi đã bị xóa vẫn hiện ở cấp ngoài cùng thay vì biến mất.
    const known = new Set(list.map((r) => r.id));
    const kids = list.filter((r) => (id === root ? !r.replyTo || r.replyTo === root || !known.has(r.replyTo) : r.replyTo === id && r.id !== id));
    if (!kids.length) return '';
    return `<button type="button" class="toggle-replies-btn" data-act="toggle" data-id="${esc(id)}" data-n="${kids.length}" aria-expanded="${open.has(id)}">${label(kids.length, open.has(id))}</button>
      <div class="${cls.thread} ${open.has(id) ? 'open' : ''}" data-thread="${esc(id)}">${kids.map((r) => threadHtml[skin](r, actions(r, root, r.id) + form(root, r.id) + branch(list, root, r.id))).join('')}</div>`;
  };

  function draw() {
    if (!items) return;
    // Giữ nguyên những gì độc giả đang gõ khi có bình luận mới bay tới.
    const typing = [...el.querySelectorAll('.cmt-form:not([hidden])')].map((f) => ({ id: f.dataset.form, name: f.querySelector('input').value, text: f.querySelector('textarea').value, focus: f.contains(document.activeElement) && document.activeElement.tagName, at: f.querySelector('textarea').selectionStart }));
    el.innerHTML = items.map((c) => {
      const list = Object.entries(c.replies || {}).map(([id, v]) => ({ ...v, id })).sort((a, b) => a.ts - b.ts);
      return rootHtml[skin](c, actions(c, c.id, c.id) + form(c.id, c.id) + branch(list, c.id, c.id));
    }).join('') + (more ? '<button type="button" class="cmt-more" data-act="more">Xem thêm bình luận cũ hơn ▾</button>' : '') || `<div class="${cls.empty}">${empty}</div>`;
    for (const t of typing) {
      const f = el.querySelector(`[data-form="${CSS.escape(t.id)}"]`);
      if (!f) continue;
      f.hidden = false; f.querySelector('input').value = t.name;
      const ta = f.querySelector('textarea'); ta.value = t.text;
      if (t.focus) { const at = t.focus === 'TEXTAREA' ? ta : f.querySelector('input'); at.focus({ preventScroll: true }); if (at === ta) ta.setSelectionRange(t.at, t.at); }
    }
  }
  function listen() {
    stop();
    const at = path;
    stop = fb.latest(path, size, (list, hasMore) => { if (at !== path) return; items = list; more = hasMore; draw(); onCount?.(at, list.length, hasMore); },
      () => { if (!items) el.innerHTML = `<div class="${cls.empty}">Không tải được bình luận. Bạn thử tải lại trang nhé.</div>`; });
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id, root } = b.dataset;
    const formOf = (x) => el.querySelector(`[data-form="${CSS.escape(x)}"]`);
    if (act === 'more') { b.disabled = true; b.textContent = 'Đang tải…'; size += PAGE; listen(); }
    if (act === 'toggle') {
      if (open.has(id)) open.delete(id); else open.add(id);
      el.querySelector(`[data-thread="${CSS.escape(id)}"]`).classList.toggle('open', open.has(id));
      b.textContent = label(b.dataset.n, open.has(id)); b.setAttribute('aria-expanded', open.has(id));
    }
    if (act === 'reply') {
      const f = formOf(id), ta = f.querySelector('textarea');
      f.hidden = false;
      if (b.dataset.name && !ta.value) ta.value = `@${b.dataset.name} `;
      ta.focus();
    }
    if (act === 'cancel') b.closest('.cmt-form').hidden = true;
    if (act === 'send') {
      const f = formOf(id), ta = f.querySelector('textarea'), text = ta.value.trim();
      if (!text) return;
      const name = f.querySelector('input').value.trim();
      if (!window.__ddIsAdmin) saveName(name);
      b.disabled = true;
      try {
        await fb.post(`${path}/${root}/replies`, { name, text, replyTo: id === root ? null : id });
        open.add(root); open.add(id);
        const now = formOf(id); // danh sách có thể đã được vẽ lại trong lúc gửi
        if (now) { now.hidden = true; now.querySelector('textarea').value = ''; }
        draw();
      } catch (err) { alert(fb.explain(err)); } finally { b.disabled = false; }
    }
    if (act === 'del') {
      if (!confirm(id === root ? 'Bạn muốn xóa bình luận này? Các trả lời bên trong cũng sẽ biến mất.' : 'Bạn muốn xóa phản hồi này?')) return;
      try { await fb.remove(fb.ref(fb.db, id === root ? `${path}/${root}` : `${path}/${root}/replies/${id}`)); } catch (err) { alert(fb.explain(err)); }
    }
  });
  window.addEventListener('dd-auth-change', draw);

  return {
    show(next) { if (next === path) return; path = next; size = PAGE; items = null; open.clear(); el.innerHTML = `<div class="${cls.empty}">Đang tải bình luận...</div>`; listen(); },
    draw,
  };
}

/** Ô viết bình luận mới. `path` là hàm trả về nơi lưu. */
export function commentForm(fb, { name, text, send, path }) {
  name.maxLength = 80; text.maxLength = 5000;
  if (!window.__ddIsAdmin) name.value = savedName();
  send.onclick = async () => {
    const body = text.value.trim(), to = path();
    if (!body || !to) return;
    const who = name.value.trim();
    if (!window.__ddIsAdmin) saveName(who);
    send.disabled = true;
    try { await fb.post(to, { name: who, text: body }); text.value = ''; }
    catch (err) { alert(fb.explain(err)); } finally { send.disabled = false; }
  };
}

/** Bình luận theo từng đoạn văn: bong bóng số ở lề và khung bên phải. */
export function inlineComments(content) {
  const side = document.getElementById('icSidebar'), wrap = document.getElementById('novelLayoutWrap'), overlay = document.getElementById('icOverlay');
  if (!side || !wrap) return;
  const paras = new Map([...content.querySelectorAll('p[data-p]')].map((p) => [`p${p.dataset.p}`, p]));
  const root = `inline_comments/${pageKey()}`;
  let current = '', list = null;
  const setCount = (key, n, more) => {
    const b = paras.get(key)?.querySelector('.ic-trigger');
    if (!b) return;
    b.firstChild.textContent = more ? `${n}+` : n;
    b.classList.toggle('has-comments', n > 0);
  };
  const close = () => { wrap.classList.remove('sidebar-open'); overlay?.classList.remove('show'); document.body.style.overflow = ''; };
  const openAt = (key) => {
    const p = paras.get(key);
    content.querySelectorAll('.ic-active').forEach((x) => x.classList.remove('ic-active'));
    p.classList.add('ic-active'); wrap.classList.add('sidebar-open'); overlay?.classList.add('show');
    document.body.style.overflow = 'hidden';
    const text = p.textContent.slice(p.querySelector('.ic-trigger').textContent.length).trim();
    document.getElementById('icParaPreview').textContent = text.length > 80 ? `${text.slice(0, 80)}…` : text;
    current = key; list?.show(`${root}/${key}`);
  };
  for (const [key, p] of paras) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ic-trigger'; b.innerHTML = '<span class="ic-count">0</span>'; b.setAttribute('aria-label', 'Bình luận đoạn này');
    p.prepend(b);
    b.onclick = (e) => { e.stopPropagation(); openAt(key); };
    p.addEventListener('click', () => {
      if (innerWidth > 640) return;
      content.querySelectorAll('.show-mobile-bubble').forEach((x) => x.classList.remove('show-mobile-bubble'));
      p.classList.add('show-mobile-bubble');
    });
  }
  document.getElementById('icSidebarClose')?.addEventListener('click', close);
  overlay?.addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  ready().then(async (fb) => {
    list = commentList(fb, document.getElementById('icSidebarList'), { skin: 'inline', empty: 'Đoạn này chưa có bình luận. Hãy là người đầu tiên! 🌊', onCount: (path, n, more) => setCount(path.split('/').pop(), n, more) });
    commentForm(fb, { name: document.getElementById('icFormName'), text: document.getElementById('icFormText'), send: document.getElementById('icFormSend'), path: () => current && `${root}/${current}` });
    if (current) list.show(`${root}/${current}`);
    // Hỏi trước xem đoạn nào có bình luận (chỉ vài byte), rồi mới đếm riêng từng đoạn đó.
    for (const key of await fb.keys(root)) if (paras.has(key)) fb.count(`${root}/${key}`, PAGE).then(([n, more]) => setCount(key, n, more)).catch(() => {});
  });
}
