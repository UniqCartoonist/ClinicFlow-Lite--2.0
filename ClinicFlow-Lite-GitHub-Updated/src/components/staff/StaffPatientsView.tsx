import React, { useMemo, useState } from 'react';
import {
  Search,
  CalendarPlus,
  Send,
  Calendar,
  Users,
  Check,
  X,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import { StaffAppointmentModal, StaffModalMode } from '../modals/StaffAppointmentModal';
import { getLocalTodayDateString } from '../../utils/appointmentProximity';

interface PatientDirectoryRow {
  key: string;
  name: string;
  email?: string;
  phone?: string;
  upcomingCount: number;
  pastCount: number;
  nextVisitLabel?: string;
  latestDoctor?: string;
  dependentsCount: number;
}

export const StaffPatientsView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    activeClinic,
    clinicPatients,
    appointments,
    doctors,
    searchQuery,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [localSearch, setLocalSearch] = useState(searchQuery || '');
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [staffModal, setStaffModal] = useState<{
    open: boolean;
    mode: StaffModalMode;
    preselectedDoctorId?: string;
  }>({
    open: false,
    mode: 'book',
  });

  const clinicId = currentUser.clinicId || activeClinic.id;
  const clinicDoctors = useMemo(
    () => doctors.filter((d) => !d.clinicId || d.clinicId === clinicId),
    [doctors, clinicId]
  );
  const selfDoctorMatch = useMemo(
    () =>
      clinicDoctors.find(
        (d) =>
          d.id === currentUser.id ||
          d.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
      ),
    [clinicDoctors, currentUser.id, currentUser.name]
  );

  const todayStr = getLocalTodayDateString(currentUser.timezone);

  const patientRows = useMemo<PatientDirectoryRow[]>(() => {
    const map = new Map<string, PatientDirectoryRow>();

    clinicPatients.forEach((p) => {
      const key = p.name.trim().toLowerCase();
      map.set(key, {
        key: p.id || key,
        name: p.name,
        email: p.email,
        phone: p.phone,
        upcomingCount: 0,
        pastCount: 0,
        dependentsCount: p.dependents?.length || 0,
      });
    });

    const clinicApts = appointments.filter((a) => a.status !== 'cancelled');
    clinicApts.forEach((apt) => {
      const key = apt.patientName.trim().toLowerCase();
      const existing = map.get(key) || {
        key: apt.patientId || key,
        name: apt.patientName,
        upcomingCount: 0,
        pastCount: 0,
        dependentsCount: 0,
      };

      const isUpcoming = apt.date >= todayStr && apt.status !== 'completed';
      if (isUpcoming) {
        existing.upcomingCount += 1;
        if (!existing.nextVisitLabel) {
          existing.nextVisitLabel = `${apt.date} · ${apt.time.split(' - ')[0]}`;
        }
      } else {
        existing.pastCount += 1;
      }

      if (!existing.latestDoctor && apt.doctorName) {
        existing.latestDoctor = apt.doctorName;
      }
      map.set(key, existing);
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [clinicPatients, appointments, todayStr]);

  const query = (localSearch || searchQuery).toLowerCase().trim();
  const filteredPatients = patientRows.filter((p) => {
    if (!query) return true;
    return (
      p.name.toLowerCase().includes(query) ||
      (p.email && p.email.toLowerCase().includes(query)) ||
      (p.phone && p.phone.toLowerCase().includes(query)) ||
      (p.latestDoctor && p.latestDoctor.toLowerCase().includes(query))
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header + Search + Quick Scheduling CTA */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.staff.patients.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.staff.patients.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setStaffModal({
                  open: true,
                  mode: 'book',
                  preselectedDoctorId: selfDoctorMatch?.id,
                })
              }
              className="px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>{tr('Book Appointment', 'Réserver un rendez-vous')}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setStaffModal({
                  open: true,
                  mode: 'refer',
                })
              }
              className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-[var(--cf-primary)]" />
              <span>{tr('Refer Patient', 'Référer un patient')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder={t.staff.patients.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <span className="text-xs font-mono font-semibold text-slate-500 tabular-nums">
            {t.staff.patients.recordsCount.replace('{count}', String(filteredPatients.length))}
          </span>
        </div>
      </div>

      {actionBanner && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{actionBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-emerald-700 hover:text-emerald-900 p-1 rounded"
            aria-label={tr('Dismiss notification', 'Fermer la notification')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Privacy-Safe Patient Directory Grid (Scheduling Metadata Only — No Clinical Notes) */}
      {filteredPatients.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-slate-200/80 text-center text-xs text-slate-400">
          {t.staff.patients.noRecords}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPatients.map((patient) => (
            <div
              key={patient.key}
              className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center font-bold text-xs shrink-0">
                      {patient.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{patient.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {patient.email || patient.phone || activeClinic.name}
                      </p>
                    </div>
                  </div>
                  <Users className="w-4 h-4 text-slate-400 shrink-0" />
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0" />
                    <span className="font-mono tabular-nums">
                      {patient.nextVisitLabel
                        ? `${tr('Next:', 'Prochaine :')} ${patient.nextVisitLabel}`
                        : `${patient.upcomingCount} ${tr('upcoming', 'à venir')} · ${patient.pastCount} ${tr('past', 'passée(s)')}`}
                    </span>
                  </div>
                  {patient.latestDoctor && (
                    <p className="text-[11px] text-slate-500">
                      {tr('Clinician:', 'Clinicien :')} {translateTerm(patient.latestDoctor, language)}
                    </p>
                  )}
                  {patient.dependentsCount > 0 && (
                    <p className="text-[11px] text-slate-500">
                      {patient.dependentsCount}{' '}
                      {patient.dependentsCount === 1
                        ? tr('saved family member', 'proche enregistré')
                        : tr('saved family members', 'proches enregistrés')}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {patient.upcomingCount} {tr('upcoming', 'à venir')}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setStaffModal({
                        open: true,
                        mode: 'book',
                        preselectedDoctorId: selfDoctorMatch?.id,
                      })
                    }
                    className="px-2.5 py-1 rounded-md bg-[var(--cf-primary-light)] hover:brightness-95 text-[var(--cf-primary-dark)] text-[11px] font-bold transition whitespace-nowrap"
                  >
                    {tr('Book Slot', 'Réserver')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setStaffModal({
                        open: true,
                        mode: 'refer',
                      })
                    }
                    className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition whitespace-nowrap"
                  >
                    {tr('Refer', 'Référer')}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <StaffAppointmentModal
        isOpen={staffModal.open}
        mode={staffModal.mode}
        onClose={() => setStaffModal((prev) => ({ ...prev, open: false }))}
        preselectedDoctorId={staffModal.preselectedDoctorId}
        onSuccess={(msg) => {
          setActionBanner(msg);
          setTimeout(() => setActionBanner(null), 5000);
        }}
      />
    </div>
  );
};
