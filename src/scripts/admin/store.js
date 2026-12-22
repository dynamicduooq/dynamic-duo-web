// Trạng thái dữ liệu truyện đọc từ GitHub.
import * as gh from './github.js';
import { buildChapter, parseChapter } from './chapters.js';

export const INFO_DIR = 'src/data/truyen';
export const LIVE_DIR = 'src/pages/truyen';
export const DRAFT_DIR = 'src/drafts';
export const infoPath = (slug) => `${INFO_DIR}/${slug}.json`;
export const livePath = (slug, file) => `${LIVE_DIR}/${slug}/${file}`;
export const draftPath = (slug, file) => `${DRAFT_DIR}/${slug}/${file}`;
export const toJson = (obj) => `${JSON.stringify(obj, null, 2)}\n`;

export const store = { stories: [], files: new Map() };
const cache = new Map(); // slug -> danh sách chương

export async function refresh() {
  const [files, infos] = await Promise.all([gh.listFiles(), gh.readFolders([INFO_DIR])]);
  cache.clear();
  store.files = files;
  const count = (dir) => [...files.keys()].filter((p) => p.startsWith(dir) && /\/chuong-[^/]*\.md$/.test(p)).length;
  store.stories = [...infos].filter(([p]) => p.endsWith('.json')).map(([path, { text, sha }]) => {
    const slug = path.split('/').pop().replace('.json', '');
    let info;
    try { info = JSON.parse(text); } catch { info = { title: `${slug} (file thông tin bị lỗi)`, broken: true }; }
    const live = count(`${LIVE_DIR}/${slug}/`), drafts = count(`${DRAFT_DIR}/${slug}/`);
    const total = Number(info.total) || 0;
    const auto = live === 0 ? 'upcoming' : total && live >= total ? 'completed' : 'ongoing';
    return { slug, sha, info, title: info.title || slug, live, drafts, total, state: ['ongoing', 'completed', 'upcoming'].includes(info.status) ? info.status : auto };
  }).sort((a, b) => a.title.localeCompare(b.title, 'vi'));
}

export const findStory = (slug) => store.stories.find((s) => s.slug === slug);

export async function chaptersOf(slugs) {
  const list = [].concat(slugs);
  const missing = list.filter((s) => !cache.has(s));
  // Chia nhỏ mỗi lần 2 truyện để GitHub không quá tải.
  for (let i = 0; i < missing.length; i += 2) {
    const part = missing.slice(i, i + 2);
    const files = await gh.readFolders(part.flatMap((s) => [`${LIVE_DIR}/${s}`, `${DRAFT_DIR}/${s}`]));
    for (const s of part) cache.set(s, []);
    for (const [path, { text, sha }] of files) {
      const [, dir, slug, file] = /^(.*)\/([^/]+)\/([^/]+)$/.exec(path);
      if (!/^chuong-.*\.md$/.test(file)) continue;
      const { meta, body } = parseChapter(text);
      cache.get(slug).push({ slug, file, path, sha, text, meta, body, num: Number(meta.chuong) || 0, title: String(meta.title || file), draft: dir === DRAFT_DIR || meta.draft === true });
    }
    for (const s of part) cache.get(s).sort((a, b) => a.num - b.num || a.file.localeCompare(b.file));
  }
  return list.flatMap((s) => cache.get(s));
}

// Lưu rồi đồng bộ lại dữ liệu, để danh sách luôn khớp với GitHub.
export async function save(message, files, expect) {
  await gh.commit(message, files, expect);
  await refresh();
}

// Chuyển chương giữa "đã đăng" và "nháp": file nháp nằm ngoài thư mục web nên không ai mở được trên trang.
export function moveChapter(c, toDraft) {
  const path = (toDraft ? draftPath : livePath)(c.slug, c.file);
  const files = [{ path, text: buildChapter(c.text, { draft: toDraft, publish_at: undefined }, c.body) }];
  if (path !== c.path) files.push({ path: c.path, remove: true });
  return files;
}
