import React, { useState, useEffect } from 'react';
import {
  X,
  BellRing,
  Check,
  MessageSquare,
  Mail,
  Smartphone,
  Sliders,
  ShieldCheck,
  FlaskConical,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { NotificationTester } from '../notifications/NotificationTester';

interface RemindersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RemindersModal: React.FC<RemindersModalProps> = ({ isOpen, onClose }) => {
  const {
    currentUser,
    updateProfile,
    t,
    language,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [activeTab, setActiveTab] = useState<'test' | 'preferences'>('test');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [smsEnabled, setSmsEnabled] = useState(Boolean(currentUser.smsOptIn && currentUser.phone));
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(currentUser.notificationsEnabled ?? true);
  const [leadTime, setLeadTime] = useState('24h and 2h before');
  const [savedMsg, setSavedMsg] = useState(false);
  const [pushPermission, setPushPermission] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    if (isOpen) {
      setEmail(currentUser.email || '');
      setPhone(currentUser.phone || '');
      setSmsEnabled(Boolean(currentUser.smsOptIn && currentUser.phone));
      setPushEnabled(currentUser.notificationsEnabled ?? true);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPushPermission(Notification.permission);
      }
    }
  }, [isOpen, currentUser]);

  if (!isOpen) return null;

  const handleEnableBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      if (result === 'granted') {
        setPushEnabled(true);
      }
    } catch {
      // Ignore permission prompt cancellation
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      email: email.trim() || currentUser.email,
      phone: phone.trim(),
      smsOptIn: Boolean(smsEnabled && phone.trim()),
      notificationsEnabled: pushEnabled,
    });
    setSavedMsg(true);
    setTimeout(() => {
      setSavedMsg(false);
      onClose();
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 sm:p-7 shadow-2xl relative border border-slate-200 my-auto max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 text-slate-400 hover:text-slate-600 p-2 rounded-full hover:bg-slate-100 transition"
          aria-label={tr('Close', 'Fermer')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 pr-9">
          <div className="w-10 h-10 rounded-xl bg-[var(--cf-primary-light)] text-[var(--cf-primary)] flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">{t.modals.reminders.title}</h3>
            <p className="text-xs text-slate-500">{t.modals.reminders.subtitle}</p>
          </div>
        </div>

        {/* Segmented Modal Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-4">
          <button
            type="button"
            onClick={() => setActiveTab('test')}
            className={`py-2 px-2 sm:px-3 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition text-center ${
              activeTab === 'test'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0" />
            <span className="truncate">{tr('Test Email & Phone', 'Tester courriel et téléphone')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preferences')}
            className={`py-2 px-2 sm:px-3 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition text-center ${
              activeTab === 'preferences'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0" />
            <span className="truncate">{t.modals.reminders.deliveryChannels}</span>
          </button>
        </div>

        {activeTab === 'test' ? (
          <div className="space-y-4">
            <NotificationTester />
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="py-2 px-5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
                {t.modals.reminders.deliveryChannels}
              </h4>

              {/* Email channel */}
              <div className="py-1.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Mail className="w-4 h-4 text-slate-500 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        {t.modals.reminders.emailTitle}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {tr(
                          'Used for booking receipts, calendar invites, and reminders',
                          'Utilisé pour les confirmations, invitations et rappels'
                        )}
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-[var(--cf-primary)] focus:ring-[var(--cf-primary)] border-slate-300"
                  />
                </div>
                {emailEnabled && (
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={tr('your.email@example.com', 'votre.courriel@exemple.com')}
                    required
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
                  />
                )}
              </div>

              {/* Optional SMS channel */}
              <div className="py-1.5 border-t border-slate-200/70 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Smartphone className="w-4 h-4 text-slate-500 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        {t.modals.reminders.smsTitle}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          {tr('(Optional)', '(Optionnel)')}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {tr(
                          'Optional phone number used only for live SMS appointment & queue alerts',
                          'Numéro optionnel utilisé uniquement pour les alertes SMS de rendez-vous et de file'
                        )}
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={smsEnabled}
                    onChange={(e) => setSmsEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-[var(--cf-primary)] focus:ring-[var(--cf-primary)] border-slate-300"
                  />
                </div>
                {smsEnabled && (
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={tr('+1 (555) 000-0000 (optional)', '+1 (555) 000-0000 (optionnel)')}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
                  />
                )}
              </div>

              {/* Browser Push channel */}
              <div className="flex items-center justify-between py-1.5 border-t border-slate-200/70 gap-3">
                <div className="flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-slate-500 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      {t.modals.reminders.pushTitle}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {pushPermission === 'granted'
                        ? tr(
                            'Browser alerts enabled for real-time queue & check-in updates',
                            'Alertes navigateur activées pour la file en temps réel et l’enregistrement'
                          )
                        : pushPermission === 'denied'
                        ? tr(
                            'Browser permission blocked in site settings',
                            'Permission du navigateur bloquée dans les paramètres du site'
                          )
                        : t.modals.reminders.pushDesc}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pushPermission !== 'granted' && pushPermission !== 'unsupported' && (
                    <button
                      type="button"
                      onClick={handleEnableBrowserPush}
                      className="px-2.5 py-1 text-[11px] font-bold rounded-md border border-[var(--cf-primary)] text-[var(--cf-primary)] hover:bg-[var(--cf-primary-light)] transition"
                    >
                      {tr('Allow', 'Autoriser')}
                    </button>
                  )}
                  <input
                    type="checkbox"
                    checked={pushEnabled}
                    onChange={(e) => setPushEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-[var(--cf-primary)] focus:ring-[var(--cf-primary)] border-slate-300"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.modals.reminders.cadenceLabel}
              </label>
              <select
                value={leadTime}
                onChange={(e) => setLeadTime(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)]"
              >
                {t.modals.reminders.cadenceOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
              <span>
                {tr(
                  'We collect only your email and optional phone number for visit reminders—never shared externally.',
                  'Nous recueillons uniquement votre courriel et numéro optionnel pour les rappels de visite — jamais partagés à l’externe.'
                )}
              </span>
            </div>

            {savedMsg && (
              <div className="p-2 text-center text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-center gap-1.5 font-semibold">
                <Check className="w-3.5 h-3.5" />
                <span>{t.modals.reminders.updatedMsg}</span>
              </div>
            )}

            <div className="pt-1 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                {t.common.close}
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 px-4 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-sm transition active:scale-[0.99]"
              >
                {t.modals.reminders.savePreferences}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

