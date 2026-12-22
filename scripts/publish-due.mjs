// Đăng các chương nháp đã tới giờ hẹn: chuyển từ src/drafts sang src/pages/truyen.
// Chạy bởi .github/workflows/hen-gio.yml. Chỉ dùng thư viện có sẵn của Node nên không cần npm install.
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '.'), now = process.env.NOW ? new Date(process.env.NOW) : new Date();
const drafts = path.join(root, 'src/drafts'), live = path.join(root, 'src/pages/truyen');
// Ngày theo giờ Việt Nam, vì đây là ngày độc giả nhìn thấy.
const vnDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);

const done = [];
const files = existsSync(drafts) ? (await readdir(drafts, { recursive: true })).filter((f) => /^[^\\/]+[\\/]chuong-[^\\/]*\.md$/.test(f)).sort() : [];
for (const f of files) {
  const text = await readFile(path.join(drafts, f), 'utf8');
  const fm = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const at = fm && /^publish_at:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(fm[1]);
  if (!at) continue;
  const due = new Date(at[1]);
  if (Number.isNaN(due.valueOf())) { console.log(`::warning::${f}: giờ hẹn không đọc được (${at[1]})`); continue; }
  if (due > now) continue;
  const to = path.join(live, f);
  if (existsSync(to)) { console.log(`::warning::${f}: trên web đã có chương này nên không ghi đè`); continue; }
  let head = fm[1].replace(/^publish_at:.*(?:\r?\n|$)/m, '').trimEnd();
  const set = (k, v) => { const re = new RegExp(`^${k}:.*$`, 'm'); head = re.test(head) ? head.replace(re, `${k}: ${v}`) : `${head}\n${k}: ${v}`; };
  set('draft', 'false'); set('date', `"${vnDay(due)}"`);
  await mkdir(path.dirname(to), { recursive: true });
  await writeFile(to, `---\n${head}\n---${text.slice(fm[0].length)}`);
  await rm(path.join(drafts, f));
  done.push(f);
}
console.log(done.length ? `Đã đăng ${done.length} chương:\n${done.join('\n')}` : 'Chưa có chương nào tới giờ.');
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `count=${done.length}\n`);
