import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Bookmark,
  FolderPlus,
  GraduationCap,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  ShieldCheck,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { isAbort } from '../api/client';
import type { AccountSummary, AccountUpdate, ClassMember, ClassSummary } from '../api/types';
import { Badge, Banner, EmptyState, ErrorBanner } from '../components/ui';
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
  const [membersLoading, setMembersLoading] = useState(false);
  const [classBusy, setClassBusy] = useState(false);
  const membersRequest = useRef(0);
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const selectedClass = classes.find((item) => item.id === classId);
  const selectedAccount = accountsById.get(memberId);
  const availableAccounts = accounts.filter(
    (account) =>
      (account.role === 'ta' || account.role === 'student') &&
      account.status !== 'disabled' &&
      !members.some((member) => member.id === account.id && member.membership === account.role),
  );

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
      const request = ++membersRequest.current;
      setClassId(id);
      setMembers([]);
      setMembersLoading(true);
      setError(null);
      try {
        const { data } = await client.getMembers(id);
        if (request === membersRequest.current) setMembers(data.items);
      } catch (nextError) {
        if (request === membersRequest.current) setError(nextError);
      } finally {
        if (request === membersRequest.current) setMembersLoading(false);
      }
    },
    [client],
  );
  const update = async (account: AccountSummary, patch: AccountUpdate) => {
    try {
      await client.updateAccount(account.id, patch);
      setNotice('Account updated.');
      await load();
    } catch (nextError) {
      setError(nextError);
    }
  };
  const membership = async (action: 'ta' | 'student' | 'remove', accountId = memberId) => {
    if (classId === null || !accountId || classBusy || membersLoading) return;
    setClassBusy(true);
    try {
      if (action === 'ta') await client.assignTa(classId, accountId);
      if (action === 'student') await client.enrollStudent(classId, accountId);
      if (action === 'remove') await client.removeStudent(classId, accountId);
      setNotice('Class membership updated.');
      setMemberId('');
      await loadMembers(classId);
    } catch (nextError) {
      setError(nextError);
    } finally {
      setClassBusy(false);
    }
  };

  const createClass = async () => {
    const name = className.trim();
    if (!name || classBusy) return;
    setClassBusy(true);
    try {
      const { data } = await client.createClass(name);
      setClassName('');
      setMemberId('');
      setRenameName('');
      await loadMembers(data.classId);
      setNotice('Class created.');
      await load();
    } catch (nextError) {
      setError(nextError);
    } finally {
      setClassBusy(false);
    }
  };

  const renameClass = async () => {
    const name = renameName.trim();
    if (!name || classId === null || classBusy || name === selectedClass?.name) return;
    setClassBusy(true);
    try {
      await client.renameClass(classId, name);
      setRenameName('');
      setNotice('Class renamed.');
      await load();
    } catch (nextError) {
      setError(nextError);
    } finally {
      setClassBusy(false);
    }
  };

  return (
    <div className="admin-workspace">
      {error ? (
        <ErrorBanner english error={error} title="Could not complete the admin action" />
      ) : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      <section className="card admin-card" aria-labelledby="admin-accounts">
        <div className="card-head admin-card-head">
          <div className="admin-heading">
            <span className="admin-icon">
              <Users size={17} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 id="admin-accounts" className="admin-accounts-heading">
              Accounts <span className="admin-account-count">{accounts.length}</span>
            </h1>
          </div>
          <div className="admin-role-summary" aria-label="Accounts by role">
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
          <Button
            className="admin-reload"
            size="icon"
            title="Refresh accounts and classes"
            aria-label="Refresh accounts and classes"
            data-loading={loading}
            disabled={loading}
            aria-busy={loading}
            onClick={() => void load()}
          >
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Accounts table, scroll horizontally"
        >
          <table className="table admin-table" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    {loading ? (
                      <div className="skeleton" role="status" aria-label="Loading accounts" />
                    ) : (
                      <EmptyState title="No accounts found" />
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
                            {displayName ? username || account.id : 'No display name'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Select
                        className="admin-role-select"
                        aria-label={`Role for ${name}`}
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
                        {locked ? 'Disabled' : credentialMissing ? 'No credentials' : 'Active'}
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
                            ? 'This account has no credentials to disable.'
                            : undefined
                        }
                        onClick={() => void update(account, { disabled: !locked })}
                      >
                        <ActionIcon size={14} strokeWidth={1.75} aria-hidden="true" />
                        {locked ? 'Enable' : 'Disable'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {identity?.role === 'admin' && !identity.demo && <GroqSettings />}
      </section>

      <div className="admin-class-grid top-gap">
        <form
          className="card admin-subpanel"
          aria-labelledby="admin-class-create"
          onSubmit={(event) => {
            event.preventDefault();
            void createClass();
          }}
        >
          <h2 id="admin-class-create">
            <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" /> Create a class
          </h2>
          <label htmlFor="admin-create-name">Class name</label>
          <div className="admin-input-row">
            <Input
              id="admin-create-name"
              leftIcon={<Bookmark size={15} strokeWidth={1.75} />}
              value={className}
              onChange={(event) => setClassName(event.target.value)}
              placeholder="New class name"
            />
            <Button
              type="submit"
              variant="primary"
              className="admin-create"
              disabled={classBusy || !className.trim()}
            >
              <Plus size={15} strokeWidth={1.75} aria-hidden="true" /> Create class
            </Button>
          </div>
        </form>
        <section
          className="card admin-subpanel admin-manage-class"
          aria-labelledby="admin-class-manage"
        >
          <h2 id="admin-class-manage">
            <BookOpen size={16} aria-hidden="true" /> Manage classes
            <span className="admin-account-count">{classes.length}</span>
          </h2>
          <label className="field">
            Class
            <Select
              value={classId ?? ''}
              disabled={classBusy}
              onChange={(event) => {
                const id = Number(event.target.value);
                setMemberId('');
                setRenameName('');
                if (id) void loadMembers(id);
                else {
                  membersRequest.current++;
                  setClassId(null);
                  setMembers([]);
                  setMembersLoading(false);
                }
              }}
            >
              <option value="">Select a class…</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} (#{item.id})
                </option>
              ))}
            </Select>
          </label>
          {classId !== null && (
            <div className="admin-class-detail">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void renameClass();
                }}
              >
                <label htmlFor="admin-rename">Rename class</label>
                <div className="admin-input-row">
                  <Input
                    id="admin-rename"
                    value={renameName}
                    onChange={(event) => setRenameName(event.target.value)}
                    placeholder={selectedClass?.name ?? 'New class name'}
                    disabled={classBusy}
                  />
                  <Button
                    type="submit"
                    disabled={
                      classBusy || !renameName.trim() || renameName.trim() === selectedClass?.name
                    }
                  >
                    Rename
                  </Button>
                </div>
              </form>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (selectedAccount?.role === 'ta' || selectedAccount?.role === 'student')
                    void membership(selectedAccount.role);
                }}
              >
                <label htmlFor="admin-member-account">Account to add</label>
                <div className="admin-input-row admin-member-picker">
                  <Select
                    id="admin-member-account"
                    leftIcon={<User size={15} strokeWidth={1.75} />}
                    value={memberId}
                    onChange={(event) => setMemberId(event.target.value)}
                    disabled={classBusy || membersLoading}
                  >
                    <option value="" disabled>
                      {membersLoading
                        ? 'Loading members…'
                        : availableAccounts.length
                          ? 'Choose a teaching assistant or student…'
                          : 'No eligible accounts'}
                    </option>
                    {(['ta', 'student'] as const).map((role) => {
                      const candidates = availableAccounts.filter(
                        (account) => account.role === role,
                      );
                      if (candidates.length === 0) return null;
                      return (
                        <optgroup
                          key={role}
                          label={role === 'ta' ? 'Teaching assistants' : 'Students'}
                        >
                          {candidates.map((account) => (
                            <option key={account.id} value={account.id}>
                              {account.displayName?.trim() ||
                                account.username?.trim() ||
                                account.id}
                              {account.displayName && account.username
                                ? ` (@${account.username})`
                                : ''}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </Select>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={
                      classBusy ||
                      membersLoading ||
                      !availableAccounts.some((account) => account.id === memberId)
                    }
                  >
                    <UserPlus size={15} aria-hidden="true" />
                    {selectedAccount?.role === 'ta'
                      ? 'Assign teaching assistant'
                      : selectedAccount?.role === 'student'
                        ? 'Enroll student'
                        : 'Add member'}
                  </Button>
                </div>
              </form>
              <section aria-labelledby="admin-class-members">
                <h4 id="admin-class-members">
                  Members{membersLoading ? '' : ` (${members.length})`}
                </h4>
                {membersLoading ? (
                  <p role="status" className="muted small">
                    Loading members…
                  </p>
                ) : members.length === 0 ? (
                  <p className="muted small">No members yet.</p>
                ) : (
                  <ul className="admin-member-list">
                    {members.map((member) => {
                      const account = accountsById.get(member.id);
                      const name =
                        account?.displayName?.trim() || account?.username?.trim() || member.id;
                      return (
                        <li key={`${member.membership}:${member.id}`}>
                          <strong>{name}</strong>
                          <Badge tone={member.membership === 'ta' ? 'amber' : 'blue'}>
                            {member.membership === 'ta' ? 'TA' : 'Student'}
                          </Badge>
                          {member.membership === 'student' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={classBusy}
                              aria-label={`Remove ${name} from class`}
                              onClick={() => void membership('remove', member.id)}
                            >
                              Remove
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
