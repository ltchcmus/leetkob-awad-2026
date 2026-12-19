import { Select } from '../components/ui/controls';
import { useCallback, useEffect, useState } from 'react';
import { isAbort } from '../api/client';
import type { AccountSummary, ClassMember, ClassSummary } from '../api/types';
import { Banner, EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { useClient } from '../state/session';

export function AdminPage() {
  const client = useClient();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [classId, setClassId] = useState<number | null>(null);
  const [memberId, setMemberId] = useState('');
  const [className, setClassName] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accountResponse, classResponse] = await Promise.all([
        client.getAccounts(),
        client.getClasses(),
      ]);
      setAccounts(accountResponse.data.items);
      setClasses(classResponse.data.items);
    } catch (nextError) {
      if (!isAbort(nextError)) setError(nextError);
    } finally {
      setLoading(false);
    }
  }, [client]);
  useEffect(() => {
    void load();
  }, [load]);
  const loadMembers = useCallback(
    async (id: number) => {
      setClassId(id);
      setError(null);
      try {
        setMembers((await client.getMembers(id)).data.items);
      } catch (nextError) {
        setError(nextError);
      }
    },
    [client],
  );
  const update = async (account: AccountSummary, patch: Partial<AccountSummary>) => {
    try {
      await client.updateAccount(account.id, patch);
      setNotice('Đã cập nhật tài khoản.');
      await load();
    } catch (nextError) {
      setError(nextError);
    }
  };
  const membership = async (action: 'ta' | 'student' | 'remove') => {
    if (classId === null || memberId === '') return;
    try {
      if (action === 'ta') await client.assignTa(classId, memberId);
      if (action === 'student') await client.enrollStudent(classId, memberId);
      if (action === 'remove') await client.removeStudent(classId, memberId);
      setNotice('Đã cập nhật thành viên lớp.');
      setMemberId('');
      await loadMembers(classId);
    } catch (nextError) {
      setError(nextError);
    }
  };
  const saveClass = async () => {
    const name = className.trim();
    if (!name) return;
    try {
      if (classId === null) {
        const response = await client.createClass(name);
        setClassId(response.data.classId);
        setNotice('Đã tạo lớp.');
      } else {
        await client.renameClass(classId, name);
        setNotice('Đã đổi tên lớp.');
      }
      setClassName('');
      await load();
    } catch (nextError) {
      setError(nextError);
    }
  };
  return (
    <>
      <PageHeader
        crumb="Quản trị"
        title="Tài khoản và lớp"
        subtitle="Dữ liệu và quyền được server kiểm tra cho từng thao tác."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? <Spinner label="Đang tải…" /> : 'Tải lại'}
          </button>
        }
      />
      {error ? <ErrorBanner error={error} title="Thao tác quản trị không thành công" /> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}
      <section className="card">
        <div className="card-head">
          <h2>Tài khoản ({accounts.length})</h2>
        </div>
        {accounts.length === 0 && !loading ? (
          <EmptyState title="Không có tài khoản" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tên</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <strong>{account.displayName}</strong>
                      <div className="mono small">{account.username}</div>
                    </td>
                    <td>
                      <Select
                        value={account.role}
                        disabled={account.role === 'admin'}
                        onChange={(event) =>
                          void update(account, {
                            role: event.target.value as AccountSummary['role'],
                          })
                        }
                      >
                        <option value="student">Student</option>
                        <option value="ta">TA</option>
                        <option value="admin">Admin</option>
                      </Select>
                    </td>
                    <td>
                      {account.disabled ? 'Đã khoá' : 'Hoạt động'}
                      {account.demo ? ' · demo' : ''}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={account.demo}
                        onClick={() => void update(account, { disabled: !account.disabled })}
                      >
                        {account.disabled ? 'Mở khoá' : 'Khoá'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">
          Không có API cấp credential trực tiếp; provisioning thuộc operator/controlled
          registration.
        </p>
      </section>
      <section className="card top-gap">
        <div className="card-head">
          <h2>Lớp và thành viên</h2>
        </div>
        <div className="row">
          <Select
            value={classId ?? ''}
            onChange={(event) => {
              const id = Number(event.target.value);
              if (id) void loadMembers(id);
            }}
          >
            <option value="">Chọn lớp…</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} (#{item.id})
              </option>
            ))}
          </Select>
          <input
            value={className}
            onChange={(event) => setClassName(event.target.value)}
            placeholder={classId === null ? 'Tên lớp mới' : 'Tên mới'}
          />
          <button type="button" className="btn btn-secondary" onClick={() => void saveClass()}>
            {classId === null ? 'Tạo lớp' : 'Đổi tên'}
          </button>
        </div>
        <div className="row top-gap-sm">
          <input
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
            placeholder="Account ID"
          />
          <button type="button" className="btn btn-secondary" onClick={() => void membership('ta')}>
            Gán TA
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void membership('student')}
          >
            Ghi danh SV
          </button>
        </div>
        {classId !== null ? (
          <>
            <div className="divider" />
            <ul className="help-list">
              {members.map((member) => (
                <li key={member.id}>
                  {member.displayName} · {member.role}
                  {member.role === 'student' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setMemberId(member.id);
                        void client
                          .removeStudent(classId, member.id)
                          .then(() => loadMembers(classId))
                          .catch(setError);
                      }}
                    >
                      Xoá
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </>
  );
}
