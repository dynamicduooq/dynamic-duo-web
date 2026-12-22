// Xử lý nội dung chương: frontmatter, tách chương, làm sạch chữ. Không đụng tới giao diện nên dễ kiểm thử.
import { parseDocument, Document } from 'yaml';

const FM = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/;

export function parseChapter(text) {
  const m = FM.exec(text);
  const meta = m ? parseDocument(m[1]).toJS() || {} : {};
  if (meta.date instanceof Date) meta.date = meta.date.toISOString().slice(0, 10);
  return { meta, body: (m ? text.slice(m[0].length) : text).replace(/^\s*\n/, '').trimEnd() };
}

// Ghi đè các trường trong `changes`, giữ nguyên mọi trường khác của chương cũ.
export function buildChapter(oldText, changes, body) {
  const m = oldText && FM.exec(oldText);
  const doc = m ? parseDocument(m[1]) : new Document({});
  if (!doc.contents) doc.contents = doc.createNode({});
  for (const [k, v] of Object.entries(changes)) doc.set(k, doc.createNode(v));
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

export const missingNumbers = (nums) => {
  const set = new Set(nums), out = [];
  for (let i = 1; i < Math.max(0, ...nums); i++) if (!set.has(i)) out.push(i);
  return out;
};
