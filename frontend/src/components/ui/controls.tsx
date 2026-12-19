import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTheme } from '../../state/theme';

export function BrandLogo() {
  const { resolvedTheme } = useTheme();
  const file = resolvedTheme === 'light' ? 'logo-dark.png' : 'logo-light.png';
  return (
    <span className="app-brand">
      <img src={`${import.meta.env.BASE_URL}${file}`} alt="LeeTKOB" width={116} height={44} />
    </span>
  );
}

export function Select({
  children,
  leftIcon,
  ...props
}: ComponentPropsWithoutRef<'select'> & {
  leftIcon?: ReactNode;
}) {
  return (
    <span className={leftIcon ? 'ui-select ui-leading-control' : 'ui-select'}>
      {leftIcon && (
        <span className="ui-leading-icon" aria-hidden="true">
          {leftIcon}
        </span>
      )}
      <select {...props}>{children}</select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}

export function Input({
  leftIcon,
  type = 'text',
  ...props
}: ComponentPropsWithoutRef<'input'> & { leftIcon?: ReactNode }) {
  return (
    <span className={leftIcon ? 'ui-input ui-leading-control' : 'ui-input'}>
      {leftIcon && (
        <span className="ui-leading-icon" aria-hidden="true">
          {leftIcon}
        </span>
      )}
      <input type={type} {...props} />
    </span>
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  busy = false,
  disabled,
  children,
  ...props
}: ComponentPropsWithoutRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'icon';
  busy?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}
