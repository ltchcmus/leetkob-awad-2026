import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../state/theme';
import { Button } from './controls';

export function ThemeToggle() {
  const { resolvedTheme, setPreference } = useTheme();
  const next = resolvedTheme === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? 'Chuyển sang giao diện tối' : 'Chuyển sang giao diện sáng';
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
