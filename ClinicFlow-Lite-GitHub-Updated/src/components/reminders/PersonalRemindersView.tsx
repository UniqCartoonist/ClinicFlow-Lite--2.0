import React, { useState, useMemo } from 'react';
import {
  BellRing,
  Plus,
  Trash2,
  Edit3,
  Clock,
  Mail,
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Globe,
  X,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { PersonalReminder, ReminderFrequency } from '../../types/clinic';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';
import { translateTerm } from '../../i18n/translations';

const WEEKDAY_LABELS_EN = [
  { day: 0, short: 'Sun' },
  { day: 1, short: 'Mon' },
  { day: 2, short: 'Tue' },
  { day: 3, short: 'Wed' },
  { day: 4, short: 'Thu' },
  { day: 5, short: 'Fri' },
  { day: 6, short: 'Sat' },
];

const WEEKDAY_LABELS_FR = [
  { day: 0, short: 'Dim' },
  { day: 1, short: 'Lun' },
  { day: 2, short: 'Mar' },
  { day: 3, short: 'Mer' },
  { day: 4, short: 'Jeu' },
  { day: 5, short: 'Ven' },
  { day: 6, short: 'Sam' },
];

const FREQUENCY_LABELS_EN: Record<ReminderFrequency, string> = {
  once: 'One-Time Only',
  daily: 'Every Day',
  weekly: 'Every Week',
  'custom-days': 'Specific Days of Week',
};

const FREQUENCY_LABELS_FR: Record<ReminderFrequency, string> = {
  once: 'Une seule fois',
  daily: 'Tous les jours',
  weekly: 'Chaque semaine',
  'custom-days': 'Jours précis',
};

const getTomorrowDate = (): string => {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const PersonalRemindersView: React.FC = () => {
  const {
    language,
    currentUser,
    personalReminders,
    notificationJobs,
    createPersonalReminder,
    updatePersonalReminder,
    deletePersonalReminder,
    deleteAllPersonalReminders,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);
  const WEEKDAY_LABELS = language === 'FR' ? WEEKDAY_LABELS_FR : WEEKDAY_LABELS_EN;
  const FREQUENCY_LABELS = language === 'FR' ? FREQUENCY_LABELS_FR : FREQUENCY_LABELS_EN;

  const detectedTz = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || currentUser.timezone || 'America/Toronto',
    [currentUser.timezone]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTomorrowDate());
  const [time, setTime] = useState('09:00');
  const [timezone, setTimezone] = useState(detectedTz);
  const [frequency, setFrequency] = useState<ReminderFrequency>('once');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [method, setMethod] = useState<'email' | 'sms' | 'both'>(
    currentUser.phone && currentUser.smsOptIn ? 'both' : 'email'
  );
  const [recipientEmail, setRecipientEmail] = useState(currentUser.email || '');
  const [recipientPhone, setRecipientPhone] = useState(currentUser.phone || '');
  const [genericLockScreenText, setGenericLockScreenText] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setDate(getTomorrowDate());
    setTime('09:00');
    setTimezone(detectedTz);
    setFrequency('once');
    setDaysOfWeek([1, 3, 5]);
    setMethod(currentUser.phone && currentUser.smsOptIn ? 'both' : 'email');
    setRecipientEmail(currentUser.email || '');
    setRecipientPhone(currentUser.phone || '');
    setGenericLockScreenText(true);
    setErrorMsg(null);
  };

  const openNewForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (rem: PersonalReminder) => {
    setEditingId(rem.id);
    setTitle(rem.title);
    setDescription(rem.description || '');
    setDate(rem.date);
    setTime(rem.time);
    setTimezone(rem.timezone || detectedTz);
    setFrequency(rem.frequency);
    setDaysOfWeek(rem.daysOfWeek?.length ? rem.daysOfWeek : [1, 3, 5]);
    setMethod(rem.method);
    setRecipientEmail(rem.recipientEmail || currentUser.email || '');
    setRecipientPhone(rem.recipientPhone || currentUser.phone || '');
    setGenericLockScreenText(rem.genericLockScreenText);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const toggleDay = (d: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(d)
        ? prev.length > 1
          ? prev.filter((x) => x !== d)
          : prev
        : [...prev, d].sort((a, b) => a - b)
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!title.trim()) {
      setErrorMsg(tr('Please enter a short reminder title.', 'Veuillez saisir un court titre de rappel.'));
      playSoftNotice();
      return;
    }
    if ((method === 'email' || method === 'both') && !recipientEmail.trim()) {
      setErrorMsg(
        tr(
          'Please enter your email address for Email reminders.',
          'Veuillez saisir votre courriel pour les rappels par courriel.'
        )
      );
      playSoftNotice();
      return;
    }
    if ((method === 'sms' || method === 'both') && !recipientPhone.trim()) {
      setErrorMsg(
        tr(
          'Please enter your phone number for SMS text reminders.',
          'Veuillez saisir votre numéro de téléphone pour les rappels SMS.'
        )
      );
      playSoftNotice();
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || undefined,
        date,
        time,
        timezone,
        frequency,
        daysOfWeek: frequency === 'custom-days' ? daysOfWeek : undefined,
        method,
        recipientEmail: recipientEmail.trim() || undefined,
        recipientPhone: recipientPhone.trim() || undefined,
        enabled: true,
        genericLockScreenText,
      };

      const res = editingId
        ? await updatePersonalReminder(editingId, payload)
        : await createPersonalReminder(payload);

      if (!res.ok) {
        setErrorMsg(
          res.error
            ? translateTerm(res.error, language)
            : tr('Could not save reminder.', 'Impossible d’enregistrer le rappel.')
        );
        playSoftNotice();
        return;
      }

      playConfirmChime();
      setFormOpen(false);
      resetForm();
      setStatusMsg(
        editingId
          ? tr('Your reminder was updated and rescheduled.', 'Votre rappel a été mis à jour et replanifié.')
          : tr('Your reminder has been saved and scheduled.', 'Votre rappel a été enregistré et planifié.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEnabled = async (rem: PersonalReminder) => {
    setStatusMsg(null);
    const res = await updatePersonalReminder(rem.id, { enabled: !rem.enabled });
    if (res.ok) {
      if (!rem.enabled) {
        playConfirmChime();
      } else {
        playSoftNotice();
      }
      setStatusMsg(
        !rem.enabled
          ? tr(`Turned ON reminder "${rem.title}".`, `Rappel « ${rem.title} » activé.`)
          : tr(`Paused reminder "${rem.title}".`, `Rappel « ${rem.title} » mis en pause.`)
      );
    }
  };

  const handleDelete = async (rem: PersonalReminder) => {
    setStatusMsg(null);
    const res = await deletePersonalReminder(rem.id);
    if (res.ok) {
      playSoftNotice();
      setStatusMsg(tr(`Deleted reminder "${rem.title}".`, `Rappel « ${rem.title} » supprimé.`));
    }
  };

  const handleDeleteAll = async () => {
    setErrorMsg(null);
    const res = await deleteAllPersonalReminders();
    setConfirmDeleteAll(false);
    if (res.ok) {
      playSoftNotice();
      setStatusMsg(
        tr(
          'All of your personal reminder data has been permanently deleted.',
          'Toutes vos données de rappels personnels ont été définitivement supprimées.'
        )
      );
    } else {
      playSoftNotice();
      setErrorMsg(
        res.error
          ? translateTerm(res.error, language)
          : tr('Could not delete reminder data.', 'Impossible de supprimer les rappels.')
      );
    }
  };

  const getLatestJobForReminder = (remId: string) =>
    notificationJobs.find((j) => j.sourceType === 'personal-reminder' && j.sourceId === remId);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header Card */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--cf-primary)]">
            <BellRing className="w-4 h-4 shrink-0" />
            <span>{tr('Personal Reminders', 'Rappels personnels')}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            {tr('Manage Your Reminders', 'Gérer vos rappels')}
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            {tr(
              'Set simple email or text reminders for yourself. Your reminders are saved on our server so they run even when this website is closed.',
              'Programmez de simples rappels par courriel ou SMS. Vos rappels sont enregistrés sur le serveur afin de fonctionner même lorsque le site est fermé.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewForm}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[48px] bg-[var(--cf-button)] hover:brightness-95 text-white text-sm font-bold rounded-xl shadow-sm transition shrink-0"
        >
          <Plus className="w-5 h-5" />
          <span>{tr('Add New Reminder', 'Ajouter un rappel')}</span>
        </button>
      </div>

      {/* Privacy Notice Card */}
      <div className="p-4 rounded-2xl bg-[var(--cf-primary-light)]/70 border border-[var(--cf-primary)]/30 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[var(--cf-primary-dark)] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-700 leading-relaxed space-y-1">
          <p className="font-bold text-slate-900">{tr('Your Privacy Matters', 'Votre vie privée compte')}</p>
          <p>
            {language === 'FR' ? (
              <>
                Veuillez garder les titres généraux (par exemple : <em>« Bilan quotidien »</em> ou <em>« Préparation clinique »</em>). N'inscrivez aucun diagnostic médical ni renseignement de santé sensible ici. Le texte générique sur l'écran verrouillé est activé par défaut.
              </>
            ) : (
              <>
                Please keep titles general (for example: <em>"Daily Check-in"</em> or <em>"Clinic Prep"</em>). Do not type private medical diagnoses or sensitive health history here. Generic lock-screen alert text is turned ON by default.
              </>
            )}
          </p>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && !formOpen && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm font-semibold flex items-center gap-2.5"
        >
          <AlertCircle className="w-5 h-5 text-rose-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Reminders List */}
      {personalReminders.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 sm:p-10 border border-dashed border-slate-300 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center">
            <BellRing className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {tr('No Reminders Set Yet', 'Aucun rappel configuré')}
            </h3>
            <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
              {language === 'FR' ? (
                <>
                  Appuyez sur <strong>Ajouter un rappel</strong> pour programmer une alerte unique, quotidienne ou hebdomadaire par courriel ou SMS.
                </>
              ) : (
                <>
                  Tap <strong>Add New Reminder</strong> to set a one-time, daily, or weekly alert by email or text message.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[48px] bg-[var(--cf-button)] hover:brightness-95 text-white text-sm font-bold rounded-xl shadow-sm transition"
          >
            <Plus className="w-5 h-5" />
            <span>{tr('Create My First Reminder', 'Créer mon premier rappel')}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {personalReminders.map((rem) => {
            const latestJob = getLatestJobForReminder(rem.id);
            return (
              <div
                key={rem.id}
                className={`bg-white rounded-2xl p-5 border shadow-xs transition ${
                  rem.enabled ? 'border-slate-200' : 'border-slate-200/70 opacity-75'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{rem.title}</h3>
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-md border ${
                          rem.enabled
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {rem.enabled ? tr('Active', 'Actif') : tr('Paused', 'En pause')}
                      </span>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {FREQUENCY_LABELS[rem.frequency]}
                      </span>
                      {rem.genericLockScreenText && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)]">
                          {tr('Private Lock-Screen Text', 'Texte discret sur écran verrouillé')}
                        </span>
                      )}
                    </div>

                    {rem.description && (
                      <p className="text-sm text-slate-600">{rem.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 pt-1">
                      <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                        <Clock className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                        {rem.date} {tr('at', 'à')} {rem.time}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                        {rem.timezone}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        {rem.method === 'email' ? (
                          <Mail className="w-4 h-4 text-slate-500 shrink-0" />
                        ) : (
                          <Smartphone className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        {rem.method === 'both'
                          ? tr('Email + SMS', 'Courriel + SMS')
                          : rem.method === 'email'
                          ? `${tr('Email', 'Courriel')} (${rem.recipientEmail || currentUser.email})`
                          : `SMS (${rem.recipientPhone || currentUser.phone})`}
                      </span>
                    </div>

                    {rem.frequency === 'custom-days' && rem.daysOfWeek?.length ? (
                      <p className="text-xs text-slate-500">
                        {tr('Repeats on:', 'Se répète le :')}{' '}
                        <strong>
                          {rem.daysOfWeek
                            .map((d) => WEEKDAY_LABELS.find((w) => w.day === d)?.short)
                            .filter(Boolean)
                            .join(', ')}
                        </strong>
                      </p>
                    ) : null}

                    {latestJob && (
                      <p className="text-xs text-slate-500 pt-0.5">
                        {tr('Delivery status:', "Statut d'envoi :")}{' '}
                        <strong className="text-slate-700">{latestJob.status}</strong> — {latestJob.detail}
                      </p>
                    )}
                  </div>

                  {/* Large Senior-Friendly Action Controls (>=44px height) */}
                  <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(rem)}
                      className={`px-2.5 sm:px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold border transition text-center whitespace-nowrap ${
                        rem.enabled
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                      }`}
                    >
                      {rem.enabled ? tr('Pause', 'Pause') : tr('Turn On', 'Activer')}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(rem)}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-bold text-slate-800 transition whitespace-nowrap"
                    >
                      <Edit3 className="w-4 h-4 shrink-0" />
                      <span>{tr('Edit', 'Modifier')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(rem)}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2.5 min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs sm:text-sm font-bold text-rose-700 transition whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{tr('Delete', 'Supprimer')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Privacy Data Deletion Control */}
      {personalReminders.length > 0 && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              {tr('Your Reminder Data Controls', 'Contrôle de vos données de rappel')}
            </h4>
            <p className="text-xs text-slate-600 mt-0.5">
              {tr(
                'You can delete all of your personal reminders and scheduled alert jobs at any time.',
                'Vous pouvez supprimer à tout moment tous vos rappels personnels et alertes planifiées.'
              )}
            </p>
          </div>

          {confirmDeleteAll ? (
            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {tr('Keep Reminders', 'Conserver')}
              </button>
              <button
                type="button"
                data-sound="confirm"
                onClick={handleDeleteAll}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                {tr('Yes, Delete All', 'Oui, tout supprimer')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteAll(true)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs sm:text-sm font-bold shrink-0 text-center"
            >
              {tr('Delete All My Reminder Data', 'Supprimer tous mes rappels')}
            </button>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto relative">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label={tr('Close reminder form', 'Fermer le formulaire de rappel')}
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-bold text-slate-900 mb-1">
              {editingId
                ? tr('Edit Your Reminder', 'Modifier votre rappel')
                : tr('Set a New Reminder', 'Créer un nouveau rappel')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mb-4">
              {tr(
                'Choose when and how you would like to be reminded.',
                'Choisissez quand et comment vous souhaitez recevoir ce rappel.'
              )}
            </p>

            <form onSubmit={handleSave} className="space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  {tr('1. Reminder Title', '1. Titre du rappel')}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={tr(
                    'e.g. Clinic check-in prep or evening routine',
                    'ex. Préparation clinique ou routine du soir'
                  )}
                  maxLength={80}
                  className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-300"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  {tr('2. Optional Note', '2. Note optionnelle')}{' '}
                  <span className="font-normal text-slate-500">
                    {tr('(Keep private details out)', '(Sans détails médicaux privés)')}
                  </span>
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={tr(
                    'e.g. Bring photo ID and water bottle',
                    "ex. Apporter une pièce d'identité et de l'eau"
                  )}
                  maxLength={140}
                  className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1">
                    {tr('3. Date', '3. Date')}
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-300"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1">
                    {tr('4. Time', '4. Heure')}
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-300"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  {tr('Time Zone', 'Fuseau horaire')}
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm rounded-xl border border-slate-300 bg-white"
                >
                  {[
                    detectedTz,
                    'America/Toronto',
                    'America/New_York',
                    'America/Chicago',
                    'America/Denver',
                    'America/Los_Angeles',
                    'America/Vancouver',
                    'Europe/London',
                    'UTC',
                  ]
                    .filter((v, idx, arr) => arr.indexOf(v) === idx)
                    .map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">
                  {tr('5. How Often Should This Repeat?', '5. Fréquence de répétition')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(FREQUENCY_LABELS) as ReminderFrequency[]).map((freq) => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setFrequency(freq)}
                      className={`py-2.5 px-3 min-h-[44px] rounded-xl border text-xs sm:text-sm font-bold transition ${
                        frequency === freq
                          ? 'bg-[var(--cf-primary-light)] border-[var(--cf-primary)] text-[var(--cf-primary-dark)]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {FREQUENCY_LABELS[freq]}
                    </button>
                  ))}
                </div>

                {frequency === 'custom-days' && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {WEEKDAY_LABELS.map((wd) => {
                      const active = daysOfWeek.includes(wd.day);
                      return (
                        <button
                          key={wd.day}
                          type="button"
                          onClick={() => toggleDay(wd.day)}
                          className={`px-3 py-2 min-h-[40px] rounded-lg text-xs font-bold border transition ${
                            active
                              ? 'bg-[var(--cf-primary)] text-white border-[var(--cf-primary)]'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {wd.short}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">
                  {tr('6. Where Should We Send It?', '6. Mode de réception')}
                </label>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {(
                    [
                      { id: 'email', label: tr('Email Only', 'Courriel seul') },
                      { id: 'sms', label: tr('SMS Text', 'SMS texte') },
                      { id: 'both', label: tr('Email & SMS', 'Courriel & SMS') },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`py-2.5 px-1.5 sm:px-2 min-h-[44px] rounded-xl border text-[11px] sm:text-sm font-bold leading-tight transition ${
                        method === m.id
                          ? 'bg-[var(--cf-primary-light)] border-[var(--cf-primary)] text-[var(--cf-primary-dark)]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(method === 'email' || method === 'both') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {tr('Email Address', 'Adresse courriel')}
                      </label>
                      <input
                        type="email"
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder={tr('you@example.com', 'vous@exemple.com')}
                        className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  )}
                  {(method === 'sms' || method === 'both') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {tr('Mobile Phone (e.g. +15551234567)', 'Téléphone mobile (ex. +15551234567)')}
                      </label>
                      <input
                        type="tel"
                        value={recipientPhone}
                        onChange={(e) => setRecipientPhone(e.target.value)}
                        placeholder="+15551234567"
                        className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={genericLockScreenText}
                  onChange={(e) => setGenericLockScreenText(e.target.checked)}
                  className="w-5 h-5 rounded mt-0.5 shrink-0"
                />
                <span className="text-xs sm:text-sm text-slate-700 leading-snug">
                  {language === 'FR' ? (
                    <>
                      <strong>Libellé respectueux de la vie privée :</strong> envoyer une alerte générale (<em>« Vous avez un rappel ClinicFlow »</em>) au lieu d'afficher votre note sur l'écran verrouillé.
                    </>
                  ) : (
                    <>
                      <strong>Privacy-safe notification wording:</strong> Send a general alert (<em>"You have a ClinicFlow reminder"</em>) instead of showing your note on your phone lock screen.
                    </>
                  )}
                </span>
              </label>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                  className="flex-1 py-3 px-4 min-h-[48px] rounded-xl border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  {tr('Cancel', 'Annuler')}
                </button>
                <button
                  type="submit"
                  data-sound="confirm"
                  disabled={submitting}
                  className="flex-1 py-3 px-4 min-h-[48px] rounded-xl bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-60 text-white text-sm font-bold shadow-sm"
                >
                  {submitting
                    ? tr('Saving...', 'Enregistrement...')
                    : editingId
                    ? tr('Save Changes', 'Enregistrer')
                    : tr('Save Reminder', 'Créer le rappel')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
