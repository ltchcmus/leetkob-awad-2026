import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../state/theme';
import { Button } from './controls';

export function ThemeToggle({ english = false }: Readonly<{ english?: boolean }>) {
  const { resolvedTheme, setPreference } = useTheme();
  const next = resolvedTheme === 'dark' ? 'light' : 'dark';
  const labels = english
    ? { dark: 'Switch to dark mode', light: 'Switch to light mode' }
    : { dark: 'Chuyển sang giao diện tối', light: 'Chuyển sang giao diện sáng' };
  const label = labels[next];
  const Icon = next === 'dark' ? Moon : Sun;
  return (
    <Button
      size="icon"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => setPreference(next)}
    >
      <Icon
        key={next}
        className="theme-toggle-icon"
        size={16}
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </Button>
  );
}
