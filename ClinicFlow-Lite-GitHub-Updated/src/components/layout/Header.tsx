import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Search,
  Bell,
  ChevronDown,
  Check,
  User,
  LogOut,
  X,
  Calendar as CalendarIcon,
  FileText,
  UserCheck,
  Sparkles,
  ArrowRight,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useClinic, AppTab } from '../../context/ClinicContext';
import { BrandLogo } from '../common/BrandLogo';
import { PWAInstallButton } from '../pwa/PWAInstallBanner';
import { translateDayLabel, translateNotificationText, translateTerm } from '../../i18n/translations';
import {
  isSoundEnabled,
  setSoundEnabled,
  subscribeSoundPreference,
  playSoftToggle,
} from '../../utils/soundEffects';

interface HeaderProps {
  title?: string;
  subtitle?: string;
}

interface SearchResultItem {
  id: string;
  category: 'Appointment' | 'Clinical Record' | 'Doctor' | 'Feature' | 'Page';
  title: string;
  subtitle: string;
  target: {
    type: 'appointment' | 'consultation' | 'page' | 'doctor' | 'feature' | 'date';
    id?: string;
    tab?: AppTab;
    subTab?: 'general' | 'history';
    date?: string;
    doctorName?: string;
    feature?: 'booking' | 'checkin' | 'waitlist' | 'reminders' | 'help';
    title: string;
  };
}

