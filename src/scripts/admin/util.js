// Tiện ích giao diện dùng chung cho trang admin.
export const SITE = '/dynamic-duo-web';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const render = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(render).join('') : v === false || v == null ? '' : esc(v));
// html`...` tự escape mọi giá trị chèn vào, nên bình luận của độc giả không thể chèn mã.
export const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => out + p + (i < vals.length ? render(vals[i]) : ''), ''));

export function mount(el, view) { el.innerHTML = String(view); return el; }

export function on(root, type, sel, fn) {
  root.addEventListener(type, (e) => {
    const t = e.target.closest?.(sel);
    if (t && root.contains(t)) fn(e, t);
  });
}

export function toast(msg, kind = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 9000 : 4000);
}

// Hộp thoại xác nhận. `typed`: bắt gõ lại một chuỗi trước khi cho phép (dùng cho việc xóa lớn).
export function confirmBox({ title, body = '', ok = 'Đồng ý', danger = false, typed = '' }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'modal';
    mount(d, html`<form method="dialog">
      <h3>${title}</h3><p class="pre">${body}</p>
      ${typed && html`<label class="field">Gõ <b>${typed}</b> để xác nhận<input name="typed" autocomplete="off"></label>`}
      <div class="row end"><button class="btn" value="no" formnovalidate>Hủy</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" value="yes" ${typed ? 'disabled' : ''}>${ok}</button></div></form>`);
    if (typed) $('input', d).oninput = (e) => { $('[value=yes]', d).disabled = e.target.value.trim() !== typed; };
    d.onclose = () => { resolve(d.returnValue === 'yes'); d.remove(); };
    document.body.append(d);
    d.showModal();
    if (!typed) $('[value=yes]', d).focus();
  });
}

// Khóa nút trong lúc chạy và báo lỗi dễ hiểu.
export async function busy(btn, label, fn) {
  const old = btn.innerHTML;
  btn.disabled = true; btn.textContent = label;
  try { return await fn(); }
  catch (e) { console.error(e); toast(e.message || String(e), 'error'); return undefined; }
  finally { btn.disabled = false; btn.innerHTML = old; }
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const fmtDate = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
export const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '');
export const wordCount = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);
export const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const searchKey = (s) => slugify(String(s ?? '')).replace(/-/g, ' ');
export const splitTags = (s) => {
  const seen = new Set();
  return s.split(',').map((t) => t.trim()).filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
};
export function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
