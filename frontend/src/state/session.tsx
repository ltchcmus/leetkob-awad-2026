import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiError,
  createClient,
  describeError,
  isAbort,
  type ApiClient,
  type InspectorEntry,
} from '../api/client';

export type Workspace = 'ta' | 'student' | 'admin';
export type ConnState = 'idle' | 'checking' | 'accepted' | 'rejected' | 'expired' | 'error';

interface SessionState {
  epoch: number;
  workspace: Workspace | null;
  conn: ConnState;
  restoring: boolean;
  note: string;
  probeStatus: number | null;
  identity: {
    id: string;
    username: string;
    displayName: string;
    role: Workspace;
    demo: boolean;
  } | null;
}

export interface SessionApi extends SessionState {
  /** null until a token has been accepted by the server. The token itself is never exposed. */
  client: ApiClient | null;
  connect: (workspace: Workspace, token: string) => Promise<boolean>;
  login: (username: string, password: string) => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  register: (username: string, password: string, displayName: string) => Promise<boolean>;
  logout: () => void;
  inspector: InspectorEntry[];
  setDirty: (id: string, dirty: boolean) => void;
  isDirty: () => boolean;
  /** Client for public static routes only (/version): never carries a token. */
  publicClient: ApiClient;
}

const SessionContext = createContext<SessionApi | null>(null);

const INITIAL: SessionState = {
  epoch: 0,
  workspace: null,
  conn: 'idle',
  restoring: false,
  note: '',
  probeStatus: null,
  identity: null,
};

const MAX_INSPECTOR = 40;
const COOKIE_SESSION_MODE = 'leetkob-cookie-session';

