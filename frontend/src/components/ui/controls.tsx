import type { ComponentPropsWithoutRef, ReactNode } from 'react';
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
