# StudentConnect — Kiến trúc & Hướng dẫn Triển khai

## 1. Tổng quan Kiến trúc (Phù hợp Cloud Run / Vercel / Netlify + Managed Services)
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`src/`).
- **Backend API & Realtime**: Express (`server.ts`, `src/server/routes.ts`) tích hợp WebSocket (`/ws`) cho chat thời gian thực, typing indicator, thông báo và tín hiệu WebRTC (`call:offer`, `call:answer`, `call:ice`).
  - *Lưu ý triển khai Serverless (Netlify Functions / Vercel Serverless)*: Khi triển khai tách Frontend lên Vercel/Netlify Static + Serverless, có thể thay thế module WebSocket nội bộ bằng dịch vụ managed realtime (Pusher / Ably / Supabase Realtime) và dùng TURN/STUN server cho WebRTC; hoặc chạy trực tiếp `npm run start` (`tsx server.ts`) trên Cloud Run / Railway / Fly.io để hỗ trợ đầy đủ WebSocket + PostgreSQL Pool.
- **Database**: PostgreSQL (Cloud SQL for PostgreSQL) quản lý qua Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`). Hệ thống khởi tạo danh mục sở thích (`interests`) và cấu hình an toàn (`platform_configs`) mà **không tạo bất kỳ tài khoản sinh viên, hồ sơ, match hay tin nhắn mẫu nào**.
- **Authentication**:
  - Đăng ký & đăng nhập bằng **Email + Mật khẩu** (`bcryptjs` cost 12 + HMAC session token) hoặc **Google Sign-In** (Firebase Auth xác thực token bằng `firebase-admin` trên server).
  - Đặt lại mật khẩu qua **liên kết bảo mật một lần** (`password_reset_tokens` lưu SHA-256 hash, hiệu lực 15 phút). Không sử dụng Email OTP / SMS OTP.
  - Xác minh sinh viên (`Verified Student`): Sinh viên gửi ảnh thẻ sinh viên hoặc giấy xác nhận sinh viên để Quản trị viên duyệt thủ công.
- **Hệ thống Matching & Gợi ý bắt chuyện nội bộ**: Chạy hoàn toàn nội bộ trong `src/lib/matchingEngine.ts` và `src/lib/icebreakerTemplates.ts` dựa trên 8 tiêu chí có trọng số (Tính cách 20%, Sở thích 20%, Mục tiêu kết nối 20%, Giá trị sống 10%, Phong cách giao tiếp 10%, Lối sống 10%, Trường/Ngành 5%, Khoảng cách 5%), không phụ thuộc API AI bên ngoài.

## 2. Cổng Quản trị & Khởi tạo Super Admin (RBAC)
- Cổng đăng nhập Quản trị viên tách biệt tại đường dẫn `/admin` (có cơ chế khóa tạm thời chống brute-force và ghi Audit Log mọi phiên đăng nhập/xử lý).
- **Cách 1 (Khuyến nghị cho Production)**: Cấu hình biến môi trường `ADMIN_EMAIL` và `ADMIN_PASSWORD` (tối thiểu 8 ký tự), sau đó chạy:
  ```bash
  npm run init-admin
  ```
- **Cách 2 (Thiết lập lần đầu khi chưa cấu hình biến môi trường)**: Truy cập `/admin` khi hệ thống chưa có `super_admin` nào để thực hiện khởi tạo một lần duy nhất; ngay sau khi có `super_admin`, điểm khởi tạo tự động khóa vĩnh viễn.
- **Phân quyền RBAC**:
  - `super_admin`: Toàn quyền, bao gồm cấp/thu hồi vai trò `admin` và `moderator` (`POST /api/admin/staff/role`).
  - `admin`: Duyệt xác minh sinh viên, xử lý báo cáo, cảnh báo/tạm khóa/khóa vĩnh viễn tài khoản, cập nhật cấu hình hệ thống.
  - `moderator`: Duyệt xác minh sinh viên, xử lý báo cáo, cảnh báo và tạm khóa tài khoản (không có quyền khóa vĩnh viễn hay đổi cấu hình/phân quyền).

## 3. Biến môi trường cần cấu hình
Xem chi tiết trong `.env.example`:
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: thông số kết nối PostgreSQL.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: dùng cho `drizzle-kit push`.
- `APP_URL`: URL công khai của ứng dụng.
- `SESSION_SECRET`: khóa bí mật ký HMAC session token.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`: thông tin khởi tạo Super Admin an toàn (không lưu mật khẩu mặc định trong source code).

## 4. Chính sách An toàn & Độ tuổi (16–17 vs 18+)
- Quy tắc tách biệt nhóm tuổi (`16_17` và `18_plus`) được thực thi trực tiếp trong `src/utils/matchingRules.ts` và tại mọi route backend (`/api/discovery`, `/api/profiles/:userId`, `/api/discovery/swipe`, `/api/conversations`, `/api/matching/compatibility`).
- Mọi thiết lập quyền riêng tư (`hideOnline`, `hideActivity`, `hideExactDistance`, `albumVisibility`, `incognitoMode`) được lọc dữ liệu trực tiếp trên backend trước khi trả về client.

## 5. Lệnh kiểm thử & Triển khai
```bash
# Cài đặt dependencies
npm install

# Khởi tạo tài khoản Super Admin từ ADMIN_EMAIL & ADMIN_PASSWORD
npm run init-admin

# Chạy unit test thuật toán Matching, Auth & RBAC
npx --yes tsx --test src/utils/matchingRules.test.ts

# Đẩy schema PostgreSQL (khi đã có SQL_HOST/SQL_ADMIN_*)
npx drizzle-kit push --config=src/db/drizzle.config.ts --force

# Kiểm tra TypeScript & build production
npm run lint
npm run build

# Khởi chạy production server
npm run start
```
