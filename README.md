# FUTA HÀ SƠN — Hệ thống Quản trị & Điều hành Công việc Tập trung (Supabase Cloud)

Ứng dụng web quản trị công việc tập trung dành cho **FUTA HÀ SƠN**, đã kết nối trực tiếp với **Supabase PostgreSQL** để **tất cả nhân viên trên máy tính và điện thoại đều đăng nhập và đồng bộ chung 1 cơ sở dữ liệu theo thời gian thực**.

## Thông tin kết nối Supabase
- Project URL: `https://xqmggfloygjrqnonaljo.supabase.co`
- Cấu hình nằm tại [js/config.js](./js/config.js) *(chỉ chứa `Publishable key` công khai — bảo mật mật khẩu thực hiện hoàn toàn trên máy chủ PostgreSQL bằng **bcrypt** và session token)*.

## Các bước triển khai hoàn tất

1. **Chạy SQL trên Supabase (1 lần duy nhất):**
   - Mở `https://supabase.com/dashboard/project/xqmggfloygjrqnonaljo/sql/new`
   - Dán toàn bộ nội dung [supabase_schema.sql](./supabase_schema.sql) → bấm **Run**.
2. **Tải 5 file cập nhật lên GitHub repo `phamvandamlc90-stack/FUTA-HASON`:**
   - [github-upload/index.html](./github-upload/index.html) *(đã chỉnh sẵn đường dẫn phẳng khớp với repo GitHub của bạn)*
   - [js/config.js](./js/config.js)
   - [js/store.js](./js/store.js)
   - [js/app.js](./js/app.js)
   - [js/views-reports-org.js](./js/views-reports-org.js)
3. **Truy cập:** `https://phamvandamlc90-stack.github.io/FUTA-HASON/`
   - Tài khoản quản trị mặc định: `admin` / `admin123` *(đổi mật khẩu ngay sau khi đăng nhập lần đầu!)*.
