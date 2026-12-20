import type {ButtonHTMLAttributes, ReactNode} from 'react';

/** Fiori button types: emphasized, default, ghost, transparent, negative, attention, accept, reject. */
export type ButtonVariant =
  | 'emphasized'
  | 'primary'
  | 'default'
  | 'secondary'
  | 'ghost'
  | 'tertiary'
  | 'transparent'
  | 'lite'
  | 'plain'
  | 'negative'
  | 'attention'
  | 'accept'
  | 'reject';

export type ButtonTone = 'default' | 'critical';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  readonly variant?: ButtonVariant;
  readonly tone?: ButtonTone;
  readonly size?: 'slim' | 'medium';
  readonly fullWidth?: boolean;
  readonly icon?: ReactNode;
  readonly iconOnly?: boolean;
  readonly className?: string;
}

/**
 * SAP Fiori button.
 * - `emphasized` / `primary`: the one main action on a screen (brand blue).
 * - `default` / `secondary`: standard bordered action.
 * - `ghost` / `tertiary`, `transparent` / `lite` / `plain`: low-emphasis actions.
 * - `negative`, `attention`, `accept`, `reject`: semantic actions.
 */
export function Button({
  variant = 'secondary',
  tone = 'default',
  size = 'medium',
  fullWidth = false,
  icon,
  iconOnly = false,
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
    iconOnly ? 'ds-btn--icon' : '',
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
