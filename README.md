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

## Firebase

Quy tắc của Realtime Database nằm ở `firebase/database.rules.json`. GitHub không tự đưa file này lên Firebase: sau khi sửa, hãy dán nội dung vào Firebase Console → Realtime Database → Rules rồi bấm Publish (trang admin có nút sao chép ở mục Cài đặt). Cần bật Authentication → Sign-in method → Anonymous để độc giả tự xóa được bình luận của mình.

Bình luận và chú thích ở trang đọc: `src/scripts/reader/`.

Không ghi mật khẩu hay token vào mã nguồn.

Mã của trang quản lý: `src/scripts/admin/` và `src/styles/admin.css`.

## Chạy trên máy

```sh
npm install
npm run dev      # http://localhost:4321/dynamic-duo-web/
npm run build    # dựng bản đăng vào ./dist
```
