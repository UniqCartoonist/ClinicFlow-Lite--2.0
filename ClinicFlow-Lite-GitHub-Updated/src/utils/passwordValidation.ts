export interface PasswordStrengthChecks {
  minLengthMoreThan8: boolean;
  hasCapital: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
}

export function evaluatePasswordStrength(
  password: string,
  lang: 'EN' | 'FR' = 'EN'
): {
  isValid: boolean;
  checks: PasswordStrengthChecks;
  errorMessage: string | null;
} {
  const checks: PasswordStrengthChecks = {
    minLengthMoreThan8: password.length > 8,
    hasCapital: /[A-Z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecialChar: /[^A-Za-z0-9]/.test(password),
  };

  const isValid =
    checks.minLengthMoreThan8 &&
    checks.hasCapital &&
    checks.hasNumber &&
    checks.hasSpecialChar;

  let errorMessage: string | null = null;
  if (!isValid) {
    if (lang === 'FR') {
      const missing: string[] = [];
      if (!checks.minLengthMoreThan8) missing.push('plus de 8 caractères (9+ caractères)');
      if (!checks.hasCapital) missing.push('au moins une majuscule');
      if (!checks.hasNumber) missing.push('au moins un chiffre');
      if (!checks.hasSpecialChar) missing.push('au moins un caractère spécial');
      errorMessage = `Le mot de passe doit contenir ${missing.join(', ')}.`;
    } else {
      const missing: string[] = [];
      if (!checks.minLengthMoreThan8) missing.push('more than 8 characters (9+ characters)');
      if (!checks.hasCapital) missing.push('at least one capital letter');
      if (!checks.hasNumber) missing.push('at least one number');
      if (!checks.hasSpecialChar) missing.push('at least one special character');
      errorMessage = `Password must contain ${missing.join(', ')}.`;
    }
  }

  return { isValid, checks, errorMessage };
}
