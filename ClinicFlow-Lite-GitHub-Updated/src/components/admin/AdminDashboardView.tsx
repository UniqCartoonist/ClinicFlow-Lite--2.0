import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Sliders,
  Building2,
  Palette,
  ClipboardList,
  Plus,
  Trash2,
  RotateCcw,
  Users,
  Check,
  MapPin,
  Upload,
  AlertTriangle,
  Sun,
  Moon,
  Save,
  PhoneCall,
  Lock,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import { DEFAULT_SITE_CONFIG } from '../../data/initialData';
import { SiteConfig, ClinicFacility, GooglePlaceProfile } from '../../types/clinic';
import { PasswordStrengthChecklist } from '../common/PasswordStrengthChecklist';
import { BrandLogo } from '../common/BrandLogo';
import { evaluatePasswordStrength } from '../../utils/passwordValidation';
import { getContrastFeedback } from '../../utils/themeContrast';
import { NotificationTester } from '../notifications/NotificationTester';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';
import { ClinicAddressFinder } from '../common/ClinicAddressFinder';

type AdminSubTab = 'verification' | 'content' | 'booking' | 'clinics' | 'theme';

const THEME_PRESETS = [
  {
    name: 'ClinicFlow Lite (Default)',
    nameFr: 'ClinicFlow Lite (Par défaut)',
    primaryColor: '#17859a',
    primaryDarkColor: '#11697a',
    primaryLightColor: '#e8f7fa',
    secondaryColor: '#204070',
    buttonColor: '#17859a',
    accentColor: '#f0604c',
    bannerColor: '#204070',
    canvasBg: '#f6f9fc',
    surfaceMode: 'light' as const,
  },
  {
    name: 'Deep Navy & Teal',
    nameFr: 'Bleu marine et sarcelle',
    primaryColor: '#204070',
    primaryDarkColor: '#162d50',
    primaryLightColor: '#edf2f9',
    secondaryColor: '#17859a',
    buttonColor: '#204070',
    accentColor: '#58c4d4',
    bannerColor: '#204070',
    canvasBg: '#f6f9fc',
    surfaceMode: 'light' as const,
  },
  {
    name: 'Coral Warmth',
    nameFr: 'Chaleur corail',
    primaryColor: '#d94e3b',
    primaryDarkColor: '#b83d2c',
    primaryLightColor: '#fef1ef',
    secondaryColor: '#204070',
    buttonColor: '#d94e3b',
    accentColor: '#17859a',
    bannerColor: '#204070',
    canvasBg: '#faf8f8',
    surfaceMode: 'light' as const,
  },
  {
    name: 'Emerald Senior Care',
    nameFr: 'Émeraude soins aînés',
    primaryColor: '#0f766e',
    primaryDarkColor: '#115e59',
    primaryLightColor: '#e6f7f5',
    secondaryColor: '#1e3a5f',
    buttonColor: '#0f766e',
    accentColor: '#f0604c',
    bannerColor: '#134e4a',
    canvasBg: '#f6faf9',
    surfaceMode: 'light' as const,
  },
  {
    name: 'High-Contrast Slate (Dark)',
    nameFr: 'Ardoise contraste élevé (Sombre)',
    primaryColor: '#22a3ba',
    primaryDarkColor: '#17859a',
    primaryLightColor: '#164e63',
    secondaryColor: '#334155',
    buttonColor: '#0e7490',
    accentColor: '#f0604c',
    bannerColor: '#0f172a',
    canvasBg: '#0f172a',
    surfaceMode: 'dark' as const,
  },
];

