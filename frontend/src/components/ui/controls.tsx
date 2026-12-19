import type { ComponentPropsWithoutRef } from 'react';
import { ChevronDown, CodeXml } from 'lucide-react';

export function BrandLogo() {
  return (
    <span className="app-brand">
      <span className="app-brand-mark">
        <CodeXml size={17} aria-hidden="true" />
      </span>
      LeeTKOB
    </span>
  );
}

export function Select({ children, ...props }: ComponentPropsWithoutRef<'select'>) {
  return (
    <span className="ui-select">
      <select {...props}>{children}</select>
      <ChevronDown size={14} aria-hidden="true" />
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
