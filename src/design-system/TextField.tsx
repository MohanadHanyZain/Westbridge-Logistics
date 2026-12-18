import type {InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes} from 'react';

interface FieldShellProps {
  readonly id: string;
  readonly label: string;
  readonly helpText?: ReactNode;
  readonly error?: string | null;
  readonly children: ReactNode;
}

function FieldShell({id, label, helpText, error, children}: FieldShellProps) {
  return (
    <div className="ds-field">
      <label htmlFor={id} className="ds-label">
        {label}
      </label>
      {children}
      {error ? (
        <p className="ds-error">{error}</p>
      ) : helpText ? (
        <p className="ds-help">{helpText}</p>
      ) : null}
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  readonly id: string;
  readonly label: string;
  readonly helpText?: ReactNode;
  readonly error?: string | null;
}

/** Polaris text field with label, help text and error message. */
export function TextField({id, label, helpText, error, ...inputProps}: TextFieldProps) {
  return (
    <FieldShell id={id} label={label} helpText={helpText} error={error}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        className="ds-input w-full"
        {...inputProps}
      />
    </FieldShell>
  );
}

export interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  readonly id: string;
  readonly label: string;
  readonly helpText?: ReactNode;
  readonly error?: string | null;
}

/** Polaris select field with label, help text and error message. */
export function SelectField({id, label, helpText, error, children, ...selectProps}: SelectFieldProps) {
  return (
    <FieldShell id={id} label={label} helpText={helpText} error={error}>
      <select id={id} aria-invalid={error ? true : undefined} className="ds-input w-full" {...selectProps}>
        {children}
      </select>
    </FieldShell>
  );
}

export interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  readonly id: string;
  readonly label: string;
  readonly helpText?: ReactNode;
  readonly error?: string | null;
}

/** Polaris multiline text field. */
export function TextAreaField({id, label, helpText, error, ...textAreaProps}: TextAreaFieldProps) {
  return (
    <FieldShell id={id} label={label} helpText={helpText} error={error}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        className="ds-input w-full"
        {...textAreaProps}
      />
    </FieldShell>
  );
}
