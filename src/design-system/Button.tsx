import type {ButtonHTMLAttributes, ReactNode} from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'plain';
export type ButtonTone = 'default' | 'critical';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  readonly variant?: ButtonVariant;
  readonly tone?: ButtonTone;
  readonly size?: 'slim' | 'medium';
  readonly fullWidth?: boolean;
  readonly icon?: ReactNode;
  readonly className?: string;
}

/** Polaris-style button: primary, secondary, tertiary, plain, with optional critical tone. */
export function Button({
  variant = 'secondary',
  tone = 'default',
  size = 'medium',
  fullWidth = false,
  icon,
  className = '',
  children,
  type = 'button',
  disabled,
  ...rest
}: ButtonProps) {
  const classes = [
    'ds-btn',
    `ds-btn--${variant}`,
    size === 'slim' ? 'ds-btn--slim' : '',
    tone === 'critical' ? 'ds-btn--tone-critical' : '',
    fullWidth ? 'w-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} disabled={disabled} {...rest}>
      {icon}
      {children}
    </button>
  );
}
