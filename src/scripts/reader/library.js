// Tủ sách cá nhân: đang đọc tới đâu, chương nào đã đọc, truyện nào đã lưu.
// Chỉ nằm trong máy của độc giả, không gửi đi đâu.
const KEY = 'dd_library';

export function all() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export const get = (slug) => all()[slug] || {};
export function update(slug, changes) {
  const lib = all();
  lib[slug] = { ...lib[slug], ...changes };
  if (!lib[slug].saved && !lib[slug].num && !lib[slug].read?.length) delete lib[slug];
  try { localStorage.setItem(KEY, JSON.stringify(lib)); } catch { /* bộ nhớ đầy hoặc bị chặn: vẫn đọc truyện bình thường */ }
}
export function markRead(slug, num, on = true) {
  const read = new Set(get(slug).read || []);
  if (on === read.has(num)) return;
  if (on) read.add(num); else read.delete(num);
  update(slug, { read: [...read].sort((a, b) => a - b) });
}

export function stories() {
  try { return JSON.parse(document.getElementById('dd-stories').textContent); } catch { return {}; }
}
const chapterUrl = (s, c) => `${s.url}${c[1]}/`;

/** Nơi nên đọc tiếp: giữa chương đang dở, hoặc chương kế nếu đã đọc xong. null nếu chưa đọc truyện này. */
export function resume(s, entry) {
  if (!s || !entry?.num) return null;
  const at = s.chapters.findIndex(([n]) => n === entry.num);
  if (at < 0) return null;
  const done = entry.pct >= 90;
  if (done && s.chapters[at + 1]) return { num: s.chapters[at + 1][0], url: chapterUrl(s, s.chapters[at + 1]), pct: 0 };
  return { num: entry.num, url: chapterUrl(s, s.chapters[at]) + (done || !entry.p ? '' : '#tiep'), pct: entry.pct || 0, finished: done };
}

/** Số chương đăng thêm kể từ lần cuối độc giả mở truyện. */
export const fresh = (s, entry) => (entry?.seen != null ? Math.max(0, s.chapters.length - entry.seen) : 0);

// Trước đây web chỉ nhớ một địa chỉ đọc gần nhất. Chuyển nó sang tủ sách mới để độc giả cũ không mất chỗ.
export function migrate(data) {
  const old = localStorage.getItem('dd_last_read_url');
  if (!old) return;
  localStorage.removeItem('dd_last_read_url'); localStorage.removeItem('dd_last_read_title');
  const [, slug, file] = /\/truyen\/([^/]+)\/([^/]+)/.exec(old) || [];
  const c = data[slug]?.chapters.find((x) => x[1] === file);
  if (c && !get(slug).num) update(slug, { num: c[0], pct: 0, ts: Date.now(), seen: data[slug].chapters.length });
}
