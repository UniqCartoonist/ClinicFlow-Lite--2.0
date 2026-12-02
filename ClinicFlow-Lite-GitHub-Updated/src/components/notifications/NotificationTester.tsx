import React, { useState, useEffect, useCallback } from 'react';
import {
  Mail,
  Smartphone,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Loader2,
  Clock,
  Info,
  CalendarClock,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import { NotificationDispatchLog, ScheduledNotificationJob } from '../../types/clinic';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';

interface HealthStatus {
  status: string;
  emailProviderConfigured: boolean;
  emailProvider?: string | null;
  emailFrom?: string;
  smsProviderConfigured: boolean;
  smsProvider?: string | null;
  smsQuotaRemaining?: number | null;
  smsMissingFields?: string[];
  webhookConfigured: boolean;
  timezone?: string;
}

interface NotificationTesterProps {
  compact?: boolean;
}

const TEST_PRESETS = [
  {
    id: 'confirm',
    labelEn: 'Appointment Confirmed',
    labelFr: 'Rendez-vous confirmé',
    subjectEn: 'ClinicFlow Lite — Appointment Confirmation',
    subjectFr: 'ClinicFlow Lite — Confirmation de rendez-vous',
    messageEn:
      'Your clinic visit is confirmed for Tomorrow at 10:00 AM. Please arrive 10 minutes early for front-desk check-in.',
    messageFr:
      'Votre visite à la clinique est confirmée pour demain à 10 h 00. Veuillez arriver 10 minutes d’avance pour vous enregistrer à la réception.',
  },
  {
    id: 'ready',
    labelEn: 'Exam Room Ready',
    labelFr: 'Salle d’examen prête',
    subjectEn: 'ClinicFlow Lite — Exam Room Ready Now',
    subjectFr: 'ClinicFlow Lite — Salle d’examen prête',
    messageEn:
      'You are next in line. Please proceed to Exam Room 2 when you hear your name at the reception desk.',
    messageFr:
      'Vous êtes le suivant. Veuillez vous rendre à la salle d’examen 2 lorsque vous entendrez votre nom à la réception.',
  },
  {
    id: 'waitlist',
    labelEn: 'Waitlist Slot Open',
    labelFr: 'Place libre (liste d’attente)',
    subjectEn: 'ClinicFlow Lite — Earlier Slot Available',
    subjectFr: 'ClinicFlow Lite — Créneau plus tôt disponible',
    messageEn:
      'An earlier appointment slot just opened today at 2:30 PM. Open ClinicFlow to claim or confirm your spot.',
    messageFr:
      'Un créneau plus tôt vient de se libérer aujourd’hui à 14 h 30. Ouvrez ClinicFlow pour réclamer ou confirmer votre place.',
  },
];

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const countDigits = (value: string) => value.replace(/\D/g, '').length;

const JOB_STATUS_BADGES: Record<
  ScheduledNotificationJob['status'],
  { labelEn: string; labelFr: string; classes: string }
> = {
  pending: {
    labelEn: 'Scheduled (Waiting)',
    labelFr: 'Planifié (En attente)',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  processing: {
    labelEn: 'Sending Now',
    labelFr: 'Envoi en cours',
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  accepted: {
    labelEn: 'Accepted by Provider',
    labelFr: 'Accepté par le fournisseur',
    classes: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  sent: {
    labelEn: 'Sent by Provider',
    labelFr: 'Envoyé par le fournisseur',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  delivered: {
    labelEn: 'Delivered Confirmed',
    labelFr: 'Livraison confirmée',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  sandbox: {
    labelEn: 'Sandbox Preview Only',
    labelFr: 'Aperçu bac à sable seulement',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  failed: {
    labelEn: 'Delivery Failed',
    labelFr: 'Échec de livraison',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  cancelled: {
    labelEn: 'Cancelled',
    labelFr: 'Annulé',
    classes: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

export const NotificationTester: React.FC<NotificationTesterProps> = ({ compact = false }) => {
  const {
    language,
    currentUser,
    siteConfig,
    dispatchLogs,
    notificationJobs,
    dispatchRealNotification,
    scheduleTestNotification,
    refreshNotificationJobStatus,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [subject, setSubject] = useState(
    `${siteConfig.clinicBrandName} — ${language === 'FR' ? 'Test de notification' : 'Notification Test'}`
  );
  const [message, setMessage] = useState(
    language === 'FR'
      ? `Bonjour ${currentUser.name || 'Patient'}, ceci est un test de vérification en direct de ${siteConfig.clinicBrandName} pour vos alertes de rendez-vous.`
      : `Hello ${currentUser.name || 'Patient'}, this is a live verification test from ${siteConfig.clinicBrandName} for your appointment alerts.`
  );

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [sendingChannel, setSendingChannel] = useState<'email' | 'sms' | 'both' | 'schedule' | null>(null);
  const [refreshingJobId, setRefreshingJobId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [scheduleConfirmMsg, setScheduleConfirmMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<NotificationDispatchLog | null>(null);

  const fetchHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        setHealth(data);
      }
    } catch {
      setHealth(null);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
  }, [fetchHealth]);

  const applyProfileDefaults = () => {
    setEmail(currentUser.email || '');
    setPhone(currentUser.phone || '');
    setValidationError(null);
  };

  const applyPreset = (preset: (typeof TEST_PRESETS)[number]) => {
    setSubject(language === 'FR' ? preset.subjectFr : preset.subjectEn);
    setMessage(language === 'FR' ? preset.messageFr : preset.messageEn);
    setValidationError(null);
  };

  const validateTargets = (channel: 'email' | 'sms' | 'both'): boolean => {
    setValidationError(null);
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();

    if ((channel === 'email' || channel === 'both') && !isValidEmail(cleanEmail)) {
      setValidationError(
        tr(
          'Enter a valid email address (e.g. name@example.com) to test email notifications.',
          'Entrez une adresse courriel valide (ex. nom@exemple.com) pour tester les notifications par courriel.'
        )
      );
      playSoftNotice();
      return false;
    }
    if ((channel === 'sms' || channel === 'both') && countDigits(cleanPhone) < 7) {
      setValidationError(
        tr(
          'Enter a valid phone number with at least 7 digits (e.g. +15551234567) to test SMS.',
          'Entrez un numéro de téléphone valide d’au moins 7 chiffres (ex. +15551234567) pour tester les SMS.'
        )
      );
      playSoftNotice();
      return false;
    }
    return true;
  };

  const handleRunTest = async (channel: 'email' | 'sms' | 'both') => {
    if (!validateTargets(channel)) return;
    setScheduleConfirmMsg(null);
    setSendingChannel(channel);
    try {
      const log = await dispatchRealNotification({
        channel,
        recipientEmail: channel === 'email' || channel === 'both' ? email.trim() : undefined,
        recipientPhone: channel === 'sms' || channel === 'both' ? phone.trim() : undefined,
        subject:
          subject.trim() ||
          `${siteConfig.clinicBrandName} — ${tr('Notification Test', 'Test de notification')}`,
        message: message.trim() || tr('ClinicFlow Lite notification test.', 'Test de notification ClinicFlow Lite.'),
      });
      setLastResult(log);
      if (log.status === 'failed') {
        playSoftNotice();
      } else {
        playConfirmChime();
      }
      void fetchHealth();
    } finally {
      setSendingChannel(null);
    }
  };

  const handleScheduleTest = async (delaySeconds: number) => {
    const hasEmail = isValidEmail(email);
    const hasPhone = countDigits(phone) >= 7;
    const channel: 'email' | 'sms' | 'both' = hasEmail && hasPhone ? 'both' : hasPhone ? 'sms' : 'email';
    if (!validateTargets(channel)) return;

    setScheduleConfirmMsg(null);
    setSendingChannel('schedule');
    try {
      const res = await scheduleTestNotification({
        channel,
        recipientEmail: hasEmail ? email.trim() : undefined,
        recipientPhone: hasPhone ? phone.trim() : undefined,
        subject: `${subject.trim()} (${tr('Scheduled', 'Planifié')} +${delaySeconds}s)`,
        message:
          message.trim() ||
          tr(
            'Scheduled ClinicFlow Lite background reminder test.',
            'Test planifié de rappel en arrière-plan ClinicFlow Lite.'
          ),
        delaySeconds,
      });
      if (!res.ok) {
        setValidationError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Could not schedule reminder test.', 'Impossible de planifier le test de rappel.')
        );
        playSoftNotice();
      } else {
        playConfirmChime();
        setScheduleConfirmMsg(
          tr(
            `Scheduled! The backend worker will process this ${channel.toUpperCase()} reminder in ~${delaySeconds} seconds, even if you close this tab.`,
            `Planifié ! Le serveur traitera ce rappel ${channel.toUpperCase()} dans environ ${delaySeconds} secondes, même si vous fermez cet onglet.`
          )
        );
      }
    } finally {
      setSendingChannel(null);
    }
  };

  const handleRefreshJob = async (jobId: string) => {
    setRefreshingJobId(jobId);
    try {
      await refreshNotificationJobStatus(jobId);
    } finally {
      setRefreshingJobId(null);
    }
  };

  const showEmailPreview =
    lastResult && (lastResult.channel === 'email' || lastResult.channel === 'both');
  const showSmsPreview =
    lastResult && (lastResult.channel === 'sms' || lastResult.channel === 'both');

  const mailtoHref =
    lastResult?.recipientEmail
      ? `mailto:${encodeURIComponent(lastResult.recipientEmail)}?subject=${encodeURIComponent(
          lastResult.subject
        )}&body=${encodeURIComponent(lastResult.message)}`
      : undefined;

  return (
    <div className="space-y-4">
      {/* Provider Readiness Bar */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-900">
              {tr('Real Notification Provider Status', 'État des fournisseurs de notification')}
            </p>
            <p className="text-[11px] text-slate-600">
              {tr('Live server check via', 'Vérification serveur via')}{' '}
              <code className="font-mono text-[10px]">/api/health</code>
            </p>
          </div>
          <button
            type="button"
            onClick={fetchHealth}
            disabled={checkingHealth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 transition whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
            <span>{tr('Refresh', 'Actualiser')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200">
            <Mail className="w-4 h-4 text-[var(--cf-primary)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {tr('Email (Resend API)', 'Courriel (API Resend)')}
                </span>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                    health?.emailProviderConfigured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {health === null
                    ? tr('Checking...', 'Vérification...')
                    : health.emailProviderConfigured
                    ? tr('API Connected', 'API connectée')
                    : tr('Not Configured', 'Non configuré')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {health?.emailProviderConfigured
                  ? tr(
                      `Sending live via ${health.emailFrom || 'Resend'}`,
                      `Envoi en direct via ${health.emailFrom || 'Resend'}`
                    )
                  : tr(
                      'Add RESEND_API_KEY in Secrets to send real emails (Sandbox logs only right now)',
                      'Ajoutez RESEND_API_KEY dans Secrets pour envoyer de vrais courriels (journaux bac à sable uniquement)'
                    )}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200">
            <Smartphone className="w-4 h-4 text-[var(--cf-primary)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  {tr('Phone SMS', 'SMS téléphone')} ({health?.smsProvider || 'Twilio / Textbelt'})
                </span>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                    !health?.smsProviderConfigured
                      ? 'text-amber-700'
                      : health.smsQuotaRemaining === 0
                      ? 'text-rose-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {health === null
                    ? tr('Checking...', 'Vérification...')
                    : !health.smsProviderConfigured
                    ? tr('Not Configured', 'Non configuré')
                    : health.smsQuotaRemaining === 0
                    ? tr('0 Credits Left', '0 crédit restant')
                    : tr('API Connected', 'API connectée')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {!health?.smsProviderConfigured
                  ? tr(
                      'Add Twilio or Textbelt keys in AI Studio Secrets for real phone texts',
                      'Ajoutez les clés Twilio ou Textbelt dans Secrets pour envoyer de vrais SMS'
                    )
                  : health.smsQuotaRemaining === 0
                  ? tr(
                      'Textbelt key is valid, but has 0 SMS credits remaining (out of quota)',
                      'La clé Textbelt est valide, mais il reste 0 crédit SMS (quota épuisé)'
                    )
                  : typeof health.smsQuotaRemaining === 'number'
                  ? tr(
                      `Live SMS gateway active via Textbelt (${health.smsQuotaRemaining} credits left)`,
                      `Passerelle SMS active via Textbelt (${health.smsQuotaRemaining} crédits restants)`
                    )
                  : tr(
                      `Live SMS gateway active via ${health.smsProvider || 'Carrier API'}`,
                      `Passerelle SMS active via ${health.smsProvider || 'API opérateur'}`
                    )}
              </p>
            </div>
          </div>
        </div>

        {health && !health.smsProviderConfigured && (
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>
                {tr(
                  'Why phone SMS is currently in Sandbox mode (no real text delivered):',
                  'Pourquoi les SMS sont en mode bac à sable (aucun texto réel envoyé) :'
                )}
              </span>
            </p>
            <p className="leading-snug">
              {health.smsMissingFields && health.smsMissingFields.length > 0 && health.smsMissingFields.length < 3 ? (
                language === 'FR' ? (
                  <>
                    Les identifiants Twilio sont partiellement configurés. Manquants dans <strong>Secrets</strong> :{' '}
                    <code className="font-mono">{health.smsMissingFields.join(', ')}</code>.
                  </>
                ) : (
                  <>
                    Twilio credentials are partially configured. Still needed in <strong>Secrets</strong>:{' '}
                    <code className="font-mono">{health.smsMissingFields.join(', ')}</code>.
                  </>
                )
              ) : language === 'FR' ? (
                <>
                  Aucune clé SMS n’est active sur le serveur. Dans <strong>Secrets</strong>, ajoutez :
                </>
              ) : (
                <>
                  No SMS carrier Secrets are active on the server yet. In <strong>AI Studio Secrets</strong>, add either:
                </>
              )}
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>
                <strong>Twilio :</strong> <code className="font-mono">TWILIO_ACCOUNT_SID</code>,{' '}
                <code className="font-mono">TWILIO_AUTH_TOKEN</code> ({tr('or', 'ou')}{' '}
                <code className="font-mono">TWILIO_API_KEY_SID</code> +{' '}
                <code className="font-mono">TWILIO_API_KEY_SECRET</code>), {tr('and', 'et')}{' '}
                <code className="font-mono">TWILIO_FROM_PHONE</code> ({tr('or', 'ou')}{' '}
                <code className="font-mono">TWILIO_MESSAGING_SERVICE_SID</code>)
              </li>
              <li>
                <strong>{tr('Or Textbelt:', 'Ou Textbelt :')}</strong>{' '}
                <code className="font-mono">TEXTBELT_API_KEY</code>
              </li>
            </ul>
          </div>
        )}

        {health && health.smsProviderConfigured && health.smsQuotaRemaining === 0 && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-950 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
              <span>
                {tr(
                  'Textbelt API key connected, but 0 SMS credits remaining',
                  'Clé API Textbelt connectée, mais 0 crédit SMS restant'
                )}
              </span>
            </p>
            <p className="leading-snug">
              {language === 'FR' ? (
                <>
                  Textbelt reconnaît votre clé <code className="font-mono">TEXTBELT_API_KEY</code>, mais indique{' '}
                  <strong>quotaRemaining: 0</strong>. Ajoutez des crédits SMS sur Textbelt (ou configurez Twilio dans Secrets) avant d’envoyer de vrais SMS.
                </>
              ) : (
                <>
                  Textbelt recognizes your <code className="font-mono">TEXTBELT_API_KEY</code>, but reports{' '}
                  <strong>quotaRemaining: 0</strong>. Add SMS credits on Textbelt (or configure Twilio credentials in Secrets) before sending real texts to a phone.
                </>
              )}
            </p>
          </div>
        )}
      </div>

      {/* Recipient Inputs & Message Editor */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-900">
            {tr('Recipient & Test Message', 'Destinataire et message de test')}
          </p>
          <button
            type="button"
            onClick={applyProfileDefaults}
            className="text-[11px] font-semibold text-[var(--cf-primary)] hover:underline whitespace-nowrap shrink-0"
          >
            {tr('Fill from My Profile', 'Remplir depuis mon profil')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              {tr('Test Email Address', 'Courriel de test')}
            </label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setValidationError(null);
                }}
                placeholder={tr('patient@example.com', 'patient@exemple.com')}
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              {tr('Test Phone Number', 'Numéro de téléphone de test')}{' '}
              <span className="font-normal text-slate-400">{tr('(E.164 e.g. +1...)', '(E.164 ex. +1...)')}</span>
            </label>
            <div className="relative">
              <Smartphone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setValidationError(null);
                }}
                placeholder="+15551234567"
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              />
            </div>
          </div>
        </div>

        <div>
          <span className="block text-[11px] font-semibold text-slate-600 mb-1.5">
            {tr('Quick Scenario Templates', 'Modèles de scénarios rapides')}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {TEST_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition whitespace-nowrap shrink-0"
              >
                {language === 'FR' ? preset.labelFr : preset.labelEn}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              {tr('Subject Line', 'Objet')}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              {tr('Message Content', 'Contenu du message')}
            </label>
            <textarea
              rows={compact ? 2 : 3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white resize-none"
            />
          </div>
        </div>

        {validationError && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        {scheduleConfirmMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
            <CalendarClock className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{scheduleConfirmMsg}</span>
          </div>
        )}

        {/* Dedicated Channel Triggers + Background Scheduler Test */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            data-sound="confirm"
            onClick={() => handleRunTest('email')}
            disabled={sendingChannel !== null}
            className="min-h-[42px] py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            {sendingChannel === 'email' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--cf-primary)]" />
            ) : (
              <Mail className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
            )}
            <span>{tr('Send Test Email Now', 'Envoyer un courriel test')}</span>
          </button>

          <button
            type="button"
            data-sound="confirm"
            onClick={() => handleRunTest('sms')}
            disabled={sendingChannel !== null}
            className="min-h-[42px] py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            {sendingChannel === 'sms' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--cf-primary)]" />
            ) : (
              <Smartphone className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
            )}
            <span>{tr('Send Test SMS Now', 'Envoyer un SMS test')}</span>
          </button>

          <button
            type="button"
            data-sound="confirm"
            onClick={() => handleRunTest('both')}
            disabled={sendingChannel !== null}
            className="min-h-[42px] py-2 px-3 rounded-lg bg-[var(--cf-button)] hover:brightness-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            {sendingChannel === 'both' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{tr('Send Both Now', 'Envoyer les deux')}</span>
          </button>

          <button
            type="button"
            data-sound="confirm"
            onClick={() => handleScheduleTest(30)}
            disabled={sendingChannel !== null}
            className="min-h-[42px] py-2 px-3 rounded-lg bg-[var(--cf-secondary)] hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            {sendingChannel === 'schedule' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CalendarClock className="w-3.5 h-3.5" />
            )}
            <span>{tr('Schedule Test (+30s)', 'Planifier test (+30 s)')}</span>
          </button>
        </div>
      </div>

      {/* Live Outcome + Rendered Email & SMS Previews */}
      {lastResult && (
        <div className="space-y-3">
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
              lastResult.status === 'delivered'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : lastResult.status === 'accepted'
                ? 'bg-blue-50 border-blue-200 text-blue-900'
                : lastResult.status === 'failed'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-sky-50 border-sky-200 text-sky-900'
            }`}
          >
            {lastResult.status === 'delivered' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : lastResult.status === 'failed' ? (
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="font-bold">
                  {lastResult.status === 'delivered'
                    ? tr('Delivered Confirmed', 'Livraison confirmée')
                    : lastResult.status === 'accepted'
                    ? tr(
                        'Accepted by External Provider (Pending Carrier Delivery)',
                        'Accepté par le fournisseur externe (livraison opérateur en attente)'
                      )
                    : lastResult.status === 'failed'
                    ? tr('Delivery Error Returned', 'Erreur de livraison signalée')
                    : tr(
                        'Sandbox Test Only (No External Carrier Keys Configured)',
                        'Test bac à sable uniquement (aucune clé externe configurée)'
                      )}
                </p>
                <span className="text-[11px] font-medium tabular-nums shrink-0">
                  {lastResult.sentAt}
                </span>
              </div>
              <p className="text-[11px] mt-0.5 leading-snug break-words">{lastResult.detail}</p>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 ${
              showEmailPreview && showSmsPreview ? 'md:grid-cols-2' : ''
            } gap-3`}
          >
            {showEmailPreview && (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Mail className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                    <span>{tr('Email Record', 'Aperçu courriel')}</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase ${
                      lastResult.emailResult?.accepted
                        ? 'text-emerald-700'
                        : lastResult.emailResult?.error
                        ? 'text-rose-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {lastResult.emailResult?.provider || tr('Sandbox', 'Bac à sable')}
                  </span>
                </div>
                <div className="p-3 space-y-1.5 text-xs">
                  <p className="truncate text-[11px] text-slate-600">
                    <strong>{tr('To:', 'À :')}</strong> {lastResult.recipientEmail}
                  </p>
                  <p className="truncate text-[11px] text-slate-600">
                    <strong>{tr('Subject:', 'Objet :')}</strong> {lastResult.subject}
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed pt-1 whitespace-pre-wrap">
                    {lastResult.message}
                  </p>
                  {mailtoHref && (
                    <div className="pt-2">
                      <a
                        href={mailtoHref}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--cf-primary)] hover:underline"
                      >
                        <span>{tr('Open in Email App', 'Ouvrir dans l’application courriel')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {showSmsPreview && (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Smartphone className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                    <span>{tr('SMS Record', 'Aperçu SMS')}</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase ${
                      lastResult.smsResult?.accepted
                        ? 'text-emerald-700'
                        : lastResult.smsResult?.error
                        ? 'text-rose-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {lastResult.smsResult?.provider || tr('Sandbox', 'Bac à sable')}
                  </span>
                </div>
                <div className="p-3 space-y-2 text-xs">
                  <p className="text-[11px] text-slate-600">
                    <strong>{tr('To:', 'À :')}</strong> {lastResult.recipientPhone}
                  </p>
                  <div className="rounded-xl bg-slate-100 border border-slate-200 p-2.5 text-xs text-slate-800 leading-snug">
                    <p className="font-bold text-[11px] text-slate-900 mb-0.5">
                      {lastResult.subject}
                    </p>
                    <p>{lastResult.message}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scheduled & Sent Notification Jobs Queue */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <h4 className="text-xs font-bold text-slate-800">
            {tr('Scheduled & Sent Notification Jobs', 'Tâches de notification planifiées et envoyées')}
          </h4>
          <span className="text-[11px] text-slate-500 tabular-nums">
            {notificationJobs.length}{' '}
            {tr(
              notificationJobs.length === 1 ? 'job' : 'jobs',
              notificationJobs.length <= 1 ? 'tâche' : 'tâches'
            )}
          </span>
        </div>

        {notificationJobs.length === 0 && dispatchLogs.length === 0 ? (
          <div className="p-3.5 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl flex items-center justify-center gap-2">
            <Clock className="w-3.5 h-3.5" />
            <span>
              {tr(
                'Send a test or book an appointment to inspect real delivery jobs.',
                'Envoyez un test ou réservez un rendez-vous pour inspecter les envois.'
              )}
            </span>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
            {notificationJobs.slice(0, 10).map((job) => {
              const badge = JOB_STATUS_BADGES[job.status] || JOB_STATUS_BADGES.pending;
              return (
                <div
                  key={job.id}
                  className="p-2.5 rounded-lg border border-slate-200 bg-white text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 truncate">{job.subject}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${badge.classes}`}
                    >
                      {language === 'FR' ? badge.labelFr : badge.labelEn}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {job.channel.toUpperCase()} · {tr('Scheduled:', 'Planifié :')}{' '}
                    {new Date(job.scheduledFor).toLocaleString(language === 'FR' ? 'fr-CA' : 'en-CA')} ·{' '}
                    {tr('To:', 'À :')}{' '}
                    {[job.recipientEmail, job.recipientPhone].filter(Boolean).join(' & ')}
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <p className="text-[11px] text-slate-600 leading-snug break-words">{job.detail}</p>
                    {job.smsMessageId && (
                      <button
                        type="button"
                        onClick={() => handleRefreshJob(job.id)}
                        disabled={refreshingJobId === job.id}
                        className="self-start sm:self-auto text-[11px] font-bold text-[var(--cf-primary)] hover:underline shrink-0"
                      >
                        {refreshingJobId === job.id
                          ? tr('Checking...', 'Vérification...')
                          : tr('Check Carrier Status', 'Vérifier le statut opérateur')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
