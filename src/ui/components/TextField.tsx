import type { InputHTMLAttributes } from 'react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

/** Labeled text input. */
export function TextField({ label, id, ...rest }: TextFieldProps) {
  return (
    <label className="text-field" htmlFor={id}>
      <span className="text-field__label">{label}</span>
      <input id={id} className="text-field__input" {...rest} />
    </label>
  );
}
