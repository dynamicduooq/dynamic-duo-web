// Biến chú thích trong chương thành khung bấm để mở. Dùng chung cho trang đọc và phần xem trước của admin.
//
// Nhận các kiểu đang có trong truyện:
//   Chú thích            (dòng tiêu đề, có thể in nghiêng, có thể không có)
//   (*) Nội dung…        hoặc [1] Nội dung…  hoặc (1) Nội dung…
//   Chú thích: Nội dung…
const HEAD = /^(?:chú thích|chú giải|ghi chú)\s*:?\s*$/i;
const HEAD_TEXT = /^(?:chú thích|chú giải|ghi chú)\s*:\s*(?=\S)/i;
// "()" là dấu (*) bị Markdown hiểu nhầm thành chữ nghiêng khi cả dòng được bọc trong *…*
const MARK = /^[[(]\s*(\*{0,3}|\d{1,2})\s*[\])]\s*/;

const lines = (p) => p.innerHTML.split(/<br\s*\/?>|\n/).map((raw) => {
  const box = p.ownerDocument.createElement('div');
  box.innerHTML = raw;
  let text = box.textContent.trim();
  const broken = box.innerHTML !== raw.trim() && box.innerHTML !== raw;
  const eaten = /^\(\s*\)/.test(text);
  if (eaten) text = text.replace(/\*+$/, '');
  return { text, box: broken || eaten ? null : box };
}).filter((l) => l.text);

// Đọc một đoạn văn: null nếu là đoạn truyện thường, ngược lại là { head, notes: [{ mark, box, text }] }.
function read(p) {
  if (!/^\s*(?:[[(]|chú |ghi )/i.test(p.textContent)) return null;
  const out = { head: false, notes: [] };
  for (const l of lines(p)) {
    if (!out.head && !out.notes.length && HEAD.test(l.text)) { out.head = true; continue; }
    const m = MARK.exec(l.text);
    const h = !m && !out.notes.length && HEAD_TEXT.exec(l.text);
    if (m) out.notes.push({ ...l, mark: /\d/.test(m[1]) ? m[0].trim() : '(*)', n: /\d/.test(m[1]) ? m[1] : '*', cut: m[0].length });
    else if (h) { out.head = true; out.notes.push({ ...l, mark: '', n: '', cut: h[0].length }); }
    else if (out.notes.length) out.notes.push({ ...l, mark: '', n: '', cut: 0 }); // dòng tiếp theo của chú thích
    else return null;
  }
  return out;
}

// Bỏ phần đánh dấu ở đầu mà vẫn giữ chữ đậm, link… bên trong.
function strip(box, cut) {
  const walk = box.ownerDocument.createTreeWalker(box, 4);
  let lead = true;
  for (let t = walk.nextNode(); t && (cut > 0 || lead); t = walk.nextNode()) {
    if (lead) t.data = t.data.replace(/^\s+/, '');
    if (!t.data) continue;
    lead = false;
    const k = Math.min(cut, t.data.length);
    t.data = t.data.slice(k); cut -= k;
  }
}

function textNodes(p) {
  const walk = p.ownerDocument.createTreeWalker(p, 4), out = [];
  for (let t = walk.nextNode(); t; t = walk.nextNode()) if (!t.parentElement.closest('button,a,.dd-ref')) out.push(t);
  return out;
}
function link(node, start, len, id) {
  const hit = node.splitText(start); hit.splitText(len);
  const b = node.ownerDocument.createElement('button');
  b.type = 'button'; b.className = 'dd-ref'; b.dataset.note = id; b.title = 'Xem chú thích';
  b.textContent = hit.data; hit.replaceWith(b);
}

export function convertNotes(root) {
  const doc = root.ownerDocument;
  const paras = [...root.querySelectorAll('p')];
  // Bình luận theo đoạn được lưu theo thứ tự đoạn văn, nên ghi lại thứ tự trước khi đổi khung.
  paras.forEach((p, i) => { p.dataset.p = i; });
  const found = new Map(paras.map((p) => [p, p.closest('details,.editor-note-box') ? null : read(p)]));
  const mentioned = (n, before) => paras.slice(0, before).some((p) => !found.get(p) && new RegExp(`[[(]\\s*${n}\\s*[\\])]`).test(p.textContent));
  let count = 0;
  for (let i = 0; i < paras.length; i++) {
    const group = [];
    let head = false;
    for (let j = i; j < paras.length; j++) {
      const r = found.get(paras[j]);
      if (!r || (j > i && (r.head || paras[j].previousElementSibling !== paras[j - 1]))) break;
      group.push(paras[j]); head ||= r.head;
      // Dòng "Chú thích" đứng một mình thì nội dung nằm ở đoạn kế tiếp.
      if (r.head && !r.notes.length && j + 1 < paras.length && !found.get(paras[j + 1])?.notes.length) break;
    }
    const notes = group.flatMap((p) => found.get(p).notes);
    if (!notes.length) continue;
    // "(1) …" trong truyện có thể chỉ là danh sách, nên chỉ coi là chú thích khi có tiêu đề hoặc có chỗ nhắc tới số đó.
    if (!head && notes.every((x) => x.n !== '*') && !notes.some((x) => /\d/.test(x.n) && mentioned(x.n, i))) { i += group.length - 1; continue; }

    const box = doc.createElement('details');
    box.className = 'dd-note';
    const sum = doc.createElement('summary');
    sum.textContent = 'Xem chú thích';
    const body = doc.createElement('div');
    for (const x of notes) {
      const id = `note-${++count}`, line = doc.createElement('div');
      line.id = id;
      if (x.mark) { const b = doc.createElement('b'); b.textContent = `${x.mark} `; line.append(b); }
      if (x.box) { strip(x.box, x.cut); line.append(...x.box.childNodes); } else line.append(x.text.slice(x.cut));
      body.append(line);
      // Nối dấu trong truyện với chú thích tương ứng để bấm vào là mở.
      if (/\d/.test(x.n)) {
        const re = new RegExp(`[[(]\\s*${x.n}\\s*[\\])]`);
        for (let k = i - 1; k >= 0; k--) {
          const t = !found.get(paras[k]) && textNodes(paras[k]).findLast((y) => re.test(y.data));
          if (t) { const m = re.exec(t.data); link(t, m.index, m[0].length, id); break; }
        }
      } else if (x.n === '*') {
        for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
          let hit;
          for (const t of textNodes(paras[k])) for (const m of t.data.matchAll(/(?<=[\p{L}\p{N}”“"’')])\*(?![*\p{L}\p{N}])/gu)) hit = [t, m.index];
          if (hit) { link(...hit, 1, id); break; }
        }
      }
    }
    box.append(sum, body);
    paras[i].before(box);
    group.forEach((p) => p.remove());
    i += group.length - 1;
  }
}

export function openNote(root, id) {
  const line = root.querySelector(`#${CSS.escape(id)}`);
  if (!line) return;
  line.closest('details').open = true;
  line.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  line.classList.remove('dd-flash'); void line.offsetWidth; line.classList.add('dd-flash');
}
