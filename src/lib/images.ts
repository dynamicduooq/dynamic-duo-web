// Địa chỉ bản ảnh nhẹ do scripts/images.mjs tạo khi dựng web. Khi chạy `npm run dev` thì dùng ảnh gốc.
const ROOT = '/dynamic-duo-web';
const PREFIX = `${ROOT}/images/`;

export function img(src: string, width: 160 | 320 | 640 | 1200 | 'og') {
  if (import.meta.env.DEV || !src.startsWith(PREFIX) || !/\.(png|jpe?g|webp)$/i.test(src)) return src;
  return `${ROOT}/_img/${src.slice(PREFIX.length).replace(/\//g, '-')}-${width}.${width === 'og' ? 'jpg' : 'webp'}`;
}
