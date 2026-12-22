import '../../styles/admin.css';
import { $, $$, confirmBox, html, mount, toast } from './util.js';
import * as gh from './github.js';
import { refresh } from './store.js';
import { setDirty, start } from './router.js';
import { chapterList, checkStory, dashboard, stories, storyForm } from './view-stories.js';
import { editor } from './view-editor.js';
import { bulkEditor } from './view-bulk.js';
import { importer } from './view-import.js';
import { settings, tags } from './view-tools.js';
import { social } from './view-social.js';

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

function loginScreen(error = '') {
  const el = $('#app');
  mount(el, html`<main class="login"><form class="card">
    <h1>Dynamic Duo 𓆝</h1><p>Trang quản lý dành cho chủ nhà</p>
    ${error && html`<p class="note bad" role="alert">${error}</p>`}
    <label class="field">GitHub token<input name="token" type="password" autocomplete="off" placeholder="github_pat_… hoặc ghp_…" required></label>
    <label class="check"><input type="checkbox" name="remember"> Ghi nhớ trên máy này</label><small class="dim">Chỉ bật trên máy riêng của bạn. Nếu không, token bị quên khi đóng tab.</small>
    <button class="btn primary">Đăng nhập</button>
    <details><summary>Chưa có token? Cách tạo</summary><ol><li>Mở <a href="${TOKEN_URL}" target="_blank" rel="noopener">trang tạo token của GitHub ↗</a>.</li><li>Repository access: chọn <b>Only select repositories</b> rồi chọn <b>dynamic-duo-web</b>.</li><li>Permissions: thêm <b>Contents</b> và chọn <b>Read and write</b>.</li><li>Bấm Generate token rồi dán vào ô trên.</li></ol></details>
  </form></main>`);
  const f = $('form', el);
  f.onsubmit = (e) => { e.preventDefault(); $('button', f).disabled = true; $('button', f).textContent = 'Đang kiểm tra…'; enter(f.token.value.trim(), f.remember.checked); };
}

async function enter(token, remember) {
  try { const name = await gh.login(token, remember); await refresh(); shell(name); }
  catch (e) { console.error(e); loginScreen(e.message); }
}

const NAV = [['/', '🏠', 'Tổng quan'], ['/truyen', '📚', 'Truyện'], ['/nhap', '📥', 'Nhập chương'], ['/tuong-tac', '💬', 'Tương tác'], ['/tag', '🏷️', 'Tag'], ['/cai-dat', '⚙️', 'Cài đặt']];

function shell(name) {
  mount($('#app'), html`<header class="top"><a href="#/" class="logo">dynamic duo 𓆝 <small>admin</small></a><span class="deploy" role="status"></span><span class="grow"></span><a class="btn sm" href="/dynamic-duo-web/" target="_blank" rel="noopener">Xem web ↗</a><button class="btn sm" data-out title="Đang đăng nhập: ${name}">Đăng xuất</button></header>
    <div class="layout"><nav class="side" aria-label="Menu chính">${NAV.map(([p, i, l]) => html`<a href="#${p}" data-p="${p}"><span>${i}</span>${l}</a>`)}</nav><main id="view" tabindex="-1"></main></div>`);
  $('[data-out]').onclick = async () => {
    if (!await confirmBox({ title: 'Đăng xuất?', body: 'Token GitHub sẽ bị xóa khỏi máy này.', ok: 'Đăng xuất' })) return;
    gh.clearToken(); setDirty(false); location.hash = ''; location.reload();
  };
  start(async (path) => {
    const [, a = '', b, c, d] = path.split('/');
    $$('.side a').forEach((x) => { const cur = x.dataset.p === `/${a}`; x.classList.toggle('on', cur); if (cur) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    // Thay khung mới mỗi lần chuyển trang để các sự kiện của trang cũ biến mất theo.
    const old = $('#view'), el = old.cloneNode(false); old.replaceWith(el);
    scrollTo(0, 0);
    try {
      if (a === 'truyen') {
        if (!b) stories(el); else if (b === '+moi') storyForm(el); else if (c === 'thong-tin') storyForm(el, b); else if (c === 'soan') await editor(el, b, d); else if (c === 'nhieu') await bulkEditor(el, b, d); else if (c === 'kiem-tra') await checkStory(el, b); else await chapterList(el, b);
      } else if (a === 'nhap') importer(el, b);
      else if (a === 'tuong-tac') await social(el, b);
      else if (a === 'tag') await tags(el);
      else if (a === 'cai-dat') await settings(el);
      else dashboard(el);
    } catch (e) { console.error(e); if (el.isConnected) mount(el, html`<p class="note bad">${e.message}</p><button class="btn" onclick="location.reload()">Tải lại trang</button>`); }
  });
}

// Báo tiến độ đưa bản mới lên web sau mỗi lần lưu.
let watching;
window.addEventListener('dd-committed', ({ detail: sha }) => {
  watching = sha;
  const el = $('.deploy'); el.className = 'deploy wait'; el.textContent = '⏳ Đang cập nhật web…';
  let n = 0;
  const tick = async () => {
    if (watching !== sha) return;
    let st = 'waiting';
    try { st = await gh.deployState(sha); } catch { /* mất mạng tạm thời: thử lại ở lượt sau */ }
    if (watching !== sha) return;
    if (st === 'done') { el.className = 'deploy ok'; el.textContent = '✅ Web đã cập nhật'; }
    else if (st === 'failed') { el.className = 'deploy bad'; mount(el, html`<a href="https://github.com/${gh.REPO}/actions" target="_blank" rel="noopener">⚠️ Cập nhật web bị lỗi, xem chi tiết ↗</a>`); toast('GitHub không dựng được web với thay đổi vừa rồi. Web vẫn giữ bản cũ.', 'error'); }
    else if (st === 'replaced' || ++n > 40) el.textContent = '';
    else setTimeout(tick, 10000);
  };
  setTimeout(tick, 15000);
});

const saved = gh.savedToken();
if (saved) { mount($('#app'), html`<p class="loading full">Đang mở nhà cá…</p>`); enter(saved, gh.isRemembered()); } else loginScreen();
