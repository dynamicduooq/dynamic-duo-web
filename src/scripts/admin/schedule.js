// Hẹn giờ đăng: chương nằm trong nháp kèm trường publish_at, robot GitHub sẽ chuyển lên web khi tới giờ.
import { $, html, mount } from './util.js';

const local = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export const fmtAt = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

// Chia `count` chương cho các ngày liên tiếp, mỗi ngày `perDay` chương, cùng một giờ.
export const spread = (start, count, perDay) => Array.from({ length: count }, (_, i) => {
  const d = new Date(start); d.setDate(d.getDate() + Math.floor(i / perDay)); return d.toISOString();
});

/** Hỏi giờ đăng. Trả về mảng ISO theo thứ tự chương, 'clear' khi bỏ hẹn, hoặc null khi hủy. */
export function askSchedule({ count = 1, current = '' } = {}) {
  return new Promise((done) => {
    const d = document.createElement('dialog'), tonight = new Date();
    tonight.setHours(20, 0, 0, 0); if (tonight - Date.now() < 36e5) tonight.setDate(tonight.getDate() + 1);
    d.className = 'modal';
    mount(d, html`<form method="dialog"><h3>⏰ Hẹn giờ đăng${count > 1 && ` ${count} chương`}</h3>
      <label class="field">${count > 1 ? 'Chương đầu tiên lên web lúc' : 'Lên web lúc'}<input type="datetime-local" name="at" required value="${local(current ? new Date(current) : tonight)}"></label>
      ${count > 1 && html`<label class="field">Mỗi ngày đăng mấy chương<input type="number" name="per" min="1" max="${count}" value="${Math.min(2, count)}" required></label>`}
      <p class="plan"></p><p class="dim">Chương nằm trong nháp cho tới giờ hẹn. GitHub có thể đăng trễ khoảng 30 phút tới 1 tiếng.</p>
      <div class="row end">${current && html`<button class="btn danger ghost" value="clear" formnovalidate>Bỏ hẹn</button><span class="grow"></span>`}<button class="btn" value="no" formnovalidate>Hủy</button><button class="btn primary" value="yes">Hẹn giờ</button></div></form>`);
    const f = $('form', d), plan = () => {
      const at = new Date(f.at.value), ok = at > Date.now();
      f.at.setCustomValidity(ok ? '' : 'Giờ hẹn phải ở tương lai.');
      $('.plan', d).textContent = ok && count > 1 && f.per.valueAsNumber > 0 ? `Chương cuối sẽ lên web lúc ${fmtAt(spread(at, count, f.per.valueAsNumber).at(-1))}.` : '';
    };
    f.oninput = plan; plan();
    d.onclose = () => { d.remove(); done(d.returnValue === 'yes' ? spread(new Date(f.at.value), count, f.per?.valueAsNumber || 1) : d.returnValue === 'clear' ? 'clear' : null); };
    document.body.append(d); d.showModal();
  });
}