function tokenProblem(token: string): string | null {
  if (token === '') return 'Nhập bearer token.';
  if (!/^[\x21-\x7e]+$/.test(token)) {
    return 'Token chỉ được gồm ký tự ASCII in được, không có khoảng trắng.';
  }
  return null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(() =>
    window.sessionStorage.getItem(COOKIE_SESSION_MODE) === '1'
      ? { ...INITIAL, restoring: true, conn: 'checking' }
      : INITIAL,
  );
  const [client, setClient] = useState<ApiClient | null>(null);
  const [inspector, setInspector] = useState<InspectorEntry[]>([]);
  const epochRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const dirtyRef = useRef<Set<string>>(new Set());
  const entryId = useRef(0);
  const csrfRef = useRef<string | null>(null);

  const publicClient = useMemo(
    () =>
      createClient({
        getToken: () => null,
        onUnauthorized: () => undefined,
        onInspect: () => undefined,
        sessionSignal: new AbortController().signal,
      }),
    [],
  );

  const reset = useCallback((next: Partial<SessionState>) => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    dirtyRef.current = new Set();
    epochRef.current += 1;
    setClient(null);
    setInspector([]);
    setState({ ...INITIAL, epoch: epochRef.current, ...next });
    return epochRef.current;
  }, []);

  const activateCookie = useCallback(
    (identity: NonNullable<SessionState['identity']>, csrfToken: string) => {
      window.sessionStorage.setItem(COOKIE_SESSION_MODE, '1');
      csrfRef.current = csrfToken;
      const controller = new AbortController();
      const epoch = reset({
        workspace: identity.role,
        conn: 'accepted',
        note: `Đã đăng nhập ${identity.displayName}.`,
        identity,
      });
      controllerRef.current = controller;
      const next = createClient({
        getToken: () => null,
        cookieAuth: true,
        getCsrfToken: () => csrfToken,
        onUnauthorized: () => {
          if (epochRef.current === epoch) {
            window.sessionStorage.removeItem(COOKIE_SESSION_MODE);
            reset({ conn: 'expired', note: 'Phiên đã hết hạn. Hãy đăng nhập lại.' });
          }
        },
        onInspect: (entry) => {
          if (epochRef.current !== epoch) return;
          entryId.current += 1;
          setInspector((previous) =>
            [{ ...entry, id: entryId.current }, ...previous].slice(0, MAX_INSPECTOR),
          );
        },
        sessionSignal: controller.signal,
      });
      setClient(next);
      return next;
    },
    [reset],
  );

  const login = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      window.sessionStorage.removeItem(COOKIE_SESSION_MODE);
      reset({ conn: 'checking', note: 'Đang đăng nhập…' });
      try {
        const response = await fetch('/v1/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        if (!response.ok) {
          reset({
            conn: response.status === 401 ? 'rejected' : 'error',
            note: 'Không thể đăng nhập. Kiểm tra tài khoản hoặc mật khẩu.',
          });
          return false;
        }
        const account = (await response.json()) as NonNullable<SessionState['identity']> & {
          csrfToken: string;
        };
        activateCookie(
          {
            id: account.id,
            username: account.username,
            displayName: account.displayName,
            role: account.role,
            demo: account.demo,
          },
          account.csrfToken,
        );
        return true;
      } catch {
        reset({ conn: 'error', note: 'Không kết nối được tới máy chủ.' });
        return false;
      }
    },
    [activateCookie, reset],
  );

  const logout = useCallback(() => {
    if (csrfRef.current) {
      void fetch('/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrfRef.current },
      });
    }
    window.sessionStorage.removeItem(COOKIE_SESSION_MODE);
    csrfRef.current = null;
    reset({});
  }, [reset]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!csrfRef.current) return false;
      try {
        const response = await fetch('/v1/auth/change-password', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfRef.current },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        if (!response.ok) return false;
        const account = (await response.json()) as NonNullable<SessionState['identity']> & {
          csrfToken: string;
        };
        activateCookie(
          {
            id: state.identity!.id,
            username: state.identity!.username,
            displayName: state.identity!.displayName,
            role: state.identity!.role,
            demo: state.identity!.demo,
          },
          account.csrfToken,
        );
        return true;
      } catch {
        return false;
      }
    },
    [activateCookie, state.identity],
  );

  const register = useCallback(async (username: string, password: string, displayName: string) => {
    try {
      return (
        await fetch('/v1/auth/register', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, displayName }),
        })
      ).ok;
    } catch {
      return false;
    }
  }, []);

  const connect = useCallback(
    async (workspace: Workspace, rawToken: string): Promise<boolean> => {
      window.sessionStorage.removeItem(COOKIE_SESSION_MODE);
      const token = rawToken.trim();
      const problem = tokenProblem(token);
      if (problem) {
        reset({ workspace, conn: 'error', note: problem });
        return false;
      }
      const controller = new AbortController();
      const epoch = reset({ workspace, conn: 'checking', note: 'Đang kiểm tra token với server…' });
      controllerRef.current = controller;
      let alive = true;
      const next = createClient({
        getToken: () => (alive ? token : null),
        onUnauthorized: () => {
          if (epochRef.current !== epoch || !alive) return;
          alive = false;
          controller.abort();
          setClient(null);
          setState((s) =>
            s.epoch === epoch
              ? { ...s, conn: 'expired', note: 'Server từ chối token (401). Hãy nhập lại.' }
              : s,
          );
        },
        onInspect: (entry) => {
          if (epochRef.current !== epoch) return;
          entryId.current += 1;
          const full: InspectorEntry = { ...entry, id: entryId.current };
          setInspector((prev) => [full, ...prev].slice(0, MAX_INSPECTOR));
        },
        sessionSignal: controller.signal,
      });
      try {
        await next.probe();
        // The probe route is not a real resource, a 2xx would be unexpected but still "accepted".
        if (epochRef.current !== epoch) return false;
        setClient(next);
        setState((s) => ({
          ...s,
          conn: 'accepted',
          probeStatus: 200,
          note: 'Server chấp nhận token. Quyền thật vẫn do server quyết định từng thao tác.',
        }));
        return true;
      } catch (error) {
        if (isAbort(error) || epochRef.current !== epoch) return false;
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          setClient(next);
          setState((s) => ({
            ...s,
            conn: 'accepted',
            probeStatus: error.status,
            note: `Server chấp nhận token (probe trả ${error.status}). Điều này không xác nhận role của tài khoản.`,
          }));
          return true;
        }
        alive = false;
        if (error instanceof ApiError && error.status === 401) {
          setState((s) => ({
            ...s,
            conn: 'rejected',
            probeStatus: 401,
            note: 'Server từ chối token (401 · authentication-required). Token đã bị xoá khỏi bộ nhớ.',
          }));
          return false;
        }
        setState((s) => ({ ...s, conn: 'error', note: describeError(error) }));
        return false;
      }
    },
    [reset],
  );

  useEffect(() => {
    if (window.sessionStorage.getItem(COOKIE_SESSION_MODE) !== '1') return;
    let cancelled = false;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    const recover = async () => {
      const recoveryEpoch = reset({
        restoring: true,
        conn: 'checking',
        note: 'Đang khôi phục phiên…',
      });
      try {
        const me = await fetch('/v1/auth/me', { credentials: 'include', signal });
        if (!me.ok) throw new Error('session-not-available');
        const identity = (await me.json()) as NonNullable<SessionState['identity']>;
        const csrf = await fetch('/v1/auth/csrf', {
          method: 'POST',
          credentials: 'include',
          signal,
        });
        if (!csrf.ok) throw new Error('csrf-not-available');
        const { csrfToken } = (await csrf.json()) as { csrfToken: string };
        if (!cancelled && epochRef.current === recoveryEpoch) activateCookie(identity, csrfToken);
      } catch {
        if (!cancelled && epochRef.current === recoveryEpoch) {
          window.sessionStorage.removeItem(COOKIE_SESSION_MODE);
          reset({ conn: 'expired', note: 'Phiên đã hết hạn. Hãy đăng nhập lại.' });
        }
      }
    };
    void recover();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activateCookie, reset]);

  const setDirty = useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyRef.current.add(id);
    else dirtyRef.current.delete(id);
  }, []);
  const isDirty = useCallback(() => dirtyRef.current.size > 0, []);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current.size > 0) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const value = useMemo<SessionApi>(
    () => ({
      ...state,
      client,
      connect,
      login,
      changePassword,
      register,
      logout,
      inspector,
      setDirty,
      isDirty,
      publicClient,
    }),
    [
      state,
      client,
      connect,
      login,
      changePassword,
      register,
      logout,
      inspector,
      setDirty,
      isDirty,
      publicClient,
    ],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('SessionProvider missing');
  return ctx;
}

export function useWorkspaceCopy() {
  const { workspace, conn } = useSession();
  return (vietnamese: string, english: string) =>
    workspace === 'ta' && conn === 'accepted' ? english : vietnamese;
}

/** Register unsaved-work state with the session (beforeunload + account switch guard). */
export function useDirtyFlag(id: string, dirty: boolean) {
  const { setDirty } = useSession();
  useEffect(() => {
    setDirty(id, dirty);
    return () => setDirty(id, false);
  }, [id, dirty, setDirty]);
}

/** Client for the active session; throws if used before connecting. */
export function useClient(): ApiClient {
  const { client } = useSession();
  if (!client) throw new Error('Chưa kết nối');
  return client;
}
