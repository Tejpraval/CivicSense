import React, { forwardRef } from 'react';

const Textarea = forwardRef(function Textarea({
  label,
  id,
  name,
  value,
  onChange,
  placeholder = '',
  rows = 4,
  maxLength = null,
  error = null,
  hint = null,
  optional = false,
  required = false,
  disabled = false,
  className = '',
  ...props
}, ref) {
  const inputId = id || name;
  const currentLength = typeof value === 'string' ? value.length : 0;

  return (
    <div className={`form-group ${className}`}>
      {label && (
        <div className="form-label">
          <span>
            {label} {required && <span style={{ color: 'var(--color-danger)' }}>*</span>}
          </span>
          {maxLength && (
            <span className="form-label-optional">
              {currentLength}/{maxLength}
            </span>
          )}
        </div>
      )}

      <textarea
        ref={ref}
        id={inputId}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        required={required}
        className={`form-textarea ${error ? 'error' : ''}`}
        {...props}
      />

      {error && <span className="form-error">{error}</span>}
      {hint && !error && <span className="form-hint">{hint}</span>}
    </div>
  );
});

export default Textarea;
