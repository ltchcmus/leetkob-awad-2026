import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
const storageKey = 'leetkob-theme';
const mediaQuery = '(prefers-color-scheme: dark)';

function parsePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function readPreference(): ThemePreference {
  try {
    return parsePreference(window.localStorage.getItem(storageKey));
  } catch {
    return 'system';
  }
}

const ThemeContext = createContext<{
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setPreference: (preference: ThemePreference) => void;
}>({
  preference: 'system',
  resolvedTheme: 'light',
  setPreference: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(readPreference);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.(mediaQuery).matches ?? false,
  );
  const resolvedTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    const media = window.matchMedia?.(mediaQuery);
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    if (media) {
      setSystemDark(media.matches);
      media.addEventListener('change', onChange);
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) setPreferenceState(parsePreference(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => {
      media?.removeEventListener('change', onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.dataset.theme === resolvedTheme) return;
    root.classList.add('theme-switching');
    root.dataset.theme = resolvedTheme;
    root.style.colorScheme = resolvedTheme;
    let next = 0;
    const frame = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => root.classList.remove('theme-switching'));
    });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(next);
      root.classList.remove('theme-switching');
    };
  }, [resolvedTheme]);

  function setPreference(next: ThemePreference) {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // Keep the choice for the current tab even with restricted storage.
    }
  }

  return (
    <ThemeContext.Provider value={{ preference, resolvedTheme, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
