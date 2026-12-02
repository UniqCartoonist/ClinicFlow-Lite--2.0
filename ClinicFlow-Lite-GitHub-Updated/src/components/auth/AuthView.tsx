import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  AlertCircle,
  Laptop,
  Trash2,
  Globe,
  Stethoscope,
  ShieldCheck,
  User,
  Clock,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { AuthBrandingPanel } from './AuthBrandingPanel';
import { BrandLogo } from '../common/BrandLogo';
import { PasswordStrengthChecklist } from '../common/PasswordStrengthChecklist';
import { evaluatePasswordStrength } from '../../utils/passwordValidation';
import { GooglePlaceProfile, UserRole } from '../../types/clinic';
import { translateTerm } from '../../i18n/translations';
import { ClinicAddressFinder } from '../common/ClinicAddressFinder';

interface AuthViewProps {
  initialMode?: 'login' | 'signup' | 'success';
  onClose?: () => void;
  isModal?: boolean;
}

const isAtLeast18 = (dobStr: string): boolean => {
  if (!dobStr) return false;
  const dob = new Date(dobStr + 'T00:00:00');
  if (Number.isNaN(dob.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 18;
};

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  onClose,
  isModal = false,
}) => {
  const {
    loginUser,
    signupUser,
    registerClinicAdmin,
    registerNewClinicAdmin,
    clinics,
    activeClinic,
    siteConfig,
    language,
    setLanguage,
    t,
    recognizedAccounts,
    connectWithProviderEmail,
    removeRecognizedAccount,
    setAuthView,
    authNotice,
    clearAuthNotice,
    isAuthenticated,
    goToHomeOrDashboard,
  } = useClinic();

  const [portalRole, setPortalRole] = useState<UserRole>('patient');
  const [mode, setMode] = useState<'login' | 'signup' | 'success'>(initialMode);
  const [showPassword, setShowPassword] = useState(false);

  // Patient / shared auth fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [password, setPassword] = useState('');
  const [birthDate, setBirthDate] = useState('1995-03-23');
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  // Healthcare Professional Sign-Up fields (no age field — DOB verifies 18+)
  const [doctorId, setDoctorId] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffDob, setStaffDob] = useState('1989-06-14');
  const [specialty, setSpecialty] = useState('ENT');
  const [staffTitle, setStaffTitle] = useState('Attending Physician');
  const [selectedClinicId, setSelectedClinicId] = useState(clinics[0]?.id || 'clinic-main');
  const [assignedRoom, setAssignedRoom] = useState(clinics[0]?.rooms[0] || 'Room 1');
  const [yearsExperience, setYearsExperience] = useState('10');
  const [signupVerificationClinicEmail, setSignupVerificationClinicEmail] = useState<string>('');

  // Clinic Administrator Registration fields
  const [adminRegMode, setAdminRegMode] = useState<'existing' | 'new-clinic'>('existing');
  const [adminNewClinicPlace, setAdminNewClinicPlace] = useState<GooglePlaceProfile | null>(null);
  const [adminNewClinicName, setAdminNewClinicName] = useState('');
  const [adminNewClinicHours, setAdminNewClinicHours] = useState('Mon to Fri • 8:00 AM – 5:00 PM');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPosition, setAdminPosition] = useState('Clinic Manager');
  const [adminCustomPosition, setAdminCustomPosition] = useState('');
  const [adminClinicId, setAdminClinicId] = useState(clinics[0]?.id || 'clinic-main');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  // Google / Microsoft / Apple Connect Modal state
  const [providerModal, setProviderModal] = useState<'google' | 'microsoft' | 'apple' | null>(null);
  const [providerEmail, setProviderEmail] = useState('');
  const [providerRemember, setProviderRemember] = useState(true);
  const [providerError, setProviderError] = useState<string | null>(null);

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const selectedClinicObj = clinics.find((c) => c.id === selectedClinicId) || clinics[0];

  const switchPortalRole = (nextRole: UserRole) => {
    setPortalRole(nextRole);
    setMode('login');
    setLoginError(null);
    setSignupError(null);
    setProviderModal(null);
    setEmail('');
    setPassword('');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const res = await loginUser(email.trim(), portalRole, password, false);
    if (!res.ok) {
      if (portalRole === 'admin') {
        setLoginError(
          res.error
            ? translateTerm(res.error, language)
            : tr(
                'Invalid Admin email or password. Please check your credentials and try again.',
                'Courriel ou mot de passe administrateur invalide. Veuillez vérifier vos identifiants.'
              )
        );
      } else if (portalRole === 'doctor') {
        setLoginError(res.error ? translateTerm(res.error, language) : t.auth.staffPortal.invalidStaffCredentials);
      } else {
        setLoginError(res.error ? translateTerm(res.error, language) : t.auth.invalidCredentials);
      }
      return;
    }
    if (onClose) onClose();
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError(null);

    if (portalRole === 'admin') {
      const resolvedPosition =
        adminPosition === '__other__' ? adminCustomPosition.trim() : adminPosition.trim();
      if (!adminFullName.trim() || !adminEmail.trim() || !resolvedPosition || !adminPassword.trim()) {
        setSignupError(
          tr(
            'Please provide your full name, email address, position within the clinic, and password.',
            'Veuillez fournir votre nom complet, courriel, poste dans la clinique et mot de passe.'
          )
        );
        return;
      }
      if (adminRegMode === 'existing' && !adminClinicId) {
        setSignupError(
          tr(
            'Please select a ClinicFlow-registered clinic to manage.',
            'Veuillez sélectionner une clinique enregistrée sur ClinicFlow.'
          )
        );
        return;
      }
      if (adminRegMode === 'new-clinic' && (!adminNewClinicPlace || !adminNewClinicPlace.hasListedPhone)) {
        setSignupError(
          tr(
            'To sign up a new clinic, please look up and select a clinic address on Google Maps that has a publicly listed telephone number.',
            'Pour inscrire une nouvelle clinique, veuillez sélectionner sur Google Maps une adresse ayant un numéro de téléphone public.'
          )
        );
        return;
      }
      const adminPwdCheck = evaluatePasswordStrength(adminPassword, language);
      if (!adminPwdCheck.isValid) {
        setSignupError(adminPwdCheck.errorMessage);
        return;
      }
      setAdminSubmitting(true);
      try {
        const res =
          adminRegMode === 'new-clinic' && adminNewClinicPlace
            ? await registerNewClinicAdmin({
                fullName: adminFullName.trim(),
                email: adminEmail.trim(),
                position: resolvedPosition,
                password: adminPassword,
                placeId: adminNewClinicPlace.placeId,
                clinicName: adminNewClinicName.trim() || adminNewClinicPlace.name,
                hours: adminNewClinicHours.trim() || adminNewClinicPlace.hours,
              })
            : await registerClinicAdmin({
                fullName: adminFullName.trim(),
                email: adminEmail.trim(),
                position: resolvedPosition,
                clinicId: adminClinicId,
                password: adminPassword,
              });
        if (!res.ok) {
          setSignupError(
            res.error
              ? translateTerm(res.error, language)
              : tr('Could not submit administrator registration.', 'Impossible de soumettre l’inscription administrateur.')
          );
          return;
        }
        if (onClose) onClose();
      } finally {
        setAdminSubmitting(false);
      }
      return;
    }

    if (portalRole === 'doctor') {
      if (!isAtLeast18(staffDob)) {
        setSignupError(
          tr(
            'You must be 18 years or older to create a staff account.',
            'Vous devez avoir 18 ans ou plus pour créer un compte personnel.'
          )
        );
        return;
      }
      const staffPwdCheck = evaluatePasswordStrength(password, language);
      if (!staffPwdCheck.isValid) {
        setSignupError(staffPwdCheck.errorMessage);
        return;
      }
      const clinicObj = clinics.find((c) => c.id === selectedClinicId) || clinics[0];
      setSignupVerificationClinicEmail(clinicObj.adminEmail);
      const res = await signupUser({
        email: email.trim(),
        phone: phone.trim() ? `+1 ${phone.trim()}` : '',
        smsOptIn: Boolean(phone.trim()),
        password,
        dateOfBirth: staffDob,
        role: 'doctor',
        name: staffName.trim(),
        doctorId: doctorId.trim().toUpperCase(),
        specialty,
        staffTitle,
        clinicId: clinicObj.id,
        clinicName: clinicObj.name,
        assignedRoom,
        yearsExperience: Number(yearsExperience) || 5,
      });
      if (!res.ok) {
        setSignupError(
          res.error
            ? translateTerm(res.error, language)
            : tr(
                'Could not submit staff verification request.',
                'Impossible d’envoyer la demande de vérification.'
              )
        );
        return;
      }
      setMode('success');
      return;
    }

    // Patient signup: verify strong password & 18+
    const patientPwdCheck = evaluatePasswordStrength(password, language);
    if (!patientPwdCheck.isValid) {
      setSignupError(patientPwdCheck.errorMessage);
      return;
    }
    if (!isAtLeast18(birthDate)) {
      setSignupError(
        tr(
          'You must be 18 years or older to register as a patient.',
          'Vous devez avoir 18 ans ou plus pour vous inscrire comme patient.'
        )
      );
      return;
    }

    const res = await signupUser({
      name: fullName.trim() || undefined,
      email: email.trim(),
      phone: phone.trim() ? `+1 ${phone.trim()}` : '',
      smsOptIn: smsOptIn && Boolean(phone.trim()),
      password,
      dateOfBirth: birthDate,
      role: 'patient',
    });
    if (!res.ok) {
      setSignupError(
        res.error
          ? translateTerm(res.error, language)
          : tr('Could not create patient account.', 'Impossible de créer le compte patient.')
      );
      return;
    }
    setMode('success');
  };

  const openProviderPrompt = async (provider: 'google' | 'microsoft' | 'apple') => {
    setProviderModal(provider);
    setProviderEmail('');
    setProviderError(null);
    setProviderRemember(true);

    try {
      if ('credentials' in navigator && typeof navigator.credentials?.get === 'function') {
        const cred = await navigator.credentials.get({
          mediation: 'silent',
        });
        if (cred && 'id' in cred && typeof cred.id === 'string' && cred.id.includes('@')) {
          setProviderEmail(cred.id);
        }
      }
    } catch {
      // Browser does not allow silent credential retrieval
    }
  };

  const handleProviderEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerModal) return;
    const trimmed = providerEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setProviderError(
        providerModal === 'google'
          ? t.auth.providerModal.invalidGmailError
          : t.auth.providerModal.invalidEmailError
      );
      return;
    }
    const res = await connectWithProviderEmail(providerModal, trimmed, providerRemember, portalRole);
    if (!res.ok) {
      setProviderError(
        res.error
          ? translateTerm(res.error, language)
          : tr('Could not sign in with that account.', 'Impossible de se connecter avec ce compte.')
      );
      return;
    }
    setProviderModal(null);
    if (onClose) onClose();
  };

  const handleSelectRecognizedAccount = async (accountEmail: string) => {
    if (!providerModal) return;
    const res = await connectWithProviderEmail(providerModal, accountEmail, true, portalRole);
    if (!res.ok) {
      setProviderError(
        res.error
          ? translateTerm(res.error, language)
          : tr('Could not sign in with that account.', 'Impossible de se connecter avec ce compte.')
      );
      return;
    }
    setProviderModal(null);
    if (onClose) onClose();
  };

  const handleLogoClick = () => {
    setProviderModal(null);
    setForgotPasswordOpen(false);
    setLoginError(null);
    setSignupError(null);
    if (isAuthenticated) {
      if (onClose) onClose();
      goToHomeOrDashboard();
      return;
    }
    setPortalRole('patient');
    setMode('login');
  };

  const matchingRecognizedAccounts = providerModal
    ? recognizedAccounts.filter((acc) => acc.provider === providerModal)
    : [];

  return (
    <div
      className={`relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 grid grid-cols-1 md:grid-cols-2 ${
        isModal ? 'max-h-[90vh]' : ''
      }`}
    >
      {/* Left Column: Branding */}
      <div className="hidden md:block">
        <AuthBrandingPanel showBrandName={mode === 'login'} onLogoClick={handleLogoClick} />
      </div>

      {/* Right Column: Forms */}
      <div className="p-5 sm:p-8 flex flex-col overflow-y-auto max-h-[88vh]">
        {/* Top-right Language Switcher (EN / FR only) + optional modal close */}
        <div className="flex items-center justify-between md:justify-end gap-3 mb-5 shrink-0">
          <div className="md:hidden">
            <BrandLogo
              variant="mobile"
              language={language}
              alt={siteConfig.clinicBrandName}
              clinicLogo={siteConfig.clinicLogo || activeClinic?.clinicLogo}
              clinicName={activeClinic?.name}
              onClick={handleLogoClick}
              title={tr('Return to Home Screen', "Retour à l'accueil")}
            />
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
              <Globe className="w-3.5 h-3.5 text-slate-400 mx-1.5" />
              <button
                type="button"
                onClick={() => setLanguage('EN')}
                className={`px-2.5 py-1 rounded-md transition ${
                  language === 'EN'
                    ? 'bg-[var(--cf-primary)] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('FR')}
                className={`px-2.5 py-1 rounded-md transition ${
                  language === 'FR'
                    ? 'bg-[var(--cf-primary)] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                FR
              </button>
            </div>

            {onClose && (
              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        <div className="my-auto w-full">
        {/* Strict 3-Role Portal Selector */}
        {mode !== 'success' && (
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-5 text-[11px] sm:text-xs font-bold">
            <button
              type="button"
              onClick={() => switchPortalRole('patient')}
              className={`min-h-[44px] py-2 px-1.5 sm:px-2 rounded-lg flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 leading-tight transition whitespace-nowrap ${
                portalRole === 'patient'
                  ? 'bg-white text-[var(--cf-primary)] shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Patient', 'Patient')}</span>
            </button>
            <button
              type="button"
              onClick={() => switchPortalRole('doctor')}
              className={`min-h-[44px] py-2 px-1.5 sm:px-2 rounded-lg flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 leading-tight transition whitespace-nowrap ${
                portalRole === 'doctor'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Staff / Desk', 'Personnel / Accueil')}</span>
            </button>
            <button
              type="button"
              onClick={() => switchPortalRole('admin')}
              className={`min-h-[44px] py-2 px-1.5 sm:px-2 rounded-lg flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 leading-tight transition whitespace-nowrap ${
                portalRole === 'admin'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Admin', 'Admin')}</span>
            </button>
          </div>
        )}

        {/* ==================== LOGIN MODE ==================== */}
        {mode === 'login' && (
          <div>
            <div className="text-center mb-4">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {portalRole === 'admin'
                  ? tr('Clinic Admin Sign In', 'Connexion Admin clinique')
                  : portalRole === 'doctor'
                  ? t.auth.staffPortal.staffLoginTitle
                  : t.auth.welcomeBack}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {portalRole === 'admin' ? (
                  <>
                    {tr('Applying as a clinic administrator?', 'Vous postulez comme administrateur de clinique ?')}{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setLoginError(null);
                        setMode('signup');
                      }}
                      className="font-bold text-slate-900 hover:underline"
                    >
                      {tr('Register for Verification', 'S’inscrire pour vérification')}
                    </button>
                  </>
                ) : portalRole === 'doctor' ? (
                  <>
                    {t.auth.staffPortal.newStaffPrompt}{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setLoginError(null);
                        setMode('signup');
                      }}
                      className="font-bold text-blue-600 hover:underline"
                    >
                      {t.auth.staffPortal.signUpAsStaff}
                    </button>
                  </>
                ) : (
                  <>
                    {t.auth.newToClinic}{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setLoginError(null);
                        setMode('signup');
                      }}
                      className="font-bold text-[var(--cf-primary)] hover:underline"
                    >
                      {t.auth.signUp}
                    </button>
                  </>
                )}
              </p>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {authNotice && !loginError && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{authNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={clearAuthNotice}
                    className="text-amber-600 hover:text-amber-800 p-0.5 shrink-0"
                    aria-label={t.common.close}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {loginError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {portalRole === 'doctor'
                    ? t.auth.staffPortal.emailOrDoctorId
                    : t.auth.emailAddress}
                </label>
                <input
                  type={portalRole === 'doctor' ? 'text' : 'email'}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (loginError) setLoginError(null);
                  }}
                  placeholder={
                    portalRole === 'admin'
                      ? 'admin@yourclinic.com'
                      : portalRole === 'doctor'
                      ? t.auth.staffPortal.emailOrDoctorIdPlaceholder
                      : 'you@example.com'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)] focus:border-transparent transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.auth.yourPassword}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder={t.auth.passwordPlaceholder}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)] focus:border-transparent pr-10 transition"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600 min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[var(--cf-primary)]"
                  />
                  <span>{t.auth.rememberMe}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setForgotPasswordOpen(true)}
                  className="font-medium text-[var(--cf-primary)] hover:underline py-1"
                >
                  {t.auth.forgotPassword}
                </button>
              </div>

              <button
                type="submit"
                className={`w-full py-2.5 px-4 text-white text-sm font-bold rounded-lg shadow-sm transition active:scale-[0.99] ${
                  portalRole === 'admin'
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : portalRole === 'doctor'
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)]'
                }`}
              >
                {t.auth.logIn}
              </button>
            </form>

            {/* Social Logins (Patient only — Staff & Admin require explicit credentials) */}
            {portalRole === 'patient' && (
              <div className="mt-5">
                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-slate-200"></div>
                  <span className="shrink mx-4 text-xs text-slate-400">{t.auth.orLogInWith}</span>
                  <div className="flex-grow border-t border-slate-200"></div>
                </div>

                <div className="flex items-center justify-center gap-3 mt-2.5">
                  <button
                    type="button"
                    onClick={() => openProviderPrompt('google')}
                    className="flex-1 flex items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
                    title={t.auth.googleTitle}
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.5 1 3.7 3.6 1.9 7.4l3.7 2.9C6.5 7.4 9 5 12 5z" />
                      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.7-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z" />
                      <path fill="#FBBC05" d="M5.6 14.7c-.2-.7-.4-1.5-.4-2.7 0-1.1.2-1.9.4-2.7L1.9 6.4C.7 8.8 0 10.4 0 12s.7 3.2 1.9 5.6l3.7-2.9z" />
                      <path fill="#34A853" d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.8-2.5 1.2-4.3 1.2-3 0-5.5-2.4-6.4-5.3L1.9 16C3.7 19.8 7.5 23 12 23z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => openProviderPrompt('microsoft')}
                    className="flex-1 flex items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
                    title={t.auth.microsoftTitle}
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
                      <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
                      <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
                      <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => openProviderPrompt('apple')}
                    className="flex-1 flex items-center justify-center p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
                    title={t.auth.appleTitle}
                  >
                    <svg className="w-4 h-4 text-black fill-current" viewBox="0 0 24 24">
                      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.38c.62-.75 1.04-1.8 0.93-2.85-.9.04-1.98.6-2.61 1.34-.56.64-1.04 1.7-0.92 2.73 1 .08 2.01-.52 2.6-1.22z" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== SIGNUP MODE: PATIENT ==================== */}
        {mode === 'signup' && portalRole === 'patient' && (
          <div>
            <div className="text-center mb-4">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {t.auth.heyThere}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {t.auth.alreadyKnow}{' '}
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="font-bold text-[var(--cf-primary)] hover:underline"
                >
                  {t.auth.logIn}
                </button>
              </p>
            </div>

            <form onSubmit={handleSignupSubmit} className="space-y-3">
              {signupError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{signupError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {tr('Full Name', 'Nom complet')}
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.auth.emailAddress}
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={tr('patient@gmail.com', 'patient@exemple.com')}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {tr('Phone Number', 'Numéro de téléphone')}{' '}
                  <span className="text-slate-400 font-normal">
                    {tr('(Optional — for SMS alerts)', '(Optionnel — pour alertes SMS)')}
                  </span>
                </label>
                <div className="flex rounded-lg border border-slate-300 overflow-hidden focus-within:ring-2 focus-within:ring-[var(--cf-primary)]">
                  <div className="flex items-center gap-1 px-3 bg-slate-50 border-r border-slate-300 text-xs font-medium text-slate-700">
                    <span>+1</span>
                  </div>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={tr('Optional mobile number', 'Numéro cellulaire optionnel')}
                    className="flex-1 px-3 py-2 text-sm focus:outline-none"
                  />
                </div>
                {phone.trim() && (
                  <label className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smsOptIn}
                      onChange={(e) => setSmsOptIn(e.target.checked)}
                      className="w-3.5 h-3.5 rounded"
                    />
                    <span>
                      {tr(
                        'Send real-time SMS appointment & queue updates to this number',
                        'Envoyer les mises à jour de rendez-vous et de file par SMS à ce numéro'
                      )}
                    </span>
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.auth.yourPassword}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={tr(
                      'At least 9 chars, 1 capital, 1 number, 1 symbol',
                      'Au moins 9 car., 1 majuscule, 1 chiffre, 1 symbole'
                    )}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)] pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={tr('Toggle password visibility', 'Afficher ou masquer le mot de passe')}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthChecklist password={password} />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.auth.birthDate}{' '}
                  <span className="text-[11px] text-slate-500 font-normal">
                    {tr('(Required to confirm you are 18 or older)', '(Requis pour confirmer 18 ans et plus)')}
                  </span>
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => {
                    setBirthDate(e.target.value);
                    if (signupError) setSignupError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)]"
                  required
                />
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                <strong>{tr('What we collect:', 'Ce que nous recueillons :')}</strong>{' '}
                {translateTerm(siteConfig.privacyNotice, language)}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-sm font-bold rounded-lg shadow-sm transition active:scale-[0.99]"
              >
                {t.auth.signUpBtn}
              </button>
            </form>
          </div>
        )}

        {/* ==================== SIGNUP MODE: HEALTHCARE PROFESSIONAL ==================== */}
        {mode === 'signup' && portalRole === 'doctor' && (
          <div>
            <div className="mb-3">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                {t.auth.staffPortal.staffSignupTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {t.auth.staffPortal.staffSignupSubtitle}{' '}
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="font-bold text-blue-600 hover:underline"
                >
                  {t.auth.logIn}
                </button>
              </p>
            </div>

            <form onSubmit={handleSignupSubmit} className="space-y-2.5">
              {signupError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{signupError}</span>
                </div>
              )}

              {/* Choose Clinic via Google Maps + ClinicFlow Directory */}
              <div className="space-y-2">
                <label
                  htmlFor="staff-clinic-finder"
                  className="block text-[11px] font-semibold text-slate-700"
                >
                  {tr(
                    'Search & Select Your Clinic Facility (Google Maps)',
                    'Rechercher et sélectionner votre clinique (Google Maps)'
                  )}
                </label>
                <ClinicAddressFinder
                  mode="select-registered"
                  inputId="staff-clinic-finder"
                  accentColor="blue"
                  selectedClinicId={selectedClinicId}
                  onSelectRegisteredClinic={(c) => {
                    setSelectedClinicId(c.id);
                    if (c.rooms?.[0]) setAssignedRoom(c.rooms[0]);
                  }}
                />
                <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-[11px] text-slate-700">
                  <p className="font-bold text-slate-900">
                    {tr('Selected Clinic:', 'Clinique sélectionnée :')}{' '}
                    {translateTerm(selectedClinicObj.name, language)}
                  </p>
                  <p className="text-slate-600">
                    {selectedClinicObj.address} · {selectedClinicObj.city}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {language === 'FR'
                      ? `La demande de vérification sera envoyée à l'administrateur de ${translateTerm(selectedClinicObj.name, language)} pour approbation.`
                      : `Verification request will be sent to the Administrator of ${selectedClinicObj.name} for approval.`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.doctorIdLabel}
                  </label>
                  <input
                    type="text"
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    placeholder={t.auth.staffPortal.doctorIdPlaceholder}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.fullNameLabel}
                  </label>
                  <input
                    type="text"
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder={t.auth.staffPortal.fullNamePlaceholder}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                    required
                  />
                </div>
              </div>

              {/* Date of Birth (Confirming 18+) & Years Experience — NO age field */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.dobLabel}{' '}
                    <span className="font-normal text-slate-400">
                      {tr('(18+ check)', '(vérif. 18+)')}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={staffDob}
                    onChange={(e) => setStaffDob(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm sm:text-xs rounded-lg border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.yearsExperienceLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={65}
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(e.target.value)}
                    className="w-full px-3 py-2 text-sm sm:text-xs rounded-lg border border-slate-300 font-mono"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.specialtyLabel}
                  </label>
                  <select
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    {t.auth.staffPortal.specialtyOptions
                      .filter((o) => o !== 'Diagnostic Laboratory')
                      .map((opt) => (
                        <option key={opt} value={opt}>
                          {translateTerm(opt, language)}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.assignedRoomLabel}
                  </label>
                  <select
                    value={assignedRoom}
                    onChange={(e) => setAssignedRoom(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    {(selectedClinicObj?.rooms || t.auth.staffPortal.roomOptions).map((rm) => (
                      <option key={rm} value={rm}>
                        {translateTerm(rm, language)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {t.auth.staffPortal.staffTitleLabel}
                </label>
                <select
                  value={staffTitle}
                  onChange={(e) => setStaffTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  {t.auth.staffPortal.titleOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {translateTerm(opt, language)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t.auth.staffPortal.workEmailLabel}
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.auth.staffPortal.workEmailPlaceholder}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {tr('Work Phone', 'Téléphone prof.')}{' '}
                    <span className="font-normal text-slate-400">
                      {tr('(Optional)', '(Optionnel)')}
                    </span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="343-088-9878"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {t.auth.yourPassword}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={tr(
                      'At least 9 chars, 1 capital, 1 number, 1 symbol',
                      'Au moins 9 car., 1 majuscule, 1 chiffre, 1 symbole'
                    )}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 pr-9"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={tr('Toggle password visibility', 'Afficher ou masquer le mot de passe')}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthChecklist password={password} />
              </div>

              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  {language === 'FR' ? (
                    <>
                      Les dossiers patients restent verrouillés tant que l'administrateur de{' '}
                      <strong>{translateTerm(selectedClinicObj.name, language)}</strong> n'a pas vérifié votre demande.
                    </>
                  ) : (
                    <>
                      Patient records remain locked until the Admin at <strong>{selectedClinicObj.name}</strong> verifies your request.
                    </>
                  )}
                </span>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm transition active:scale-[0.99] flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {tr(
                    'Submit Staff Verification Request',
                    'Soumettre la demande de vérification'
                  )}
                </span>
              </button>
            </form>
          </div>
        )}

        {/* ==================== SIGNUP MODE: CLINIC ADMINISTRATOR REGISTRATION ==================== */}
        {mode === 'signup' && portalRole === 'admin' && (
          <div>
            <div className="mb-3.5">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[var(--cf-primary)]" />
                <span>{tr('Clinic Administrator Registration', 'Inscription Administrateur de clinique')}</span>
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {tr(
                  'Requires official clinic phone verification and management authorization.',
                  'Nécessite la vérification par téléphone officiel de la clinique et la confirmation d’autorité.'
                )}{' '}
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="font-bold text-slate-900 hover:underline"
                >
                  {tr('Back to Admin Login', 'Retour à la connexion Admin')}
                </button>
              </p>
            </div>

            <form onSubmit={handleSignupSubmit} className="space-y-3 text-xs">
              {signupError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{signupError}</span>
                </div>
              )}

              {/* Toggle: Manage Existing ClinicFlow Clinic vs Sign Up Brand-New Clinic */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 font-bold text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setAdminRegMode('existing');
                    setSignupError(null);
                  }}
                  className={`py-2 px-2 rounded-lg transition ${
                    adminRegMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tr('Manage Existing Clinic', 'Gérer une clinique existante')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminRegMode('new-clinic');
                    setSignupError(null);
                  }}
                  className={`py-2 px-2 rounded-lg transition ${
                    adminRegMode === 'new-clinic'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tr('Sign Up a New Clinic', 'Inscrire une nouvelle clinique')}
                </button>
              </div>

              {adminRegMode === 'existing' ? (
                <div className="space-y-2">
                  <label
                    htmlFor="admin-existing-clinic-finder"
                    className="block font-semibold text-slate-700"
                  >
                    {tr('Look Up Registered Clinic to Manage', 'Rechercher une clinique enregistrée à gérer')}
                  </label>
                  <ClinicAddressFinder
                    mode="select-registered"
                    inputId="admin-existing-clinic-finder"
                    accentColor="slate"
                    selectedClinicId={adminClinicId}
                    onSelectRegisteredClinic={(c) => {
                      setAdminClinicId(c.id);
                      setSignupError(null);
                    }}
                    onRequestNewClinicSignup={(place) => {
                      setAdminRegMode('new-clinic');
                      setAdminNewClinicPlace(place);
                      setAdminNewClinicName(place.name);
                      if (place.hours) setAdminNewClinicHours(place.hours);
                      setSignupError(null);
                    }}
                  />
                  {(() => {
                    const chosen = clinics.find((c) => c.id === adminClinicId);
                    if (!chosen) return null;
                    return (
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                        <p className="font-bold text-slate-900">
                          {translateTerm(chosen.name, language)} — {chosen.city}
                        </p>
                        <p className="text-[11px] text-slate-600">{chosen.address}</p>
                        {chosen.phoneVerified && chosen.phone ? (
                          <p className="text-[11px] text-emerald-700 font-medium">
                            {tr(
                              'This clinic has a verified official line on file for automated call or text verification.',
                              'Cette clinique possède une ligne officielle vérifiée pour l’appel automatisé ou le SMS.'
                            )}
                          </p>
                        ) : (
                          <p className="text-[11px] text-amber-700 font-medium">
                            {tr(
                              'No verified official phone line on file — registration will route to manual verification.',
                              'Aucune ligne officielle vérifiée au dossier — l’inscription sera dirigée vers la vérification manuelle.'
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label
                      htmlFor="admin-new-clinic-finder"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      {tr(
                        'Search Clinic Address on Google Maps (Publicly Listed Phone Required)',
                        'Rechercher l’adresse sur Google Maps (Téléphone public requis)'
                      )}
                    </label>
                    <ClinicAddressFinder
                      mode="new-clinic"
                      inputId="admin-new-clinic-finder"
                      accentColor="slate"
                      selectedPlace={adminNewClinicPlace}
                      onSelectNewClinicPlace={(place) => {
                        setAdminNewClinicPlace(place);
                        if (place) {
                          setAdminNewClinicName(place.name);
                          if (place.hours) setAdminNewClinicHours(place.hours);
                        }
                        setSignupError(null);
                      }}
                    />
                  </div>
                  {adminNewClinicPlace && adminNewClinicPlace.hasListedPhone && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          {tr('Clinic Display Name', 'Nom affiché de la clinique')}
                        </label>
                        <input
                          type="text"
                          value={adminNewClinicName}
                          onChange={(e) => setAdminNewClinicName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          {tr('Clinic Hours', 'Heures d’ouverture')}
                        </label>
                        <input
                          type="text"
                          value={adminNewClinicHours}
                          onChange={(e) => setAdminNewClinicHours(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Full Name', 'Nom complet')}
                  </label>
                  <input
                    type="text"
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="Jordan Taylor"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Work Email Address', 'Courriel professionnel')}
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="j.taylor@yourclinic.org"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr('Position Within the Clinic', 'Poste dans la clinique')}
                </label>
                <select
                  value={adminPosition}
                  onChange={(e) => setAdminPosition(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="Clinic Manager">{tr('Clinic Manager', 'Gestionnaire de clinique')}</option>
                  <option value="Clinic Director">{tr('Clinic Director', 'Directeur / Directrice de clinique')}</option>
                  <option value="Practice Administrator">{tr('Practice Administrator', 'Administrateur / Administratrice')}</option>
                  <option value="Operations Lead">{tr('Operations Lead', 'Responsable des opérations')}</option>
                  <option value="Medical Office Supervisor">{tr('Medical Office Supervisor', 'Superviseur de cabinet médical')}</option>
                  <option value="__other__">{tr('Other Position...', 'Autre poste...')}</option>
                </select>
                {adminPosition === '__other__' && (
                  <input
                    type="text"
                    value={adminCustomPosition}
                    onChange={(e) => setAdminCustomPosition(e.target.value)}
                    placeholder={tr('Specify your clinic position', 'Précisez votre poste dans la clinique')}
                    className="mt-2 w-full px-3 py-2 rounded-lg border border-slate-300"
                    required
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.auth.yourPassword}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={tr(
                      'At least 9 chars, 1 capital, 1 number, 1 symbol',
                      'Au moins 9 car., 1 majuscule, 1 chiffre, 1 symbole'
                    )}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 pr-9"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={tr('Toggle password visibility', 'Afficher ou masquer le mot de passe')}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthChecklist password={adminPassword} />
              </div>

              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2 leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  {tr(
                    'Administrative privileges and patient records remain strictly locked until you verify the clinic’s official phone line and your authority is confirmed.',
                    'Les privilèges administratifs et dossiers patients restent strictement verrouillés jusqu’à la vérification de la ligne officielle de la clinique et la confirmation de votre autorité.'
                  )}
                </span>
              </div>

              <button
                type="submit"
                disabled={
                  adminSubmitting ||
                  (adminRegMode === 'new-clinic' && (!adminNewClinicPlace || !adminNewClinicPlace.hasListedPhone))
                }
                className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-lg transition flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {adminSubmitting
                    ? tr('Submitting Registration...', 'Envoi de l’inscription...')
                    : adminRegMode === 'new-clinic'
                    ? tr('Sign Up New Clinic & Continue to Verification', 'Inscrire la clinique et continuer')
                    : tr('Continue to Clinic Verification', 'Continuer vers la vérification')}
                </span>
              </button>
            </form>
          </div>
        )}

        {/* ==================== SUCCESS MODE ==================== */}
        {mode === 'success' && (
          <div className="text-center py-6">
            <div
              className={`w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center ${
                portalRole === 'doctor'
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {portalRole === 'doctor' ? (
                <Clock className="w-9 h-9" />
              ) : (
                <CheckCircle2 className="w-10 h-10" />
              )}
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 leading-snug">
              {portalRole === 'doctor'
                ? tr('Verification Sent to Clinic Admin', 'Vérification envoyée à l’admin')
                : t.auth.successTitle}
            </h2>
            {portalRole === 'doctor' ? (
              <p className="mt-2 text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                {language === 'FR' ? (
                  <>
                    Un avis de vérification a été envoyé à{' '}
                    <strong className="text-slate-900">
                      {signupVerificationClinicEmail || selectedClinicObj.adminEmail}
                    </strong>{' '}
                    pour <strong>{translateTerm(selectedClinicObj.name, language)}</strong>. Vous ne pouvez pas voir ni modifier les dossiers patients tant que votre administrateur n'a pas approuvé votre compte.
                  </>
                ) : (
                  <>
                    A verification notice has been sent to{' '}
                    <strong className="text-slate-900">
                      {signupVerificationClinicEmail || selectedClinicObj.adminEmail}
                    </strong>{' '}
                    for <strong>{selectedClinicObj.name}</strong>. You cannot view or edit patient records until your clinic admin approves your account.
                  </>
                )}
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-500 max-w-xs mx-auto">
                {tr(
                  'Your patient account is active. Everything starts clear—you can select a clinic whenever you book an appointment.',
                  'Votre compte patient est actif. Tout démarre à zéro — vous pourrez choisir une clinique lors de votre prochaine réservation.'
                )}
              </p>
            )}
            <div className="mt-7">
              <button
                type="button"
                onClick={async () => {
                  setMode('login');
                  if (email && !isAuthenticated) {
                    await loginUser(email, portalRole, undefined, true);
                  }
                  setAuthView(null);
                  if (onClose) onClose();
                }}
                className={`inline-flex items-center justify-center px-5 py-2.5 rounded-lg text-sm font-bold text-white shadow-sm transition ${
                  portalRole === 'doctor'
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)]'
                }`}
              >
                {portalRole === 'doctor'
                  ? tr('Continue to Staff Portal', 'Continuer vers le portail personnel')
                  : tr('Enter Patient Portal', 'Accéder au portail patient')}
              </button>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Google / Microsoft / Apple Device Account Recognizer & Email Prompt Modal (Patient only) */}
      {providerModal && portalRole === 'patient' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 relative">
            <button
              type="button"
              onClick={() => setProviderModal(null)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                <Laptop className="w-5 h-5 text-[var(--cf-primary)]" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {providerModal === 'google'
                    ? t.auth.providerModal.googleHeading
                    : providerModal === 'microsoft'
                    ? t.auth.providerModal.microsoftHeading
                    : t.auth.providerModal.appleHeading}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {providerModal === 'google'
                    ? t.auth.providerModal.googleSubheading
                    : providerModal === 'microsoft'
                    ? t.auth.providerModal.microsoftSubheading
                    : t.auth.providerModal.appleSubheading}
                </p>
              </div>
            </div>

            {matchingRecognizedAccounts.length > 0 && (
              <div className="mb-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  <Laptop className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                  <span>{t.auth.providerModal.recognizedOnComputer}</span>
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {matchingRecognizedAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 hover:border-[var(--cf-primary)] hover:bg-[var(--cf-primary-light)]/50 transition group"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectRecognizedAccount(acc.email)}
                        className="flex items-center gap-3 flex-1 text-left min-w-0"
                      >
                        <div className="w-8 h-8 rounded-full bg-[var(--cf-primary)] text-white flex items-center justify-center font-bold text-xs shrink-0">
                          {acc.displayName
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .substring(0, 2)
                            .toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {acc.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{acc.email}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecognizedAccount(acc.email, acc.provider)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded transition"
                        title={t.auth.providerModal.removeSaved}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleProviderEmailSubmit} className="space-y-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {providerModal === 'google'
                    ? t.auth.providerModal.orUseAnotherGmail
                    : providerModal === 'microsoft'
                    ? t.auth.providerModal.orUseAnotherMicrosoft
                    : t.auth.providerModal.orUseAnotherApple}
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={providerEmail}
                  onChange={(e) => {
                    setProviderEmail(e.target.value);
                    if (providerError) setProviderError(null);
                  }}
                  placeholder={t.auth.emailPlaceholder}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)]"
                  required
                />
                {providerError && (
                  <p className="text-[11px] text-rose-600 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{providerError}</span>
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={providerRemember}
                  onChange={(e) => setProviderRemember(e.target.checked)}
                  className="w-4 h-4 rounded text-[var(--cf-primary)] border-slate-300"
                />
                <span>{t.auth.providerModal.rememberAccount}</span>
              </label>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProviderModal(null)}
                  className="flex-1 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 px-3 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition"
                >
                  {providerModal === 'google'
                    ? t.auth.providerModal.continueWithGoogle
                    : providerModal === 'microsoft'
                    ? t.auth.providerModal.continueWithMicrosoft
                    : t.auth.providerModal.continueWithApple}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Forgot Password Mini-Modal */}
      {forgotPasswordOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{t.auth.resetPassword}</h3>
            {resetSent ? (
              <div className="text-sm text-slate-600">
                <p>{t.auth.resetSentMsg}</p>
                <button
                  onClick={() => {
                    setForgotPasswordOpen(false);
                    setResetSent(false);
                  }}
                  className="mt-4 w-full py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg"
                >
                  {t.common.done}
                </button>
              </div>
            ) : (
              <div>
                <p className="text-xs text-slate-500 mb-3">{t.auth.resetPrompt}</p>
                <input
                  type="email"
                  defaultValue={email}
                  placeholder={t.auth.emailPlaceholder}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 mb-3"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => setForgotPasswordOpen(false)}
                    className="flex-1 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    onClick={() => setResetSent(true)}
                    className="flex-1 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg"
                  >
                    {t.auth.sendLink}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
