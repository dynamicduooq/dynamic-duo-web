// Kết nối Firebase cho phần tương tác. Quyền đọc/xóa do Firebase quyết định theo tài khoản Google của admin.
import { store } from './store.js';
import { SITE } from './util.js';

const V = 'https://www.gstatic.com/firebasejs/10.12.2';
const CONFIG = {
  apiKey: 'AIzaSyBkuHIU0qdS-zNeUFGN7keNGGbAMXvilD0',
  authDomain: 'dynamic-duo-comments.firebaseapp.com',
  projectId: 'dynamic-duo-comments',
  databaseURL: 'https://dynamic-duo-comments-default-rtdb.asia-southeast1.firebasedatabase.app',
};
export const ADMIN_EMAIL = 'dynamicduoo.q@gmail.com';
export const ADMIN_NAME = 'dynamic duo 𓆝';
let fb;

async function init() {
  if (fb) return fb;
  try {
    const [app, db, auth] = await Promise.all(['app', 'database', 'auth'].map((m) => import(/* @vite-ignore */ `${V}/firebase-${m}.js`)));
    const a = app.initializeApp(CONFIG);
    fb = { ...db, ...auth, db: db.getDatabase(a), auth: auth.getAuth(a) };
    await fb.auth.authStateReady();
    return fb;
  } catch (e) { fb = undefined; throw new Error(`Không kết nối được Firebase (${e.message}). Kiểm tra mạng hoặc tắt trình chặn quảng cáo rồi thử lại.`); }
}

export async function adminUser() {
  const { auth } = await init();
  return auth.currentUser?.email === ADMIN_EMAIL ? auth.currentUser : null;
}
export async function signIn() {
  await init();
  let user;
  try { ({ user } = await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider())); }
  catch (e) {
    if (/popup-closed|cancelled-popup/.test(e.code)) throw new Error('Bạn đã đóng cửa sổ đăng nhập.');
    if (/popup-blocked/.test(e.code)) throw new Error('Trình duyệt chặn cửa sổ đăng nhập. Hãy cho phép popup cho trang này.');
    throw e;
  }
  if (user.email !== ADMIN_EMAIL) { await fb.signOut(fb.auth); throw new Error(`Tài khoản ${user.email} không phải admin. Hãy chọn ${ADMIN_EMAIL}.`); }
}
export async function signOutAdmin() { if (fb) await fb.signOut(fb.auth); }

const denied = (e) => /permission|denied/i.test(`${e.code} ${e.message}`);
const explain = (e) => (denied(e) ? new Error('Firebase từ chối thao tác này. Cần cho phép tài khoản admin trong Firebase Console → Realtime Database → Rules.') : e);
async function read(path) {
  const snap = await fb.get(fb.ref(fb.db, path));
  return snap.val() || {};
}
export async function readOne(path) { await init(); try { return await read(path); } catch (e) { throw explain(e); } }
export async function removeAt(path) { await init(); try { await fb.remove(fb.ref(fb.db, path)); } catch (e) { throw explain(e); } }
export async function updateAt(path, val) { await init(); try { await fb.update(fb.ref(fb.db, path), val); } catch (e) { throw explain(e); } }
export async function pushAt(path, val) { await init(); try { await fb.push(fb.ref(fb.db, path), val); } catch (e) { throw explain(e); } }

const myToken = () => {
  let t = localStorage.getItem('dd_token');
  if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('dd_token', t); }
  return t;
};
export const adminMessage = (text, extra = {}) => ({ name: ADMIN_NAME, text, ts: Date.now(), token: myToken(), isAdmin: true, ...extra });

// Khóa mà trang đọc dùng để lưu bình luận: suy ra từ địa chỉ trang (xem pageKey trong Layout.astro).
const keyOf = (url) => url.replace(/[^a-zA-Z0-9]/g, '_').replace(/^_+|_+$/g, '').substring(0, 120);
function pages() {
  const map = new Map();
  for (const path of store.files.keys()) {
    const m = /^src\/pages\/truyen\/([^/]+)\/(chuong-[^/]+)\.md$/.exec(path);
    if (!m) continue;
    const url = `${SITE}/truyen/${m[1]}/${m[2]}/`;
    map.set(keyOf(url), { url, slug: m[1], story: store.stories.find((s) => s.slug === m[1])?.title || m[1], chapter: m[2].replace(/^chuong-0*(\d+)/, 'Chương $1') });
  }
  return map;
}

