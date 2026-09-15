import React, { forwardRef } from 'react';

const Select = forwardRef(function Select({
  label,
  id,
  name,
  value,
  onChange,
  options = [],
  placeholder = '-- Select an option --',
  error = null,
  hint = null,
  optional = false,
  required = false,
  disabled = false,
  className = '',
  ...props
}, ref) {
  const selectId = id || name;

  return (
    <div className={`form-group ${className}`}>
      {label && (
        <label htmlFor={selectId} className="form-label">
          <span>
            {label} {required && <span style={{ color: 'var(--color-danger)' }}>*</span>}
          </span>
          {optional && <span className="form-label-optional">(Optional)</span>}
        </label>
      )}

      <select
        ref={ref}
        id={selectId}
        name={name}
        value={value}
        onChange={onChange}
        disabled={disabled}
        required={required}
        className={`form-select ${error ? 'error' : ''}`}
        {...props}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value ?? opt.id} value={opt.value ?? opt.id}>
            {opt.label || opt.name}
          </option>
        ))}
      </select>

      {error && <span className="form-error">{error}</span>}
      {hint && !error && <span className="form-hint">{hint}</span>}
    </div>
  );
});

export default Select;
