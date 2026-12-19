import { Badge, PageHeader } from '../components/ui';

import { useWorkspaceCopy } from '../state/session';

export function HelpPage() {
  const copy = useWorkspaceCopy();
  return (
    <>
      <PageHeader title={copy('Trợ giúp', 'Help')} />
      <div className="help-grid">
        <section className="card">
          <h2>{copy('Quy trình', 'Workflow')}</h2>
          <ol className="help-list">
            <li>
              {copy(
                'TA tạo lab cho lớp được phân công.',
                'TAs create labs for their assigned classes.',
              )}
            </li>
            <li>
              {copy(
                'Sinh viên chọn lab trong Không gian làm bài và nộp mã C++ trước hạn.',
                'Students select a lab and submit C++ code before the deadline.',
              )}
            </li>
            <li>
              {copy(
                'TA xem kết quả checker và lưu quyết định cho các mục cần kiểm duyệt.',
                'TAs check the results and save decisions for the required reviews.',
              )}
            </li>
            <li>
              {copy(
                'TA công bố sau hạn nộp và khi hoàn tất các lượt kiểm duyệt bắt buộc.',
                'TAs publish after the deadline and once all required reviews are complete.',
              )}
            </li>
          </ol>
        </section>
        <section className="card">
          <h2>{copy('Verdict của judge', 'Judge verdicts')}</h2>
          <ul className="help-list">
            <li>
              <Badge tone="green" icon="✓">
                AC
              </Badge>{' '}
              {copy('Accepted — đúng toàn bộ test.', 'Accepted: all tests passed.')}
            </li>
            <li>
              <Badge tone="red" icon="✕">
                WA
              </Badge>{' '}
              {copy('Wrong Answer — sai kết quả.', 'Wrong Answer: incorrect output.')}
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
        </section>
        <section className="card">
          <h2>{copy('Lỗi thường gặp', 'Common errors')}</h2>
          <ul className="help-list">
            <li>
              <strong>401</strong>{' '}
              {copy(
                'Phiên hết hạn hoặc mã truy cập không hợp lệ. Đăng nhập lại.',
                'Your session expired or your access token is invalid. Sign in again.',
              )}
            </li>
            <li>
              <strong>403</strong>{' '}
              {copy(
                'Tài khoản không có quyền thao tác này.',
                'Your account does not have permission for this action.',
              )}
            </li>
            <li>
              <strong>404</strong>{' '}
              {copy(
                'Không tồn tại hoặc bạn không có quyền truy cập.',
                'The resource does not exist or you cannot access it.',
              )}
            </li>
            <li>
              <strong>409</strong>{' '}
              {copy(
                'Chưa đủ điều kiện hoặc dữ liệu đã thay đổi. Xem thông báo trên màn hình.',
                'The requirements were not met or the data changed. Check the message on screen.',
              )}
            </li>
            <li>
              <strong>413 / 415</strong>{' '}
              {copy(
                'Nội dung gửi quá lớn hoặc sai kiểu.',
                'The request is too large or has an unsupported content type.',
              )}
            </li>
            <li>
              <strong>503</strong>{' '}
              {copy(
                'Dịch vụ tạm thời gián đoạn. Chờ rồi thử lại.',
                'The service is temporarily unavailable. Wait and try again.',
              )}
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
