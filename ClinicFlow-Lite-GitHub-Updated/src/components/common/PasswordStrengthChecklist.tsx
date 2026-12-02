import React from 'react';
import { Check, Circle } from 'lucide-react';
import { evaluatePasswordStrength } from '../../utils/passwordValidation';
import { useClinic } from '../../context/ClinicContext';

interface PasswordStrengthChecklistProps {
  password: string;
}

export const PasswordStrengthChecklist: React.FC<PasswordStrengthChecklistProps> = ({
  password,
}) => {
  const { language } = useClinic();
  const { checks } = evaluatePasswordStrength(password, language);

  const items =
    language === 'FR'
      ? [
          { label: 'Plus de 8 caractères (9+)', ok: checks.minLengthMoreThan8 },
          { label: 'Une majuscule (A–Z)', ok: checks.hasCapital },
          { label: 'Un chiffre (0–9)', ok: checks.hasNumber },
          { label: 'Un caractère spécial (!@#$...)', ok: checks.hasSpecialChar },
        ]
      : [
          { label: 'More than 8 characters (9+)', ok: checks.minLengthMoreThan8 },
          { label: 'One capital letter (A–Z)', ok: checks.hasCapital },
          { label: 'One number (0–9)', ok: checks.hasNumber },
          { label: 'One special character (!@#$...)', ok: checks.hasSpecialChar },
        ];

  return (
    <div className="mt-1.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
      {items.map((item) => (
        <div
          key={item.label}
          className={`flex items-center gap-1.5 font-medium transition-colors ${
            item.ok
              ? 'text-emerald-700'
              : password.length > 0
              ? 'text-slate-600'
              : 'text-slate-400'
          }`}
        >
          {item.ok ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Circle className="w-3 h-3 text-slate-300 shrink-0" />
          )}
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
};
