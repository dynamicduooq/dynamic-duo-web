// Xử lý nội dung chương: frontmatter, tách chương, làm sạch chữ. Không đụng tới giao diện nên dễ kiểm thử.
import { parseDocument, Document } from 'yaml';

const FM = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/;

export function parseChapter(text) {
  const m = FM.exec(text);
  const meta = m ? parseDocument(m[1]).toJS() || {} : {};
  if (meta.date instanceof Date) meta.date = meta.date.toISOString().slice(0, 10);
  return { meta, body: (m ? text.slice(m[0].length) : text).replace(/^\s*\n/, '').trimEnd() };
}

// Ghi đè các trường trong `changes` (undefined = xóa trường đó), giữ nguyên mọi trường khác của chương cũ.
export function buildChapter(oldText, changes, body) {
  const m = oldText && FM.exec(oldText);
  const doc = m ? parseDocument(m[1]) : new Document({});
  if (!doc.contents) doc.contents = doc.createNode({});
  for (const [k, v] of Object.entries(changes)) { if (v === undefined) doc.delete(k); else doc.set(k, doc.createNode(v)); }
  if (!doc.has('layout')) doc.set('layout', '../../../layouts/Layout.astro');
  return `---\n${doc.toString({ lineWidth: 0 }).trim()}\n---\n\n${body.trim()}\n`;
}

export const chapterFile = (num) => `chuong-${String(num).padStart(2, '0')}.md`;

// Bỏ ký tự ẩn của Word/Google Docs, gộp dấu tiếng Việt rời, và mỗi dòng thành một đoạn.
export function cleanText(text) {
  return text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\u00A0/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => l.replace(/^([-+])(?=\s)/, '\\$1')) // lời thoại "- Xin chào" không bị biến thành gạch đầu dòng
    .join('\n\n');
}