export const Header: React.FC<HeaderProps> = ({ title, subtitle }) => {
  const {
    language,
    setLanguage,
    t,
    currentUser,
    userRole,
    activeTab,
    setActiveTab,
    setSelectedDate,
    setHighlightedAppointmentId,
    setProfileSubTab,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    searchQuery,
    setSearchQuery,
    logout,
    appointments,
    consultationHistory,
    doctors,
    siteConfig,
    activeClinic,
    savedClinic,
    navigateToSearchTarget,
    goToHomeOrDashboard,
    setIsGlobalRemindersOpen,
  } = useClinic();

  const showClinicBrand = userRole !== 'patient' || Boolean(savedClinic);

  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return subscribeSoundPreference(setSoundOn);
  }, []);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      playSoftToggle(true);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getPageTitle = () => {
    if (title) return title;
    if (userRole === 'admin') {
      if (currentUser.verificationStatus !== 'approved') {
        return language === 'FR' ? 'Vérification Admin' : 'Admin Verification';
      }
      switch (activeTab) {
        case 'admin':
          return language === 'FR' ? 'Console Admin' : 'Admin Console';
        case 'calendar':
          return language === 'FR' ? 'Horaire clinique' : 'Clinic Schedule';
        case 'queue':
          return language === 'FR' ? 'Moniteur file en direct' : 'Live Queue Monitor';
        case 'profile':
          return t.header.profile;
        default:
          return language === 'FR' ? 'Console Admin' : 'Admin Console';
      }
    }
    if (userRole === 'doctor') {
      switch (activeTab) {
        case 'dashboard':
          return t.header.staffDashboard;
        case 'myday':
          return language === 'FR' ? 'Horaire de ma journée' : 'My Day Schedule';
        case 'calendar':
          return t.header.staffSchedule;
        case 'queue':
          return t.header.staffQueue;
        case 'patients':
          return t.header.staffPatients;
        case 'profile':
          return t.header.staffProfile;
        default:
          return t.header.staffDashboard;
      }
    }
    switch (activeTab) {
      case 'dashboard':
        return t.header.welcomeBack;
      case 'calendar':
        return t.header.availability;
      case 'reminders':
        return language === 'FR' ? 'Rappels personnels' : 'Personal Reminders';
      case 'queue':
        return t.header.liveQueueTracker;
      case 'profile':
        return t.header.profile;
      default:
        return t.header.welcomeBack;
    }
  };

  const getPageGreeting = () => {
    if (subtitle) return subtitle;
    return `${t.header.hello} ${currentUser.name}`;
  };

  const isStaffVerified =
    (userRole !== 'doctor' && userRole !== 'admin') ||
    currentUser.verificationStatus === 'approved';

  const searchResults: SearchResultItem[] = useMemo(() => {
    if (!searchQuery.trim() || !isStaffVerified) return [];
    const q = searchQuery.toLowerCase().trim();
    const results: SearchResultItem[] = [];
    const fr = language === 'FR';

    const systemFeatures: SearchResultItem[] = [
      ...(siteConfig.features.enableLiveQueue
        ? [
            {
              id: 'feat-queue',
              category: 'Feature' as const,
              title: t.nav.queue,
              subtitle: fr
                ? 'Voir la position estimée et le statut en salle'
                : 'View estimated wait time and exam room queue status',
              target: { type: 'page' as const, tab: 'queue' as const, title: t.nav.queue },
            },
          ]
        : []),
      {
        id: 'feat-calendar',
        category: 'Page',
        title: t.header.availability,
        subtitle: fr
          ? 'Calendrier mensuel des disponibilités et créneaux'
          : 'Monthly availability matrix & open booking slots',
        target: { type: 'page', tab: 'calendar', title: t.header.availability },
      },
      {
        id: 'feat-dashboard',
        category: 'Page',
        title: userRole === 'admin' ? (fr ? 'Console Admin' : 'Admin Console') : t.nav.dashboard,
        subtitle:
          userRole === 'admin'
            ? fr
              ? 'Gérer la clinique, les vérifications et les thèmes'
              : 'Manage clinic settings, verification, and themes'
            : fr
            ? 'Rendez-vous à venir et services cliniques'
            : 'Upcoming appointments & clinic services',
        target: {
          type: 'page',
          tab: userRole === 'admin' ? 'admin' : 'dashboard',
          title: userRole === 'admin' ? (fr ? 'Console Admin' : 'Admin Console') : t.nav.dashboard,
        },
      },
      {
        id: 'feat-profile',
        category: 'Page',
        title: t.nav.profile,
        subtitle: fr
          ? 'Informations personnelles et préférences de clinique'
          : 'Personal information & clinic preferences',
        target: { type: 'page', tab: 'profile', subTab: 'general', title: t.nav.profile },
      },
      ...(userRole === 'doctor'
        ? [
            {
              id: 'feat-myday',
              category: 'Page' as const,
              title: fr ? 'Horaire de ma journée' : 'My Day Schedule',
              subtitle: fr
                ? 'Agenda chronologique du jour et créneaux libres'
                : 'Daily chronological agenda and remaining open slots',
              target: {
                type: 'page' as const,
                tab: 'myday' as const,
                title: fr ? 'Horaire de ma journée' : 'My Day Schedule',
              },
            },
          ]
        : []),
      ...(siteConfig.features.enableConsultationHistory && isStaffVerified
        ? [
            {
              id: 'feat-history',
              category: 'Page' as const,
              title: userRole === 'doctor' ? t.nav.patients : t.profile.historyTab,
              subtitle:
                userRole === 'doctor'
                  ? fr
                    ? 'Répertoire des patients et prise de rendez-vous'
                    : 'Clinic patients directory & appointment scheduling'
                  : fr
                  ? 'Consultations passées et dates de suivi'
                  : 'Past doctor visits & follow-up dates',
              target:
                userRole === 'doctor'
                  ? { type: 'page' as const, tab: 'patients' as const, title: t.nav.patients }
                  : {
                      type: 'page' as const,
                      tab: 'profile' as const,
                      subTab: 'history' as const,
                      title: t.profile.historyTab,
                    },
            },
          ]
        : []),
      ...(siteConfig.features.enableSmartWaitlist
        ? [
            {
              id: 'feat-waitlist',
              category: 'Feature' as const,
              title: t.dashboard.smartWaitlist,
              subtitle: fr
                ? 'Recevoir les alertes automatiques de désistement'
                : 'Join automated cancellation alerts',
              target: { type: 'feature' as const, feature: 'waitlist' as const, title: t.dashboard.smartWaitlist },
            },
          ]
        : []),
      ...(siteConfig.features.enableVirtualCheckIn
        ? [
            {
              id: 'feat-checkin',
              category: 'Feature' as const,
              title: t.dashboard.virtualCheckIn,
              subtitle: fr
                ? 'Enregistrement sans contact pour votre rendez-vous'
                : 'Check in contactless for your appointment',
              target: { type: 'feature' as const, feature: 'checkin' as const, title: t.dashboard.virtualCheckIn },
            },
          ]
        : []),
      ...(siteConfig.features.enableReminders
        ? [
            {
              id: 'feat-reminders',
              category: 'Feature' as const,
              title: t.dashboard.remindersAlerts,
              subtitle: fr
                ? 'Configurer les rappels par courriel, SMS et navigateur'
                : 'Configure Email, optional SMS & Push preferences',
              target: { type: 'feature' as const, feature: 'reminders' as const, title: t.dashboard.remindersAlerts },
            },
          ]
        : []),
      {
        id: 'feat-booking',
        category: 'Feature',
        title: t.dashboard.bookAppointment,
        subtitle: fr
          ? 'Planifier une nouvelle consultation avec un médecin'
          : 'Schedule new consultation with a clinic doctor',
        target: { type: 'feature', feature: 'booking', title: t.dashboard.bookAppointment },
      },
    ];

    systemFeatures.forEach((feat) => {
      if (feat.title.toLowerCase().includes(q) || feat.subtitle.toLowerCase().includes(q)) {
        results.push(feat);
      }
    });

    doctors.forEach((doc) => {
      if (
        doc.name.toLowerCase().includes(q) ||
        doc.specialty.toLowerCase().includes(q) ||
        doc.clinicName.toLowerCase().includes(q)
      ) {
        results.push({
          id: `doc-${doc.id}`,
          category: 'Doctor',
          title: doc.name,
          subtitle: `${translateTerm(doc.specialty, language)} — ${doc.clinicName}`,
          target: {
            type: 'doctor',
            doctorName: doc.name,
            title: doc.name,
          },
        });
      }
    });

    if (isStaffVerified) {
      appointments.forEach((apt) => {
        const translatedType = translateTerm(apt.type, language);
        const translatedDay = translateDayLabel(apt.dayLabel, language);
        if (
          apt.doctorName.toLowerCase().includes(q) ||
          apt.doctorSpecialty.toLowerCase().includes(q) ||
          apt.type.toLowerCase().includes(q) ||
          translatedType.toLowerCase().includes(q) ||
          apt.dayLabel.toLowerCase().includes(q) ||
          apt.date.toLowerCase().includes(q) ||
          apt.patientName.toLowerCase().includes(q) ||
          (apt.patientRelationship && apt.patientRelationship.toLowerCase().includes(q)) ||
          (apt.reason && apt.reason.toLowerCase().includes(q))
        ) {
          results.push({
            id: `apt-${apt.id}`,
            category: 'Appointment',
            title: `${translatedType} — ${apt.doctorName}`,
            subtitle: `${apt.bookedForOther ? `${language === 'FR' ? 'Pour' : 'For'} ${apt.patientName} · ` : ''}${translatedDay} (${apt.date}) • ${apt.time}`,
            target: {
              type: 'appointment',
              id: apt.id,
              tab: 'calendar',
              date: apt.date,
              title: translatedType,
            },
          });
        }
      });

      if (siteConfig.features.enableConsultationHistory && userRole === 'patient') {
        consultationHistory.forEach((rec) => {
          if (
            rec.patientName.toLowerCase().includes(q) ||
            rec.diagnosis.toLowerCase().includes(q) ||
            rec.doctorName.toLowerCase().includes(q)
          ) {
            results.push({
              id: `rec-${rec.id}`,
              category: 'Clinical Record',
              title: `${rec.patientName} — ${rec.diagnosis}`,
              subtitle: `${translateTerm(rec.dateGroup, language)} (${rec.time})`,
              target: {
                type: 'consultation',
                id: rec.id,
                subTab: 'history',
                title: rec.patientName,
              },
            });
          }
        });
      }
    }

    return results;
  }, [searchQuery, appointments, consultationHistory, doctors, siteConfig.features, isStaffVerified, userRole, language, t]);

  const handleSelectResult = (result: SearchResultItem) => {
    navigateToSearchTarget(result.target);
    setSearchFocused(false);
    setMobileSearchOpen(false);
  };

  const handleExecuteSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (searchResults.length > 0) {
      handleSelectResult(searchResults[0]);
    } else if (searchQuery.trim()) {
      setSearchFocused(false);
      setMobileSearchOpen(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleExecuteSearch();
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
    }
  };

  const getCategoryIcon = (cat: SearchResultItem['category']) => {
    switch (cat) {
      case 'Appointment':
        return <CalendarIcon className="w-3.5 h-3.5 text-blue-500" />;
      case 'Clinical Record':
        return <FileText className="w-3.5 h-3.5 text-emerald-500" />;
      case 'Doctor':
        return <UserCheck className="w-3.5 h-3.5 text-purple-500" />;
      case 'Feature':
        return <Sparkles className="w-3.5 h-3.5 text-amber-500" />;
      case 'Page':
        return <Tv className="w-3.5 h-3.5 text-slate-500" />;
    }
  };

  return (
    <header className="min-h-[64px] sm:h-20 bg-white border-b border-slate-200 px-3 sm:px-8 py-2 sm:py-0 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
      {/* Left: Mobile Clickable Logo + Greeting & Page Title */}
      <div className="flex items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
        <div className="md:hidden shrink-0">
          <BrandLogo
            variant="compact"
            alt={showClinicBrand ? siteConfig.clinicBrandName : 'ClinicFlow'}
            clinicLogo={showClinicBrand ? siteConfig.clinicLogo || activeClinic?.clinicLogo : undefined}
            clinicName={showClinicBrand ? activeClinic?.name : undefined}
            onClick={goToHomeOrDashboard}
            language={language}
            title={language === 'FR' ? 'Aller au tableau de bord' : 'Go to Dashboard'}
          />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">{getPageGreeting()}</p>
          <h1 className="text-base sm:text-2xl font-bold tracking-tight text-slate-900 truncate leading-tight">
            {getPageTitle()}
          </h1>
        </div>
      </div>

      {/* Center: Search Bar */}
      <div ref={searchContainerRef} className="hidden md:flex flex-1 max-w-lg mx-4 relative">
        <form onSubmit={handleExecuteSearch} className="relative w-full flex items-center shadow-xs rounded-lg">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              onFocus={() => setSearchFocused(true)}
              onKeyDown={handleKeyDown}
              placeholder={userRole === 'doctor' ? t.header.staffSearchPlaceholder : t.header.searchPlaceholder}
              className="w-full pl-9 pr-8 py-2 text-xs rounded-l-lg border border-r-0 border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[var(--cf-primary)] transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-full"
                title={t.common.close}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-r-lg transition active:scale-[0.98] whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <span>{t.common.search}</span>
          </button>
        </form>

        {searchFocused && searchQuery.trim().length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-50 max-h-96 overflow-y-auto">
            {searchResults.length === 0 ? (
              <div className="p-4 text-center">
                <p className="text-xs text-slate-500 font-medium">
                  {t.header.noDirectRecords} "{searchQuery}"
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {searchResults.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleSelectResult(item)}
                    className="px-3.5 py-2.5 hover:bg-[var(--cf-primary-light)]/70 cursor-pointer transition flex items-center justify-between group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 pr-2">
                      <div className="mt-0.5 p-1 rounded-md bg-white border border-slate-100 shrink-0">
                        {getCategoryIcon(item.category)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-0.5 sm:gap-2.5 shrink-0">
        <div className="hidden lg:block">
          <PWAInstallButton compact />
        </div>
        <button
          onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
          className="md:hidden min-w-[38px] min-h-[38px] p-2 flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition"
          aria-label={t.common.search}
        >
          <Search className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleToggleSound}
          data-no-sound="true"
          className={`min-w-[38px] min-h-[38px] p-2 flex items-center justify-center rounded-lg transition ${
            soundOn
              ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
          }`}
          aria-label={
            soundOn
              ? language === 'FR'
                ? 'Couper les effets sonores'
                : 'Mute sound effects'
              : language === 'FR'
              ? 'Activer les effets sonores'
              : 'Enable sound effects'
          }
          title={
            soundOn
              ? language === 'FR'
                ? 'Effets sonores : activés (cliquer pour couper)'
                : 'Sound effects: Soft On (Click to mute)'
              : language === 'FR'
              ? 'Effets sonores : coupés (cliquer pour activer)'
              : 'Sound effects: Muted (Click to enable)'
          }
        >
          {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        {/* Language Selector (EN / FR) */}
        <div className="relative">
          <button
            onClick={() => {
              setLangMenuOpen(!langMenuOpen);
              setNotifMenuOpen(false);
              setUserMenuOpen(false);
            }}
            className="flex items-center gap-0.5 px-2 sm:px-2.5 min-h-[38px] py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-50 transition whitespace-nowrap"
          >
            <span>{language}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {langMenuOpen && (
            <div className="absolute right-0 mt-2 w-36 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-50 text-xs">
              {(['EN', 'FR'] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => {
                    setLanguage(lang);
                    setLangMenuOpen(false);
                  }}
                  className={`w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-slate-50 ${
                    language === lang ? 'text-[var(--cf-primary)] font-bold' : 'text-slate-700'
                  }`}
                >
                  <span>{t.header.languageNames[lang]}</span>
                  {language === lang && <Check className="w-3 h-3 text-[var(--cf-primary)]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Notifications Bell */}
        <div className="relative">
          <button
            onClick={() => {
              setNotifMenuOpen(!notifMenuOpen);
              setLangMenuOpen(false);
              setUserMenuOpen(false);
            }}
            className="relative min-w-[38px] min-h-[38px] p-2 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-50 transition"
            aria-label={t.header.clinicAlerts}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
            )}
          </button>

          {notifMenuOpen && (
            <div className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                <span className="text-xs font-bold text-slate-800">
                  {t.header.clinicAlerts} ({unreadCount})
                </span>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllNotificationsRead}
                    className="text-[11px] text-[var(--cf-primary)] hover:underline"
                  >
                    {t.header.markAllRead}
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto space-y-2">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">{t.header.noAlerts}</p>
                ) : (
                  notifications.map((n) => {
                    const localizedNotif = translateNotificationText(n.title, n.message, language);
                    return (
                      <div
                        key={n.id}
                        onClick={() => {
                          markNotificationRead(n.id);
                          if (n.date || n.appointmentId || n.type === 'waitlist' || n.type === 'appointment') {
                            setActiveTab('calendar');
                            if (n.date) setSelectedDate(n.date);
                            if (n.appointmentId) setHighlightedAppointmentId(n.appointmentId);
                            setNotifMenuOpen(false);
                          }
                        }}
                        className={`p-2.5 rounded-lg text-xs cursor-pointer transition ${
                          n.read ? 'bg-slate-50 text-slate-600' : 'bg-[var(--cf-primary-light)] text-slate-900 font-medium'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-xs text-slate-900">{localizedNotif.title}</span>
                          <span className="text-[10px] text-slate-400">{translateTerm(n.time, language)}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">{localizedNotif.message}</p>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-2 mt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setNotifMenuOpen(false);
                    setIsGlobalRemindersOpen(true);
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-slate-50 hover:bg-[var(--cf-primary-light)] text-xs font-bold text-[var(--cf-primary)] flex items-center justify-center gap-1.5 transition"
                >
                  <span>
                    {language === 'FR'
                      ? 'Tester les notifications courriel et SMS'
                      : 'Test Email & SMS Notifications'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Profile Avatar & Dropdown (No Cross-Role Switching) */}
        <div className="relative">
          <button
            onClick={() => {
              setUserMenuOpen(!userMenuOpen);
              setLangMenuOpen(false);
              setNotifMenuOpen(false);
            }}
            className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-full hover:bg-slate-50 transition"
          >
            <div className="w-8 h-8 rounded-full bg-[var(--cf-primary)] text-white flex items-center justify-center font-bold text-xs shadow-xs">
              {currentUser.name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .substring(0, 2)
                .toUpperCase()}
            </div>
            <span className="text-xs font-semibold text-slate-800 hidden sm:inline-block">
              {currentUser.name}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline-block" />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50 text-xs">
              <div className="px-3 py-2 border-b border-slate-100">
                <p className="font-bold text-slate-900">{currentUser.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                    currentUser.role === 'admin'
                      ? 'bg-slate-900 text-white'
                      : currentUser.role === 'doctor'
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {currentUser.role === 'admin'
                    ? language === 'FR'
                      ? 'Admin clinique'
                      : 'Clinic Admin'
                    : currentUser.role === 'doctor'
                    ? t.header.staffRoleBadge
                    : t.common.patient}
                </span>
              </div>

              <div className="py-1">
                <button
                  onClick={() => {
                    setActiveTab('profile');
                    setProfileSubTab('general');
                    setUserMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700"
                >
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  <span>{t.header.viewFullProfile}</span>
                </button>
              </div>

              <div className="pt-1 border-t border-slate-100">
                <button
                  onClick={() => {
                    setUserMenuOpen(false);
                    logout();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 text-rose-600 hover:bg-rose-50 font-semibold"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.header.logOut}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Search Overlay */}
      {mobileSearchOpen && (
        <div className="md:hidden absolute top-full left-0 right-0 bg-white border-b border-slate-200 p-3 shadow-lg z-50">
          <form onSubmit={handleExecuteSearch} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t.header.mobileSearchPlaceholder}
                className="w-full min-h-[42px] pl-9 pr-7 py-2 text-sm rounded-lg border border-slate-300"
                autoFocus
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-3.5 py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg shrink-0"
            >
              {t.common.search}
            </button>
          </form>
        </div>
      )}
    </header>
  );
};
