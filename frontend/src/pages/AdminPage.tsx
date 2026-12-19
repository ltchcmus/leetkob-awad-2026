import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Bookmark,
  FolderPlus,
  GraduationCap,
  Hash,
  Info,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { isAbort } from '../api/client';
import type { AccountSummary, AccountUpdate, ClassMember, ClassSummary } from '../api/types';
import { Banner, EmptyState, ErrorBanner } from '../components/ui';
import { Button, Input, Select } from '../components/ui/controls';
import { useClient, useSession } from '../state/session';
import { GroqSettings } from '../components/GroqSettings';
import '../styles/admin.css';

const roles = [
  { value: 'admin', label: 'Admin', Icon: ShieldCheck },
  { value: 'ta', label: 'TA', Icon: Award },
  { value: 'student', label: 'Student', Icon: GraduationCap },
] as const;
export function AdminPage() {
  const client = useClient();
  const { identity } = useSession();
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [classId, setClassId] = useState<number | null>(null);
  const [memberId, setMemberId] = useState('');
  const [className, setClassName] = useState('');
  const [renameName, setRenameName] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const accountsById = new Map(accounts.map((account) => [account.id, account]));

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
  const update = async (account: AccountSummary, patch: AccountUpdate) => {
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

  const createClass = async () => {
    const name = className.trim();
    if (!name) return;
    try {
      const { data } = await client.createClass(name);
      setClassName('');
      await loadMembers(data.classId);
      setNotice('Đã tạo lớp.');
      await load();
    } catch (nextError) {
      setError(nextError);
    }
  };

  const renameClass = async () => {
    const name = renameName.trim();
    if (!name || classId === null) return;
    try {
      await client.renameClass(classId, name);
      setRenameName('');
      setNotice('Đã đổi tên lớp.');
      await load();
    } catch (nextError) {
      setError(nextError);
    }
  };

  return (
    <div className="admin-workspace">
      <header className="admin-page-header">
        <div className="admin-heading">
          <span className="admin-icon admin-page-icon">
            <ShieldCheck size={22} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div>
            <p className="admin-eyebrow">Quản trị</p>
            <h1>Tài khoản và lớp</h1>
            <p className="muted">Dữ liệu và quyền được server kiểm tra cho từng thao tác.</p>
          </div>
        </div>
        <Button
          className="admin-reload"
          data-loading={loading}
          disabled={loading}
          aria-busy={loading}
          onClick={() => void load()}
        >
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />{' '}
          {loading ? 'Đang tải…' : 'Tải lại'}
        </Button>
      </header>
      {error ? <ErrorBanner error={error} title="Thao tác quản trị không thành công" /> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      <section className="card admin-card" aria-labelledby="admin-accounts">
        <div className="card-head admin-card-head">
          <div className="admin-heading">
            <span className="admin-icon">
              <Users size={17} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2 id="admin-accounts">
              Tài khoản <span className="admin-account-count">{accounts.length}</span>
            </h2>
          </div>
          <div className="admin-role-summary" aria-label="Tổng theo vai trò">
            {roles.map(({ value, label, Icon }) => {
              const count = accounts.filter((account) => account.role === value).length;
              return (
                <span className="admin-role-pill" data-role={value} key={value}>
                  <Icon size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span className="admin-role-count" key={count}>
                    {count} {label}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Bảng tài khoản có thể cuộn ngang"
        >
          <table className="table admin-table" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">Tài khoản</th>
                <th scope="col">Vai trò</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    {loading ? (
                      <div className="skeleton" role="status" aria-label="Đang tải tài khoản" />
                    ) : (
                      <EmptyState title="Không có tài khoản" />
                    )}
                  </td>
                </tr>
              )}
              {accounts.map((account) => {
                const role = roles.find((item) => item.value === account.role);
                const RoleIcon = role?.Icon ?? User;
                const displayName = account.displayName?.trim();
                const username = account.username?.trim();
                const name = displayName || username || account.id;
                const locked = account.status === 'disabled';
                const credentialMissing = account.status === null;
                const ActionIcon = locked ? LockOpen : Lock;
                return (
                  <tr key={account.id} data-role={role?.value}>
                    <td>
                      <div className="admin-account">
                        <span className="admin-avatar">
                          <RoleIcon size={18} strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <div>
                          <strong>{name}</strong>
                          <div className={displayName ? 'mono small muted' : 'small muted'}>
                            {displayName ? username || account.id : 'Chưa cập nhật tên'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Select
                        className="admin-role-select"
                        aria-label={`Vai trò của ${name}`}
                        leftIcon={<RoleIcon size={14} strokeWidth={1.75} />}
                        value={account.role}
                        disabled={account.role === 'admin'}
                        onChange={(event) =>
                          void update(account, {
                            role: event.target.value as AccountSummary['role'],
                          })
                        }
                      >
                        {!role && <option value={account.role}>{account.role}</option>}
                        <option value="student">Student</option>
                        <option value="ta">TA</option>
                        {account.role === 'admin' && <option value="admin">Admin</option>}
                      </Select>
                    </td>
                    <td>
                      <span
                        className="admin-account-status"
                        data-status={account.status ?? 'unprovisioned'}
                      >
                        {locked
                          ? 'Đã khoá'
                          : credentialMissing
                            ? 'Chưa có credential'
                            : 'Hoạt động'}
                      </span>
                      {account.demo ? <span className="admin-demo-label">demo</span> : null}
                    </td>
                    <td>
                      <Button
                        size="sm"
                        className="admin-lock"
                        data-unlock={locked}
                        disabled={account.demo || credentialMissing}
                        title={
                          credentialMissing
                            ? 'Tài khoản này chưa có credential để khoá.'
                            : undefined
                        }
                        onClick={() => void update(account, { disabled: !locked })}
                      >
                        <ActionIcon size={14} strokeWidth={1.75} aria-hidden="true" />
                        {locked ? 'Mở khoá' : 'Khoá'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="admin-note">
          <Info size={15} strokeWidth={1.75} aria-hidden="true" />
          Không có API cấp credential trực tiếp; provisioning thuộc operator/controlled
          registration.
        </p>
      </section>

      {identity?.role === 'admin' && !identity.demo && <GroqSettings />}

      <section className="card admin-card" aria-labelledby="admin-classes">
        <div className="card-head admin-card-head admin-heading">
          <span className="admin-icon admin-class-icon">
            <BookOpen size={17} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div>
            <h2 id="admin-classes">Lớp và thành viên</h2>
            <p className="muted small">Tạo lớp học mới hoặc phân công trợ giảng và sinh viên.</p>
          </div>
        </div>
        <div className="admin-class-grid">
          <form
            className="admin-subpanel"
            onSubmit={(event) => {
              event.preventDefault();
              void createClass();
            }}
          >
            <h3>
              <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" /> Tạo lớp mới
            </h3>
            <label htmlFor="admin-create-name">Tên lớp học</label>
            <div className="admin-input-row">
              <Input
                id="admin-create-name"
                leftIcon={<Bookmark size={15} strokeWidth={1.75} />}
                value={className}
                onChange={(event) => setClassName(event.target.value)}
                placeholder="Tên lớp mới"
              />
              <Button type="submit" variant="primary" className="admin-create">
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" /> Tạo lớp
              </Button>
            </div>
          </form>
          <div className="admin-subpanel">
            <h3>
              <UserPlus size={16} strokeWidth={1.75} aria-hidden="true" /> Phân công &amp; ghi danh
            </h3>
            <div className="admin-membership-fields">
              <label>
                Chọn lớp
                <Select
                  leftIcon={<BookOpen size={15} strokeWidth={1.75} />}
                  value={classId ?? ''}
                  onChange={(event) => {
                    const id = Number(event.target.value);
                    setRenameName('');
                    if (id) void loadMembers(id);
                    else {
                      setClassId(null);
                      setMembers([]);
                    }
                  }}
                >
                  <option value="">Chọn lớp…</option>
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} (#{item.id})
                    </option>
                  ))}
                </Select>
              </label>
              <label>
                Account ID
                <Input
                  leftIcon={<Hash size={15} strokeWidth={1.75} />}
                  value={memberId}
                  onChange={(event) => setMemberId(event.target.value)}
                  placeholder="Account ID"
                />
              </label>
            </div>
            <div className="admin-membership-actions">
              <Button className="admin-assign" onClick={() => void membership('ta')}>
                <UserCheck size={15} strokeWidth={1.75} aria-hidden="true" /> Gán TA
              </Button>
              <Button className="admin-enroll" onClick={() => void membership('student')}>
                <GraduationCap size={15} strokeWidth={1.75} aria-hidden="true" /> Ghi danh SV
              </Button>
            </div>
          </div>
        </div>
        {classId !== null && (
          <div className="admin-class-detail">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void renameClass();
              }}
            >
              <label htmlFor="admin-rename">Tên mới cho lớp #{classId}</label>
              <div className="admin-input-row">
                <Input
                  id="admin-rename"
                  value={renameName}
                  onChange={(event) => setRenameName(event.target.value)}
                  placeholder="Tên mới"
                />
                <Button type="submit">Đổi tên</Button>
              </div>
            </form>
            <ul className="admin-member-list">
              {members.map((member) => {
                const account = accountsById.get(member.id);
                return (
                  <li key={`${member.membership}:${member.id}`}>
                    <span>
                      {account?.displayName?.trim() || account?.username?.trim() || member.id} ·{' '}
                      {member.membership}
                    </span>
                    {member.membership === 'student' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setMemberId(member.id);
                          void client
                            .removeStudent(classId, member.id)
                            .then(() => loadMembers(classId))
                            .catch(setError);
                        }}
                      >
                        Xoá
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
