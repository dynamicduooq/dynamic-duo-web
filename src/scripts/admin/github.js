// Đọc/ghi repo qua GitHub API. Mỗi thao tác lưu là MỘT commit, dù thay đổi bao nhiêu file.
export const REPO = 'dynamicduooq/dynamic-duo-web';
export const BRANCH = 'main';
const [OWNER, NAME] = REPO.split('/');
const KEY = 'dd_gh_token';
let token = '';

export const savedToken = () => sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || '';
export const isRemembered = () => !!localStorage.getItem(KEY);
export function clearToken() { token = ''; sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); }

const HINT = {
  401: 'GitHub token sai hoặc đã hết hạn. Hãy đăng xuất rồi nhập token mới.',
  403: 'GitHub từ chối: token thiếu quyền ghi (Contents: Read and write), hoặc bạn thao tác quá nhanh. Thử lại sau ít phút.',
  404: 'Không tìm thấy trên GitHub, hoặc token chưa được cấp quyền cho repo này.',
};

async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`https://api.github.com${path}`, {
      method, cache: 'no-store', body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    });
  } catch { throw new Error('Không kết nối được tới GitHub. Kiểm tra mạng rồi thử lại.'); }
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).message || '';
    throw Object.assign(new Error(HINT[res.status] || `GitHub báo lỗi ${res.status}: ${detail}`), { status: res.status });
  }
  return res.status === 204 ? null : res.json();
}
const repo = (path, opts) => api(`/repos/${REPO}${path}`, opts);

export async function login(value, remember) {
  token = value;
  try {
    const user = await api('/user');
    const info = await repo('');
    if (!info.permissions?.push) throw new Error(`Tài khoản ${user.login} không có quyền sửa repo này.`);
    clearToken(); token = value;
    (remember ? localStorage : sessionStorage).setItem(KEY, value);
    return user.login;
  } catch (e) { token = ''; throw e; }
}

const head = async () => (await repo(`/git/ref/heads/${BRANCH}`)).object.sha;

// Danh sách file hiện tại: Map(path -> blob sha)
export async function listFiles(ref) {
  const { tree, truncated } = await repo(`/git/trees/${ref || await head()}?recursive=1`);
  if (truncated) throw new Error('Repo quá lớn, GitHub không trả đủ danh sách file.');
  return new Map(tree.filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));
}

// Đọc toàn bộ file chữ trong nhiều thư mục bằng một lần gọi: Map(path -> { text, sha })
export async function readFolders(folders) {
  const out = new Map();
  if (!folders.length) return out;
  const fields = folders.map((f, i) => `f${i}: object(expression: ${JSON.stringify(`${BRANCH}:${f}`)}) { ... on Tree { entries { name oid type object { ... on Blob { text isTruncated } } } } }`);
  const res = await api('/graphql', { method: 'POST', body: { query: `query { repository(owner: "${OWNER}", name: "${NAME}") { ${fields.join(' ')} } }` } });
  if (!res.data?.repository) throw new Error(`GitHub không trả dữ liệu: ${res.errors?.[0]?.message || 'lỗi lạ'}`);
  for (const [i, folder] of folders.entries()) {
    for (const e of res.data.repository[`f${i}`]?.entries || []) {
      if (e.type !== 'blob' || e.object?.text == null) continue;
      const text = e.object.isTruncated ? await readBlob(e.oid) : e.object.text;
      out.set(`${folder}/${e.name}`, { text, sha: e.oid });
    }
  }
  return out;
}

async function readBlob(sha) {
  const { content } = await repo(`/git/blobs/${sha}`);
  return new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
}

/**
 * Lưu nhiều file trong một commit.
 * files:  [{ path, text } | { path, base64 } | { path, remove: true }]
 * expect: { path: sha | null } — dừng lại nếu người khác đã sửa file kể từ lúc mình mở (null = file phải chưa tồn tại)
 */
export async function commit(message, files, expect = {}) {
  const tree = [];
  for (const f of files) {
    const item = { path: f.path, mode: '100644', type: 'blob' };
    if (f.remove) item.sha = null;
    else if (f.base64) item.sha = (await repo('/git/blobs', { method: 'POST', body: { content: f.base64, encoding: 'base64' } })).sha;
    else item.content = f.text;
    tree.push(item);
  }
  for (let attempt = 0; ; attempt++) {
    const parent = await head();
    const now = await listFiles(parent);
    for (const [path, sha] of Object.entries(expect)) {
      if ((now.get(path) ?? null) !== sha) {
        const name = path.split('/').pop();
        throw Object.assign(new Error(sha === null
          ? `File ${name} đã tồn tại. Hãy chọn số chương hoặc đường dẫn khác.`
          : `${name} vừa được người khác sửa hoặc xóa. Hãy sao chép nội dung của bạn, tải lại trang rồi sửa lại.`), { conflict: true });
      }
    }
    const entries = tree.filter((t) => t.sha !== null || now.has(t.path));
    const base = (await repo(`/git/commits/${parent}`)).tree.sha;
    const made = await repo('/git/trees', { method: 'POST', body: { base_tree: base, tree: entries } });
    const c = await repo('/git/commits', { method: 'POST', body: { message, tree: made.sha, parents: [parent] } });
    try {
      await repo(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: c.sha, force: false } });
    } catch (e) {
      if ((e.status === 422 || e.status === 409) && attempt < 2) continue; // có commit khác chen vào: làm lại trên bản mới
      throw e;
    }
    window.dispatchEvent(new CustomEvent('dd-committed', { detail: c.sha }));
    return c.sha;
  }
}

// Các lần sửa gần đây của một file, mới nhất trước.
export async function history(path) {
  const list = await repo(`/commits?path=${encodeURIComponent(path)}&sha=${BRANCH}&per_page=30`);
  return list.map((c) => ({ sha: c.sha, message: c.commit.message.split('\n')[0], date: c.commit.author.date }));
}
export async function fileAt(path, ref) {
  const f = await repo(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`);
  return f.content ? new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0))) : readBlob(f.sha);
}

// Trạng thái đăng web của một commit: 'waiting' | 'done' | 'failed' | 'replaced'
export async function deployState(sha) {
  const { workflow_runs: runs } = await repo(`/actions/runs?head_sha=${sha}&per_page=1`);
  const r = runs[0];
  if (!r || r.status !== 'completed') return 'waiting';
  return r.conclusion === 'success' ? 'done' : r.conclusion === 'cancelled' ? 'replaced' : 'failed';
}
