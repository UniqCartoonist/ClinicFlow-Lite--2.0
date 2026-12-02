/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { playSoftClick, playSoftToggle } from './utils/soundEffects';
import { ClinicProvider, useClinic } from './context/ClinicContext';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardView } from './components/dashboard/DashboardView';
import { CalendarView } from './components/calendar/CalendarView';
import { QueueTrackerView } from './components/queue/QueueTrackerView';
import { ProfileView } from './components/profile/ProfileView';
import { StaffDashboardView } from './components/staff/StaffDashboardView';
import { StaffMyDayView } from './components/staff/StaffMyDayView';
import { StaffScheduleView } from './components/staff/StaffScheduleView';
import { StaffQueueView } from './components/staff/StaffQueueView';
import { StaffPatientsView } from './components/staff/StaffPatientsView';
import { AdminDashboardView } from './components/admin/AdminDashboardView';
import { AdminVerificationView } from './components/admin/AdminVerificationView';
import { AuthView } from './components/auth/AuthView';
import { HelpModal } from './components/modals/HelpModal';
import { BookingModal } from './components/modals/BookingModal';
import { CheckInModal } from './components/modals/CheckInModal';
import { WaitlistModal } from './components/modals/WaitlistModal';
import { RemindersModal } from './components/modals/RemindersModal';
import { PersonalRemindersView } from './components/reminders/PersonalRemindersView';
import { OfflineIndicator } from './components/pwa/PWAInstallBanner';
import {
  LayoutGrid,
  Calendar,
  Tv,
  User,
  ClipboardList,
  ShieldCheck,
  Clock,
  X,
  Zap,
  LogOut,
  BellRing,
  CalendarCheck,
} from 'lucide-react';

import { translateNotificationText } from './i18n/translations';

