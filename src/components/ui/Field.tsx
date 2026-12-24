import type { InputHTMLAttributes, ReactNode } from "react";
import "./Field.css";

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leading?: ReactNode;
}

export function Field({ label, hint, error, leading, id, ...rest }: FieldProps) {
  return (
    <div className="gf-field">
      {label && (
        <label className="gf-field__label" htmlFor={id}>
          {label}
        </label>
      )}
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {leading && <span style={{ position: "absolute", left: 12 }}>{leading}</span>}
        <input
          id={id}
          className="gf-field__control"
          style={leading ? { paddingLeft: 36 } : undefined}
          aria-invalid={Boolean(error) || undefined}
          {...rest}
        />
      </div>
      {error ? (
        <span className="gf-field__error">{error}</span>
      ) : (
        hint && <span className="gf-field__hint">{hint}</span>
      )}
    </div>
  );
}