const countWords = (text: string) => {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

export const AdminDashboardView: React.FC = () => {
  const {
    language,
    currentUser,
    siteConfig,
    saveSiteConfig,
    clinics,
    clinicConfigs,
    activeClinicId,
    activeClinic,
    setActiveClinicId,
    createClinicProfile,
    updateClinicFacility,
    verifyClinicAddress,
    doctors,
    addDoctorToClinic,
    removeDoctorFromClinic,
    staffVerificationRequests,
    approveStaffVerification,
    rejectStaffVerification,
    clinicAdminVerificationRequests,
    approveAdminVerification,
    rejectAdminVerification,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [subTab, setSubTab] = useState<AdminSubTab>('verification');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Clinic-scoped editing guard (Admin only edits their own assigned clinic)
  const adminHomeClinicId = currentUser.clinicId || activeClinic.id;
  const isViewingOwnClinic = activeClinic.id === adminHomeClinicId;
  const savedConfigForActiveClinic = clinicConfigs[activeClinic.id] || siteConfig;

  // Draft Config for explicit Save / Cancel workflow
  const [draftConfig, setDraftConfig] = useState<SiteConfig>(savedConfigForActiveClinic);
  const [draftClinic, setDraftClinic] = useState<ClinicFacility>(activeClinic);

  useEffect(() => {
    setDraftConfig(savedConfigForActiveClinic);
  }, [activeClinic.id, savedConfigForActiveClinic]);

  useEffect(() => {
    setDraftClinic(activeClinic);
  }, [activeClinic]);

  // Logo upload ref
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Word-limit live preview input
  const [previewNoteText, setPreviewNoteText] = useState('');

  // Time slots input
  const [newTimeSlot, setNewTimeSlot] = useState('');

  // Add Doctor form
  const [newDocName, setNewDocName] = useState('');
  const [newDocSpecialty, setNewDocSpecialty] = useState('General Practice');
  const [newDocRoom, setNewDocRoom] = useState('Room 1');

  // Booking rules add inputs
  const [newInjuryOption, setNewInjuryOption] = useState('');
  const [newApptType, setNewApptType] = useState('');

  // Address check state
  const [checkingAddress, setCheckingAddress] = useState(false);
  const [addressCheckFeedback, setAddressCheckFeedback] = useState<string | null>(null);

  // New Clinic Setup form (requires Google Maps address with publicly listed telephone number)
  const [newClinicPlace, setNewClinicPlace] = useState<GooglePlaceProfile | null>(null);
  const [newClinicDisplayName, setNewClinicDisplayName] = useState('');
  const [clinicHours, setClinicHours] = useState('Mon to Fri • 8:00 AM – 5:00 PM');
  const [clinicAdminEmail, setClinicAdminEmail] = useState('');
  const [clinicAdminPassword, setClinicAdminPassword] = useState('');
  const [clinicRoomsInput, setClinicRoomsInput] = useState('Room 1, Room 2, Triage Bay A');
  const [clinicFormError, setClinicFormError] = useState<string | null>(null);

  const flashBanner = (msg: string) => {
    setErrorBanner(null);
    setStatusBanner(msg);
    playConfirmChime();
    setTimeout(() => setStatusBanner(null), 4000);
  };

  const showError = (msg: string) => {
    setStatusBanner(null);
    setErrorBanner(msg);
    playSoftNotice();
  };

  const pendingRequests = staffVerificationRequests.filter((r) => r.status === 'pending');
  const pendingAdminRequests = clinicAdminVerificationRequests.filter(
    (r) => r.stage === 'authority-pending' || r.stage === 'manual-pending' || r.stage === 'phone-pending'
  );
  const clinicDoctors = doctors.filter((d) => d.clinicId === activeClinic.id || !d.clinicId);

  const handleSaveConfigChanges = async (customNext?: SiteConfig, successLabel?: string) => {
    setErrorBanner(null);
    setSaving(true);
    try {
      const targetPayload = customNext || draftConfig;
      const res = await saveSiteConfig(targetPayload, activeClinic.id);
      if (!res.ok) {
        showError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Could not save changes.', 'Impossible d’enregistrer les modifications.')
        );
        return;
      }
      if (customNext) setDraftConfig(customNext);
      flashBanner(
        successLabel ||
          tr(`Saved changes for ${activeClinic.name}.`, `Modifications enregistrées pour ${activeClinic.name}.`)
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCancelDraftConfig = () => {
    setDraftConfig(savedConfigForActiveClinic);
    setErrorBanner(null);
    flashBanner(tr('Discarded unsaved draft edits.', 'Modifications non enregistrées annulées.'));
  };

  const handleSaveClinicDetails = async () => {
    setErrorBanner(null);
    setSaving(true);
    try {
      const res = await updateClinicFacility(activeClinic.id, {
        name: draftClinic.name,
        phone: draftClinic.phone,
        address: draftClinic.address,
        hours: draftClinic.hours,
        verificationStatus: draftClinic.verificationStatus,
        addressVerified: draftClinic.addressVerified,
        addressVerificationNote: draftClinic.addressVerificationNote,
        verifiedCoordinates: draftClinic.verifiedCoordinates,
      });
      if (!res.ok) {
        showError(
          res.error
            ? translateTerm(res.error, language)
            : tr('Could not save clinic information.', 'Impossible d’enregistrer les infos de la clinique.')
        );
        return;
      }
      flashBanner(tr(`Updated details for ${draftClinic.name}.`, `Détails mis à jour pour ${draftClinic.name}.`));
    } finally {
      setSaving(false);
    }
  };

  const handleCheckAddress = async () => {
    setCheckingAddress(true);
    setAddressCheckFeedback(null);
    try {
      const res = await verifyClinicAddress(draftClinic.address, draftClinic.city);
      setAddressCheckFeedback(
        `${translateTerm(res.note, language)}${res.normalizedAddress ? ` (${res.normalizedAddress})` : ''}`
      );
      setDraftClinic((prev) => ({
        ...prev,
        addressVerified: res.verified,
        addressVerificationNote: res.note,
        verifiedCoordinates: res.coordinates,
      }));
    } finally {
      setCheckingAddress(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      showError(tr('Please upload a logo image smaller than 1.5 MB.', 'Veuillez téléverser un logo de moins de 1,5 Mo.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftConfig((prev) => ({ ...prev, clinicLogo: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddTimeSlot = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTimeSlot.trim();
    if (!cleaned) return;
    if (!draftConfig.availableTimeSlots.includes(cleaned)) {
      setDraftConfig((prev) => ({
        ...prev,
        availableTimeSlots: [...prev.availableTimeSlots, cleaned],
      }));
    }
    setNewTimeSlot('');
  };

  const handleAddInjuryArea = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newInjuryOption.trim();
    if (!trimmed) return;
    if (!draftConfig.bookingConfig.injuryAreas.includes(trimmed)) {
      setDraftConfig((prev) => ({
        ...prev,
        bookingConfig: {
          ...prev.bookingConfig,
          injuryAreas: [...prev.bookingConfig.injuryAreas, trimmed],
        },
      }));
    }
    setNewInjuryOption('');
  };

  const handleAddApptType = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newApptType.trim();
    if (!trimmed) return;
    if (!draftConfig.bookingConfig.appointmentTypes.includes(trimmed)) {
      setDraftConfig((prev) => ({
        ...prev,
        bookingConfig: {
          ...prev.bookingConfig,
          appointmentTypes: [...prev.bookingConfig.appointmentTypes, trimmed],
        },
      }));
    }
    setNewApptType('');
  };

  const handleCreateClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    setClinicFormError(null);
    if (!newClinicPlace || !newClinicPlace.hasListedPhone || !newClinicPlace.phone) {
      setClinicFormError(
        tr(
          'Please look up and select a clinic address on Google Maps that has a publicly listed telephone number.',
          'Veuillez sélectionner sur Google Maps une adresse de clinique ayant un numéro de téléphone public.'
        )
      );
      return;
    }
    if (!clinicAdminEmail.trim() || !clinicAdminPassword.trim()) return;
    const pwdCheck = evaluatePasswordStrength(clinicAdminPassword, language);
    if (!pwdCheck.isValid) {
      setClinicFormError(pwdCheck.errorMessage);
      return;
    }
    const rooms = clinicRoomsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await createClinicProfile({
      placeId: newClinicPlace.placeId,
      name: newClinicDisplayName.trim() || newClinicPlace.name,
      city: newClinicPlace.city,
      address: newClinicPlace.formattedAddress,
      phone: newClinicPlace.phone,
      hours: clinicHours,
      adminEmail: clinicAdminEmail,
      adminPassword: clinicAdminPassword,
      rooms: rooms.length ? rooms : ['Room 1', 'Room 2'],
    });
    if (!res.ok || !res.clinic) {
      setClinicFormError(
        res.error
          ? translateTerm(res.error, language)
          : tr('Could not create clinic profile.', 'Impossible de créer le profil de la clinique.')
      );
      return;
    }
    setNewClinicPlace(null);
    setNewClinicDisplayName('');
    setClinicAdminEmail('');
    setClinicAdminPassword('');
    flashBanner(
      tr(
        `Created clinic "${res.clinic.name}" (${res.clinic.city}) with admin login ${res.clinic.adminEmail}.`,
        `Clinique « ${res.clinic.name} » (${res.clinic.city}) créée avec l’identifiant admin ${res.clinic.adminEmail}.`
      )
    );
  };

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocName.trim()) return;
    const added = await addDoctorToClinic({
      name: newDocName.trim(),
      specialty: newDocSpecialty.trim() || 'General Practice',
      clinicId: activeClinic.id,
      clinicName: activeClinic.name,
      room: newDocRoom.trim() || 'Room 1',
    });
    if (!added) {
      showError(tr('You can only add doctors to the clinic you manage.', 'Vous ne pouvez ajouter des médecins qu’à la clinique que vous gérez.'));
      return;
    }
    setNewDocName('');
    flashBanner(tr(`Added ${added.name} to ${activeClinic.name}.`, `${added.name} ajouté à ${activeClinic.name}.`));
  };

  const primaryContrast = getContrastFeedback(
    draftConfig.theme.buttonColor || draftConfig.theme.primaryColor,
    '#ffffff',
    language
  );
  const maxWordsPreviewLimit = draftConfig.bookingConfig.maxReasonWords || 30;
  const previewWordsCount = countWords(previewNoteText);

  const tabs: { id: AdminSubTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    {
      id: 'verification',
      label: tr('Staff & Doctors', 'Personnel et médecins'),
      icon: ShieldCheck,
      badge:
        pendingRequests.length + pendingAdminRequests.length > 0
          ? pendingRequests.length + pendingAdminRequests.length
          : undefined,
    },
    { id: 'content', label: tr('Website Text & Features', 'Textes et fonctionnalités'), icon: Sliders },
    { id: 'booking', label: tr('Booking Form & Hours', 'Formulaire et heures'), icon: ClipboardList },
    { id: 'clinics', label: tr('Clinic Info & Address', 'Infos et adresse de clinique'), icon: Building2 },
    { id: 'theme', label: tr('Colours, Logo & Notifications', 'Couleurs, logo et alertes'), icon: Palette },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Admin Control Header */}
      <div
        className="text-white rounded-2xl p-4 sm:p-6 border border-white/10 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        style={{ backgroundColor: draftConfig.theme.bannerColor || '#204070' }}
      >
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#7ee0ee] mb-1">
            <ShieldCheck className="w-4 h-4 text-[#f0604c]" />
            <span>{tr('Clinic Administration Console', 'Console d’administration de clinique')}</span>
          </div>
          <h2 className="text-xl font-bold text-white">
            {activeClinic.name} — {activeClinic.city}
          </h2>
          <p className="text-xs sm:text-sm text-slate-200 mt-0.5">
            {tr(
              `Signed in as ${currentUser.name} (${currentUser.email}). Changes are isolated strictly to your clinic.`,
              `Connecté en tant que ${currentUser.name} (${currentUser.email}). Les modifications s’appliquent uniquement à votre clinique.`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs">
            <span className="text-[#7ee0ee] block text-[10px] uppercase font-bold">
              {tr('Pending Staff', 'Personnel en attente')}
            </span>
            <span className="font-bold text-white tabular-nums text-sm">{pendingRequests.length}</span>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs">
            <span className="text-[#7ee0ee] block text-[10px] uppercase font-bold">
              {tr('Active Clinics', 'Cliniques actives')}
            </span>
            <span className="font-bold text-white tabular-nums text-sm">{clinics.length}</span>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs">
            <span className="text-[#7ee0ee] block text-[10px] uppercase font-bold">
              {tr('Doctors Here', 'Médecins ici')}
            </span>
            <span className="font-bold text-white tabular-nums text-sm">{clinicDoctors.length}</span>
          </div>
        </div>
      </div>

      {/* Strict Clinic Isolation Warning if viewing a clinic not owned by this admin */}
      {!isViewingOwnClinic && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <span>
              {language === 'FR' ? (
                <>
                  Vous consultez <strong>{activeClinic.name}</strong> en lecture seule. Votre compte admin est autorisé uniquement pour votre clinique.
                </>
              ) : (
                <>
                  You are viewing <strong>{activeClinic.name}</strong> in read-only mode. Your admin account is authorized only for your own clinic.
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveClinicId(adminHomeClinicId)}
            className="px-3.5 py-2 rounded-lg bg-amber-700 text-white text-xs font-bold shrink-0"
          >
            {tr('Switch Back to My Clinic', 'Revenir à ma clinique')}
          </button>
        </div>
      )}

      {statusBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 flex-wrap">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 min-h-[42px] sm:min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition ${
                isActive
                  ? 'bg-[var(--cf-primary)] text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                    isActive ? 'bg-white text-slate-900' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: STAFF VERIFICATION & ROSTER ==================== */}
      {subTab === 'verification' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            {/* Clinic Administrator Authority Confirmation Queue */}
            {clinicAdminVerificationRequests.length > 0 && (
              <div className="bg-white rounded-2xl p-6 border-[1.5px] border-slate-200/90 shadow-xs space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[var(--cf-primary)]" />
                    <span>{tr('Clinic Administrator Requests', 'Demandes d’administrateur de clinique')}</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tr(
                      `Applicants for ${activeClinic.name} require verified clinic line ownership and your administrative authority confirmation before accessing records.`,
                      `Les candidats pour ${activeClinic.name} nécessitent une ligne officielle vérifiée et votre confirmation d’autorité avant d’accéder aux dossiers.`
                    )}
                  </p>
                </div>

                <div className="space-y-3">
                  {clinicAdminVerificationRequests.map((admReq) => {
                    const isSelf = admReq.userId === currentUser.id;
                    const canConfirmAuthority =
                      !isSelf &&
                      (admReq.stage === 'authority-pending' ||
                        (admReq.stage === 'manual-pending' && Boolean(admReq.manualSubmittedAt)));

                    return (
                      <div
                        key={admReq.id}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900">{admReq.fullName}</span>
                            <span className="text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded">
                              {admReq.position}
                            </span>
                            {admReq.phoneVerified ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <PhoneCall className="w-3 h-3" />
                                <span>{tr('Phone Verified', 'Tél. vérifié')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                <Lock className="w-3 h-3" />
                                <span>
                                  {admReq.clinicHasVerifiedPhone
                                    ? tr('Phone Verification Pending', 'Vérif. tél. en attente')
                                    : tr('Manual Verification', 'Vérification manuelle')}
                                </span>
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                admReq.stage === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : admReq.stage === 'rejected'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-sky-50 text-sky-800 border border-sky-200'
                              }`}
                            >
                              {admReq.stage === 'approved'
                                ? tr('Approved', 'Approuvé')
                                : admReq.stage === 'rejected'
                                ? tr('Rejected', 'Refusé')
                                : admReq.stage === 'authority-pending'
                                ? tr('Ready for Authority Confirmation', 'Prêt pour confirmation')
                                : admReq.stage === 'manual-pending'
                                ? tr('Manual Review', 'Examen manuel')
                                : tr('Phone Pending', 'Tél. en attente')}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 font-mono">{admReq.email}</p>
                          {admReq.manualReason && (
                            <p className="text-[11px] text-slate-700 bg-white px-2.5 py-1.5 rounded border border-slate-200">
                              <strong>{tr('Manual Details:', 'Justificatifs :')}</strong> {admReq.manualReason}
                            </p>
                          )}
                        </div>

                        {admReq.stage === 'approved' || admReq.stage === 'rejected' ? (
                          <span className="text-[11px] text-slate-400 shrink-0">
                            {admReq.reviewedBy
                              ? `${tr('Reviewed by', 'Vérifié par')} ${admReq.reviewedBy}`
                              : admReq.stage}
                          </span>
                        ) : (
                          <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            <button
                              type="button"
                              disabled={!canConfirmAuthority || !isViewingOwnClinic}
                              onClick={async () => {
                                const r = await approveAdminVerification(admReq.id);
                                if (r.ok) {
                                  flashBanner(
                                    tr(
                                      `Confirmed authority and activated ${admReq.fullName} for ${admReq.clinicName}.`,
                                      `Autorité confirmée et compte de ${admReq.fullName} activé pour ${admReq.clinicName}.`
                                    )
                                  );
                                } else {
                                  showError(
                                    r.error
                                      ? translateTerm(r.error, language)
                                      : tr('Authority confirmation failed.', 'Échec de la confirmation.')
                                  );
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold rounded-lg transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{tr('Confirm Authority & Activate', 'Confirmer et activer')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={!isViewingOwnClinic || isSelf}
                              onClick={async () => {
                                const r = await rejectAdminVerification(admReq.id);
                                if (r.ok) {
                                  flashBanner(tr(`Declined ${admReq.fullName}.`, `${admReq.fullName} refusé.`));
                                } else {
                                  showError(
                                    r.error
                                      ? translateTerm(r.error, language)
                                      : tr('Action denied.', 'Action refusée.')
                                  );
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-white hover:bg-rose-50 disabled:opacity-45 text-rose-600 border border-rose-200 text-xs font-bold rounded-lg transition"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{tr('Decline', 'Refuser')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {tr('Staff Account Approval Queue', 'File d’approbation du personnel')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  `New staff accounts for ${activeClinic.name} stay locked until approved here.`,
                  `Les nouveaux comptes du personnel pour ${activeClinic.name} restent verrouillés jusqu’à leur approbation.`
                )}
              </p>
            </div>

            {staffVerificationRequests.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                {tr('No staff verification requests yet.', 'Aucune demande de vérification du personnel.')}
              </div>
            ) : (
              <div className="space-y-3">
                {staffVerificationRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">{req.staffName}</span>
                        <span className="text-[11px] font-mono font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                          {req.doctorId}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            req.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : req.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {translateTerm(req.status, language)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {translateTerm(req.staffTitle, language)} • {translateTerm(req.specialty, language)} •{' '}
                        {tr('Clinic:', 'Clinique :')} <strong>{req.clinicName}</strong>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {req.staffEmail} · {translateTerm(req.assignedRoom, language)} ·{' '}
                        {tr('Requested', 'Demandé le')} {req.requestedAt}
                      </p>
                    </div>

                    {req.status === 'pending' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await approveStaffVerification(req.id);
                            if (r.ok)
                              flashBanner(
                                tr(
                                  `Approved ${req.staffName} for ${req.clinicName}.`,
                                  `${req.staffName} approuvé pour ${req.clinicName}.`
                                )
                              );
                            else
                              showError(
                                r.error
                                  ? translateTerm(r.error, language)
                                  : tr('Approval failed.', 'Échec de l’approbation.')
                              );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{tr('Approve', 'Approuver')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await rejectStaffVerification(req.id);
                            if (r.ok) flashBanner(tr(`Rejected ${req.staffName}.`, `${req.staffName} refusé.`));
                            else
                              showError(
                                r.error
                                  ? translateTerm(r.error, language)
                                  : tr('Action denied.', 'Action refusée.')
                              );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold rounded-lg transition"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{tr('Deny', 'Refuser')}</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {req.reviewedBy
                          ? `${tr('Reviewed by', 'Vérifié par')} ${req.reviewedBy}`
                          : translateTerm(req.status, language)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>

          {/* Active Clinic Clinician Roster */}
          <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--cf-primary)]" />
              <span>{tr(`Doctors at ${activeClinic.name}`, `Médecins à ${activeClinic.name}`)}</span>
            </h3>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {clinicDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">{doc.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {translateTerm(doc.specialty, language)} · {translateTerm(doc.room, language)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDoctorFromClinic(doc.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition"
                    title={tr('Remove doctor', 'Retirer le médecin')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddDoctor} className="pt-3 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-bold text-slate-700">
                {tr(`Add a Doctor to ${activeClinic.name}`, `Ajouter un médecin à ${activeClinic.name}`)}
              </p>
              <input
                type="text"
                value={newDocName}
                onChange={(e) => setNewDocName(e.target.value)}
                placeholder={tr('Dr. Full Name', 'Dre / Dr Nom complet')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newDocSpecialty}
                  onChange={(e) => setNewDocSpecialty(e.target.value)}
                  placeholder={tr('Specialty', 'Spécialité')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                />
                <input
                  type="text"
                  value={newDocRoom}
                  onChange={(e) => setNewDocRoom(e.target.value)}
                  placeholder={tr('Room', 'Salle')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                />
              </div>
              <button
                type="submit"
                disabled={!isViewingOwnClinic}
                className="w-full min-h-[42px] py-2 bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr('Add Doctor', 'Ajouter un médecin')}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: WEBSITE TEXT & FEATURES ==================== */}
      {subTab === 'content' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                {tr('Website Words & Patient Notices', 'Textes du site et avis aux patients')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Website / Clinic Display Name', 'Nom affiché du site / de la clinique')}
                  </label>
                  <input
                    type="text"
                    value={draftConfig.clinicBrandName}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, clinicBrandName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Help / Nurse Line Phone', 'Téléphone aide / ligne infirmière')}
                  </label>
                  <input
                    type="text"
                    value={draftConfig.emergencyPhone}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, emergencyPhone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Front Desk Location Name', 'Emplacement de la réception')}
                  </label>
                  <input
                    type="text"
                    value={draftConfig.receptionStation}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, receptionStation: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Front Desk Hours', 'Heures de la réception')}
                  </label>
                  <input
                    type="text"
                    value={draftConfig.receptionHours}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, receptionHours: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Home Welcome Title', 'Titre d’accueil')}
                  </label>
                  <input
                    type="text"
                    value={draftConfig.heroTitle}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, heroTitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Home Welcome Subtitle', 'Sous-titre d’accueil')}
                  </label>
                  <textarea
                    rows={2}
                    value={draftConfig.heroSubtitle}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, heroSubtitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Wait-Time Estimate Explanation', 'Explication du temps d’attente estimé')}
                  </label>
                  <textarea
                    rows={2}
                    value={draftConfig.queueDisclaimer}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, queueDisclaimer: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Privacy Notice Shown During Booking', 'Avis de confidentialité lors de la réservation')}
                  </label>
                  <textarea
                    rows={2}
                    value={draftConfig.privacyNotice}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, privacyNotice: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Turn Features On or Off', 'Activer ou désactiver des fonctions')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    `Choose which sections patients can see at ${activeClinic.name}.`,
                    `Choisissez les sections visibles par les patients à ${activeClinic.name}.`
                  )}
                </p>
              </div>

              <div className="space-y-2.5 text-xs">
                {(
                  [
                    {
                      key: 'showHeroBanner',
                      label: tr('Show Welcome Banner', 'Afficher la bannière d’accueil'),
                      desc: tr('Top greeting card on the home page', 'Carte d’accueil en haut de la page principale'),
                    },
                    {
                      key: 'enableSmartWaitlist',
                      label: tr('Waitlist for Cancelled Spots', 'Liste d’attente pour places annulées'),
                      desc: tr('Let patients ask for earlier open spots', 'Permettre aux patients de demander une place plus tôt'),
                    },
                    {
                      key: 'enableVirtualCheckIn',
                      label: tr('Mobile Check-In', 'Enregistrement mobile'),
                      desc: tr('Allow patients to check in from their phone', 'Permettre aux patients de s’enregistrer sur téléphone'),
                    },
                    {
                      key: 'enableReminders',
                      label: tr('Email & SMS Reminders', 'Rappels courriel et SMS'),
                      desc: tr('Appointment and personal reminder tools', 'Outils de rappel de rendez-vous et personnels'),
                    },
                    {
                      key: 'enableLiveQueue',
                      label: tr('Live Wait-Time Estimate', 'Estimation d’attente en direct'),
                      desc: tr('Show live estimated queue position', 'Afficher la position estimée dans la file'),
                    },
                    {
                      key: 'enableConsultationHistory',
                      label: tr('Past Visit History Tab', 'Onglet historique des visites'),
                      desc: tr('View past appointment dates & summaries', 'Consulter les dates et résumés des visites passées'),
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{item.label}</p>
                      <p className="text-[11px] text-slate-500">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftConfig.features[item.key]}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          features: { ...p.features, [item.key]: e.target.checked },
                        }))
                      }
                      className="w-5 h-5 rounded text-[var(--cf-primary)]"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 bg-white p-4 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={handleCancelDraftConfig}
              className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel Unsaved Changes', 'Annuler les modifications')}
            </button>
            <button
              type="button"
              disabled={saving || !isViewingOwnClinic}
              onClick={() => handleSaveConfigChanges()}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? tr('Saving...', 'Enregistrement...')
                  : tr('Save Changes', 'Enregistrer')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: BOOKING FORM, TIME SLOTS & HOURS ==================== */}
      {subTab === 'booking' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                {tr('Scheduling, Word Limits & Reminders', 'Horaire, limites de mots et rappels')}
              </h3>

              <div className="space-y-3 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <div>
                    <p className="font-bold text-slate-900">
                      {tr('Accept Online Bookings', 'Accepter les réservations en ligne')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {tr('Turn off to pause online bookings temporarily', 'Désactiver pour suspendre les réservations en ligne')}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftConfig.bookingOpen}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, bookingOpen: e.target.checked }))}
                    className="w-5 h-5 rounded"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {tr('Visit Length', 'Durée de visite')}
                    </label>
                    <select
                      value={draftConfig.appointmentDurationMinutes}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          appointmentDurationMinutes: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      {[15, 20, 30, 45, 60].map((m) => (
                        <option key={m} value={m}>
                          {m} {tr('minutes', 'minutes')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {tr('Default Email Reminder', 'Rappel courriel par défaut')}
                    </label>
                    <select
                      value={draftConfig.defaultEmailReminderMinutes}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          defaultEmailReminderMinutes: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value={1440}>{tr('1 day before', '1 jour avant')}</option>
                      <option value={4320}>{tr('3 days before', '3 jours avant')}</option>
                      <option value={10080}>{tr('7 days before', '7 jours avant')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {tr('Default SMS Reminder', 'Rappel SMS par défaut')}
                    </label>
                    <select
                      value={draftConfig.defaultSmsReminderMinutes}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          defaultSmsReminderMinutes: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value={60}>{tr('1 hour before', '1 heure avant')}</option>
                      <option value={120}>{tr('2 hours before', '2 heures avant')}</option>
                      <option value={1440}>{tr('1 day before', '1 jour avant')}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {tr('Cancellation Policy Note', 'Note sur la politique d’annulation')}
                  </label>
                  <input
                    type="text"
                    value={draftConfig.cancellationPolicy}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, cancellationPolicy: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <div>
                    <p className="font-bold text-slate-900">
                      {tr('Ask Patient Why They Are Visiting', 'Demander le motif de la visite')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {tr('Show simple non-sensitive reason picker on booking', 'Afficher un choix simple de motif non sensible')}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftConfig.bookingConfig.askReason}
                    onChange={(e) =>
                      setDraftConfig((p) => ({
                        ...p,
                        bookingConfig: { ...p.bookingConfig, askReason: e.target.checked },
                      }))
                    }
                    className="w-5 h-5 rounded"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer">
                  <div>
                    <p className="font-bold text-slate-900">
                      {tr('Allow Booking for Multiple Concerns', 'Autoriser plusieurs motifs')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {tr('Patients can select more than one category', 'Les patients peuvent choisir plus d’une catégorie')}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftConfig.bookingConfig.allowMultipleIssues}
                    onChange={(e) =>
                      setDraftConfig((p) => ({
                        ...p,
                        bookingConfig: { ...p.bookingConfig, allowMultipleIssues: e.target.checked },
                      }))
                    }
                    className="w-5 h-5 rounded"
                  />
                </label>

                <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="font-bold text-slate-900">
                        {tr('"Other" Box Max Word Limit', 'Limite de mots de la case « Autre »')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {tr(
                          'Strict cap enforced in both browser and server (5–100 words)',
                          'Limite stricte appliquée côté navigateur et serveur (5 à 100 mots)'
                        )}
                      </p>
                    </div>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={draftConfig.bookingConfig.maxReasonWords}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          bookingConfig: {
                            ...p.bookingConfig,
                            maxReasonWords: Math.max(5, Math.min(100, Number(e.target.value) || 30)),
                          },
                        }))
                      }
                      className="w-20 px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 text-center"
                    />
                  </div>
                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold text-slate-600">
                        {tr('Live Preview of Patient "Other" Text Box:', 'Aperçu en direct de la case « Autre » :')}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-bold ${
                          previewWordsCount > maxWordsPreviewLimit ? 'text-rose-600' : 'text-slate-600'
                        }`}
                      >
                        {previewWordsCount} / {maxWordsPreviewLimit} {tr('words', 'mots')}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={previewNoteText}
                      onChange={(e) => setPreviewNoteText(e.target.value)}
                      placeholder={tr('Type here to test your word limit...', 'Écrivez ici pour tester la limite de mots...')}
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-6">
              {/* Time Slots Editor */}
              <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Daily Time Slots Offered', 'Plages horaires offertes')}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {draftConfig.availableTimeSlots.map((slot) => (
                    <div
                      key={slot}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800"
                    >
                      <span>{slot}</span>
                      {draftConfig.availableTimeSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftConfig((p) => ({
                              ...p,
                              availableTimeSlots: p.availableTimeSlots.filter((s) => s !== slot),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddTimeSlot} className="flex gap-2">
                  <input
                    type="text"
                    value={newTimeSlot}
                    onChange={(e) => setNewTimeSlot(e.target.value)}
                    placeholder={tr('e.g. 05:00 PM', 'ex. 05:00 PM')}
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg shrink-0"
                  >
                    {tr('Add Slot', 'Ajouter')}
                  </button>
                </form>
              </div>

              {/* Reason / Injury Categories */}
              <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Visit Reason Options', 'Options de motif de visite')}
                </h3>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {draftConfig.bookingConfig.injuryAreas.map((area) => (
                    <div
                      key={area}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <span className="font-medium text-slate-800">{translateTerm(area, language)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftConfig((p) => ({
                            ...p,
                            bookingConfig: {
                              ...p.bookingConfig,
                              injuryAreas: p.bookingConfig.injuryAreas.filter((i) => i !== area),
                            },
                          }))
                        }
                        className="text-slate-400 hover:text-rose-600 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddInjuryArea} className="flex gap-2">
                  <input
                    type="text"
                    value={newInjuryOption}
                    onChange={(e) => setNewInjuryOption(e.target.value)}
                    placeholder={tr('e.g. Joint pain or stiffness', 'ex. Douleur ou raideur articulaire')}
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg shrink-0"
                  >
                    {tr('Add', 'Ajouter')}
                  </button>
                </form>
              </div>

              {/* Appointment Types */}
              <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Appointment Types', 'Types de rendez-vous')}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {draftConfig.bookingConfig.appointmentTypes.map((apType) => (
                    <div
                      key={apType}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800"
                    >
                      <span>{translateTerm(apType, language)}</span>
                      {draftConfig.bookingConfig.appointmentTypes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftConfig((p) => ({
                              ...p,
                              bookingConfig: {
                                ...p.bookingConfig,
                                appointmentTypes: p.bookingConfig.appointmentTypes.filter((t) => t !== apType),
                              },
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddApptType} className="flex gap-2">
                  <input
                    type="text"
                    value={newApptType}
                    onChange={(e) => setNewApptType(e.target.value)}
                    placeholder={tr('e.g. Injury Check', 'ex. Bilan de blessure')}
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 bg-[var(--cf-primary)] text-white text-xs font-bold rounded-lg shrink-0"
                  >
                    {tr('Add Type', 'Ajouter')}
                  </button>
                </form>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => {
                const resetBooking: SiteConfig = {
                  ...draftConfig,
                  availableTimeSlots: DEFAULT_SITE_CONFIG.availableTimeSlots,
                  appointmentDurationMinutes: DEFAULT_SITE_CONFIG.appointmentDurationMinutes,
                  defaultEmailReminderMinutes: DEFAULT_SITE_CONFIG.defaultEmailReminderMinutes,
                  defaultSmsReminderMinutes: DEFAULT_SITE_CONFIG.defaultSmsReminderMinutes,
                  bookingConfig: DEFAULT_SITE_CONFIG.bookingConfig,
                };
                setDraftConfig(resetBooking);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('Restore Default Booking Form', 'Rétablir le formulaire par défaut')}</span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCancelDraftConfig}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {tr('Cancel', 'Annuler')}
              </button>
              <button
                type="button"
                disabled={saving || !isViewingOwnClinic}
                onClick={() =>
                  handleSaveConfigChanges(
                    draftConfig,
                    tr('Saved booking rules and time slots.', 'Règles de réservation et plages horaires enregistrées.')
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-xs"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? tr('Saving...', 'Enregistrement...')
                    : tr('Save Changes', 'Enregistrer')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: CLINIC INFO, ADDRESS VERIFICATION & NEW SETUP ==================== */}
      {subTab === 'clinics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {tr('Clinic Locations', 'Emplacements des cliniques')}
            </h3>
            <ClinicAddressFinder
              mode="select-registered"
              inputId="admin-directory-finder"
              selectedClinicId={activeClinicId}
              showQuickRegisteredList={false}
              onSelectRegisteredClinic={(c) => {
                setActiveClinicId(c.id);
                flashBanner(tr(`Switched view to ${c.name}.`, `Vue changée vers ${c.name}.`));
              }}
              onRequestNewClinicSignup={(place) => {
                setNewClinicPlace(place);
                setNewClinicDisplayName(place.name);
                if (place.hours) setClinicHours(place.hours);
                setClinicFormError(null);
              }}
            />
            <div className="space-y-2.5">
              {clinics.map((c) => {
                const isSelected = c.id === activeClinicId;
                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-xl border transition ${
                      isSelected
                        ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)]/60'
                        : 'border-slate-200 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900">{c.name}</p>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              c.verificationStatus === 'verified-public'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {c.verificationStatus === 'verified-public'
                              ? tr('Verified Public Clinic', 'Clinique publique vérifiée')
                              : tr('Pending Clinic Ownership Verification', 'Vérification de propriété en attente')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {c.city} · {c.address}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {tr('Hours:', 'Heures :')} {translateTerm(c.hours, language)} ·{' '}
                          {tr('Admin:', 'Admin :')} <span className="font-mono">{c.adminEmail}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveClinicId(c.id);
                          flashBanner(tr(`Switched view to ${c.name}.`, `Vue changée vers ${c.name}.`));
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                          isSelected
                            ? 'bg-[var(--cf-primary)] text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {isSelected ? tr('Selected', 'Sélectionnée') : tr('View', 'Voir')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3 text-xs">
              <h4 className="font-bold text-slate-800 text-sm">
                {tr('Edit Selected Clinic Info & Address Check', 'Modifier la clinique et vérifier l’adresse')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Clinic Name', 'Nom de la clinique')}
                  </label>
                  <input
                    type="text"
                    value={draftClinic.name}
                    onChange={(e) => setDraftClinic((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Phone', 'Téléphone')}
                  </label>
                  <input
                    type="text"
                    value={draftClinic.phone}
                    onChange={(e) => setDraftClinic((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Street Address', 'Adresse postale')}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draftClinic.address}
                      onChange={(e) => setDraftClinic((p) => ({ ...p, address: e.target.value }))}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <button
                      type="button"
                      onClick={handleCheckAddress}
                      disabled={checkingAddress}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold shrink-0 disabled:opacity-60"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>
                        {checkingAddress
                          ? tr('Checking...', 'Vérification...')
                          : tr('Check Street Address', 'Vérifier l’adresse')}
                      </span>
                    </button>
                  </div>
                  {(addressCheckFeedback || draftClinic.addressVerificationNote) && (
                    <p className="mt-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2">
                      {addressCheckFeedback || translateTerm(draftClinic.addressVerificationNote || '', language)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Operating Hours', 'Heures d’ouverture')}
                  </label>
                  <input
                    type="text"
                    value={draftClinic.hours}
                    onChange={(e) => setDraftClinic((p) => ({ ...p, hours: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Public Listing Status', 'Statut de publication')}
                  </label>
                  <select
                    value={draftClinic.verificationStatus || 'pending-verification'}
                    onChange={(e) =>
                      setDraftClinic((p) => ({
                        ...p,
                        verificationStatus: e.target.value as ClinicFacility['verificationStatus'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="pending-verification">
                      {tr('Pending Ownership Verification', 'Vérification de propriété en attente')}
                    </option>
                    <option value="verified-public">
                      {tr('Verified Public Clinic', 'Clinique publique vérifiée')}
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDraftClinic(activeClinic)}
                  className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 font-bold text-slate-700"
                >
                  {tr('Cancel', 'Annuler')}
                </button>
                <button
                  type="button"
                  disabled={saving || !isViewingOwnClinic}
                  onClick={handleSaveClinicDetails}
                  className="px-4 py-2 min-h-[40px] rounded-lg bg-[var(--cf-button)] disabled:opacity-50 text-white font-bold"
                >
                  {saving
                    ? tr('Saving...', 'Enregistrement...')
                    : tr('Save Clinic Details', 'Enregistrer la clinique')}
                </button>
              </div>
            </div>
          </div>

          {/* Create New Clinic Profile */}
          <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {tr('Create New Clinic Profile', 'Créer un nouveau profil de clinique')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  'Search Google Maps for a clinic address with a publicly listed telephone number to register a new ClinicFlow location.',
                  'Recherchez sur Google Maps une adresse de clinique ayant un numéro de téléphone public pour enregistrer un nouvel établissement.'
                )}
              </p>
            </div>

            <form onSubmit={handleCreateClinic} className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="admin-create-clinic-finder"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  {tr(
                    'Google Maps Clinic Address Lookup (Listed Phone Required)',
                    'Recherche d’adresse Google Maps (Téléphone public requis)'
                  )}
                </label>
                <ClinicAddressFinder
                  mode="new-clinic"
                  inputId="admin-create-clinic-finder"
                  selectedPlace={newClinicPlace}
                  onSelectNewClinicPlace={(place) => {
                    setNewClinicPlace(place);
                    if (place) {
                      setNewClinicDisplayName(place.name);
                      if (place.hours) setClinicHours(place.hours);
                    }
                    setClinicFormError(null);
                  }}
                />
              </div>

              {newClinicPlace && newClinicPlace.hasListedPhone && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {tr('Clinic Display Name', 'Nom affiché de la clinique')}
                    </label>
                    <input
                      type="text"
                      value={newClinicDisplayName}
                      onChange={(e) => setNewClinicDisplayName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {tr('Official Listed Phone (Locked)', 'Téléphone officiel (Verrouillé)')}
                    </label>
                    <input
                      type="text"
                      value={newClinicPlace.phone || ''}
                      readOnly
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Operating Hours', 'Heures d’ouverture')}
                  </label>
                  <input
                    type="text"
                    value={clinicHours}
                    onChange={(e) => setClinicHours(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {tr('Exam Rooms (comma-separated)', 'Salles d’examen (séparées par virgule)')}
                  </label>
                  <input
                    type="text"
                    value={clinicRoomsInput}
                    onChange={(e) => setClinicRoomsInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {tr('Clinic Admin Email', 'Courriel de l’administrateur')}
                    </label>
                    <input
                      type="email"
                      value={clinicAdminEmail}
                      onChange={(e) => setClinicAdminEmail(e.target.value)}
                      placeholder="admin@westsideclinic.org"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {tr('Clinic Admin Password', 'Mot de passe administrateur')}
                    </label>
                    <input
                      type="password"
                      value={clinicAdminPassword}
                      onChange={(e) => {
                        setClinicAdminPassword(e.target.value);
                        if (clinicFormError) setClinicFormError(null);
                      }}
                      placeholder={tr('9+ chars, capital, number, symbol', '9+ car., majuscule, chiffre, symbole')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                      required
                    />
                  </div>
                </div>
                <PasswordStrengthChecklist password={clinicAdminPassword} />
                {clinicFormError && (
                  <p className="text-[11px] font-semibold text-rose-600">{clinicFormError}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={!newClinicPlace || !newClinicPlace.hasListedPhone}
                className="w-full min-h-[44px] py-2.5 px-4 bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition"
              >
                {tr('Create New Clinic Profile', 'Créer le nouveau profil de clinique')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: COLOURS, LOGO, THEME STUDIO & NOTIFICATIONS ==================== */}
      {subTab === 'theme' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Theme & Logo Studio */}
          <div className="lg:col-span-6 bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {tr('Website Colours & Clinic Logo', 'Couleurs du site et logo de clinique')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Customize colours and add your own clinic logo alongside ClinicFlow Lite.',
                    'Personnalisez les couleurs et ajoutez votre logo à côté de ClinicFlow Lite.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = { ...draftConfig, theme: DEFAULT_SITE_CONFIG.theme };
                  setDraftConfig(next);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 self-start sm:self-auto shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{tr('Restore Default', 'Par défaut')}</span>
              </button>
            </div>

            {/* Dual Logo Upload & Side-by-Side Preview */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <p className="text-xs font-bold text-slate-900">{tr('Your Clinic Logo', 'Votre logo de clinique')}</p>
                  <p className="text-[11px] text-slate-500">
                    {tr(
                      'Shown beside the official ClinicFlow Lite logo (PNG, JPG, SVG up to 1.5 MB)',
                      'Affiché à côté du logo officiel ClinicFlow Lite (PNG, JPG, SVG max 1,5 Mo)'
                    )}
                  </p>
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {draftConfig.clinicLogo
                        ? tr('Replace', 'Remplacer')
                        : tr('Upload Logo', 'Téléverser un logo')}
                    </span>
                  </button>
                  {draftConfig.clinicLogo && (
                    <button
                      type="button"
                      onClick={() => setDraftConfig((p) => ({ ...p, clinicLogo: undefined }))}
                      className="px-2.5 py-1.5 min-h-[36px] rounded-lg border border-rose-200 text-xs font-bold text-rose-700 hover:bg-rose-50"
                    >
                      {tr('Remove', 'Retirer')}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-center p-3 rounded-xl bg-white border border-slate-200">
                <BrandLogo
                  variant="sidebar"
                  language={language}
                  clinicLogo={draftConfig.clinicLogo}
                  clinicName={draftClinic.name}
                />
              </div>
            </div>

            {/* Light vs Dark Mode Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200 text-xs">
              <div>
                <p className="font-bold text-slate-900">{tr('Page Appearance Mode', 'Mode d’apparence')}</p>
                <p className="text-[11px] text-slate-500">
                  {tr('Choose bright Light mode or comfortable Dark mode', 'Choisissez le mode Clair ou le mode Sombre')}
                </p>
              </div>
              <div className="flex gap-1.5 bg-slate-100 p-1 rounded-lg self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() =>
                    setDraftConfig((p) => ({
                      ...p,
                      theme: { ...p.theme, surfaceMode: 'light', canvasBg: '#f6f9fc' },
                    }))
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-bold ${
                    draftConfig.theme.surfaceMode === 'light'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{tr('Light', 'Clair')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftConfig((p) => ({
                      ...p,
                      theme: { ...p.theme, surfaceMode: 'dark', canvasBg: '#0f172a' },
                    }))
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-bold ${
                    draftConfig.theme.surfaceMode === 'dark'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{tr('Dark', 'Sombre')}</span>
                </button>
              </div>
            </div>

            {/* Color Presets */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-2">
                {tr('One-Click Colour Palettes', 'Palettes de couleurs en un clic')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      setDraftConfig((p) => ({
                        ...p,
                        theme: { ...p.theme, ...preset },
                      }))
                    }
                    className="p-2.5 rounded-xl border border-slate-200 hover:border-slate-400 text-left flex items-center gap-2.5 transition"
                  >
                    <span
                      className="w-5 h-5 rounded-md shrink-0 border border-black/10"
                      style={{ backgroundColor: preset.primaryColor }}
                    />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {language === 'FR' ? preset.nameFr : preset.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Color Pickers */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {(
                [
                  { key: 'primaryColor', label: tr('Primary Colour', 'Couleur principale') },
                  { key: 'secondaryColor', label: tr('Secondary Colour', 'Couleur secondaire') },
                  { key: 'buttonColor', label: tr('Main Buttons', 'Boutons principaux') },
                  { key: 'accentColor', label: tr('Accent Highlight', 'Couleur d’accent') },
                  { key: 'bannerColor', label: tr('Top Banner', 'Bannière du haut') },
                  { key: 'canvasBg', label: tr('Page Background', 'Fond de page') },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label className="block font-semibold text-slate-700 mb-1">{field.label}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draftConfig.theme[field.key] || '#17859a'}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          theme: { ...p.theme, [field.key]: e.target.value },
                        }))
                      }
                      className="w-9 h-9 rounded cursor-pointer border border-slate-300"
                    />
                    <span className="font-mono text-[11px] text-slate-600">
                      {draftConfig.theme[field.key]}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Accessibility Contrast Check + Live Patient Card Preview */}
            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  {tr('Button Readability Check:', 'Vérification de lisibilité du bouton :')}
                </span>
                <span
                  className={`font-bold px-2 py-0.5 rounded ${
                    primaryContrast.passesAA
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {primaryContrast.label}
                </span>
              </div>

              <div
                className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                style={{
                  backgroundColor: draftConfig.theme.surfaceMode === 'dark' ? '#1e293b' : '#ffffff',
                }}
              >
                <div>
                  <p
                    className={`text-xs font-bold ${
                      draftConfig.theme.surfaceMode === 'dark' ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {draftConfig.clinicBrandName} — {tr('Patient Preview', 'Aperçu patient')}
                  </p>
                  <p
                    className={`text-[11px] ${
                      draftConfig.theme.surfaceMode === 'dark' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {tr('Live button & contrast preview', 'Aperçu en direct du bouton et du contraste')}
                  </p>
                </div>
                <button
                  type="button"
                  style={{ backgroundColor: draftConfig.theme.buttonColor }}
                  className="px-4 py-2 rounded-lg text-white text-xs font-bold shrink-0 self-start sm:self-auto"
                >
                  {tr('Book Appointment', 'Prendre rendez-vous')}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleCancelDraftConfig}
                className="px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {tr('Cancel', 'Annuler')}
              </button>
              <button
                type="button"
                disabled={saving || !isViewingOwnClinic}
                onClick={() =>
                  handleSaveConfigChanges(
                    draftConfig,
                    tr('Saved theme colours and clinic logo.', 'Couleurs du thème et logo enregistrés.')
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-xs font-bold"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? tr('Saving...', 'Enregistrement...')
                    : tr('Save Theme & Logo', 'Enregistrer thème et logo')}
                </span>
              </button>
            </div>
          </div>

          {/* Real-Time Notification Dispatch Tester & Scheduled Jobs Log */}
          <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {tr('Email & Phone Notification Tester', 'Testeur de notifications courriel et téléphone')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tr(
                  'Test immediate emails/SMS, schedule a +30s reminder, and inspect real delivery receipts.',
                  'Testez les courriels/SMS immédiats, planifiez un rappel à +30 s et consultez les accusés de réception.'
                )}
              </p>
            </div>
            <NotificationTester compact />
          </div>
        </div>
      )}
    </div>
  );
};
