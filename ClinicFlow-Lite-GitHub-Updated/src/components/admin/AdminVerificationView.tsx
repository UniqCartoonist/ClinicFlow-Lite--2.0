import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  PhoneCall,
  MessageSquare,
  Lock,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  LogOut,
  FileCheck2,
  KeyRound,
  Building2,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { AdminVerificationChannel } from '../../types/clinic';
import { translateTerm } from '../../i18n/translations';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';

const formatCountdown = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const AdminVerificationView: React.FC = () => {
  const {
    language,
    currentUser,
    clinics,
    siteConfig,
    adminVerificationStatus,
    refreshAdminVerificationStatus,
    sendAdminVerificationCode,
    verifyAdminPhoneCode,
    submitManualAdminVerification,
    approveAdminVerification,
    logout,
  } = useClinic();

  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [channel, setChannel] = useState<AdminVerificationChannel>('call');
  const [otpInput, setOtpInput] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Manual verification fields
  const [manualReason, setManualReason] = useState('');
  const [manualContactNotes, setManualContactNotes] = useState('');
  const [submittingManual, setSubmittingManual] = useState(false);

  // Optional ClinicFlow Personnel key confirmation
  const [showPersonnelPanel, setShowPersonnelPanel] = useState(false);
  const [authorityKey, setAuthorityKey] = useState('');
  const [submittingAuthority, setSubmittingAuthority] = useState(false);

  // Collapsible server setup instructions
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Live 1-second tick for expiration and 60s cooldown countdowns
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [localCooldownUntilMs, setLocalCooldownUntilMs] = useState<number>(0);

  useEffect(() => {
    void refreshAdminVerificationStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const req = adminVerificationStatus?.request || null;
  const clinic =
    clinics.find((c) => c.id === (req?.clinicId || currentUser.clinicId)) || clinics[0];

  const stage =
    req?.stage ||
    currentUser.adminVerificationStage ||
    (currentUser.verificationStatus === 'rejected'
      ? 'rejected'
      : clinic?.phoneVerified && clinic?.phone
      ? 'phone-pending'
      : 'manual-pending');

  const clinicHasVerifiedPhone =
    adminVerificationStatus !== null
      ? adminVerificationStatus.clinicHasVerifiedPhone
      : Boolean(clinic?.phoneVerified && clinic?.phone);

  const officialPhoneLocked =
    adminVerificationStatus?.officialPhoneLocked ||
    req?.officialPhoneNumber ||
    (clinicHasVerifiedPhone ? clinic?.phone || '' : '');

  const verifiedPhoneSource =
    adminVerificationStatus?.verifiedPhoneSource || clinic?.verifiedPhoneSource;

  const activeChallenge = adminVerificationStatus?.activeChallenge || null;
  const challengeRemainingSeconds = activeChallenge
    ? Math.max(0, Math.floor((Date.parse(activeChallenge.expiresAt) - nowMs) / 1000))
    : 0;
  const challengeExpired = Boolean(activeChallenge && challengeRemainingSeconds === 0);

  const serverCooldownRemaining = (() => {
    if (!adminVerificationStatus) return 0;
    if (req?.lastCodeSentAt) {
      const elapsed = Math.floor((nowMs - Date.parse(req.lastCodeSentAt)) / 1000);
      return Math.max(0, 60 - elapsed);
    }
    return adminVerificationStatus.cooldownSecondsRemaining || 0;
  })();

  const cooldownRemaining = Math.max(
    serverCooldownRemaining,
    Math.max(0, Math.ceil((localCooldownUntilMs - nowMs) / 1000))
  );

  const providers = adminVerificationStatus?.providers;
  const selectedChannelConfigured =
    channel === 'call'
      ? providers?.voiceConfigured ?? false
      : providers?.smsConfigured ?? false;

  const handleDispatchCode = async (overrideChannel?: AdminVerificationChannel) => {
    const targetChannel = overrideChannel || channel;
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSendingCode(true);
    try {
      const res = await sendAdminVerificationCode(targetChannel);
      if (!res.ok) {
        if (typeof res.retryAfterSeconds === 'number' && res.retryAfterSeconds > 0) {
          setLocalCooldownUntilMs(Date.now() + res.retryAfterSeconds * 1000);
        }
        if (res.configured === false) {
          setShowSetupGuide(true);
        }
        setFeedbackError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Unable to initiate verification dispatch.', 'Impossible de lancer l’envoi du code.')
        );
        playSoftNotice();
        return;
      }
      setLocalCooldownUntilMs(Date.now() + 60 * 1000);
      setOtpInput('');
      setFeedbackSuccess(
        targetChannel === 'call'
          ? tr(
              'Automated verification call initiated to the clinic’s official phone line. Enter the 6-digit code once received.',
              'Appel automatisé lancé vers la ligne officielle de la clinique. Entrez le code à 6 chiffres dès réception.'
            )
          : tr(
              'Verification text message sent to the clinic’s official phone line. Enter the 6-digit code once received.',
              'Message texte envoyé vers la ligne officielle de la clinique. Entrez le code à 6 chiffres dès réception.'
            )
      );
      playConfirmChime();
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    const cleaned = otpInput.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    if (cleaned.length !== 6) {
      setFeedbackError(
        tr('Please enter the full 6-character verification code.', 'Veuillez saisir les 6 caractères du code de vérification.')
      );
      return;
    }
    setVerifyingCode(true);
    try {
      const res = await verifyAdminPhoneCode(cleaned);
      if (!res.ok) {
        setFeedbackError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Verification code rejected.', 'Code de vérification refusé.')
        );
        playSoftNotice();
        return;
      }
      setOtpInput('');
      setFeedbackSuccess(
        tr(
          'Official clinic phone line verified. Your request is now awaiting administrative authority confirmation before clinic records unlock.',
          'Ligne officielle de la clinique vérifiée. Votre demande attend maintenant la confirmation d’autorité avant de déverrouiller les dossiers.'
        )
      );
      playConfirmChime();
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSubmittingManual(true);
    try {
      const res = await submitManualAdminVerification(manualReason.trim(), manualContactNotes.trim());
      if (!res.ok) {
        setFeedbackError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Could not submit manual verification details.', 'Impossible de soumettre la vérification manuelle.')
        );
        playSoftNotice();
        return;
      }
      setFeedbackSuccess(
        tr(
          'Manual verification request submitted. Clinic management or ClinicFlow personnel will review your credentials before activating admin access.',
          'Demande de vérification manuelle soumise. La direction ou le personnel ClinicFlow examinera vos justificatifs avant l’activation.'
        )
      );
      playConfirmChime();
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleAuthorityKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!req) return;
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSubmittingAuthority(true);
    try {
      const res = await approveAdminVerification(req.id, authorityKey.trim());
      if (!res.ok) {
        setFeedbackError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Authority confirmation failed.', 'Échec de la confirmation d’autorité.')
        );
        playSoftNotice();
        return;
      }
      setAuthorityKey('');
      playConfirmChime();
    } finally {
      setSubmittingAuthority(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshAdminVerificationStatus();
    setRefreshing(false);
  };

  const step1Done = Boolean(req?.phoneVerified || stage === 'authority-pending');

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header Banner */}
      <div
        className="text-white rounded-2xl p-5 sm:p-6 border-[1.5px] border-white/15 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ backgroundColor: siteConfig.theme.bannerColor || '#204070' }}
      >
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#7ee0ee]">
            <ShieldCheck className="w-4 h-4 text-[#f0604c]" />
            <span>{tr('Clinic Administrator Verification', 'Vérification Administrateur de clinique')}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">
            {clinic ? translateTerm(clinic.name, language) : tr('Selected Clinic', 'Clinique sélectionnée')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-200">
            {tr('Applicant:', 'Demandeur :')} <strong>{req?.fullName || currentUser.name}</strong> ({req?.position || currentUser.adminPosition || tr('Administrator', 'Administrateur')}) ·{' '}
            <span className="font-mono">{req?.email || currentUser.email}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold shrink-0 self-start sm:self-center transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{tr('Sign Out', 'Déconnexion')}</span>
        </button>
      </div>

      {/* Two-Stage Verification Progress Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border-[1.5px] border-slate-200 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div
            className={`p-3 rounded-xl border-[1.5px] flex items-start gap-3 ${
              step1Done
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : stage === 'manual-pending'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-[#e8f7fa] border-[var(--cf-primary)]/40 text-slate-900'
            }`}
          >
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center font-bold shrink-0 ${
                step1Done
                  ? 'bg-emerald-600 text-white'
                  : stage === 'manual-pending'
                  ? 'bg-amber-600 text-white'
                  : 'bg-[var(--cf-primary)] text-white'
              }`}
            >
              {step1Done ? <CheckCircle2 className="w-4 h-4" /> : '1'}
            </div>
            <div>
              <p className="font-bold">
                {clinicHasVerifiedPhone
                  ? tr('Stage 1: Official Clinic Line Check', 'Étape 1 : Ligne officielle de la clinique')
                  : tr('Stage 1: Manual Clinic Review', 'Étape 1 : Vérification manuelle')}
              </p>
              <p className="text-[11px] opacity-85 mt-0.5">
                {step1Done
                  ? tr('Official clinic phone line confirmed.', 'Ligne officielle confirmée.')
                  : clinicHasVerifiedPhone
                  ? tr('Automated call or SMS to locked clinic number.', 'Appel automatisé ou SMS au numéro verrouillé.')
                  : tr('No verified phone on file — manual verification required.', 'Aucun numéro vérifié — vérification manuelle requise.')}
              </p>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border-[1.5px] flex items-start gap-3 ${
              stage === 'authority-pending'
                ? 'bg-[#e8f7fa] border-[var(--cf-primary)]/40 text-slate-900'
                : stage === 'rejected'
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center font-bold shrink-0 ${
                stage === 'authority-pending'
                  ? 'bg-[var(--cf-primary)] text-white'
                  : stage === 'rejected'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-300 text-slate-700'
              }`}
            >
              2
            </div>
            <div>
              <p className="font-bold">
                {tr('Stage 2: Management Authority Confirmation', 'Étape 2 : Confirmation de l’autorité')}
              </p>
              <p className="text-[11px] opacity-85 mt-0.5">
                {tr(
                  'Verified clinic management or ClinicFlow personnel activates admin & record access.',
                  'La direction vérifiée ou le personnel ClinicFlow active l’accès administrateur.'
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Alerts */}
      {feedbackSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border-[1.5px] border-emerald-300 text-emerald-900 text-xs sm:text-sm flex items-start gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <span>{feedbackSuccess}</span>
        </div>
      )}

      {feedbackError && (
        <div className="p-4 rounded-xl bg-rose-50 border-[1.5px] border-rose-300 text-rose-900 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{feedbackError}</span>
        </div>
      )}

      {/* ==================== REJECTED STATE ==================== */}
      {stage === 'rejected' && (
        <div className="bg-white rounded-2xl p-6 sm:p-8 border-[1.5px] border-rose-300 shadow-xs text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {tr('Administrator Request Not Approved', 'Demande d’administrateur refusée')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            {req?.rejectionReason ||
              tr(
                'Your request to administer this clinic was declined by clinic management.',
                'Votre demande d’administration pour cette clinique a été refusée par la direction.'
              )}
          </p>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
          >
            <LogOut className="w-4 h-4" />
            <span>{tr('Return to Sign In', 'Retour à la connexion')}</span>
          </button>
        </div>
      )}

      {/* ==================== STAGE 1A: PHONE / VOICE / SMS VERIFICATION ==================== */}
      {stage === 'phone-pending' && clinicHasVerifiedPhone && (
        <div className="space-y-5">
          {/* Locked Official Clinic Phone Card */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border-[1.5px] border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[var(--cf-primary)]" />
                  <span>{tr('Official Clinic Phone Verification', 'Vérification du téléphone officiel')}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Only the clinic’s independently verified official phone number may receive verification codes.',
                    'Seul le numéro officiel vérifié de la clinique peut recevoir les codes de vérification.'
                  )}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold self-start sm:self-center shrink-0">
                <Lock className="w-3.5 h-3.5" />
                <span>{tr('Locked Official Line', 'Ligne officielle verrouillée')}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr('Selected Clinic', 'Clinique sélectionnée')}
                </label>
                <div className="px-3.5 py-2.5 rounded-xl border-[1.5px] border-slate-200 bg-slate-50 font-semibold text-slate-800">
                  {clinic ? `${translateTerm(clinic.name, language)} (${clinic.city})` : req?.clinicName}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>{tr('Official Clinic Phone Number (Read-Only)', 'Numéro officiel (Lecture seule)')}</span>
                </label>
                <input
                  type="text"
                  value={officialPhoneLocked}
                  readOnly
                  disabled
                  aria-readonly="true"
                  className="w-full px-3.5 py-2.5 rounded-xl border-[1.5px] border-slate-300 bg-slate-100 text-slate-800 font-mono font-bold cursor-not-allowed select-all"
                />
                {verifiedPhoneSource && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {tr('Verified source:', 'Source vérifiée :')} {verifiedPhoneSource}
                  </p>
                )}
              </div>
            </div>

            {/* Channel Selector: Automated Voice Call OR Text Message (SMS) */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <p className="text-xs font-bold text-slate-800">
                {tr('Choose Delivery Method', 'Choisir le mode d’envoi')}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setChannel('call')}
                  className={`p-3.5 rounded-xl border-[1.5px] text-left transition flex items-start gap-3 ${
                    channel === 'call'
                      ? 'border-[var(--cf-primary)] bg-[#e8f7fa]/70 ring-1 ring-[var(--cf-primary)]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      channel === 'call'
                        ? 'bg-[var(--cf-primary)] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <PhoneCall className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {tr('Automated Voice Call', 'Appel vocal automatisé')}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          providers?.voiceConfigured
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {providers?.voiceConfigured
                          ? tr('Ready', 'Prêt')
                          : tr('Setup Needed', 'Config. requise')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      {tr(
                        'Reads a 6-digit code aloud with a security warning via Twilio Voice.',
                        'Lit un code à 6 chiffres à voix haute avec avertissement via Twilio Voice.'
                      )}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setChannel('sms')}
                  className={`p-3.5 rounded-xl border-[1.5px] text-left transition flex items-start gap-3 ${
                    channel === 'sms'
                      ? 'border-[var(--cf-primary)] bg-[#e8f7fa]/70 ring-1 ring-[var(--cf-primary)]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      channel === 'sms'
                        ? 'bg-[var(--cf-primary)] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {tr('Text Message (SMS)', 'Message texte (SMS)')}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          providers?.smsConfigured
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {providers?.smsConfigured
                          ? tr('Ready', 'Prêt')
                          : tr('Setup Needed', 'Config. requise')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      {tr(
                        'Texts the 6-digit code to the clinic’s official SMS-capable line.',
                        'Envoie le code à 6 chiffres par SMS à la ligne officielle.'
                      )}
                    </p>
                  </div>
                </button>
              </div>

              {/* Honest Notice When Provider Secrets Are Not Configured */}
              {providers && !selectedChannelConfigured && (
                <div className="p-3.5 rounded-xl bg-amber-50 border-[1.5px] border-amber-300 text-amber-950 text-xs flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      {channel === 'call'
                        ? tr(
                            'Real voice calls require server-side Twilio Voice credentials.',
                            'Les appels vocaux réels nécessitent les identifiants serveur Twilio Voice.'
                          )
                        : tr(
                            'Real text messages require server-side Twilio SMS or Textbelt credentials.',
                            'Les SMS réels nécessitent les identifiants serveur Twilio SMS ou Textbelt.'
                          )}
                    </p>
                    <p className="text-[11px]">
                      {tr(
                        'ClinicFlow does not simulate calls or text messages. Configure the missing server secrets below to enable real verification:',
                        'ClinicFlow ne simule pas les appels ni les SMS. Configurez les secrets serveur manquants ci-dessous :'
                      )}{' '}
                      <span className="font-mono font-semibold">
                        {(channel === 'call'
                          ? providers.voiceMissingFields
                          : providers.smsMissingFields
                        ).join(', ')}
                      </span>
                    </p>
                  </div>
                </div>
              )}

              {/* Primary Call / SMS Action + Resend */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={sendingCode || cooldownRemaining > 0}
                  onClick={() => handleDispatchCode(channel)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] disabled:opacity-55 text-white text-xs sm:text-sm font-bold shadow-xs transition"
                >
                  {channel === 'call' ? (
                    <PhoneCall className="w-4 h-4 shrink-0" />
                  ) : (
                    <MessageSquare className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {sendingCode
                      ? tr('Contacting verification provider...', 'Connexion au fournisseur...')
                      : cooldownRemaining > 0
                      ? tr(
                          `Wait ${cooldownRemaining}s before next ${channel === 'call' ? 'call' : 'SMS'}`,
                          `Patientez ${cooldownRemaining} s avant le prochain ${channel === 'call' ? 'appel' : 'SMS'}`
                        )
                      : channel === 'call'
                      ? tr('Call clinic with verification code', 'Appeler la clinique avec le code de vérification')
                      : tr('Text clinic with verification code', 'Envoyer le code par SMS à la clinique')}
                  </span>
                </button>

                {activeChallenge && (
                  <button
                    type="button"
                    disabled={sendingCode || cooldownRemaining > 0}
                    onClick={() => handleDispatchCode(channel)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-3 min-h-[46px] rounded-xl border-[1.5px] border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold shrink-0 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {cooldownRemaining > 0
                        ? tr(`Resend (${cooldownRemaining}s)`, `Renvoyer (${cooldownRemaining} s)`)
                        : tr('Resend Code', 'Renvoyer le code')}
                    </span>
                  </button>
                )}
              </div>

              {adminVerificationStatus && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                  <span>
                    {tr('60s cooldown between dispatches · 5-minute code expiry', 'Délai de 60 s entre envois · expiration 5 min')}
                  </span>
                  <span className="font-mono">
                    {tr('Clinic hourly:', 'Clinique/h :')}{' '}
                    {adminVerificationStatus.clinicHourlySentCount}/{adminVerificationStatus.clinicHourlyLimit} ·{' '}
                    {tr('Your hourly:', 'Votre/h :')}{' '}
                    {adminVerificationStatus.applicantHourlySentCount}/{adminVerificationStatus.applicantHourlyLimit}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 6-Digit Verification Code Entry Card */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border-[1.5px] border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Enter 6-Digit Verification Code', 'Entrer le code de vérification à 6 chiffres')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Single-use code valid for 5 minutes (maximum 5 attempts per code).',
                    'Code à usage unique valide 5 minutes (maximum 5 essais par code).'
                  )}
                </p>
              </div>

              {activeChallenge && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold tabular-nums shrink-0 self-start sm:self-center ${
                    challengeExpired
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-[#e8f7fa] border-[var(--cf-primary)]/40 text-[#204070]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {challengeExpired
                      ? tr('Code Expired', 'Code expiré')
                      : `${tr('Expires in', 'Expire dans')} ${formatCountdown(challengeRemainingSeconds)}`}
                  </span>
                </div>
              )}
            </div>

            <form onSubmit={handleVerifyCode} className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label htmlFor="admin-otp-input" className="sr-only">
                  {tr('6-digit verification code', 'Code de vérification à 6 chiffres')}
                </label>
                <input
                  id="admin-otp-input"
                  type="text"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) =>
                    setOtpInput(
                      e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)
                    )
                  }
                  placeholder="000000"
                  className="w-full px-4 py-3 text-center tracking-[0.45em] font-mono text-lg font-bold rounded-xl border-[1.5px] border-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--cf-primary)]"
                />
              </div>
              <button
                type="submit"
                disabled={verifyingCode || otpInput.length !== 6}
                className="px-6 py-3 min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shrink-0 transition"
              >
                {verifyingCode
                  ? tr('Verifying...', 'Vérification...')
                  : tr('Verify Code', 'Vérifier le code')}
              </button>
            </form>

            {activeChallenge && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>
                  {tr('Channel:', 'Canal :')}{' '}
                  <strong>
                    {activeChallenge.channel === 'call'
                      ? tr('Automated Voice Call', 'Appel vocal automatisé')
                      : tr('Text Message (SMS)', 'Message texte (SMS)')}
                  </strong>
                </span>
                <span>
                  {tr('Attempts used:', 'Essais utilisés :')}{' '}
                  <strong className="tabular-nums">
                    {activeChallenge.attemptsUsed} / {activeChallenge.maxAttempts}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* Setup Instructions for External Voice & SMS APIs */}
          <div className="bg-white rounded-2xl border-[1.5px] border-slate-200 shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSetupGuide((prev) => !prev)}
              className="w-full p-4 sm:px-6 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition"
            >
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800">
                <Info className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                <span>
                  {tr(
                    'Twilio Voice & SMS Server Configuration Instructions',
                    'Instructions de configuration serveur Twilio Voice et SMS'
                  )}
                </span>
              </div>
              {showSetupGuide ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {showSetupGuide && (
              <div className="px-4 sm:px-6 pb-5 pt-1 border-t border-slate-100 text-xs text-slate-600 space-y-3 leading-relaxed">
                <p>
                  {tr(
                    'Verification codes are generated with crypto.randomInt on the backend, stored scrypt-hashed, never exposed to client code, and dispatched only through server-side API credentials.',
                    'Les codes sont générés côté serveur via crypto.randomInt, hachés avec scrypt, jamais exposés au client et envoyés uniquement via des identifiants API côté serveur.'
                  )}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <p className="font-bold text-slate-900">
                      {tr('1. Twilio Programmable Voice (Automated Calls)', '1. Twilio Programmable Voice (Appels automatisés)')}
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] font-mono text-slate-700">
                      <li>TWILIO_ACCOUNT_SID</li>
                      <li>TWILIO_AUTH_TOKEN (or TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET)</li>
                      <li>TWILIO_FROM_PHONE (E.164 voice-enabled number, e.g. +14155550100)</li>
                    </ul>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <p className="font-bold text-slate-900">
                      {tr('2. SMS Verification Option & Authority Key', '2. Option SMS et clé d’autorité ClinicFlow')}
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] font-mono text-slate-700">
                      <li>TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_PHONE (or TEXTBELT_API_KEY)</li>
                      <li>CLINICFLOW_AUTHORITY_KEY (optional server secret for ClinicFlow personnel)</li>
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  {tr(
                    'Add these values in your server environment / Secrets panel and restart the server. On a Twilio trial account, destination clinic numbers must be verified in Twilio Caller IDs.',
                    'Ajoutez ces valeurs dans vos variables d’environnement / Secrets serveur puis redémarrez le serveur. Sur un compte Twilio d’essai, les numéros de destination doivent être validés dans Twilio Caller IDs.'
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== STAGE 1B: MANUAL VERIFICATION REDIRECT ==================== */}
      {(stage === 'manual-pending' || (stage === 'phone-pending' && !clinicHasVerifiedPhone)) && (
        <div className="bg-white rounded-2xl p-6 border-[1.5px] border-amber-300 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {tr('Manual Clinic Verification Required', 'Vérification manuelle requise')}
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {tr(
                  `${clinic?.name || 'The selected clinic'} does not have an independently verified official phone number in our trusted directory. To prevent unauthorized calls or spoofing, automated phone verification is unavailable and your request has been routed to manual verification.`,
                  `${clinic?.name || 'La clinique sélectionnée'} n’a pas de numéro de téléphone officiel vérifié dans notre répertoire de confiance. Votre demande a donc été redirigée vers le processus de vérification manuelle.`
                )}
              </p>
            </div>
          </div>

          {req?.manualSubmittedAt ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{tr('Manual Verification Details Submitted', 'Justificatifs de vérification manuelle envoyés')}</span>
              </p>
              <p className="text-[11px]">
                {tr('Submitted details:', 'Détails soumis :')} {req.manualReason}
              </p>
              <p className="text-[11px] text-emerald-800">
                {tr(
                  'Patient records remain locked until clinic management or authorized ClinicFlow personnel confirms your administrative authority.',
                  'Les dossiers patients restent verrouillés jusqu’à la confirmation de votre autorité par la direction ou le personnel ClinicFlow.'
                )}
              </p>
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr(
                    'Verification Details (Clinic License / Registry ID, Official Directory Link, or Management Contact)',
                    'Justificatifs (Numéro de registre de la clinique, lien officiel ou contact de direction)'
                  )}
                </label>
                <textarea
                  rows={3}
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder={tr(
                    'Provide your provincial clinic registration number, medical director contact, or business verification details...',
                    'Fournissez votre numéro d’enregistrement provincial, le contact du directeur médical ou vos justificatifs...'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-xl border-[1.5px] border-slate-300"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {tr('Clinic Management Contact Notes (Optional)', 'Notes de contact de la direction (Optionnel)')}
                </label>
                <input
                  type="text"
                  value={manualContactNotes}
                  onChange={(e) => setManualContactNotes(e.target.value)}
                  placeholder={tr('e.g., Medical Director ext. 204', 'ex. : Directeur médical poste 204')}
                  className="w-full px-3.5 py-2.5 rounded-xl border-[1.5px] border-slate-300"
                />
              </div>

              <button
                type="submit"
                disabled={submittingManual}
                className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold transition"
              >
                {submittingManual
                  ? tr('Submitting...', 'Envoi...')
                  : tr('Submit for Manual Verification', 'Soumettre pour vérification manuelle')}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ==================== STAGE 2: AUTHORITY CONFIRMATION PENDING ==================== */}
      {(stage === 'authority-pending' || req?.manualSubmittedAt) && (
        <div className="bg-white rounded-2xl p-6 border-[1.5px] border-slate-200 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#e8f7fa] border border-[var(--cf-primary)]/40 text-[var(--cf-primary)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  {tr('Awaiting Administrative Authority Confirmation', 'En attente de confirmation de l’autorité')}
                </h2>
                {req?.phoneVerified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{tr('Phone Verified', 'Téléphone vérifié')}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {req?.phoneVerified
                  ? tr(
                      'Access to the clinic’s official phone line has been verified. To protect confidential patient records, administrative privileges stay inactive until an approved administrator at this clinic or authorized ClinicFlow personnel confirms your authority.',
                      'L’accès à la ligne téléphonique officielle de la clinique est vérifié. Pour protéger les dossiers patients confidentiels, les privilèges restent inactifs jusqu’à confirmation par la direction de cette clinique ou le personnel autorisé de ClinicFlow.'
                    )
                  : tr(
                      'Your manual verification request is pending authority review by verified clinic management or authorized ClinicFlow personnel.',
                      'Votre demande de vérification manuelle est en attente de confirmation par la direction vérifiée ou le personnel autorisé de ClinicFlow.'
                    )}
              </p>
              {clinic?.adminEmail && (
                <p className="text-xs text-slate-700 pt-1">
                  {tr('Clinic management reviewer:', 'Responsable de la clinique :')}{' '}
                  <strong className="font-mono">{clinic.adminEmail}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{tr('Check Approval Status', 'Vérifier le statut d’approbation')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPersonnelPanel((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl border-[1.5px] border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{tr('ClinicFlow Personnel Confirmation', 'Confirmation personnel ClinicFlow')}</span>
            </button>
          </div>

          {showPersonnelPanel && (
            <form
              onSubmit={handleAuthorityKeySubmit}
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
            >
              <p className="font-bold text-slate-800">
                {tr('Authorized ClinicFlow Personnel Confirmation', 'Confirmation par personnel autorisé ClinicFlow')}
              </p>
              {providers && !providers.authorityKeyConfigured ? (
                <p className="text-[11px] text-amber-800">
                  {tr(
                    'Server-side CLINICFLOW_AUTHORITY_KEY is not configured. Ask an approved administrator at this clinic to confirm your request in their Admin Console → Staff & Doctors tab.',
                    'La clé serveur CLINICFLOW_AUTHORITY_KEY n’est pas configurée. Demandez à un administrateur approuvé de cette clinique de confirmer votre demande dans sa Console Admin.'
                  )}
                </p>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={authorityKey}
                    onChange={(e) => setAuthorityKey(e.target.value)}
                    placeholder={tr('Enter ClinicFlow Personnel Authorization Key', 'Entrer la clé d’autorisation ClinicFlow')}
                    className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 bg-white"
                    required
                  />
                  <button
                    type="submit"
                    disabled={submittingAuthority || !authorityKey.trim()}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold shrink-0"
                  >
                    {submittingAuthority
                      ? tr('Confirming...', 'Confirmation...')
                      : tr('Confirm & Activate', 'Confirmer et activer')}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
};