const StaffPendingVerificationGate: React.FC = () => {
  const { currentUser, clinics, logout, setActiveTab, language } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);
  const clinic = clinics.find((c) => c.id === currentUser.clinicId) || clinics[0];
  const isRejected = currentUser.verificationStatus === 'rejected';

  return (
    <div className="max-w-xl mx-auto mt-10 bg-white rounded-2xl p-8 border border-slate-200 shadow-xs text-center space-y-4">
      <div
        className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center ${
          isRejected ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
        }`}
      >
        <Clock className="w-7 h-7" />
      </div>
      <h2 className="text-xl font-bold text-slate-900">
        {isRejected
          ? tr('Staff Verification Not Approved', 'Vérification du personnel refusée')
          : tr(
              'Staff Account Pending Clinic Admin Verification',
              "Compte du personnel en attente d'approbation par l'admin"
            )}
      </h2>
      <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
        {isRejected ? (
          language === 'FR' ? (
            <>
              Votre demande de vérification pour <strong>{currentUser.clinicName || clinic.name}</strong> n'a pas été approuvée. Veuillez contacter l'administrateur de la clinique à{' '}
              <strong className="font-mono">{clinic.adminEmail}</strong>.
            </>
          ) : (
            <>
              Your verification request for <strong>{currentUser.clinicName || clinic.name}</strong> was not approved. Please contact the clinic administrator at{' '}
              <strong className="font-mono">{clinic.adminEmail}</strong>.
            </>
          )
        ) : language === 'FR' ? (
          <>
            Pour protéger la confidentialité des patients, les nouveaux membres du personnel de{' '}
            <strong>{currentUser.clinicName || clinic.name}</strong> ne peuvent pas consulter ni modifier les rendez-vous, files d'attente ou dossiers tant qu'un administrateur à{' '}
            <strong className="font-mono">{clinic.adminEmail}</strong> n'a pas approuvé vos identifiants (
            <span className="font-mono font-semibold">{currentUser.doctorId}</span>).
          </>
        ) : (
          <>
            To protect patient privacy, newly registered staff at{' '}
            <strong>{currentUser.clinicName || clinic.name}</strong> cannot view or edit patient appointments, queues, or records until a clinic administrator at{' '}
            <strong className="font-mono">{clinic.adminEmail}</strong> approves your credentials (
            <span className="font-mono font-semibold">{currentUser.doctorId}</span>).
          </>
        )}
      </p>
      <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className="px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700"
        >
          {tr('View My Staff Profile', 'Voir mon profil professionnel')}
        </button>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{tr('Sign Out', 'Déconnexion')}</span>
        </button>
      </div>
    </div>
  );
};

const MainApp: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    userRole,
    activeTab,
    setActiveTab,
    isAuthenticated,
    authView,
    setAuthView,
    siteConfig,
    setSelectedDate,
    setHighlightedAppointmentId,
    latestAutoEnrollToast,
    dismissAutoEnrollToast,
    isGlobalBookingOpen,
    setIsGlobalBookingOpen,
    bookingPreselectedDate,
    bookingPreselectedTime,
    setBookingPreselectedDate,
    setBookingPreselectedTime,
    setBookingPreselectedDoctor,
    setBookingReferralId,
    isGlobalCheckInOpen,
    setIsGlobalCheckInOpen,
    isGlobalWaitlistOpen,
    setIsGlobalWaitlistOpen,
    isGlobalRemindersOpen,
    setIsGlobalRemindersOpen,
    isGlobalHelpOpen,
    setIsGlobalHelpOpen,
  } = useClinic();

  const [helpOpen, setHelpOpen] = useState(false);

  // Subtle soft click/toggle sounds across interactive UI controls (including AuthView)
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const interactive = target.closest(
        'button, [role="button"], input[type="checkbox"], input[type="radio"], select, summary'
      ) as HTMLElement | null;
      if (!interactive) return;
      if ((interactive as HTMLButtonElement).disabled) return;
      if (interactive.getAttribute('aria-disabled') === 'true') return;
      if (interactive.dataset.noSound === 'true') return;
      if (interactive.dataset.sound === 'confirm') return;

      if (interactive instanceof HTMLInputElement) {
        if (interactive.type === 'checkbox' || interactive.type === 'radio') {
          playSoftToggle(interactive.checked);
          return;
        }
      }

      playSoftClick();
    };

    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);

  // If user is not authenticated or explicitly visiting login/signup view
  if (!isAuthenticated || authView) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6"
        style={{ backgroundColor: siteConfig.theme.canvasBg || '#f6f9fc' }}
      >
        <AuthView
          initialMode={authView || 'login'}
          onClose={isAuthenticated ? () => setAuthView(null) : undefined}
          isModal={false}
        />
      </div>
    );
  }

  const isStaffUnverified =
    userRole === 'doctor' && currentUser.verificationStatus !== 'approved';
  const isAdminUnverified =
    userRole === 'admin' && currentUser.verificationStatus !== 'approved';

  return (
    <div
      className="min-h-screen flex flex-col md:flex-row antialiased text-slate-800"
      style={{ backgroundColor: siteConfig.theme.canvasBg || '#f6f9fc' }}
    >
      {/* Sidebar for Desktop */}
      <div className="hidden md:flex">
        <Sidebar onOpenHelp={() => setHelpOpen(true)} />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-8">
        <OfflineIndicator />
        <Header />

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 overflow-y-auto">
          {userRole === 'admin' ? (
            isAdminUnverified ? (
              <AdminVerificationView />
            ) : (
              <>
                {(activeTab === 'admin' || activeTab === 'dashboard') && <AdminDashboardView />}
                {activeTab === 'calendar' && <StaffScheduleView />}
                {activeTab === 'queue' && <StaffQueueView />}
                {activeTab === 'profile' && <ProfileView />}
              </>
            )
          ) : userRole === 'doctor' ? (
            isStaffUnverified && activeTab !== 'profile' ? (
              <StaffPendingVerificationGate />
            ) : (
              <>
                {activeTab === 'dashboard' && <StaffDashboardView />}
                {activeTab === 'myday' && <StaffMyDayView />}
                {activeTab === 'calendar' && <StaffScheduleView />}
                {activeTab === 'queue' && <StaffQueueView />}
                {activeTab === 'patients' && <StaffPatientsView />}
                {activeTab === 'profile' && <ProfileView />}
              </>
            )
          ) : (
            <>
              {activeTab === 'dashboard' && <DashboardView />}
              {activeTab === 'calendar' && <CalendarView />}
              {activeTab === 'reminders' && <PersonalRemindersView />}
              {activeTab === 'queue' &&
                (siteConfig.features.enableLiveQueue ? <QueueTrackerView /> : <DashboardView />)}
              {activeTab === 'profile' && <ProfileView />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label={language === 'FR' ? 'Navigation mobile' : 'Mobile Navigation'}
        className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 py-1.5 grid grid-flow-col auto-cols-fr gap-1 z-40 shadow-lg"
      >
        {(userRole === 'admin'
          ? isAdminUnverified
            ? [
                {
                  id: 'admin' as const,
                  label: language === 'FR' ? 'Vérification' : 'Verification',
                  icon: ShieldCheck,
                },
              ]
            : [
                { id: 'admin' as const, label: language === 'FR' ? 'Admin' : 'Admin', icon: ShieldCheck },
                { id: 'calendar' as const, label: t.nav.staffSchedule, icon: Calendar },
                { id: 'queue' as const, label: t.nav.queueShort, icon: Tv },
                { id: 'profile' as const, label: t.nav.profile, icon: User },
              ]
          : userRole === 'doctor'
          ? [
              { id: 'dashboard' as const, label: t.nav.staffDashboard, icon: LayoutGrid },
              { id: 'myday' as const, label: language === 'FR' ? 'Ma journée' : 'My Day', icon: CalendarCheck },
              { id: 'calendar' as const, label: t.nav.staffSchedule, icon: Calendar },
              { id: 'queue' as const, label: t.nav.queueShort, icon: Tv },
              { id: 'patients' as const, label: t.nav.patientsShort, icon: ClipboardList },
              { id: 'profile' as const, label: t.nav.profile, icon: User },
            ]
          : [
              { id: 'dashboard' as const, label: t.nav.dashboard, icon: LayoutGrid },
              { id: 'calendar' as const, label: t.nav.calendar, icon: Calendar },
              { id: 'reminders' as const, label: language === 'FR' ? 'Rappels' : 'Reminders', icon: BellRing },
              ...(siteConfig.features.enableLiveQueue
                ? [{ id: 'queue' as const, label: t.nav.queueShort, icon: Tv }]
                : []),
              { id: 'profile' as const, label: t.nav.profile, icon: User },
            ]
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[48px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl text-[10px] font-bold leading-tight transition ${
                isActive
                  ? userRole === 'admin' || userRole === 'doctor'
                    ? 'text-[#204070] bg-slate-100/80'
                    : 'text-[var(--cf-primary)] bg-[var(--cf-primary-light)]/70'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate w-full text-center">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Auto-Enrollment Live Alert Toast */}
      {latestAutoEnrollToast && (
        <div className="fixed top-3 left-3 right-3 sm:left-auto sm:top-4 sm:right-4 z-50 sm:max-w-md bg-white border-2 border-emerald-500 rounded-2xl shadow-2xl p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 text-amber-500" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <span>{t.templateNav.toastTitle}</span>
                </p>
                <button
                  onClick={dismissAutoEnrollToast}
                  className="text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition"
                  aria-label={t.common.close}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {
                  translateNotificationText(
                    latestAutoEnrollToast.notification.title,
                    latestAutoEnrollToast.notification.message,
                    language
                  ).message
                }
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  onClick={() => {
                    setActiveTab('calendar');
                    setSelectedDate(latestAutoEnrollToast.date);
                    setHighlightedAppointmentId(latestAutoEnrollToast.appointment.id);
                    dismissAutoEnrollToast();
                  }}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-2xs transition"
                >
                  {t.templateNav.viewInCalendar}
                </button>
                <button
                  onClick={dismissAutoEnrollToast}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 rounded-lg transition"
                >
                  {t.common.dismiss}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Modals */}
      <BookingModal
        isOpen={isGlobalBookingOpen}
        onClose={() => {
          setIsGlobalBookingOpen(false);
          setBookingPreselectedDate(undefined);
          setBookingPreselectedTime(undefined);
          setBookingPreselectedDoctor(undefined);
          setBookingReferralId(undefined);
        }}
        preselectedDate={bookingPreselectedDate}
        preselectedTime={bookingPreselectedTime}
      />
      <CheckInModal
        isOpen={isGlobalCheckInOpen}
        onClose={() => setIsGlobalCheckInOpen(false)}
      />
      <WaitlistModal
        isOpen={isGlobalWaitlistOpen}
        onClose={() => setIsGlobalWaitlistOpen(false)}
      />
      <RemindersModal
        isOpen={isGlobalRemindersOpen}
        onClose={() => setIsGlobalRemindersOpen(false)}
      />
      <HelpModal
        isOpen={helpOpen || isGlobalHelpOpen}
        onClose={() => {
          setHelpOpen(false);
          setIsGlobalHelpOpen(false);
        }}
      />
    </div>
  );
};

const GOOGLE_MAPS_JS_KEY = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const MapsQuotaBanner: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => (
  <div
    role="status"
    className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-amber-950 shadow-xs"
  >
    <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
      <p className="font-medium leading-snug">
        <strong>Google Maps Platform free quota reached.</strong> Live place autocomplete and map previews may be temporarily limited.{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-bold text-amber-900 hover:text-amber-950"
        >
          View quota troubleshooting &amp; billing guide
        </a>
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="px-2.5 py-1 rounded-md border border-amber-300 bg-white/80 hover:bg-white text-[11px] font-bold text-amber-900 shrink-0"
      >
        Dismiss
      </button>
    </div>
  </div>
);

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  const content = (
    <>
      {mapsQuotaExceeded && <MapsQuotaBanner onDismiss={() => setMapsQuotaExceeded(false)} />}
      <ClinicProvider>
        <MainApp />
      </ClinicProvider>
    </>
  );

  if (GOOGLE_MAPS_JS_KEY) {
    return (
      <APIProvider apiKey={GOOGLE_MAPS_JS_KEY} region="CA">
        {content}
      </APIProvider>
    );
  }

  return content;
}

