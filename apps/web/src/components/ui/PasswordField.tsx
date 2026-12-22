'use client';

import { useState, type InputHTMLAttributes } from 'react';
import { Icon } from '@/components/Icon';
import { controlCls, labelCls } from '@/components/ui/Field';

/** A password box with an eye button that shows or hides what was typed. */
export function PasswordField({
  label,
  id,
  required,
  ...props
}: { label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  const action = shown ? 'Hide password' : 'Show password';

  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label} {required ? <span className="text-maroon-600">*</span> : null}
      </label>
      <div className="relative">
        <input
          {...props}
          id={id}
          required={required}
          type={shown ? 'text' : 'password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={`${controlCls} pr-12`}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={action}
          title={action}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-ink-muted hover:text-maroon-700"
        >
          <Icon name={shown ? 'eye-off' : 'eye'} size={19} />
        </button>
      </div>
    </div>
  );
}
