import React from 'react';
import {
  LayoutGrid,
  Calendar,
  User,
  Tv,
  LogOut,
  HelpCircle,
  ClipboardList,
  ShieldCheck,
  BellRing,
  CalendarCheck,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { BrandLogo } from '../common/BrandLogo';

interface SidebarProps {
  onOpenHelp?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onOpenHelp }) => {
  const { activeTab, setActiveTab, currentUser, userRole, logout, goToHomeOrDashboard, siteConfig, activeClinic, savedClinic, language, t } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const isStaff = userRole === 'doctor';
  const isAdmin = userRole === 'admin';
  const isAdminUnverified = isAdmin && currentUser.verificationStatus !== 'approved';
  const showClinicBrand = userRole !== 'patient' || Boolean(savedClinic);

  const navItems = isAdmin
    ? isAdminUnverified
      ? [{ id: 'admin' as const, label: tr('Admin Verification', 'Vérification Admin'), icon: ShieldCheck }]
      : [
          { id: 'admin' as const, label: tr('Admin Console', 'Console Admin'), icon: ShieldCheck },
          { id: 'calendar' as const, label: tr('Clinic Schedule', 'Horaire clinique'), icon: Calendar },
          { id: 'queue' as const, label: tr('Live Queue', 'File en direct'), icon: Tv },
          { id: 'profile' as const, label: t.nav.profile, icon: User },
        ]
    : isStaff
    ? [
        { id: 'dashboard' as const, label: t.nav.staffDashboard, icon: LayoutGrid },
        { id: 'myday' as const, label: tr('My Day', 'Ma journée'), icon: CalendarCheck },
        { id: 'calendar' as const, label: t.nav.staffSchedule, icon: Calendar },
        { id: 'queue' as const, label: t.nav.staffQueue, icon: Tv },
        { id: 'patients' as const, label: t.nav.patients, icon: ClipboardList },
        { id: 'profile' as const, label: t.nav.staffProfile, icon: User },
      ]
    : [
        { id: 'dashboard' as const, label: t.nav.dashboard, icon: LayoutGrid },
        { id: 'calendar' as const, label: t.nav.calendar, icon: Calendar },
        { id: 'reminders' as const, label: tr('Reminders', 'Rappels'), icon: BellRing },
        ...(siteConfig.features.enableLiveQueue
          ? [{ id: 'queue' as const, label: t.nav.queue, icon: Tv }]
          : []),
        { id: 'profile' as const, label: t.nav.profile, icon: User },
      ];

  return (
    <aside className="w-64 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 select-none">
      {/* Top Branding */}
      <div>
        <div className="min-h-20 py-2 flex flex-col items-center justify-center px-4 border-b border-slate-100">
          <button
            type="button"
            onClick={goToHomeOrDashboard}
            className="flex flex-col items-center justify-center group cursor-pointer"
            title={`${siteConfig.clinicBrandName} — ${tr('Go to Dashboard', 'Aller au tableau de bord')}`}
          >
            <BrandLogo
              variant="sidebar"
              language={language}
              alt={showClinicBrand ? siteConfig.clinicBrandName : 'ClinicFlow'}
              clinicLogo={showClinicBrand ? siteConfig.clinicLogo || activeClinic?.clinicLogo : undefined}
              clinicName={showClinicBrand ? activeClinic?.name : undefined}
              className="group-hover:scale-[1.02] transition-transform"
            />
            {(isStaff || isAdmin) && (
              <span
                className={`text-[10px] font-bold uppercase tracking-wider mt-0.5 ${
                  isAdmin ? 'text-[#f0604c]' : 'text-[#204070]'
                }`}
              >
                {isAdmin ? tr('Admin Mode', 'Mode Admin') : tr('Staff Portal', 'Portail Personnel')}
              </span>
            )}
          </button>
        </div>

        {/* Navigation Menu */}
        <nav className="p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                  isActive
                    ? isAdmin || isStaff
                      ? 'bg-[#204070] text-white shadow-xs'
                      : 'bg-[var(--cf-primary)] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <button
            onClick={logout}
            className="w-full flex items-center gap-3.5 px-4 py-3 rounded-lg text-sm font-medium text-slate-600 hover:text-[#f0604c] hover:bg-[#fef1ef] transition-colors mt-2"
          >
            <LogOut className="w-4 h-4 text-slate-400" />
            <span>{t.nav.logout}</span>
          </button>
        </nav>

        {/* Read-only Role Status Card (No cross-role switcher) */}
        <div className="px-6 py-4 mt-2">
          <div
            className={`p-3 rounded-xl border ${
              isAdmin
                ? 'bg-[#204070]/5 border-[#204070]/25'
                : isStaff
                ? 'bg-[#e8f7fa]/70 border-[#58c4d4]/40'
                : 'bg-slate-50 border-slate-200/70'
            }`}
          >
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                {t.nav.activeMode}
              </p>
              <p className="text-xs font-bold text-slate-800 truncate">
                {isAdmin
                  ? tr('Clinic Administrator', 'Administrateur de clinique')
                  : isStaff
                  ? t.common.healthcareProfessional
                  : t.common.patient}
              </p>
            </div>
            <p className="text-[10px] text-slate-500 mt-1 truncate">
              {currentUser.name}
            </p>
            {isStaff && currentUser.doctorId && (
              <p className="text-[10px] font-mono font-semibold text-blue-700 mt-0.5">
                {currentUser.doctorId}
              </p>
            )}
            {(isStaff || isAdmin) && currentUser.verificationStatus !== 'approved' && (
              <p className="text-[10px] font-bold text-amber-700 mt-1">
                {tr('Verification', 'Vérification')}:{' '}
                {language === 'FR'
                  ? currentUser.verificationStatus === 'rejected'
                    ? 'Refusée'
                    : 'En attente'
                  : currentUser.verificationStatus || 'pending'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer Info */}
      <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2 text-slate-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>{t.nav.clinicSystemLive}</span>
        </div>
        <button
          onClick={onOpenHelp}
          className="flex items-center gap-1 text-slate-400 hover:text-[var(--cf-primary)] transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>{t.nav.help}</span>
        </button>
      </div>
    </aside>
  );
};
