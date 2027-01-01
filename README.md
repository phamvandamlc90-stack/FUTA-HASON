# FUTA HÀ SƠN — Hệ thống Quản trị & Điều hành Công việc Tập trung

Ứng dụng web quản trị và điều hành công việc tập trung dành cho **FUTA HÀ SƠN** (phiên bản **dữ liệu sạch — đã xóa toàn bộ dữ liệu mẫu**, vào thẳng màn hình **Đăng nhập / Đăng ký tài khoản**).

## Đăng nhập ban đầu

Khi mở hệ thống ([index.html](./index.html) hoặc `https://teamwork-futahason.netlify.app/`), hệ thống hiển thị ngay màn hình **Đăng nhập tài khoản** (không còn bước khởi tạo lần đầu).

- **Tài khoản quản trị mặc định (Cấp 1 — Ban lãnh đạo):**
  - Tên đăng nhập: `admin` *(hoặc `admin@futahason.vn`)*
  - Mật khẩu mặc định: `admin123`
- **Khuyến nghị:** Sau khi đăng nhập lần đầu, bấm **Đổi mật khẩu** ở thanh bên trái để đổi mật khẩu mạnh hơn.

## Quản lý tài khoản & vận hành

- Vào mục **Tài khoản & mật khẩu** để tạo tài khoản cho Trưởng phòng (Cấp 2) và Nhân viên (Cấp 3), đặt lại mật khẩu, khóa/mở khóa tài khoản, hoặc bật/tắt chế độ cho nhân viên tự đăng ký.
- Vào mục **Phòng ban & dự án** để quản lý danh mục 9 phòng ban chuẩn và tạo các dự án mới.
- Mật khẩu được băm bằng **SHA-256 kèm salt ngẫu nhiên**.

## Lưu ý khi nhiều người dùng từ nhiều thiết bị

Phiên bản hiện tại lưu dữ liệu trong **`localStorage` của từng trình duyệt**. Để tất cả nhân viên trên các máy/điện thoại khác nhau cùng đăng nhập chung một hệ thống tài khoản và đồng bộ công việc thời gian thực, hãy kết nối cơ sở dữ liệu đám mây (**Supabase** hoặc **PostgreSQL backend**).
