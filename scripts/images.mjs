// Tự nén ảnh mỗi lần dựng web: mọi ảnh trong public/images (kể cả bìa tải lên từ trang quản lý)
// đều có thêm bản WebP nhẹ ở dist/_img/ và bản JPG để hiện khi chia sẻ link.
// Địa chỉ của các bản này do src/lib/images.ts tạo ra, nên hai file phải dùng chung cách đặt tên.
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const WIDTHS = [160, 320, 640, 1200];

export default function images() {
  return {
    name: 'dd-images',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const dist = fileURLToPath(dir), from = path.join(dist, 'images'), to = path.join(dist, '_img');
        await mkdir(to, { recursive: true });
        const files = (await readdir(from, { recursive: true })).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
        await Promise.all(files.map(async (f) => {
          const name = f.replace(/[\\/]/g, '-'), src = sharp(path.join(from, f)).rotate();
          const make = (w) => src.clone().resize({ width: w, withoutEnlargement: true });
          await Promise.all([
            ...WIDTHS.map((w) => make(w).webp({ quality: 80 }).toFile(path.join(to, `${name}-${w}.webp`))),
            make(640).flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toFile(path.join(to, `${name}-og.jpg`)),
          ]);
        }));
        logger.info(`Đã nén ${files.length} ảnh`);
      },
    },
  };
}
