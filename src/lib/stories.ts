// Nguồn dữ liệu chung của mọi trang truyện.
// Thông tin truyện: src/data/truyen/<slug>.json · Chương: src/pages/truyen/<slug>/chuong-*.md
// Bản nháp nằm ở src/drafts/ nên không bao giờ được đưa lên web.
export const BASE = '/dynamic-duo-web';

export interface Story {
  slug: string; url: string; title: string; originalTitle: string; shortId: string;
  author: string; editor: string; cover: string; description: string; tags: string[];
  total: number; characters: any; intro: string; warning: string;
  chapters: any[]; chapCount: number; pct: number;
  state: 'ongoing' | 'completed' | 'upcoming';
}

const infoFiles = import.meta.glob('../data/truyen/*.json', { eager: true }) as Record<string, any>;
const chapterFiles = import.meta.glob('../pages/truyen/*/*.md', { eager: true }) as Record<string, any>;

// Ký tự như / ? # trong tag sẽ làm hỏng địa chỉ trang (và cả lần dựng web), nên đổi thành gạch ngang.
export const tagKey = (tag: string) => String(tag).trim().toLowerCase().replace(/[\\/?#%]+/g, '-');
export const tagUrl = (tag: string) => `${BASE}/tags/${encodeURIComponent(tagKey(tag))}/`;

function coverUrl(cover: string) {
  if (!cover) return `${BASE}/images/frontpage.png`;
  return /^https?:/.test(cover) ? cover : BASE + cover;
}

const stories: Story[] = Object.entries(infoFiles).map(([file, mod]) => {
  const info = mod.default ?? mod;
  const slug = file.split('/').pop()!.replace(/\.json$/, '');
  const chapters = Object.entries(chapterFiles)
    .filter(([path, c]) => path.includes(`/truyen/${slug}/`) && Number(c.frontmatter?.chuong) > 0 && c.frontmatter?.draft !== true)
    .map(([, c]) => c)
    .sort((a, b) => Number(a.frontmatter.chuong) - Number(b.frontmatter.chuong));
  const chapCount = chapters.length;
  const total = Number(info.total) || 0;
  const auto = chapCount === 0 ? 'upcoming' : total > 0 && chapCount >= total ? 'completed' : 'ongoing';
  const state = ['ongoing', 'completed', 'upcoming'].includes(info.status) ? info.status : auto;
  return {
    slug,
    url: `${BASE}/truyen/${slug}/`,
    title: info.title || slug,
    originalTitle: info.originalTitle || '',
    shortId: info.shortId || slug,
    author: info.author || 'Ẩn danh',
    editor: info.editor || 'Dynamic Duo',
    cover: coverUrl(info.cover),
    description: info.description || '',
    tags: info.tags || [],
    characters: info.characters || {},
    intro: info.intro || '',
    warning: info.warning || '',
    total, chapters, chapCount, state,
    pct: state === 'completed' ? 100 : total > 0 ? Math.min(100, Math.round((chapCount / total) * 100)) : 0,
  };
}).sort((a, b) => a.slug.localeCompare(b.slug));

export const getStories = () => stories;
export const getStory = (slug: string) => stories.find((s) => s.slug === slug);

// Tag có thể gắn ở truyện (áp dụng cho mọi chương) hoặc ở từng chương; không phân biệt hoa thường.
export function collectTags() {
  const labels = new Map<string, string>();
  for (const s of getStories()) {
    for (const t of [...s.tags, ...s.chapters.flatMap((c) => c.frontmatter.tags || [])]) {
      if (t && !labels.has(tagKey(t))) labels.set(tagKey(t), t.trim());
    }
  }
  return labels;
}
