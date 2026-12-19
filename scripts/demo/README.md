# Demo PA5 và kiểm tra HTTP

Chạy từ thư mục repository bằng Node 24.11.0.

```powershell
node scripts/demo/pa5.ts
```

Script tự mở API loopback trên cổng trống và tạo SQLite tạm. Script khai báo
từng lần `fetch` ngay cạnh bước demo, in vai trò, đường dẫn, HTTP status và mã
lỗi. Script dừng với mã lỗi nếu một assertion sai. Các tài khoản và credential
quan sát được tạo trong bộ nhớ rồi bỏ sau khi chạy. C++ chỉ là dữ liệu fixture.
Judge dùng kết quả mô phỏng và checker chạy `MODEL_OFF=1` để kiểm tra đường TA
duyệt semantic. Bằng chứng Sandbox Linux và Real Eval dùng workflow riêng.

## Flow trên UI

1. Vào `/ui/` hoặc `/` trên production và mở `/version` để đối chiếu release.
   Dùng **Quay lại đăng nhập** nếu đang ở màn hình đăng ký, bỏ chọn bearer
   legacy. Mở hồ sơ trình duyệt riêng cho TA, Student và Other. Dùng tài khoản
   tương ứng trong `ACCESS.md` riêng của nhóm.
2. **TA → Tạo lab.** Chọn lớp của hai Student đã ghi danh. Đặt deadline sau
   khoảng hai phút. Đề bài `Kết thúc bình thường và không in gì.` Thêm một test
   với input/output trống. C1 `Do not use goto.` trừ 3 điểm. C2 `Compute the
return value in a named helper function called from main.` trừ 2 điểm.
   Bấm tạo rồi ghi Lab ID.
3. **Student và Other → Không gian làm bài.** Chọn lab vừa tạo, dán hoặc nạp
   `.cpp` tương ứng bên dưới rồi bấm **Nộp bài**. Xem Judge tự cập nhật từ queued
   đến AC. Trước Publish, mở **Bài nộp của tôi** để thấy thông báo chưa được
   khiếu nại. Script kiểm tra thêm `POST /appeals` trả 404.
4. **TA → Lab & kiểm duyệt.** Nhập Lab ID và bấm **Mở lab**. Trong **Tiến độ bài
   nộp**, chọn bài cần xem. Bản nộp gốc tự tải. Sau khi hết hạn, duyệt constraint
   của từng bài, chọn từ dòng đến dòng và nhập lý do. Với Other, chọn dòng 2
   cho C1, dòng 2–4 cho C2. Bấm **Lưu quyết định** từng mục rồi vào **Công bố →
   Công bố kết quả**.
5. **Hai Student → Bài nộp của tôi.** Xem điểm và lý do đã công bố. Với các
   quyết định trên, Student có 10 điểm, Other có 5 điểm. Other bấm **Xem bài nộp
   và dòng bị đánh dấu** để thấy các dòng của mình.
6. **Other** gửi appeal C1. Trong **Khiếu nại của lab**, TA chọn **Bác** và
   điền lý do. Other tải lại điểm để thấy lý do. Other gửi appeal trên C2 riêng,
   TA chọn **Chấp nhận** và điền lý do. Kiểm tra điểm hiệu lực từ 5 lên 7, cùng
   người quyết định, thời gian và lý do. Script kiểm tra bác việc mở lại và
   Student khiếu nại bài của Other.
7. **Quan sát hệ thống.** Dùng Admin cá nhân hoặc mã observer được cấp trong
   `ACCESS.md`. Bấm **Tải số liệu**. Dán UUID bài nộp để đọc trace. Nếu dùng TA,
   theo dõi tình trạng riêng của lab trong **Tiến độ bài nộp**.

Student:

```cpp
int result() { return 0; }
int main() { return result(); }
```

Other:

```cpp
int main() {
  goto done;
done:
  return 0;
}
```
