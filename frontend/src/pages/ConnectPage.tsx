import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, LockKeyhole } from 'lucide-react';
import { Banner, Spinner } from '../components/ui';
import { defaultRoute } from '../state/router';
import { useSession, type Workspace } from '../state/session';

const OPTIONS: { value: Workspace; title: string }[] = [
  { value: 'ta', title: 'Teaching assistant (TA)' },
  { value: 'student', title: 'Student' },
  { value: 'admin', title: 'Admin' },
];

export function ConnectPage({ navigate }: { navigate: (to: string) => void }) {
  const session = useSession();
  const [workspace, setWorkspace] = useState<Workspace>(session.workspace ?? 'ta');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [registering, setRegistering] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [legacy, setLegacy] = useState(true);
  const busy = session.conn === 'checking' || creatingAccount;
  const connected = session.conn === 'accepted';

  useEffect(() => {
    if (!legacy && session.conn === 'accepted' && session.identity) {
      navigate(defaultRoute(session.identity.role));
    }
  }, [legacy, navigate, session.conn, session.identity]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (
      connected &&
      session.isDirty() &&
      !window.confirm('Switching accounts will discard unsent drafts. Continue?')
    ) {
      return;
    }
    if (registering) {
      if (password !== confirmPassword || password.length < 12 || !displayName.trim()) {
        setRegistrationMessage(
          'Enter a display name and a matching password of at least 12 characters.',
        );
        return;
      }
      setCreatingAccount(true);
      const ok = await session.register(username, password, displayName.trim()).finally(() => {
        setCreatingAccount(false);
      });
      setPassword('');
      setConfirmPassword('');
      setRegistrationMessage(
        ok
          ? 'Student registration complete. Sign in to continue.'
          : 'Registration was denied or is disabled.',
      );
      if (ok) {
        setRegistering(false);
        setDisplayName('');
      }
      return;
    }
    const ok = legacy
      ? await session.connect(workspace, token)
      : await session.login(username, password);
    if (legacy) setToken('');
    if (ok) {
      setPassword('');
      if (legacy) navigate(defaultRoute(session.workspace ?? workspace));
    }
  };

  return (
    <div className="connect-wrap">
      <form className="card connect-card" onSubmit={submit} autoComplete="off">
        <h1>{registering ? 'Create a student account' : 'Connect account'}</h1>

        {!registering && (
          <fieldset className="connect-method" disabled={busy}>
            <legend className="sr-only">Sign-in method</legend>
            <label>
              <input
                className="sr-only"
                type="radio"
                name="sign-in-method"
                checked={legacy}
                onChange={() => setLegacy(true)}
              />
              <span>
                <KeyRound size={16} aria-hidden="true" /> Access token
              </span>
            </label>
            <label>
              <input
                className="sr-only"
                type="radio"
                name="sign-in-method"
                checked={!legacy}
                onChange={() => setLegacy(false)}
              />
              <span>
                <LockKeyhole size={16} aria-hidden="true" /> Password
              </span>
            </label>
          </fieldset>
        )}

        {legacy ? (
          <fieldset className="ws-picker">
            <legend>Workspace (select a role)</legend>
            {OPTIONS.map((o) => (
              <label
                key={o.value}
                className={workspace === o.value ? 'ws-option selected' : 'ws-option'}
              >
                <input
                  type="radio"
                  name="workspace"
                  value={o.value}
                  checked={workspace === o.value}
                  onChange={() => setWorkspace(o.value)}
                />
                <strong>{o.title}</strong>
              </label>
            ))}
          </fieldset>
        ) : null}

        {legacy ? (
          <label className="field">
            <span className="label">Bearer token</span>
            <input
              type="password"
              name="leetkob-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste token"
            />
          </label>
        ) : (
          <>
            <label className="field">
              <span className="label">Username</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            {registering ? (
              <label className="field">
                <span className="label">Display name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </label>
            ) : null}
            <label className="field">
              <span className="label">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={registering ? 'new-password' : 'current-password'}
                required
              />
            </label>
            {registering ? (
              <label className="field">
                <span className="label">Confirm password</span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>
            ) : null}
          </>
        )}

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={
            busy ||
            (legacy
              ? token.trim() === ''
              : !username || !password || (registering && (!displayName || !confirmPassword)))
          }
        >
          {busy ? (
            <Spinner label={creatingAccount ? 'Creating account…' : 'Checking…'} />
          ) : legacy ? (
            'Open workspace'
          ) : registering ? (
            'Register as a student'
          ) : (
            'Sign in'
          )}
        </button>

        <div aria-live="polite">
          {session.conn === 'rejected' || session.conn === 'expired' || session.conn === 'error' ? (
            <div className="banner banner-error" role="alert">
              <strong>Could not open workspace</strong>
              <p>{session.note}</p>
            </div>
          ) : null}
          {connected ? <Banner tone="success">Connected</Banner> : null}
          {registrationMessage ? <Banner tone="info">{registrationMessage}</Banner> : null}
        </div>
        {!legacy && (
          <div className="connect-secondary-action">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => {
                setRegistering((value) => !value);
                setRegistrationMessage('');
                setPassword('');
                setConfirmPassword('');
              }}
            >
              {registering ? 'Back to sign in' : 'Register as a student'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
