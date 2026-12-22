// Nhập nhiều chương: thả file hoặc dán văn bản, tự tách, kiểm tra rồi đăng bằng một lần lưu.
import { $, busy, confirmBox, html, mount, on, toast, today, wordCount } from './util.js';
import { chaptersOf, draftPath, findStory, livePath, save, store } from './store.js';
import { buildChapter, chapterFile, fillNumbers, parseChapter, splitChapters, withHeading } from './chapters.js';
import { ACCEPT, enableRichPaste, fileToMd } from './importers.js';
import { previewFrame, setPreview } from './view-editor.js';
import { askSchedule, fmtAt } from './schedule.js';
import { go, setDirty } from './router.js';

const SHORT = 60; // ít từ hơn mức này thường là mục lục hoặc cắt nhầm

export function importer(el, preset) {
  let list = [], existing = [], notes = [];
  mount(el, html`<header class="head"><div><h1>Nhập chương tự động</h1><p>Thả file hoặc dán văn bản. Hệ thống tách theo các dòng như “Chương 12: Tên chương”.</p></div></header>
    <section class="card"><h2><span class="step">1</span> Chọn truyện và nội dung</h2>
      <label class="field">Truyện<select name="story">${store.stories.map((s) => html`<option value="${s.slug}" ${s.slug === preset ? 'selected' : ''}>${s.title}</option>`)}</select></label>
      <label class="drop"><b>📥 Thả file vào đây hoặc bấm để chọn</b><span>Word (.docx), .txt, .md, .html · chọn được nhiều file cùng lúc</span><input type="file" multiple accept="${ACCEPT}"></label>
      <label class="field">Hoặc dán văn bản<textarea name="raw" rows="8" placeholder="Chương 1: Gặp gỡ&#10;Nội dung chương 1…&#10;&#10;Chương 2: Mưa đêm&#10;Nội dung chương 2…"></textarea></label>
      <div class="row end"><button class="btn primary" data-split>Tách chương từ văn bản →</button></div></section>
    <section class="card review" hidden></section>`);
  const story = $('[name=story]', el), raw = $('[name=raw]', el), drop = $('.drop', el), box = $('.review', el);
  enableRichPaste(raw);
  raw.oninput = () => setDirty(!!raw.value.trim());

  async function analyse(sources) {
    existing = await chaptersOf(story.value);
    notes = []; list = [];
    const found = [];
    // File được xếp theo số trong tên, để "Chương 10" đứng sau "Chương 9".
    for (const { name, text } of sources.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))) {
      const body = /\.md$/i.test(name) ? parseChapter(text) : { meta: {}, body: text };
      const { preface, chapters } = splitChapters(body.body);
      if (chapters.length) {
        if (preface) notes.push(`${name ? `${name}: ` : ''}có ${wordCount(preface)} từ nằm trước chương đầu tiên nên không được nhập (“${preface.slice(0, 80)}…”).`);
        found.push(...chapters);
      } else if (preface) {
        const base = name.replace(/\.[^.]+$/, '').normalize('NFC').trim();
        const n = Number(body.meta.chuong) || Number(/\d+/.exec(base)?.[0]) || null;
        found.push({ num: n, title: String(body.meta.title || (base && !/^\d+$/.test(base) ? base : '')), body: preface });
        notes.push(`${name || 'Văn bản'}: không thấy dòng “Chương …”, nên được coi là một chương. Hãy kiểm tra lại tên và số chương.`);
      } else notes.push(`${name || 'Văn bản'}: không có nội dung.`);
    }
    fillNumbers(found, Math.max(0, ...existing.map((c) => c.num)));
    list = found.map((c) => ({ ...c, title: c.title || `Chương ${c.num}`, words: wordCount(c.body) }));
    for (const c of list) c.use = c.words >= SHORT && !existing.some((x) => x.num === c.num);
    setDirty(list.length > 0);
    review();
  }

  const issue = (c) => {
    const old = existing.find((x) => x.num === c.num);
    if (!Number.isInteger(c.num) || c.num < 1) return ['bad', 'Số chương chưa đúng'];
    if (list.some((x) => x !== c && x.use && c.use && x.num === c.num)) return ['bad', 'Trùng số trong danh sách'];
    if (!c.title.trim()) return ['bad', 'Thiếu tên chương'];
    if (!c.words) return ['bad', 'Không có nội dung'];
    if (old) return ['warn', `Đã có “${old.title}”. Nếu chọn sẽ ghi đè`];
    if (c.words < SHORT) return ['warn', 'Rất ngắn, có thể là mục lục'];
    return ['good', 'Sẵn sàng'];
  };

  function review() {
    box.hidden = false;
    mount(box, html`<h2><span class="step">2</span> Kiểm tra ${list.length} chương tìm được</h2>
      ${notes.map((n) => html`<p class="note">${n}</p>`)}
      <div class="list imports">${list.map((c, k) => html`<div class="imp" data-k="${k}">
        <input type="checkbox" name="use" ${c.use ? 'checked' : ''} aria-label="Nhập chương này"><input name="num" type="number" min="1" value="${c.num}" aria-label="Số chương"><input name="title" value="${c.title}" aria-label="Tên chương">
        <small class="msg"></small><span class="row"><button class="btn sm" data-see>Xem</button>${k > 0 && html`<button class="btn sm" data-merge title="Dùng khi bị cắt nhầm giữa chương">Gộp lên trên</button>`}</span></div>`)}</div>
      ${list.length > 0 && html`<h2><span class="step">3</span> Đăng</h2>
      <div class="row wrap"><label class="check"><input type="checkbox" name="tags" checked> Gắn tag của truyện cho chương mới</label></div>
      <div class="row end bar"><span class="sum grow"></span><button class="btn" data-go="draft">💾 Lưu tất cả vào nháp</button><button class="btn" data-go="later">⏰ Hẹn giờ đăng dần</button><button class="btn primary" data-go="live">🚀 Đăng lên web</button></div>`}`);
    check();
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function check() {
    let bad = 0;
    box.querySelectorAll('.imp').forEach((row) => {
      const c = list[row.dataset.k]; const [kind, text] = issue(c);
      if (c.use && kind === 'bad') bad++;
      row.className = `imp ${c.use ? '' : 'off'}`;
      const msg = $('.msg', row); msg.className = `msg ${kind}`; msg.textContent = `${c.words.toLocaleString('vi')} từ · ${text}`;
    });
    const n = list.filter((c) => c.use).length;
    if ($('.sum', box)) $('.sum', box).textContent = bad ? `Còn ${bad} chương cần sửa` : `Sẽ nhập ${n} chương`;
    box.querySelectorAll('[data-go]').forEach((b) => { b.disabled = !n || bad > 0; });
  }
  on(box, 'input', '.imp input', (_, i) => {
    const c = list[i.closest('.imp').dataset.k];
    if (i.name === 'use') c.use = i.checked; else if (i.name === 'num') c.num = i.valueAsNumber; else c.title = i.value;
    check();
  });
  on(box, 'click', '[data-see]', (_, b) => {
    const c = list[b.closest('.imp').dataset.k];
    const d = document.createElement('dialog'); d.className = 'modal wide';
    mount(d, html`<form method="dialog"><h3>${c.title}</h3>${previewFrame}<div class="row end"><button class="btn primary">Đóng</button></div></form>`);
    d.onclose = () => d.remove(); document.body.append(d); setPreview($('iframe', d), withHeading(c.title, c.body)); d.showModal();
  });
  on(box, 'click', '[data-merge]', (_, b) => {
    const k = Number(b.closest('.imp').dataset.k), up = list[k - 1], c = list[k];
    up.body = [up.body, c.title, c.body].filter(Boolean).join('\n\n'); up.words = wordCount(up.body); up.use ||= c.use;
    list.splice(k, 1); review();
  });

  on(box, 'click', '[data-go]', async (_, b) => {
    const later = b.dataset.go === 'later', draft = later || b.dataset.go === 'draft';
    const slug = story.value, s = findStory(slug), chosen = list.filter((c) => c.use);
    const over = chosen.filter((c) => existing.some((x) => x.num === c.num));
    if (over.length && !await confirmBox({ title: `Ghi đè ${over.length} chương đã có?`, body: `Nội dung cũ của các chương ${over.map((c) => c.num).join(', ')} sẽ được thay bằng nội dung mới.${draft ? '\nCác chương này sẽ chuyển về nháp.' : ''}`, ok: 'Ghi đè', danger: true })) return;
    // Giờ hẹn chia theo số chương, dù trong danh sách chúng nằm lộn xộn.
    const times = later ? await askSchedule({ count: chosen.length }) : [];
    if (!times) return;
    if (later) chosen.sort((x, y) => x.num - y.num);
    busy(b, `Đang lưu ${chosen.length} chương…`, async () => {
      const files = [], expect = {}, tags = $('[name=tags]', box).checked ? s.info.tags || [] : [];
      for (const [i, c] of chosen.entries()) {
        const old = existing.find((x) => x.num === c.num);
        const file = old?.file || chapterFile(c.num), path = (draft ? draftPath : livePath)(slug, file), publish_at = times[i], title = c.title.trim();
        const meta = old ? { title, draft, publish_at } : { title, truyen_id: s.info.shortId || slug, chuong: c.num, date: today(), tags, description: '', draft, editor_note: '', ...(publish_at && { publish_at }) };
        files.push({ path, text: buildChapter(old?.text, meta, withHeading(title, c.body)) });
        if (old) { expect[old.path] = old.sha; if (old.path !== path) files.push({ path: old.path, remove: true }); }
        if (old?.path !== path) expect[path] = null;
      }
      await save(`${later ? '⏰ Hẹn giờ' : draft ? '📝 Nhập nháp' : '🚀 Đăng'} ${chosen.length} chương: ${s.title}`, files, expect);
      setDirty(false);
      toast(later ? `Đã hẹn ${chosen.length} chương, chương đầu lên web lúc ${fmtAt(times[0])}.` : draft ? `Đã lưu ${chosen.length} chương nháp.` : `Đã lưu ${chosen.length} chương. Web sẽ cập nhật sau khoảng 1–2 phút.`);
      go(`/truyen/${slug}`);
    });
  });

  $('[data-split]', el).onclick = (e) => {
    if (!raw.value.trim()) return toast('Hãy dán văn bản hoặc chọn file trước.', 'error');
    busy(e.currentTarget, 'Đang tách…', () => analyse([{ name: '', text: raw.value }]));
  };
  const take = async (files) => {
    const sources = [];
    drop.classList.add('wait');
    for (const f of files) { try { sources.push({ name: f.name, text: await fileToMd(f) }); } catch (e) { toast(e.message, 'error'); } }
    try { if (sources.length) await analyse(sources); } catch (e) { toast(e.message, 'error'); }
    drop.classList.remove('wait');
  };
  $('input', drop).onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]); };
  story.onchange = async () => { if (!list.length) return; try { existing = await chaptersOf(story.value); review(); } catch (e) { toast(e.message, 'error'); } };
}