const HEAD = /^["“]?(?:(?:chương|chapter|chap|hồi)\s*\.?\s*(\d+)|((?:ngoại|phiên)\s+(?:truyện|ngoại)|extra)(?:\s*(\d+(?:[-.]\d+)?))?)(?![\p{L}\d])(.*)$/iu;

export function matchHeading(line) {
  if (line.length > 160) return null;
  const plain = line.normalize('NFC').replace(/[*_]+/g, '').replace(/^[\s#>]+/, '').replace(/\s+/g, ' ').trim();
  const m = HEAD.exec(plain);
  if (!m) return null;
  const rest = m[4].trim();
  const separated = !rest || /^[:.\-–—|(\[]/.test(rest);
  // "Chương 3 là chương tôi thích nhất." là câu văn, không phải tiêu đề.
  if (!separated && (/[.!?…,;]["”]?$/.test(rest) || rest.split(/\s+/).length > 12)) return null;
  if (!separated && m[2] && !m[3]) return null;
  return { num: m[1] ? Number(m[1]) : null, title: plain };
}

/**
 * Tách một văn bản thành nhiều chương theo dòng tiêu đề.
 * Trả về [{ num, title, body }]; num = null khi chưa rõ (ngoại truyện). Phần trước tiêu đề đầu tiên trả ở `preface`.
 */
export function splitChapters(raw) {
  const text = cleanText(raw);
  const preface = [];
  const list = [];
  for (const para of text.split('\n\n')) {
    const h = matchHeading(para);
    if (h) list.push({ num: h.num, title: h.title, paras: [] });
    else (list.at(-1)?.paras ?? preface).push(para);
  }
  return { preface: preface.join('\n\n').trim(), chapters: list.map(({ paras, ...c }) => ({ ...c, body: paras.join('\n\n') })) };
}

// Điền số cho chương chưa có số: nối tiếp chương đứng trước nó, hoặc tiếp sau chương lớn nhất đang có.
export function fillNumbers(list, maxExisting) {
  let last = maxExisting;
  for (const c of list) {
    if (c.num == null) c.num = Math.max(last, 0) + 1;
    last = c.num;
  }
  return list;
}

// Thêm dòng tiêu đề vào đầu nội dung nếu chưa có, giống các chương đã đăng.
export function withHeading(title, body) {
  const first = body.trim().split('\n')[0] || '';
  return /^#{1,6}\s/.test(first) || matchHeading(first) ? body.trim() : `## ${title}\n\n${body.trim()}`;
}

// Khung chọn chương, trình phát nhạc… bị dính theo khi sao chép từ WordPress.
const MENU = /Chọn chương\s*▾/;
const JUNK = /^\s*(?:⚓.*|▶|Nhấn để nghe trên Spotify.*|<a\s[^>]*wordpress\.com[^\n]*|<\/a>)\s*$/;
export function removeJunk(body) {
  const menu = MENU.test(body);
  const out = body.split('\n').filter((l) => !JUNK.test(l) && !(menu && /^\s*Chương\s+\d{1,3}\s*$/.test(l)));
  return out.join('\n').replace(/\n(?:[ \t]*\n){2,}/g, '\n\n').trim();
}

const plain = (body) => body.split('\n').filter((l) => !matchHeading(l)).join(' ').replace(/[\s*_#>\\]+/g, ' ').trim();
/** Tìm lỗi thường gặp trong một truyện. Trả về [{ chapter, problems: [chuỗi] }], chỉ gồm chương có vấn đề. */
export function checkChapters(list) {
  const seen = new Map();
  for (const c of list) { const k = plain(removeJunk(c.body)); if (k.length > 200) seen.set(k, [...(seen.get(k) || []), c]); }
  return list.map((c) => {
    const problems = [], b = c.body;
    const words = plain(b).split(' ').filter(Boolean).length;
    const head = matchHeading(b.trim().split('\n')[0] || ''), name = matchHeading(c.title);
    if (MENU.test(b) || b.split('\n').some((l) => JUNK.test(l))) problems.push('Còn sót menu hoặc khung nhạc của WordPress');
    if (head?.num != null && head.num !== c.num) problems.push(`Tiêu đề trong bài ghi Chương ${head.num}, nhưng đây là chương ${c.num}`);
    if (name?.num != null && name.num !== c.num) problems.push(`Tên chương ghi Chương ${name.num}, nhưng số chương là ${c.num}`);
    const twins = (seen.get(plain(removeJunk(b))) || []).filter((x) => x !== c);
    if (twins.length) problems.push(`Nội dung giống hệt chương ${twins.slice(0, 5).map((x) => x.num).join(', ')}${twins.length > 5 ? '…' : ''}`);
    if (words < 100) problems.push(`Rất ngắn, chỉ ${words} từ`);
    const odd = b.split(/\n\s*\n/).filter((p) => (p.replace(/\\./g, '').match(/\*\*/g) || []).length % 2).length;
    if (odd) problems.push(`${odd} đoạn có dấu ** bị lẻ, chữ đậm có thể hiện sai`);
    if ((b.match(/<div\b/gi) || []).length !== (b.match(/<\/div>/gi) || []).length) problems.push('Thẻ <div> mở và đóng không khớp');
    if (b.includes('\uFFFD')) problems.push('Có chữ bị lỗi mã (�)');
    return { chapter: c, problems };
  }).filter((x) => x.problems.length);
}

// "60-71, 74" <-> [60, …, 71, 74]
export function parseRange(text) {
  const out = new Set();
  for (const part of String(text).replace(/\s*[-–]\s*/g, '-').split(/[,;\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]), z = Math.min(Number(m[2] || a), a + 999);
    for (let i = Math.min(a, z); i <= Math.max(a, z); i++) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}
export function formatRange(nums) {
  const s = [...new Set(nums)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`); i = j; }
  return out.join(',');
}

export const missingNumbers = (nums) => {
  const set = new Set(nums), out = [];
  for (let i = 1; i < Math.max(0, ...nums); i++) if (!set.has(i)) out.push(i);
  return out;
};
