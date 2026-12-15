import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

import type { Language } from '../types/nexus';

export interface PasswordInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  showStrength?: boolean;
  language?: Language | string;
  ariaLabel?: string;
  dataTestId?: string;
}

export function evaluatePasswordStrength(password: string): {
  score: 1 | 2 | 3;
  labelFr: string;
  labelEn: string;
  barClass: string;
  textClass: string;
} {
  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[A-Za-z]/.test(password) && /[0-9]/.test(password)) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  if (points >= 4) {
    return {
      score: 3,
      labelFr: 'Fort',
      labelEn: 'Strong',
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (points >= 2 && password.length >= 8) {
    return {
      score: 2,
      labelFr: 'Moyen',
      labelEn: 'Medium',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-600 dark:text-amber-400',
    };
  }
  return {
    score: 1,
    labelFr: 'Faible',
    labelEn: 'Weak',
    barClass: 'bg-rose-500',
    textClass: 'text-rose-600 dark:text-rose-400',
  };
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
  disabled,
  className = '',
  showStrength = false,
  language = 'fr',
  ariaLabel,
  dataTestId,
}) => {
  const [visible, setVisible] = useState(false);
  const strength = showStrength && value.length > 0 ? evaluatePasswordStrength(value) : null;
  const toggleLabel = visible
    ? language === 'fr'
      ? 'Masquer le mot de passe'
      : 'Hide password'
    : language === 'fr'
      ? 'Afficher le mot de passe'
      : 'Show password';

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          data-testid={dataTestId}
          className={`w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] ps-3 pe-10 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${className}`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={toggleLabel}
          aria-pressed={visible}
          className="absolute inset-y-0 end-0 flex items-center px-2.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-e-md"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {strength && (
        <div className="space-y-1" aria-live="polite">
          <div className="grid grid-cols-3 gap-1">
            {[1, 2, 3].map((step) => (
              <div
                key={step}
                className={`h-1 rounded-full transition-colors ${
                  step <= strength.score
                    ? strength.barClass
                    : 'bg-slate-200 dark:bg-slate-800'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'fr' ? 'Robustesse' : 'Strength'}
            </span>
            <span className={`font-semibold ${strength.textClass}`}>
              {language === 'fr' ? strength.labelFr : strength.labelEn}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
