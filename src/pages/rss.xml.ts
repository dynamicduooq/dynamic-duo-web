// Nguồn tin RSS: độc giả dùng Feedly, Inoreader… sẽ tự nhận được thông báo khi có chương mới.
import { getStories } from '../lib/stories';
import { img } from '../lib/images';
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function GET({ site }: { site: URL }) {
  const url = (path: string) => new URL(path, site).href;
  const items = getStories()
    .flatMap((s) => s.chapters.filter((c) => c.frontmatter.date).map((c) => ({ s, c, date: new Date(c.frontmatter.date) })))
    .sort((a, b) => b.date.valueOf() - a.date.valueOf() || b.c.frontmatter.chuong - a.c.frontmatter.chuong)
    .slice(0, 50)
    .map(({ s, c, date }) => `<item><title>${esc(`${s.title} · ${c.frontmatter.title || `Chương ${c.frontmatter.chuong}`}`)}</title><link>${url(c.url)}/</link><guid>${url(c.url)}/</guid><pubDate>${date.toUTCString()}</pubDate><description>${esc(s.description)}</description><enclosure url="${url(img(s.cover, 'og'))}" type="image/jpeg" length="0"/></item>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>dynamic duo · chương mới</title><link>${url('/dynamic-duo-web/')}</link><description>Chương mới từ nhà cá</description><language>vi</language>\n${items.join('\n')}\n</channel></rss>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
