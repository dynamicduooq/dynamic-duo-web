# dynamic duo 𓆝

Web đọc truyện, dựng bằng [Astro](https://astro.build) và tự đăng lên GitHub Pages mỗi khi nhánh `main` thay đổi:
https://dynamicduooq.github.io/dynamic-duo-web/

## Dữ liệu nằm ở đâu

| Nội dung | Vị trí |
| :-- | :-- |
| Thông tin truyện (tên, tác giả, tag, văn án…) | `src/data/truyen/<slug>.json` |
| Chương đã đăng | `src/pages/truyen/<slug>/chuong-XX.md` |
| Chương nháp (không lên web, nhưng vẫn xem được trên GitHub vì repo công khai) | `src/drafts/<slug>/chuong-XX.md` |
| Ảnh bìa tải lên từ trang quản lý | `public/images/bia/` |
| Bình luận, đánh giá, thư | Firebase Realtime Database |

## Trang quản lý

Mở `/admin/`, đăng nhập bằng GitHub token có quyền **Contents: Read and write** cho repo này. Phần Tương tác cần thêm tài khoản Google của admin.

## Tự động

- **Hẹn giờ đăng:** chương nháp có trường `publish_at` được `.github/workflows/hen-gio.yml` chuyển lên web khi tới giờ (kiểm tra mỗi 30 phút). Đặt giờ bằng nút ⏰ trong trang quản lý.
- **Nén ảnh:** mỗi lần dựng web, `scripts/images.mjs` tạo bản WebP nhẹ cho mọi ảnh trong `public/images`, nên cứ tải ảnh gốc lên.
- **RSS:** `/rss.xml` gồm 50 chương mới nhất.

## Firebase

Quy tắc của Realtime Database nằm ở `firebase/database.rules.json`. GitHub không tự đưa file này lên Firebase: sau khi sửa, hãy dán nội dung vào Firebase Console → Realtime Database → Rules rồi bấm Publish (trang admin có nút sao chép ở mục Cài đặt). Cần bật Authentication → Sign-in method → Anonymous để độc giả tự xóa được bình luận của mình.

Bình luận, chú thích, tủ sách, nghe truyện ở trang đọc: `src/scripts/reader/`.

Không ghi mật khẩu hay token vào mã nguồn.

Mã của trang quản lý: `src/scripts/admin/` và `src/styles/admin.css`.

## Chạy trên máy

```sh
npm install
npm run dev      # http://localhost:4321/dynamic-duo-web/
npm run build    # dựng bản đăng vào ./dist
```
