import type {InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes} from 'react';

interface FieldShellProps {
  readonly id: string;
  readonly label: string;
  readonly helpText?: ReactNode;
  readonly error?: string | null;
  readonly required?: boolean;
  readonly children: ReactNode;
}

function FieldShell({id, label, helpText, error, required, children}: FieldShellProps) {
  return (
    <div className="ds-field">
      <label htmlFor={id} className="ds-label">
        {label}
        {required ? (
          <span className="fiori-required" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="ds-error" role="alert">
          {error}
        </p>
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

/** Fiori input field with label, help text and error message. */
export function TextField({id, label, helpText, error, required, ...inputProps}: TextFieldProps) {
  return (
    <FieldShell id={id} label={label} helpText={helpText} error={error} required={required}>
      <input
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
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

/** Fiori select field with label, help text and error message. */
export function SelectField({
  id,
  label,
  helpText,
  error,
  required,
  children,
  ...selectProps
}: SelectFieldProps) {
  return (
    <FieldShell id={id} label={label} helpText={helpText} error={error} required={required}>
      <select
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        className="ds-input w-full"
        {...selectProps}
      >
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

/** Fiori multiline text field. */
export function TextAreaField({
  id,
  label,
  helpText,
  error,
  required,
  ...textAreaProps
}: TextAreaFieldProps) {
  return (
    <FieldShell id={id} label={label} helpText={helpText} error={error} required={required}>
      <textarea
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        className="ds-input w-full"
        {...textAreaProps}
      />
    </FieldShell>
  );
}
