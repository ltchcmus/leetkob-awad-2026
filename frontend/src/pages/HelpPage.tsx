import { Badge, PageHeader } from '../components/ui';

export function HelpPage() {
  return (
    <>
      <PageHeader
        crumb="Trợ giúp"
        title="Trợ giúp & giới hạn của API"
        subtitle="Quy trình LeeTKOB, ý nghĩa verdict và những gì backend hiện tại chưa cung cấp."
      />
      <div className="help-grid">
        <section className="card">
          <h2>Quy trình</h2>
          <ol className="help-list">
            <li>TA tạo lab (đề, deadline, constraints, tests) và gửi Lab ID cho sinh viên.</li>
            <li>
              Sinh viên nộp C++; Worker/Docker judge chấm; bài nộp mới nhất trước deadline được
              tính.
            </li>
            <li>
              Với bài AC, hard rule và checker LLM (phía server) đề xuất verdict cho từng
              constraint.
            </li>
            <li>TA tự quyết định pass/violation, kèm lý do và evidence đúng nguyên văn.</li>
            <li>
              Sau deadline và khi mọi review xong, TA công bố. Công bố lặp lại trả cùng receipt.
            </li>
          </ol>
        </section>
        <section className="card">
          <h2>Verdict của judge</h2>
          <ul className="help-list">
            <li>
              <Badge tone="green" icon="✓">
                AC
              </Badge>{' '}
              Accepted — đúng toàn bộ test.
            </li>
            <li>
              <Badge tone="red" icon="✕">
                WA
              </Badge>{' '}
              Wrong Answer — sai kết quả.
            </li>
            <li>
              <Badge tone="amber" icon="✕">
                TLE
              </Badge>{' '}
              Time Limit Exceeded.
            </li>
            <li>
              <Badge tone="amber" icon="✕">
                MLE
              </Badge>{' '}
              Memory Limit Exceeded.
            </li>
            <li>
              <Badge tone="red" icon="✕">
                RE
              </Badge>{' '}
              Runtime Error.
            </li>
            <li>
              <Badge tone="red" icon="✕">
                CE
              </Badge>{' '}
              Compile Error.
            </li>
          </ul>
          <p className="hint">
            Trạng thái job (queued/running/retrying/completed/failed) khác với verdict.
          </p>
        </section>
        <section className="card">
          <h2>API chưa có (UI không giả lập)</h2>
          <ul className="help-list">
            <li>Đăng nhập / “tôi là ai” / xác minh role.</li>
            <li>Danh sách lab, danh sách bài nộp, lịch sử của sinh viên.</li>
            <li>Xem đề lab cho sinh viên; xem tests, deadline, trạng thái của lab đã tồn tại.</li>
            <li>Toàn bộ source bài nộp; tên sinh viên; nguồn rule/model của từng review.</li>
            <li>Điểm sau công bố, bảng điểm, sửa/xoá lab, khiếu nại.</li>
            <li>Quản trị tài khoản, lớp, ghi danh.</li>
          </ul>
        </section>
        <section className="card">
          <h2>Lỗi thường gặp</h2>
          <ul className="help-list">
            <li>
              <strong>401</strong> token sai/hết hạn — nhập lại token.
            </li>
            <li>
              <strong>403</strong> tài khoản không có quyền thao tác này.
            </li>
            <li>
              <strong>404</strong> không tồn tại <em>hoặc</em> không thuộc quyền của bạn.
            </li>
            <li>
              <strong>409</strong> deadline-not-reached, judging-pending, reviews-pending,
              workflow-conflict.
            </li>
            <li>
              <strong>413 / 415</strong> body quá lớn / sai kiểu nội dung.
            </li>
            <li>
              <strong>503</strong> tạm thời; chờ Retry-After rồi thử lại.
            </li>
          </ul>
        </section>
        <section className="card">
          <h2>Bảo mật</h2>
          <ul className="help-list">
            <li>Token chỉ ở bộ nhớ tab này; không localStorage/sessionStorage/URL/log.</li>
            <li>Đổi tài khoản hoặc ngắt kết nối xoá dữ liệu phiên và huỷ request đang chạy.</li>
            <li>Mọi nội dung từ server/source được hiển thị dạng text, không render HTML.</li>
            <li>Chọn workspace chỉ là tuỳ chọn giao diện — server quyết định quyền thật.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
