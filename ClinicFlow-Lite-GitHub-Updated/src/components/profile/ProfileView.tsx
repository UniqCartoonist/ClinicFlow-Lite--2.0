import React, { useState } from 'react';
import {
  Edit2,
  FileText,
  Plus,
  UserCheck,
  MapPin,
  Users,
  Trash2,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { ConsultationHistoryItem, DependentProfile } from '../../types/clinic';
import { ConsultationDetailModal } from '../modals/ConsultationDetailModal';
import { EditProfileModal } from '../modals/EditProfileModal';
import { ManageHoursModal } from '../modals/ManageHoursModal';
import { translateTerm } from '../../i18n/translations';
import { PasswordStrengthChecklist } from '../common/PasswordStrengthChecklist';
import { evaluatePasswordStrength } from '../../utils/passwordValidation';
import { PWAInstallButton } from '../pwa/PWAInstallBanner';
import { ClinicAddressFinder } from '../common/ClinicAddressFinder';

export const ProfileView: React.FC = () => {
  const {
    language,
    t,
    currentUser,
    userRole,
    updateProfile,
    consultationHistory,
    searchQuery,
    profileSubTab,
    setProfileSubTab,
    selectedConsultationId,
    setSelectedConsultationId,
    doctors,
    clinics,
    savedClinic,
    savePreferredClinic,
    registerPatientWithDoctor,
    changeUserPassword,
    siteConfig,
    openBookingModal,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [selectedRecord, setSelectedRecord] = useState<ConsultationHistoryItem | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [hoursModalOpen, setHoursModalOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [dateFilter, setDateFilter] = useState<'All' | "May'23" | '2026'>('All');
  const [chosenDocId, setChosenDocId] = useState(doctors[0]?.id || 'dr-smith');
  const [selectedClinicDraft, setSelectedClinicDraft] = useState(savedClinic?.id || '');
  const [savingClinic, setSavingClinic] = useState(false);
  const [showAddDependent, setShowAddDependent] = useState(false);
  const [depName, setDepName] = useState('');
  const [depRelationship, setDepRelationship] = useState('Child');
  const [depDob, setDepDob] = useState('');
  const [savingDependent, setSavingDependent] = useState(false);
  const [depError, setDepError] = useState<string | null>(null);

  React.useEffect(() => {
    setSelectedClinicDraft(savedClinic?.id || '');
  }, [savedClinic?.id]);

  React.useEffect(() => {
    const clinicDocs = savedClinic
      ? doctors.filter((d) => d.clinicId === savedClinic.id)
      : doctors;
    if (clinicDocs.length > 0 && !clinicDocs.some((d) => d.id === chosenDocId)) {
      setChosenDocId(clinicDocs[0].id);
    }
  }, [savedClinic, doctors, chosenDocId]);

  React.useEffect(() => {
    if (selectedConsultationId) {
      const rec = consultationHistory.find((c) => c.id === selectedConsultationId);
      if (rec) {
        setSelectedRecord(rec);
        setDetailModalOpen(true);
      }
    }
  }, [selectedConsultationId, consultationHistory]);

  const handleOpenRecord = (record: ConsultationHistoryItem) => {
    setSelectedRecord(record);
    setDetailModalOpen(true);
  };

  const handleCloseRecord = () => {
    setDetailModalOpen(false);
    setSelectedConsultationId(null);
  };

  const handleToggleNotifications = () => {
    updateProfile({
      notificationsEnabled: !currentUser.notificationsEnabled,
    });
  };

  const filteredHistory = consultationHistory.filter((item) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        item.patientName.toLowerCase().includes(q) ||
        item.diagnosis.toLowerCase().includes(q) ||
        item.time.toLowerCase().includes(q)
      );
    }
    if (dateFilter === "May'23") {
      return item.dateGroup.includes('2023') || item.date.includes('2023');
    }
    if (dateFilter === '2026') {
      return item.date.includes('2026') || item.dateGroup === 'Today' || item.dateGroup === 'Yesterday';
    }
    return true;
  });

  const groupedHistory: Record<string, ConsultationHistoryItem[]> = {};
  filteredHistory.forEach((item) => {
    if (!groupedHistory[item.dateGroup]) {
      groupedHistory[item.dateGroup] = [];
    }
    groupedHistory[item.dateGroup].push(item);
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Profile Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 flex-wrap">
        <button
          onClick={() => setProfileSubTab('general')}
          className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold transition ${
            profileSubTab === 'general'
              ? 'bg-[var(--cf-primary)] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          {t.profile.generalTab}
        </button>
        {siteConfig.features.enableConsultationHistory && (
          <button
            onClick={() => setProfileSubTab('history')}
            className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold transition ${
              profileSubTab === 'history'
                ? 'bg-[var(--cf-primary)] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {t.profile.historyTab}
          </button>
        )}
      </div>

      {/* Subtab 1: General Profile (NO bio and NO age displayed) */}
      {profileSubTab === 'general' && (
        <div className="space-y-6 max-w-4xl">
          {/* Card 1: My Profile Header */}
          <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-4">{t.profile.myProfile}</h3>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[var(--cf-primary)] text-white flex items-center justify-center font-bold text-lg sm:text-xl shadow-xs ring-4 ring-[var(--cf-primary-light)] shrink-0">
                  {currentUser.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .substring(0, 2)
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h4 className="text-base font-bold text-slate-900 truncate">{currentUser.name}</h4>
                  <p className="text-xs text-slate-500 font-medium">
                    {currentUser.role === 'admin'
                      ? tr('Clinic Administrator', 'Administrateur de clinique')
                      : currentUser.role === 'doctor'
                      ? translateTerm(currentUser.specialty || 'ENT', language)
                      : t.common.patient}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {currentUser.location ||
                      (userRole === 'patient' && !savedClinic
                        ? tr('No usual clinic saved yet', 'Aucune clinique habituelle enregistrée')
                        : '')}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setEditModalOpen(true)}
                className="flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200 transition shrink-0"
              >
                <span>{t.common.edit}</span>
                <Edit2 className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </div>

          {/* Card 2: Personal Information (Bio and Age removed cleanly) */}
          <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h3 className="text-sm font-bold text-slate-900">{t.profile.personalInformation}</h3>
              <button
                onClick={() => setEditModalOpen(true)}
                className="flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200 transition shrink-0"
              >
                <span>{t.common.edit}</span>
                <Edit2 className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div>
                <span className="text-slate-400 block text-[11px] mb-1">{t.profile.name}</span>
                <span className="font-semibold text-slate-800">{currentUser.name}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px] mb-1">
                  {t.profile.dob} <span className="text-slate-400">{tr('(18+ verification)', '(Vérification 18+)')}</span>
                </span>
                <span className="font-semibold text-slate-800 tabular-nums">{currentUser.dateOfBirth}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px] mb-1">
                  {t.profile.phoneNumber} <span className="text-slate-400">{tr('(Optional SMS)', '(SMS facultatif)')}</span>
                </span>
                <span className="font-semibold text-slate-800 font-mono">
                  {currentUser.phone || tr('Not provided', 'Non renseigné')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px] mb-1">{t.profile.emailAddress}</span>
                <span className="font-semibold text-slate-800">{currentUser.email}</span>
              </div>
            </div>
          </div>

          {/* Patient Usual Clinic Card */}
          {userRole === 'patient' && (
            <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900">{tr('Usual Clinic', 'Clinique habituelle')}</h3>
                </div>
                {savedClinic && (
                  <span className="px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px] shrink-0">
                    {tr('Saved Option', 'Clinique enregistrée')}
                  </span>
                )}
              </div>

              {savedClinic ? (
                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{savedClinic.name}</p>
                      <p className="text-slate-600 mt-0.5">
                        {savedClinic.address} · {savedClinic.city}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{translateTerm(savedClinic.hours, language)}</p>
                    </div>
                    <button
                      type="button"
                      disabled={savingClinic}
                      onClick={async () => {
                        setSavingClinic(true);
                        await savePreferredClinic(null);
                        setSavingClinic(false);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition disabled:opacity-50"
                    >
                      {tr('Clear Saved Clinic', 'Effacer la clinique')}
                    </button>
                  </div>

                  <div className="pt-3 border-t border-emerald-200/70 space-y-2.5">
                    <p className="font-semibold text-slate-700">
                      {tr(
                        'Search by clinic address or name to switch your usual clinic:',
                        'Recherchez par adresse ou nom pour changer votre clinique habituelle :'
                      )}
                    </p>
                    <ClinicAddressFinder
                      mode="select-registered"
                      selectedClinicId={selectedClinicDraft || savedClinic.id}
                      onSelectRegisteredClinic={(c) => setSelectedClinicDraft(c.id)}
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingClinic || !selectedClinicDraft || selectedClinicDraft === savedClinic.id}
                        onClick={async () => {
                          if (!selectedClinicDraft) return;
                          setSavingClinic(true);
                          await savePreferredClinic(selectedClinicDraft);
                          setSavingClinic(false);
                        }}
                        className="px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white font-bold rounded-lg transition disabled:opacity-50"
                      >
                        {tr('Switch Usual Clinic', 'Changer de clinique')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                  <p className="text-slate-600">
                    {tr(
                      'You have not saved a usual clinic yet. Search by clinic name or street address via Google Maps to see which clinics are registered with ClinicFlow:',
                      'Vous n’avez pas encore enregistré de clinique habituelle. Recherchez par nom ou adresse via Google Maps pour voir les cliniques enregistrées sur ClinicFlow :'
                    )}
                  </p>
                  <ClinicAddressFinder
                    mode="select-registered"
                    selectedClinicId={selectedClinicDraft}
                    onSelectRegisteredClinic={(c) => setSelectedClinicDraft(c.id)}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingClinic || !selectedClinicDraft}
                      onClick={async () => {
                        if (!selectedClinicDraft) return;
                        setSavingClinic(true);
                        await savePreferredClinic(selectedClinicDraft);
                        setSavingClinic(false);
                      }}
                      className="px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white font-bold rounded-lg transition disabled:opacity-50"
                    >
                      {tr('Save Usual Clinic', 'Enregistrer la clinique')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Patient Registered Doctor Card */}
          {userRole === 'patient' && (
            <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">{tr('Primary Clinic Doctor', 'Médecin traitant à la clinique')}</h3>
              </div>

              {currentUser.registeredDoctorName ? (
                <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{translateTerm(currentUser.registeredDoctorName, language)}</p>
                    <p className="text-slate-600 mt-0.5">{tr('Registered primary physician', 'Médecin traitant attitré')}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px] shrink-0">
                    {tr('Registered', 'Attitré')}
                  </span>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                  <p className="text-slate-600">
                    {tr(
                      'You are not registered with a clinic doctor yet. Choose one below to register:',
                      'Vous n’êtes pas encore inscrit auprès d’un médecin de la clinique. Choisissez-en un ci-dessous :'
                    )}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={chosenDocId}
                      onChange={(e) => setChosenDocId(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      {(savedClinic
                        ? doctors.filter((d) => d.clinicId === savedClinic.id)
                        : doctors
                      ).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({translateTerm(d.specialty, language)}) — {d.clinicName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const doc = doctors.find((d) => d.id === chosenDocId);
                        if (doc) registerPatientWithDoctor(doc.id, doc.name);
                      }}
                      className="px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white font-bold rounded-lg transition"
                    >
                      {tr('Register with Doctor', 'S’inscrire avec ce médecin')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Family & Dependents Card (Book on Behalf) */}
          {userRole === 'patient' && (
            <div className="bg-white rounded-2xl p-4 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--cf-primary)] shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {tr('Family & Dependents (Book on Behalf)', 'Famille et personnes à charge (Réserver pour un proche)')}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {tr(
                        'Save children or family members here for fast 1-click selection when booking appointments for someone else.',
                        'Enregistrez vos enfants ou proches ici pour les sélectionner en un clic lors d’une réservation pour une autre personne.'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddDependent((v) => !v);
                    setDepError(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] hover:brightness-95 text-xs font-bold transition shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showAddDependent ? tr('Close', 'Fermer') : tr('Add Family Member', 'Ajouter un proche')}</span>
                </button>
              </div>

              {showAddDependent && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                  {depError && (
                    <p className="text-rose-700 font-semibold">{depError}</p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">{tr('Full Name *', 'Nom complet *')}</label>
                      <input
                        type="text"
                        value={depName}
                        onChange={(e) => setDepName(e.target.value)}
                        placeholder={tr('e.g. Leo Stark', 'ex. Léo Tremblay')}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">{tr('Relationship *', 'Lien *')}</label>
                      <select
                        value={depRelationship}
                        onChange={(e) => setDepRelationship(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Child">{translateTerm('Child', language)}</option>
                        <option value="Parent / Senior">{translateTerm('Parent / Senior', language)}</option>
                        <option value="Spouse / Partner">{translateTerm('Spouse / Partner', language)}</option>
                        <option value="Family Member">{translateTerm('Family Member', language)}</option>
                        <option value="Care Recipient">{translateTerm('Care Recipient', language)}</option>
                        <option value="Other">{translateTerm('Other', language)}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        {tr('Date of Birth', 'Date de naissance')} <span className="font-normal text-slate-400">{tr('(Optional)', '(Facultatif)')}</span>
                      </label>
                      <input
                        type="date"
                        value={depDob}
                        onChange={(e) => setDepDob(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddDependent(false);
                        setDepError(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 font-semibold"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="button"
                      disabled={savingDependent}
                      onClick={async () => {
                        if (depName.trim().length < 2) {
                          setDepError(
                            tr(
                              'Please enter a full name (at least 2 characters).',
                              'Veuillez entrer un nom complet (au moins 2 caractères).'
                            )
                          );
                          return;
                        }
                        setSavingDependent(true);
                        const nextDep: DependentProfile = {
                          id: `dep-${Date.now()}`,
                          name: depName.trim(),
                          relationship: depRelationship,
                          ...(depDob ? { dateOfBirth: depDob } : {}),
                        };
                        await updateProfile({
                          dependents: [...(currentUser.dependents || []), nextDep],
                        });
                        setSavingDependent(false);
                        setDepName('');
                        setDepDob('');
                        setShowAddDependent(false);
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white font-bold disabled:opacity-50"
                    >
                      {savingDependent ? tr('Saving...', 'Enregistrement...') : tr('Save Family Member', 'Enregistrer le proche')}
                    </button>
                  </div>
                </div>
              )}

              {currentUser.dependents && currentUser.dependents.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {currentUser.dependents.map((dep) => (
                    <div
                      key={dep.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{dep.name}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {translateTerm(dep.relationship, language)}
                          {dep.dateOfBirth ? ` · ${tr('DOB', 'DDN')}: ${dep.dateOfBirth}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextList = (currentUser.dependents || []).filter((d) => d.id !== dep.id);
                          await updateProfile({ dependents: nextList });
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                        aria-label={tr(`Remove ${dep.name}`, `Retirer ${dep.name}`)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                !showAddDependent && (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200/70 rounded-xl p-3.5">
                    {tr(
                      'No family members saved yet. You can add them here or save them while booking an appointment.',
                      'Aucun proche enregistré pour l’instant. Vous pouvez en ajouter ici ou lors de la prise de rendez-vous.'
                    )}
                  </p>
                )
              )}
            </div>
          )}

          {/* Doctor View Specific */}
          {userRole === 'doctor' && (
            <>
              <div className="bg-white rounded-2xl p-6 sm:p-7 border border-slate-200/80 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900 mb-4">{t.staff.profile.credentialsTitle}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-5 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[11px] mb-1">{t.staff.profile.doctorId}</span>
                    <span className="font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded inline-block">
                      {currentUser.doctorId || 'MD-40829'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px] mb-1">{t.staff.profile.staffTitle}</span>
                    <span className="font-semibold text-slate-800">
                      {translateTerm(currentUser.staffTitle || 'Attending Physician', language)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px] mb-1">{t.staff.profile.assignedRoom}</span>
                    <span className="font-semibold text-slate-800">
                      {translateTerm(currentUser.assignedRoom || 'Room 1', language)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px] mb-1">{t.staff.profile.yearsExperience}</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {currentUser.yearsExperience ?? 10} {t.staff.profile.yearsSuffix}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-6 sm:p-7 border border-slate-200/80 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900 mb-4">{t.profile.clinicManagementHours}</h3>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {translateTerm(currentUser.clinicName || 'Medical Center (Main Clinic)', language)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1 font-mono">
                      {translateTerm(currentUser.clinicHours || 'Mon to Fri • 8:00 AM – 4:00 PM', language)}
                    </p>
                  </div>
                  <button
                    onClick={() => setHoursModalOpen(true)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition"
                  >
                    {t.profile.manageHours}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* General Settings */}
          <div className="bg-white rounded-2xl p-6 sm:p-7 border border-slate-200/80 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 mb-4">{t.profile.generalSettings}</h3>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 py-3 border-b border-slate-100">
              <div>
                <p className="text-xs font-semibold text-slate-800">{t.profile.changePassword}</p>
                <p className="text-[11px] text-slate-400">{t.profile.changePasswordDesc}</p>
              </div>
              <button
                onClick={() => {
                  setPasswordModalOpen(true);
                  setPasswordError(null);
                  setPasswordSuccess(false);
                }}
                className="px-4 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-lg border border-slate-200 transition"
              >
                {t.profile.changeBtn}
              </button>
            </div>

            <div className="flex items-center justify-between py-3 border-b border-slate-100">
              <div>
                <p className="text-xs font-semibold text-slate-800">{t.profile.notifications}</p>
                <p className="text-[11px] text-slate-400">{t.profile.notificationsDesc}</p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">{t.profile.enableNotifications}</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={currentUser.notificationsEnabled}
                    onChange={handleToggleNotifications}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--cf-primary)]"></div>
                </label>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">{tr('iPhone & Mobile App Install', 'Installation iPhone et mobile')}</p>
                <p className="text-[11px] text-slate-400">
                  {tr(
                    'Add ClinicFlow to your iPhone Home Screen for full-screen app access.',
                    'Ajoutez ClinicFlow à votre écran d’accueil iPhone pour un accès plein écran.'
                  )}
                </p>
              </div>
              <PWAInstallButton compact alwaysShowGuide />
            </div>
          </div>
        </div>
      )}

      {/* Subtab 2: Consultation History */}
      {profileSubTab === 'history' && siteConfig.features.enableConsultationHistory && (
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h3 className="text-lg font-bold text-slate-900">{t.profile.historyTitle}</h3>

            <div className="flex items-center gap-3">
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as 'All' | "May'23" | '2026')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
              >
                <option value="All">{t.profile.allRecords}</option>
                <option value="May'23">{tr("May'23", 'Mai 2023')}</option>
                <option value="2026">{t.common.november2026}</option>
              </select>

              <button
                onClick={() => openBookingModal()}
                className="flex items-center gap-1.5 px-4 py-2 bg-[var(--cf-primary)] hover:bg-[var(--cf-primary-dark)] text-white text-xs font-bold rounded-lg shadow-2xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.profile.newAppointment}</span>
              </button>
            </div>
          </div>

          <div className="space-y-6">
            {Object.keys(groupedHistory).length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-400">
                {t.profile.noHistoryMsg}
              </div>
            ) : (
              Object.entries(groupedHistory).map(([groupTitle, records]) => (
                <div key={groupTitle} className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {translateTerm(groupTitle, language)}
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {records.map((rec) => (
                      <div
                        key={rec.id}
                        onClick={() => handleOpenRecord(rec)}
                        className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-[var(--cf-primary)]/50 transition cursor-pointer flex items-center justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0">
                            {rec.patientName
                              .split(' ')
                              .map((n) => n[0])
                              .join('')
                              .substring(0, 2)}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900 text-xs truncate max-w-[130px]">
                              {rec.patientName}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono mt-0.5 tabular-nums">
                              {rec.time}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenRecord(rec);
                          }}
                          className="p-1.5 text-slate-400 hover:text-[var(--cf-primary)] rounded-md hover:bg-slate-100 transition"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <ConsultationDetailModal
        item={selectedRecord}
        isOpen={detailModalOpen}
        onClose={handleCloseRecord}
      />

      <EditProfileModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        section="personal"
      />

      <ManageHoursModal
        isOpen={hoursModalOpen}
        onClose={() => setHoursModalOpen(false)}
      />

      {/* Change Password Modal */}
      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl relative border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{t.profile.changePassword}</h3>
            {passwordSuccess ? (
              <div className="text-center py-4">
                <p className="text-xs font-semibold text-emerald-600 mb-4">
                  {t.profile.passwordUpdated}
                </p>
                <button
                  onClick={() => {
                    setPasswordModalOpen(false);
                    setPasswordSuccess(false);
                    setCurrentPwd('');
                    setNewPwd('');
                  }}
                  className="w-full py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg"
                >
                  {t.common.done}
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPasswordError(null);
                  const check = evaluatePasswordStrength(newPwd, language);
                  if (!check.isValid) {
                    setPasswordError(check.errorMessage);
                    return;
                  }
                  const res = await changeUserPassword(currentPwd, newPwd);
                  if (!res.ok) {
                    setPasswordError(
                      res.error
                        ? translateTerm(res.error, language)
                        : tr('Current password is incorrect.', 'Le mot de passe actuel est incorrect.')
                    );
                    return;
                  }
                  setPasswordSuccess(true);
                }}
                className="space-y-3"
              >
                {passwordError && (
                  <p className="text-[11px] font-semibold text-rose-600">{passwordError}</p>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.profile.currentPassword}
                  </label>
                  <input
                    type="password"
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.profile.newPassword}
                  </label>
                  <input
                    type="password"
                    value={newPwd}
                    onChange={(e) => {
                      setNewPwd(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder={tr('9+ chars, capital, number, symbol', '9+ car., majuscule, chiffre, symbole')}
                    required
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                  />
                  <PasswordStrengthChecklist password={newPwd} />
                </div>
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPasswordModalOpen(false)}
                    className="flex-1 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg"
                  >
                    {t.common.save}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