// Đọc cả nhánh; nếu quy tắc Firebase chỉ cho đọc từng trang thì đọc lần lượt từng trang.
async function readBranch(root, keys) {
  try { return await read(root); }
  catch (e) {
    if (!denied(e) || !keys.length) throw explain(e);
    const out = {};
    const res = await Promise.allSettled(keys.map(async (k) => { const v = await read(`${root}/${k}`); if (Object.keys(v).length) out[k] = v; }));
    if (res.every((r) => r.status === 'rejected')) throw explain(res[0].reason);
    return out;
  }
}

const flat = (v) => ({ name: String(v.name || 'Khách'), text: String(v.text || ''), ts: Number(v.ts) || 0, isAdmin: v.isAdmin === true });

export async function loadComments() {
  await init();
  const known = pages();
  const keys = [...known.keys()];
  const [chap, inline] = await Promise.all([readBranch('comments', keys.map((k) => `chap_${k}`)), readBranch('inline_comments', keys)]);
  const out = [];
  const add = (root, where, id, v, note) => {
    const path = `${root}/${id}`;
    const replies = Object.entries(v.replies || {}).map(([rid, r]) => ({ ...flat(r), path: `${path}/replies/${rid}` })).sort((a, b) => a.ts - b.ts);
    out.push({ ...flat(v), path, ...where, note, replies, answered: v.isAdmin === true || replies.at(-1)?.isAdmin === true });
  };
  const where = (k) => known.get(k) || { url: '', slug: '', story: 'Trang không còn tồn tại', chapter: k };
  for (const [key, items] of Object.entries(chap)) for (const [id, v] of Object.entries(items)) add(`comments/${key}`, where(key.replace(/^chap_/, '')), id, v, 'cuối chương');
  for (const [key, paras] of Object.entries(inline)) for (const [p, items] of Object.entries(paras)) for (const [id, v] of Object.entries(items)) add(`inline_comments/${key}/${p}`, where(key), id, v, `đoạn ${Number(p.slice(1)) + 1}`);
  return out.sort((a, b) => b.ts - a.ts);
}

export async function loadReviews() {
  await init();
  const ids = store.stories.map((s) => s.info.shortId || s.slug);
  const data = await readBranch('novel_reviews', ids);
  return Object.entries(data).flatMap(([id, items]) => {
    const s = store.stories.find((x) => (x.info.shortId || x.slug) === id);
    return Object.entries(items).map(([k, v]) => ({ ...flat(v), rating: Math.min(5, Math.max(0, Math.round(Number(v.rating)) || 0)), path: `novel_reviews/${id}/${k}`, slug: s?.slug || '', story: s?.title || id, url: s ? `${SITE}/truyen/${s.slug}/` : '', replies: [], answered: true }));
  }).sort((a, b) => b.ts - a.ts);
}

export async function loadWall() {
  const data = await readOne('public_messages');
  return Object.entries(data).map(([id, v]) => ({ ...flat(v), path: `public_messages/${id}`, story: 'Tường chung', slug: '', url: `${SITE}/`, replies: [], answered: true })).sort((a, b) => b.ts - a.ts);
}

export async function loadInbox() {
  const data = await readOne('private_messages');
  return Object.entries(data).map(([token, msgs]) => {
    const list = Object.entries(msgs).map(([id, v]) => ({ ...flat(v), path: `private_messages/${token}/${id}`, oldReply: v.adminReply?.text })).sort((a, b) => a.ts - b.ts);
    return { token, list, last: list.at(-1), name: list.findLast((m) => !m.isAdmin)?.name || 'Khách', waiting: !list.at(-1).isAdmin };
  }).sort((a, b) => b.last.ts - a.last.ts);
}
