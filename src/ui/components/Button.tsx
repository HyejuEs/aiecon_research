import type { ButtonHTMLAttributes } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'dark';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

/** Chunky pressable button. Styling is driven entirely by the variant class. */
export function Button({ variant = 'primary', fullWidth = false, className = '', ...rest }: ButtonProps) {
  const classes = ['button', `button--${variant}`, fullWidth ? 'button--full' : '', className].filter(Boolean).join(' ');
  return <button type="button" className={classes} {...rest} />;
}
