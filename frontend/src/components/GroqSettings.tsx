import { useEffect, useState } from 'react';
import { useClient } from '../state/session';
import { ErrorBanner } from './ui';

export function GroqSettings() {
  const client = useClient();
  const [accounts, setAccounts] = useState<string[]>([]);
  const [account, setAccount] = useState('default');
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const control = new AbortController();
    void client
      .getGroqCredentialSettings(control.signal)
      .then(({ data }) => {
        setAccounts(data.accounts);
        setAccount(data.currentAccount);
      })
      .catch(() => setAccounts([]));
    return () => control.abort();
  }, [client]);

  if (!accounts.length) return null;
  return (
    <section className="admin-groq-settings" aria-labelledby="groq-settings">
      <h2 id="groq-settings">Groq settings</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (saving || !key.trim()) return;
          setSaving(true);
          setSaved(false);
          setError(null);
          const submitted = key.trim();
          setKey('');
          void client
            .replaceGroqCredential(submitted, account)
            .then(() => setSaved(true))
            .catch(setError)
            .finally(() => setSaving(false));
        }}
      >
        <label className="field">
          <span>Verified quota account</span>
          <select
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            disabled={saving}
          >
            {accounts.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>New API key</span>
          <input
            type="password"
            autoComplete="off"
            maxLength={154}
            required
            disabled={saving}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={saving || !key.trim()}>
          Save Groq key
        </button>
        {saved && <p role="status">Settings saved.</p>}
        {error != null && <ErrorBanner english error={error} title="Could not save the Groq key" />}
      </form>
    </section>
  );
}
