// Chuyển file Word / txt / md / html và nội dung dán từ Word, Google Docs thành Markdown (giữ đậm, nghiêng).
const mdEsc = (s) => s.replace(/([*_`<\\])/g, '\\$1');

function joinRuns(runs) {
  const merged = [];
  for (const r of runs) {
    const p = merged.at(-1);
    if (p && ((p.b === r.b && p.i === r.i) || !r.t.trim())) p.t += r.t; else merged.push({ ...r });
  }
  if (/^[\s*\-_~=]*$/.test(merged.map((r) => r.t).join(''))) return merged.map((r) => r.t).join('').trim();
  return merged.map(({ t, b, i }) => {
    const mark = b && i ? '***' : b ? '**' : i ? '*' : '';
    const [, pre, mid, post] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t);
    return mid ? pre + mark + mdEsc(mid) + mark + post : t;
  }).join('').trim();
}

export function htmlToMd(source) {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  doc.querySelectorAll('script,style,meta,link,title').forEach((n) => n.remove());
  const paras = [];
  let runs = [];
  const flush = () => { const s = joinRuns(runs); if (s) paras.push(s); runs = []; };
  const BLOCK = /^(P|DIV|H[1-6]|LI|TR|BLOCKQUOTE|UL|OL|TABLE|SECTION|ARTICLE|HR)$/;
  (function walk(node, b, i) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const t = n.data.replace(/[\s\u00A0]+/g, ' '); if (t) runs.push({ t, b, i }); continue; }
      if (n.nodeType !== 1) continue;
      if (n.tagName === 'BR') { flush(); continue; }
      const block = BLOCK.test(n.tagName);
      if (block) flush();
      if (n.tagName === 'HR') { paras.push('---'); continue; }
      const w = n.style.fontWeight, st = n.style.fontStyle;
      const bold = w ? w === 'bold' || Number(w) >= 600 : b || /^(B|STRONG)$/.test(n.tagName);
      const ital = st ? st === 'italic' : i || /^(I|EM)$/.test(n.tagName);
      walk(n, bold, ital);
      if (block) flush();
    }
  })(doc.body, false, false);
  flush();
  return paras.join('\n\n');
}

async function docxToMd(file) {
  const { default: JSZip } = await import('jszip');
  let xml;
  try { xml = await (await JSZip.loadAsync(file)).file('word/document.xml').async('string'); }
  catch { throw new Error(`${file.name} không phải file Word .docx hợp lệ.`); }
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const kids = (n, name) => [...n.children].filter((c) => c.localName === name);
  const flag = (rPr, name) => { const f = rPr && kids(rPr, name)[0]; return !!f && !['0', 'false', 'none'].includes(f.getAttribute('w:val')); };
  const paras = [];
  for (const p of doc.getElementsByTagName('w:p')) {
    let runs = [];
    const flush = () => { const s = joinRuns(runs); if (s) paras.push(s); runs = []; };
    for (const r of p.getElementsByTagName('w:r')) {
      const rPr = kids(r, 'rPr')[0];
      const b = flag(rPr, 'b'), i = flag(rPr, 'i');
      for (const c of r.children) {
        if (c.localName === 't') runs.push({ t: c.textContent, b, i });
        else if (c.localName === 'tab') runs.push({ t: ' ', b, i });
        else if (c.localName === 'br' || c.localName === 'cr') flush();
      }
    }
    flush();
  }
  return paras.join('\n\n');
}

async function readText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { throw new Error(`${file.name} không dùng bảng mã UTF-8. Hãy lưu lại với mã UTF-8 (trong Notepad: Save As → Encoding: UTF-8).`); }
}

export const ACCEPT = '.docx,.txt,.md,.html,.htm';
export async function fileToMd(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'docx') return docxToMd(file);
  if (ext === 'doc') throw new Error(`${file.name}: file .doc đời cũ chưa hỗ trợ. Hãy mở bằng Word và lưu thành .docx.`);
  if (ext === 'html' || ext === 'htm') return htmlToMd(await readText(file));
  if (ext === 'txt' || ext === 'md') return readText(file);
  throw new Error(`${file.name}: chỉ nhận file .docx, .txt, .md hoặc .html.`);
}

// Dán từ Word/Docs vào ô soạn thảo mà vẫn giữ in đậm, in nghiêng.
export function enableRichPaste(textarea) {
  textarea.addEventListener('paste', (e) => {
    const source = e.clipboardData?.getData('text/html');
    if (!source || !/<(p|div|b|i|em|strong|span|br)[\s>]/i.test(source)) return;
    e.preventDefault();
    document.execCommand('insertText', false, htmlToMd(source));
  });
}

// Thu nhỏ ảnh bìa ngay trên máy để trang tải nhanh.
export async function shrinkImage(file, maxWidth = 800) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Không đọc được ảnh này. Hãy dùng JPG, PNG hoặc WebP.'); }
  const w = Math.min(maxWidth, bmp.width), h = Math.round((bmp.height * w) / bmp.width);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const url = c.toDataURL('image/webp', 0.86);
  const ext = url.startsWith('data:image/webp') ? 'webp' : 'png';
  return { url, base64: url.split(',')[1], ext };
}
