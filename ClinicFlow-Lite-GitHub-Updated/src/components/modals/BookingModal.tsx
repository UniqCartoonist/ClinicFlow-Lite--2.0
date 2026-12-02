import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X,
  Calendar,
  CheckCircle2,
  ShieldCheck,
  UserCheck,
  Mail,
  Phone,
  Bell,
  Download,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  MapPin,
  Clock,
  Check,
  Users,
  User,
} from 'lucide-react';
import { useClinic, normalizeSlotKey } from '../../context/ClinicContext';
import { DEFAULT_CLINIC_SLOTS, SLOT_TO_RANGE_MAP } from '../../data/initialData';
import { translateTerm } from '../../i18n/translations';
import type { DependentProfile } from '../../types/clinic';
import { playConfirmChime, playSoftNotice } from '../../utils/soundEffects';
import { getLocalTodayDateString } from '../../utils/appointmentProximity';
import { findNextOpenDateString } from '../../utils/clinicSchedule';
import { ClinicAddressFinder } from '../common/ClinicAddressFinder';

const RELATIONSHIP_OPTIONS = [
  'Child',
  'Parent / Senior',
  'Spouse / Partner',
  'Family Member',
  'Care Recipient',
  'Other',
];

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedDate?: string;
  preselectedTime?: string;
}

interface BookingDraftPayload {
  isOpen: boolean;
  step: 1 | 2 | 3 | 4 | 5;
  selectedClinicId: string;
  clinicQuery: string;
  clinicConfirmed: boolean;
  saveAsUsualClinic: boolean;
  showAllClinics: boolean;
  doctorId: string;
  date: string;
  time: string;
  type: string;
  bookingFor: 'self' | 'other';
  selectedDependentId: string;
  otherPatientName: string;
  patientRelationship: string;
  patientDateOfBirth: string;
  saveDependentToProfile: boolean;
  contactName: string;
  notifyEmail: string;
  notifyPhone: string;
  selectedInjuries: string[];
  otherSelected: boolean;
  reasonText: string;
  registerWithThisDoc: boolean;
  consentEmail: boolean;
  consentSms: boolean;
  smsConsentTouched: boolean;
  emailReminderMinutes: number;
  smsReminderMinutes: number;
  updatedAt: number;
}

const getDraftStorageKey = (userId: string) => `cf_booking_draft_v1:${userId}`;

const readBookingDraft = (userId: string): BookingDraftPayload | null => {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getDraftStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BookingDraftPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.updatedAt && Date.now() - parsed.updatedAt > 86_400_000) {
      localStorage.removeItem(getDraftStorageKey(userId));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const clearBookingDraft = (userId: string) => {
  if (!userId || typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getDraftStorageKey(userId));
  } catch {}
};

const countWords = (text: string): number => {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
};

const clampToMaxWords = (text: string, maxWords: number): string => {
  const parts = text.trim().split(/\s+/);
  if (parts.length <= maxWords) return text;
  return parts.slice(0, maxWords).join(' ');
};

const EMAIL_REMINDER_OPTIONS = [
  { minutes: 0, label: 'Off (Confirmation email only)', labelFr: 'Désactivé (courriel de confirmation uniquement)' },
  { minutes: 1440, label: '1 day before appointment', labelFr: '1 jour avant le rendez-vous' },
  { minutes: 4320, label: '3 days before appointment', labelFr: '3 jours avant le rendez-vous' },
  { minutes: 10080, label: '7 days before appointment (Recommended)', labelFr: '7 jours avant le rendez-vous (Recommandé)' },
  { minutes: 20160, label: '14 days before appointment', labelFr: '14 jours avant le rendez-vous' },
];

const SMS_REMINDER_OPTIONS = [
  { minutes: 0, label: 'Off (Confirmation text only)', labelFr: 'Désactivé (SMS de confirmation uniquement)' },
  { minutes: 60, label: '1 hour before appointment', labelFr: '1 heure avant le rendez-vous' },
  { minutes: 120, label: '2 hours before appointment (Recommended)', labelFr: '2 heures avant le rendez-vous (Recommandé)' },
  { minutes: 360, label: '6 hours before appointment', labelFr: '6 heures avant le rendez-vous' },
  { minutes: 1440, label: '1 day (24 hours) before appointment', labelFr: '1 jour (24 heures) avant le rendez-vous' },
];

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  preselectedDate,
  preselectedTime,
}) => {
  const effectivePreselectedDate = preselectedDate || getLocalTodayDateString();
  const {
    bookAppointment,
    setActiveTab,
    setIsGlobalBookingOpen,
    bookingPreselectedDoctor,
    bookingReferralId,
    setBookingReferralId,
    doctors,
    clinics,
    activeClinic,
    savedClinic,
    savePreferredClinic,
    clinicConfigs,
    siteConfig,
    currentUser,
    isAuthenticated,
    setAuthView,
    updateProfile,
    registerPatientWithDoctor,
    dispatchLogs,
    getDoctorMonthAvailability,
    clinicBookedSlots,
    appointments,
    t,
    language,
  } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedClinicId, setSelectedClinicId] = useState<string>(savedClinic?.id || '');
  const [clinicQuery, setClinicQuery] = useState('');
  const [clinicConfirmed, setClinicConfirmed] = useState<boolean>(Boolean(savedClinic));
  const [saveAsUsualClinic, setSaveAsUsualClinic] = useState<boolean>(false);
  const [showAllClinics, setShowAllClinics] = useState<boolean>(!savedClinic);

  const chosenClinic = clinics.find((c) => c.id === selectedClinicId) || null;
  const chosenSiteConfig = (chosenClinic ? clinicConfigs[chosenClinic.id] : undefined) || siteConfig;

  const availableDoctors = chosenClinic
    ? doctors.filter((d) => d.clinicId === chosenClinic.id || !d.clinicId)
    : [];
  const doctorOptions = availableDoctors.length > 0 ? availableDoctors : doctors;
  const appointmentTypeOptions =
    chosenSiteConfig.bookingConfig.appointmentTypes.length > 0
      ? chosenSiteConfig.bookingConfig.appointmentTypes
      : ['General Consultation', 'Follow-up'];

  const [doctorId, setDoctorId] = useState(
    currentUser.registeredDoctorId || doctorOptions[0]?.id || 'dr-smith'
  );
  const [date, setDate] = useState(effectivePreselectedDate);
  const [time, setTime] = useState(preselectedTime || '10:00am - 11:00am');
  const [type, setType] = useState(appointmentTypeOptions[0] || 'General Consultation');

  // Booking on behalf of someone else
  const [bookingFor, setBookingFor] = useState<'self' | 'other'>('self');
  const [selectedDependentId, setSelectedDependentId] = useState<string>('');
  const [otherPatientName, setOtherPatientName] = useState('');
  const [patientRelationship, setPatientRelationship] = useState('Child');
  const [patientDateOfBirth, setPatientDateOfBirth] = useState('');
  const [saveDependentToProfile, setSaveDependentToProfile] = useState(true);

  // Step 3: Contact + Triage / Reason
  const [contactName, setContactName] = useState(currentUser.name || '');
  const [notifyEmail, setNotifyEmail] = useState(currentUser.email || '');
  const [notifyPhone, setNotifyPhone] = useState(currentUser.phone || '');
  const [selectedInjuries, setSelectedInjuries] = useState<string[]>([]);
  const [otherSelected, setOtherSelected] = useState(false);
  const [reasonText, setReasonText] = useState('');
  const [registerWithThisDoc, setRegisterWithThisDoc] = useState(!currentUser.registeredDoctorId);

  // Step 4: Notification & Reminder Preferences
  const [consentEmail, setConsentEmail] = useState(true);
  const [consentSms, setConsentSms] = useState(Boolean(currentUser.smsOptIn && currentUser.phone));
  const [smsConsentTouched, setSmsConsentTouched] = useState(false);
  const [smsProviderConfigured, setSmsProviderConfigured] = useState<boolean | null>(null);
  const [emailReminderMinutes, setEmailReminderMinutes] = useState<number>(
    chosenSiteConfig.defaultEmailReminderMinutes ?? 10080
  );
  const [smsReminderMinutes, setSmsReminderMinutes] = useState<number>(
    chosenSiteConfig.defaultSmsReminderMinutes ?? 120
  );
  const [browserPushPermission, setBrowserPushPermission] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bookedSuccess, setBookedSuccess] = useState(false);

  const detectedTz = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || currentUser.timezone || 'America/Toronto',
    [currentUser.timezone]
  );

  const selectClinicProfile = (clinicId: string) => {
    setSelectedClinicId(clinicId);
    setClinicConfirmed(true);
    setShowAllClinics(false);
    setStepError(null);

    const nextClinicObj = clinics.find((c) => c.id === clinicId);
    const nextCfg = clinicConfigs[clinicId] || siteConfig;
    const clinicDocs = doctors.filter((d) => d.clinicId === clinicId || !d.clinicId);
    const preferredDoc =
      clinicDocs.find((d) => d.id === currentUser.registeredDoctorId) || clinicDocs[0];
    setDoctorId(preferredDoc ? preferredDoc.id : 'unassigned');

    if (!preselectedDate) {
      setDate((prevDate) =>
        findNextOpenDateString(prevDate || getLocalTodayDateString(), nextCfg.receptionHours || nextClinicObj?.hours)
      );
    }

    const nextTypes = nextCfg.bookingConfig.appointmentTypes;
    if (nextTypes.length > 0) {
      setType(nextTypes[0]);
    }
    setEmailReminderMinutes(nextCfg.defaultEmailReminderMinutes ?? 10080);
    setSmsReminderMinutes(nextCfg.defaultSmsReminderMinutes ?? 120);
  };

  const wasOpenRef = useRef(false);
  const draftReadyRef = useRef(false);

  const initializeFreshForm = useCallback(() => {
    setBookedSuccess(false);
    setStep(1);
    setStepError(null);
    setSaveAsUsualClinic(false);
    setSelectedInjuries([]);
    setOtherSelected(false);
    setReasonText('');

    let resolvedClinicId = '';
    if (bookingPreselectedDoctor) {
      const matchedDoc = doctors.find(
        (d) =>
          d.name.toLowerCase().includes(bookingPreselectedDoctor.toLowerCase()) ||
          d.id === bookingPreselectedDoctor
      );
      const targetClinicId = matchedDoc?.clinicId || savedClinic?.id || activeClinic.id;
      const targetClinic = clinics.find((c) => c.id === targetClinicId);
      resolvedClinicId = targetClinic?.id || '';
      setSelectedClinicId(resolvedClinicId);
      setClinicQuery('');
      setClinicConfirmed(Boolean(targetClinic));
      setShowAllClinics(!targetClinic);
      if (bookingPreselectedDoctor === 'unassigned') {
        setDoctorId('unassigned');
      } else if (matchedDoc) {
        setDoctorId(matchedDoc.id);
      } else {
        setDoctorId(currentUser.registeredDoctorId || doctors[0]?.id || 'dr-smith');
      }
    } else if (savedClinic) {
      resolvedClinicId = savedClinic.id;
      setSelectedClinicId(savedClinic.id);
      setClinicQuery('');
      setClinicConfirmed(true);
      setShowAllClinics(false);
      const clinicDocs = doctors.filter((d) => d.clinicId === savedClinic.id || !d.clinicId);
      const preferredDoc =
        clinicDocs.find((d) => d.id === currentUser.registeredDoctorId) || clinicDocs[0];
      setDoctorId(preferredDoc ? preferredDoc.id : 'dr-smith');
    } else {
      setSelectedClinicId('');
      setClinicQuery('');
      setClinicConfirmed(false);
      setShowAllClinics(true);
      setDoctorId(currentUser.registeredDoctorId || doctors[0]?.id || 'dr-smith');
    }

    const targetClinicObj = clinics.find((c) => c.id === resolvedClinicId);
    const targetCfg = (resolvedClinicId ? clinicConfigs[resolvedClinicId] : undefined) || siteConfig;
    const types = targetCfg.bookingConfig.appointmentTypes;
    setType(types.length > 0 ? types[0] : 'General Consultation');
    const resolvedHours = targetCfg.receptionHours || targetClinicObj?.hours;
    setDate(preselectedDate || findNextOpenDateString(getLocalTodayDateString(), resolvedHours));
    setTime(preselectedTime || '10:00am - 11:00am');
    setBookingFor('self');
    setSelectedDependentId('');
    setOtherPatientName('');
    setPatientRelationship('Child');
    setPatientDateOfBirth('');
    setSaveDependentToProfile(true);
    setContactName(currentUser.name || '');
    setNotifyEmail(currentUser.email || '');
    setNotifyPhone(currentUser.phone || '');
    setConsentEmail(true);
    setConsentSms(Boolean(currentUser.smsOptIn && currentUser.phone));
    setSmsConsentTouched(false);
    setRegisterWithThisDoc(!currentUser.registeredDoctorId);
    setEmailReminderMinutes(targetCfg.defaultEmailReminderMinutes ?? 10080);
    setSmsReminderMinutes(targetCfg.defaultSmsReminderMinutes ?? 120);
  }, [
    bookingPreselectedDoctor,
    doctors,
    savedClinic,
    activeClinic.id,
    clinics,
    currentUser,
    clinicConfigs,
    siteConfig,
    preselectedDate,
    preselectedTime,
  ]);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (!isOpen) {
      draftReadyRef.current = false;
      return;
    }

    if (!justOpened) return;

    const draft = readBookingDraft(currentUser.id);
    if (draft) {
      setBookedSuccess(false);
      setStepError(null);
      setStep(draft.step >= 1 && draft.step <= 5 ? draft.step : 1);
      setSelectedClinicId(draft.selectedClinicId ?? '');
      setClinicQuery(draft.clinicQuery ?? '');
      setClinicConfirmed(Boolean(draft.clinicConfirmed));
      setSaveAsUsualClinic(Boolean(draft.saveAsUsualClinic));
      setShowAllClinics(Boolean(draft.showAllClinics));
      setDoctorId(draft.doctorId || currentUser.registeredDoctorId || doctors[0]?.id || 'dr-smith');
      setDate(preselectedDate || draft.date || getLocalTodayDateString());
      setTime(preselectedTime || draft.time || '10:00am - 11:00am');
      setType(draft.type || appointmentTypeOptions[0] || 'General Consultation');
      setBookingFor(draft.bookingFor === 'other' ? 'other' : 'self');
      setSelectedDependentId(draft.selectedDependentId || '');
      setOtherPatientName(draft.otherPatientName || '');
      setPatientRelationship(draft.patientRelationship || 'Child');
      setPatientDateOfBirth(draft.patientDateOfBirth || '');
      setSaveDependentToProfile(
        typeof draft.saveDependentToProfile === 'boolean' ? draft.saveDependentToProfile : true
      );
      setContactName(draft.contactName || currentUser.name || '');
      setNotifyEmail(draft.notifyEmail ?? currentUser.email ?? '');
      setNotifyPhone(draft.notifyPhone ?? currentUser.phone ?? '');
      setSelectedInjuries(Array.isArray(draft.selectedInjuries) ? draft.selectedInjuries : []);
      setOtherSelected(Boolean(draft.otherSelected));
      setReasonText(draft.reasonText || '');
      setRegisterWithThisDoc(
        typeof draft.registerWithThisDoc === 'boolean'
          ? draft.registerWithThisDoc
          : !currentUser.registeredDoctorId
      );
      setConsentEmail(typeof draft.consentEmail === 'boolean' ? draft.consentEmail : true);
      setConsentSms(
        typeof draft.consentSms === 'boolean'
          ? draft.consentSms
          : Boolean(currentUser.smsOptIn && currentUser.phone)
      );
      setSmsConsentTouched(Boolean(draft.smsConsentTouched));
      setEmailReminderMinutes(
        typeof draft.emailReminderMinutes === 'number'
          ? draft.emailReminderMinutes
          : chosenSiteConfig.defaultEmailReminderMinutes ?? 10080
      );
      setSmsReminderMinutes(
        typeof draft.smsReminderMinutes === 'number'
          ? draft.smsReminderMinutes
          : chosenSiteConfig.defaultSmsReminderMinutes ?? 120
      );

      if (bookingPreselectedDoctor) {
        if (bookingPreselectedDoctor === 'unassigned') {
          setDoctorId('unassigned');
        } else {
          const matchedDoc = doctors.find(
            (d) =>
              d.name.toLowerCase().includes(bookingPreselectedDoctor.toLowerCase()) ||
              d.id === bookingPreselectedDoctor
          );
          if (matchedDoc) {
            setDoctorId(matchedDoc.id);
            if (matchedDoc.clinicId) {
              setSelectedClinicId(matchedDoc.clinicId);
              setClinicConfirmed(true);
              setShowAllClinics(false);
            }
          }
        }
      }
    } else {
      initializeFreshForm();
    }

    draftReadyRef.current = true;

    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.smsProviderConfigured === 'boolean') {
          setSmsProviderConfigured(data.smsProviderConfigured);
        }
      })
      .catch(() => {});
  }, [
    isOpen,
    currentUser,
    doctors,
    appointmentTypeOptions,
    chosenSiteConfig.defaultEmailReminderMinutes,
    chosenSiteConfig.defaultSmsReminderMinutes,
    preselectedDate,
    preselectedTime,
    bookingPreselectedDoctor,
    initializeFreshForm,
  ]);

  // Continuously persist booking draft while open so tabbing out, tab discard, or reload never loses progress
  useEffect(() => {
    if (!isOpen || !draftReadyRef.current || !currentUser.id || bookedSuccess) return;
    const payload: BookingDraftPayload = {
      isOpen: true,
      step,
      selectedClinicId,
      clinicQuery,
      clinicConfirmed,
      saveAsUsualClinic,
      showAllClinics,
      doctorId,
      date,
      time,
      type,
      bookingFor,
      selectedDependentId,
      otherPatientName,
      patientRelationship,
      patientDateOfBirth,
      saveDependentToProfile,
      contactName,
      notifyEmail,
      notifyPhone,
      selectedInjuries,
      otherSelected,
      reasonText,
      registerWithThisDoc,
      consentEmail,
      consentSms,
      smsConsentTouched,
      emailReminderMinutes,
      smsReminderMinutes,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(getDraftStorageKey(currentUser.id), JSON.stringify(payload));
    } catch {}
  }, [
    isOpen,
    currentUser.id,
    bookedSuccess,
    step,
    selectedClinicId,
    clinicQuery,
    clinicConfirmed,
    saveAsUsualClinic,
    showAllClinics,
    doctorId,
    date,
    time,
    type,
    bookingFor,
    selectedDependentId,
    otherPatientName,
    patientRelationship,
    patientDateOfBirth,
    saveDependentToProfile,
    contactName,
    notifyEmail,
    notifyPhone,
    selectedInjuries,
    otherSelected,
    reasonText,
    registerWithThisDoc,
    consentEmail,
    consentSms,
    smsConsentTouched,
    emailReminderMinutes,
    smsReminderMinutes,
  ]);

  const handleClosePreserveDraft = () => {
    if (bookedSuccess) {
      clearBookingDraft(currentUser.id);
      setBookedSuccess(false);
      setIsGlobalBookingOpen(false);
      onClose();
      return;
    }
    if (currentUser.id) {
      const existing = readBookingDraft(currentUser.id);
      if (existing) {
        try {
          localStorage.setItem(
            getDraftStorageKey(currentUser.id),
            JSON.stringify({ ...existing, isOpen: false, updatedAt: Date.now() })
          );
        } catch {}
      }
    }
    setIsGlobalBookingOpen(false);
    onClose();
  };

  const handleDiscardAndClose = () => {
    if (currentUser.id) {
      clearBookingDraft(currentUser.id);
    }
    initializeFreshForm();
    setIsGlobalBookingOpen(false);
    onClose();
  };

  // Clinic search & ClinicFlow registration matching is handled by ClinicAddressFinder

  // Compute open vs booked slots for selected date & chosen clinician
  const [dateYear, dateMonthOneBased] = date.split('-').map(Number);
  const effectiveSlotDoctorId = doctorId && doctorId !== 'unassigned' ? doctorId : 'clinic';
  const selectedDayAvailability =
    dateYear && dateMonthOneBased
      ? getDoctorMonthAvailability(effectiveSlotDoctorId, dateYear, dateMonthOneBased - 1, chosenClinic?.id).find(
          (d) => d.date === date
        )
      : undefined;

  const openSlotKeys = new Set(
    (selectedDayAvailability?.slots || []).map((s) => normalizeSlotKey(s))
  );
  const serverBookedKeysForDoc =
    effectiveSlotDoctorId !== 'clinic'
      ? clinicBookedSlots[effectiveSlotDoctorId]?.[date] || []
      : [];
  const bookedSlotKeysOnDate = new Set([
    ...serverBookedKeysForDoc,
    ...appointments
      .filter(
        (apt) =>
          apt.date === date &&
          apt.status !== 'cancelled' &&
          (!chosenClinic || !apt.clinicId || apt.clinicId === chosenClinic.id) &&
          (effectiveSlotDoctorId === 'clinic' ? apt.doctorId === 'unassigned' : apt.doctorId === effectiveSlotDoctorId)
      )
      .map((apt) => normalizeSlotKey(apt.time)),
  ]);

  const configuredSlots =
    chosenSiteConfig.availableTimeSlots?.length > 0
      ? chosenSiteConfig.availableTimeSlots
      : DEFAULT_CLINIC_SLOTS;

  const candidateSlotLabels = Array.from(
    new Set([...configuredSlots, ...(selectedDayAvailability?.slots || [])])
  );

  const timeSlotOptions = candidateSlotLabels.map((slotLabel) => {
    const key = normalizeSlotKey(slotLabel);
    const rangeValue = SLOT_TO_RANGE_MAP[key] || slotLabel;
    const isBooked = bookedSlotKeysOnDate.has(key);
    const isOpen = selectedDayAvailability
      ? selectedDayAvailability.status !== 'closed' && openSlotKeys.has(key) && !isBooked
      : !isBooked;
    return {
      rangeValue,
      key,
      isOpen,
      isBooked,
    };
  });

  const openOptions = timeSlotOptions.filter((opt) => opt.isOpen);

  useEffect(() => {
    if (!isOpen || step !== 2 || !clinicConfirmed || !chosenClinic) return;
    const currentKey = normalizeSlotKey(time);
    const stillOpen = openOptions.some((opt) => opt.key === currentKey);
    if (!stillOpen && openOptions.length > 0) {
      setTime(openOptions[0].rangeValue);
    }
  }, [date, step, isOpen, clinicConfirmed, chosenClinic, openOptions, time]);

  if (!isOpen) return null;

  const maxWords = chosenSiteConfig.bookingConfig.maxReasonWords || 30;
  const wordCount = countWords(reasonText);

  const toggleInjurySelection = (area: string) => {
    setStepError(null);
    if (chosenSiteConfig.bookingConfig.allowMultipleIssues) {
      setSelectedInjuries((prev) =>
        prev.includes(area) ? prev.filter((item) => item !== area) : [...prev, area]
      );
    } else {
      setSelectedInjuries(area ? [area] : []);
      if (area !== 'Other') setOtherSelected(false);
    }
  };

  const handleReasonTextChange = (val: string) => {
    setStepError(null);
    if (countWords(val) > maxWords) {
      setReasonText(clampToMaxWords(val, maxWords));
    } else {
      setReasonText(val);
    }
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setBrowserPushPermission(perm);
      } catch {
        setBrowserPushPermission('denied');
      }
    }
  };

  const validateAndAdvance = (nextStep: 1 | 2 | 3 | 4 | 5) => {
    setStepError(null);
    if (step === 1) {
      if (!clinicConfirmed || !chosenClinic) {
        setStepError(
          tr(
            'Please select a clinic for your appointment before continuing.',
            'Veuillez sélectionner une clinique pour votre rendez-vous avant de continuer.'
          )
        );
        return;
      }
      if (!chosenSiteConfig.bookingOpen) {
        setStepError(
          tr(
            'Online booking is temporarily paused for this clinic. Please call the clinic reception.',
            'La prise de rendez-vous en ligne est temporairement suspendue pour cette clinique. Veuillez appeler la réception.'
          )
        );
        return;
      }
    }
    if (step === 2 && openOptions.length === 0) {
      setStepError(
        tr(
          `All spots on ${date} are booked or closed. Please choose another date.`,
          `Tous les créneaux du ${date} sont réservés ou fermés. Veuillez choisir une autre date.`
        )
      );
      return;
    }
    if (step === 3) {
      if (bookingFor === 'other') {
        if (otherPatientName.trim().length < 2) {
          setStepError(
            tr(
              "Please enter the patient's full name (who is attending the visit).",
              'Veuillez entrer le nom complet du patient (la personne qui assistera à la visite).'
            )
          );
          return;
        }
        if (!patientRelationship.trim()) {
          setStepError(
            tr(
              'Please select your relationship to the patient.',
              'Veuillez sélectionner votre lien avec le patient.'
            )
          );
          return;
        }
      }
      if (!contactName.trim()) {
        setStepError(tr('Please confirm your full name.', 'Veuillez confirmer votre nom complet.'));
        return;
      }
      const issuesList = [...selectedInjuries, ...(otherSelected ? ['Other'] : [])];
      if (chosenSiteConfig.bookingConfig.askReason && chosenSiteConfig.bookingConfig.requireReason) {
        if (issuesList.length === 0 && !reasonText.trim()) {
          setStepError(
            tr(
              'Please select a visit reason or enter brief details before continuing.',
              'Veuillez sélectionner un motif de visite ou saisir quelques détails avant de continuer.'
            )
          );
          return;
        }
      }
      if (wordCount > maxWords) {
        setStepError(
          tr(
            `Please keep notes under ${maxWords} words.`,
            `Veuillez limiter votre note à ${maxWords} mots.`
          )
        );
        return;
      }
    }
    if (step === 4) {
      if (consentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notifyEmail.trim())) {
        setStepError(
          tr(
            'Please enter a valid email address or uncheck Email alerts.',
            'Veuillez saisir une adresse courriel valide ou décocher les alertes par courriel.'
          )
        );
        return;
      }
      if (consentSms && notifyPhone.replace(/\D/g, '').length < 7) {
        setStepError(
          tr(
            'Please enter a valid phone number (e.g. +15551234567) or uncheck SMS alerts.',
            'Veuillez saisir un numéro de téléphone valide (ex. +15551234567) ou décocher les alertes SMS.'
          )
        );
        return;
      }
    }
    setStep(nextStep);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError(null);
    if (!isAuthenticated || !currentUser.id) {
      setIsGlobalBookingOpen(false);
      onClose();
      setAuthView('login');
      return;
    }
    if (!chosenClinic) {
      setStepError(tr('Please select a clinic first.', 'Veuillez d’abord sélectionner une clinique.'));
      setStep(1);
      return;
    }

    const isUnassigned = doctorId === 'unassigned';
    const doc = isUnassigned
      ? null
      : doctorOptions.find((d) => d.id === doctorId) || doctorOptions[0];
    const issuesList = [...selectedInjuries, ...(otherSelected ? ['Other'] : [])];

    if (saveAsUsualClinic && savedClinic?.id !== chosenClinic.id) {
      await savePreferredClinic(chosenClinic.id);
    }

    if (bookingFor === 'self' && !isUnassigned && !currentUser.registeredDoctorId && registerWithThisDoc && doc) {
      await registerPatientWithDoctor(doc.id, doc.name);
    }

    const isBookingForOther = bookingFor === 'other';
    const trimmedOtherName = otherPatientName.trim();
    if (isBookingForOther && saveDependentToProfile && !selectedDependentId && trimmedOtherName.length >= 2) {
      const existingDeps = currentUser.dependents || [];
      const alreadySaved = existingDeps.some(
        (d) =>
          d.name.toLowerCase() === trimmedOtherName.toLowerCase() &&
          d.relationship.toLowerCase() === patientRelationship.toLowerCase()
      );
      if (!alreadySaved) {
        const newDep: DependentProfile = {
          id: `dep-${Date.now()}`,
          name: trimmedOtherName,
          relationship: patientRelationship || 'Family Member',
          ...(patientDateOfBirth ? { dateOfBirth: patientDateOfBirth } : {}),
        };
        await updateProfile({ dependents: [...existingDeps, newDep] });
      }
    }

    const compiledReason =
      [issuesList.length > 0 ? issuesList.join(', ') : '', reasonText.trim()]
        .filter(Boolean)
        .join(' — ') ||
      (isUnassigned
        ? `${type} — Front Desk Doctor Matching Requested`
        : `${type} — ${doc?.name || 'Clinic Consultation'}`);

    setSubmitting(true);
    try {
      const res = await bookAppointment({
        clinicId: chosenClinic.id,
        doctorId: isUnassigned ? 'unassigned' : doc!.id,
        doctorName: isUnassigned ? 'Unassigned (Front Desk Matching)' : doc!.name,
        doctorSpecialty: isUnassigned ? 'Staff / Front Desk Assignment' : doc!.specialty,
        date,
        time,
        timezone: detectedTz,
        type,
        reason: compiledReason,
        otherReasonText: reasonText.trim(),
        injuryAreas: issuesList,
        notificationEmail: consentEmail ? notifyEmail.trim() || currentUser.email : undefined,
        notificationPhone: consentSms && notifyPhone.trim() ? notifyPhone.trim() : undefined,
        smsOptIn: consentSms,
        consentEmail,
        emailReminderMinutes: consentEmail ? emailReminderMinutes : 0,
        smsReminderMinutes: consentSms ? smsReminderMinutes : 0,
        unassigned: isUnassigned,
        intakeStatus: isUnassigned ? 'pending-assignment' : 'none',
        bookedForOther: isBookingForOther,
        patientName: isBookingForOther ? trimmedOtherName : contactName.trim() || currentUser.name,
        patientRelationship: isBookingForOther ? patientRelationship : undefined,
        patientDateOfBirth: isBookingForOther && patientDateOfBirth ? patientDateOfBirth : undefined,
        ...(bookingReferralId ? { referralId: bookingReferralId } : {}),
      });

      if (!res.ok) {
        setStepError(
          res.error
            ? translateTerm(res.error, language)
            : tr(
                'Could not confirm booking. Please check your selected slot and try again.',
                'Impossible de confirmer le rendez-vous. Veuillez vérifier votre créneau et réessayer.'
              )
        );
        playSoftNotice();
        return;
      }

      playConfirmChime();
      clearBookingDraft(currentUser.id);
      setBookingReferralId(undefined);
      setStep(5);
      setBookedSuccess(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectSavedDependent = (dep: DependentProfile) => {
    setBookingFor('other');
    setSelectedDependentId(dep.id);
    setOtherPatientName(dep.name);
    setPatientRelationship(dep.relationship || 'Family Member');
    setPatientDateOfBirth(dep.dateOfBirth || '');
    setSaveDependentToProfile(false);
    setStepError(null);
  };

  const handleDownloadICS = () => {
    const isUnassigned = doctorId === 'unassigned';
    const doc = isUnassigned
      ? null
      : doctorOptions.find((d) => d.id === doctorId) || doctorOptions[0];
    const cleanDate = date.replace(/-/g, '');
    const clinicLabel = chosenClinic?.name || 'ClinicFlow Clinic';
    const clinicAddr = chosenClinic?.address || '';
    const isForOther = bookingFor === 'other' && otherPatientName.trim();
    const patientSummaryLabel = isForOther ? ` ${tr('for', 'pour')} ${otherPatientName.trim()}` : '';
    const descParts = [
      isForOther
        ? `${tr('Patient', 'Patient')} : ${otherPatientName.trim()} (${translateTerm(patientRelationship, language)}). ${tr('Booked by', 'Réservé par')} ${contactName || currentUser.name}.`
        : `${tr('Booked by', 'Réservé par')} ${contactName || currentUser.name}.`,
      `${tr('Confirmation email', 'Courriel de confirmation')} : ${notifyEmail || currentUser.email}`,
    ];
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ClinicFlow//Appointment//EN',
      'BEGIN:VEVENT',
      `SUMMARY:${translateTerm(type, language)}${patientSummaryLabel} ${tr('with', 'avec')} ${isUnassigned ? tr('Clinic Doctor (Front Desk Matching)', 'Médecin de la clinique (Attribution par la réception)') : doc?.name || tr('Clinic Doctor', 'Médecin de la clinique')}`,
      `DTSTART;VALUE=DATE:${cleanDate}`,
      `LOCATION:${clinicLabel}${clinicAddr ? ` - ${clinicAddr}` : ''}`,
      `DESCRIPTION:${descParts.join(' ')}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tr('appointment', 'rendez-vous')}-${date}.ics`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFinish = () => {
    clearBookingDraft(currentUser.id);
    setBookedSuccess(false);
    setIsGlobalBookingOpen(false);
    onClose();
  };

  const handleViewInCalendar = () => {
    clearBookingDraft(currentUser.id);
    setBookedSuccess(false);
    setIsGlobalBookingOpen(false);
    onClose();
    setActiveTab('calendar');
  };

  const isUnassignedSelection = doctorId === 'unassigned';
  const selectedDocObj = isUnassignedSelection
    ? null
    : doctorOptions.find((d) => d.id === doctorId) || doctorOptions[0];
  const latestLog = dispatchLogs[0];

  const STEP_TITLES: Record<number, string> = {
    1: tr('Choose Clinic & Doctor', 'Choisir la clinique et le médecin'),
    2: tr('Choose Date & Time', 'Choisir la date et l’heure'),
    3: tr('Contact & Visit Details', 'Coordonnées et motif'),
    4: tr('Notifications & Reminders', 'Notifications et rappels'),
    5: tr('Review & Confirm', 'Vérifier et confirmer'),
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-7 shadow-2xl relative border border-slate-200 max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={handleClosePreserveDraft}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-2 rounded-full hover:bg-slate-100 transition"
          aria-label={tr('Close booking dialog', 'Fermer la fenêtre de réservation')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header & Clear 5-Step Progress Indicator */}
        <div className="flex items-center gap-3 mb-4 pr-8">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              bookedSuccess
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-[var(--cf-primary-light)] text-[var(--cf-primary)]'
            }`}
          >
            {bookedSuccess ? <CheckCircle2 className="w-5 h-5" /> : <Calendar className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <p
                className={`text-xs font-bold uppercase tracking-wider ${
                  bookedSuccess ? 'text-emerald-700' : 'text-[var(--cf-primary)]'
                }`}
              >
                {bookedSuccess
                  ? `${tr('Step 5 of 5', 'Étape 5 sur 5')} · ${tr('Appointment Confirmed', 'Rendez-vous confirmé')}`
                  : `${tr(`Step ${step} of 5`, `Étape ${step} sur 5`)} · ${STEP_TITLES[step]}`}
              </p>
              {!bookedSuccess && step > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    clearBookingDraft(currentUser.id);
                    initializeFreshForm();
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline"
                >
                  {tr('Start over', 'Recommencer')}
                </button>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">
              {bookedSuccess ? t.modals.booking.confirmedTitle : t.modals.booking.title}
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5 mb-5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((s) => (
            <div
              key={s}
              className={`h-2 rounded-full transition-colors ${
                bookedSuccess
                  ? 'bg-emerald-500'
                  : s <= step
                  ? 'bg-[var(--cf-primary)]'
                  : 'bg-slate-200'
              }`}
            />
          ))}
        </div>

        {bookedSuccess ? (
          <div className="text-center py-2 space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h4 className="text-xl font-bold text-slate-900">
                {t.modals.booking.confirmedTitle}
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto mt-1.5 leading-relaxed">
                {consentEmail && notifyEmail
                  ? tr(`Confirmation processed for ${notifyEmail}`, `Confirmation traitée pour ${notifyEmail}`)
                  : tr('Your appointment has been saved', 'Votre rendez-vous a été enregistré')}
                {consentSms && notifyPhone ? tr(` and SMS for ${notifyPhone}`, ` et SMS pour ${notifyPhone}`) : ''}.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs sm:text-sm text-left space-y-2.5">
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-500 shrink-0">{tr('Patient', 'Patient')}</span>
                <span className="font-bold text-slate-900 text-right">
                  {bookingFor === 'other'
                    ? `${otherPatientName.trim()} (${translateTerm(patientRelationship, language)})`
                    : `${contactName || currentUser.name} (${tr('Myself', 'Moi-même')})`}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-500 shrink-0">{tr('Clinic', 'Clinique')}</span>
                <span className="font-bold text-slate-900 text-right">{chosenClinic?.name}</span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-500 shrink-0">{tr('Address', 'Adresse')}</span>
                <span className="font-medium text-slate-700 text-right">{chosenClinic?.address}</span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-500 shrink-0">{t.modals.booking.doctorClinic}</span>
                <span className="font-semibold text-slate-800 text-right">
                  {isUnassignedSelection
                    ? translateTerm('Unassigned (Front Desk Matching)', language)
                    : selectedDocObj?.name}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-500 shrink-0">{t.modals.booking.dateTime}</span>
                <span className="font-bold text-slate-900 tabular-nums text-right">
                  {date} • {time}
                </span>
              </div>
              <div className="flex justify-between items-start gap-3">
                <span className="text-slate-500 shrink-0">{tr('Scheduled Reminders', 'Rappels programmés')}</span>
                <span className="font-medium text-slate-700 text-right">
                  {[
                    consentEmail && emailReminderMinutes > 0
                      ? tr(`Email ${Math.round(emailReminderMinutes / 1440)}d before`, `Courriel ${Math.round(emailReminderMinutes / 1440)} j avant`)
                      : null,
                    consentSms && smsReminderMinutes > 0
                      ? tr(`SMS ${Math.round(smsReminderMinutes / 60)}h before`, `SMS ${Math.round(smsReminderMinutes / 60)} h avant`)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || tr('Confirmation only', 'Confirmation uniquement')}
                </span>
              </div>
              {latestLog && (
                <div className="pt-2 border-t border-slate-200 text-xs text-slate-600">
                  {tr('Delivery Status:', 'Statut d’envoi :')} <strong className="text-slate-800">{latestLog.detail}</strong>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadICS}
                className="min-h-[44px] py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition"
              >
                <Download className="w-4 h-4" />
                <span>{tr('Add to Calendar (.ics)', 'Ajouter au calendrier (.ics)')}</span>
              </button>
              <a
                href={`mailto:${encodeURIComponent(notifyEmail || currentUser.email)}?subject=${encodeURIComponent(
                  `${chosenClinic?.name || 'ClinicFlow'} ${tr('Appointment', 'Rendez-vous')} (${date})`
                )}&body=${encodeURIComponent(
                  `${tr('Clinic', 'Clinique')}: ${chosenClinic?.name || ''}\n${tr('Address', 'Adresse')}: ${chosenClinic?.address || ''}\nDate: ${date}\n${tr('Time', 'Heure')}: ${time}`
                )}`}
                className="min-h-[44px] py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition"
              >
                <Mail className="w-4 h-4" />
                <span>{tr('Save Email Copy', 'Envoyer une copie par courriel')}</span>
              </a>
            </div>

            <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={handleViewInCalendar}
                className="min-h-[48px] sm:flex-1 py-3 px-4 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-bold transition"
              >
                {t.modals.booking.viewInCalendar}
              </button>
              <button
                type="button"
                onClick={handleFinish}
                className="min-h-[48px] sm:flex-1 py-3 px-4 bg-[var(--cf-button)] hover:brightness-95 text-white text-sm font-bold rounded-xl shadow-sm transition"
              >
                {tr('Close', 'Fermer')}
              </button>
            </div>
          </div>
        ) : (
          <div>

            {stepError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{stepError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmBooking} className="space-y-4">
              {/* STEP 1: Who is it for + Select Clinic + Choose Doctor */}
              {step === 1 && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        {tr('Who is this appointment for?', 'Pour qui est ce rendez-vous ?')}
                      </span>
                      {bookingFor === 'other' && otherPatientName.trim() && (
                        <span className="text-xs font-bold text-[var(--cf-primary-dark)]">
                          {tr('For', 'Pour')} {otherPatientName.trim()} ({translateTerm(patientRelationship, language)})
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBookingFor('self');
                          setSelectedDependentId('');
                          setStepError(null);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs sm:text-sm font-bold flex items-center gap-2 transition ${
                          bookingFor === 'self'
                            ? 'bg-white border-[var(--cf-primary)] text-[var(--cf-primary-dark)] ring-2 ring-[var(--cf-primary)]/15'
                            : 'bg-white/70 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <User className="w-4 h-4 shrink-0" />
                        <span className="truncate">{tr('Myself', 'Moi-même')} ({currentUser.name || tr('My Account', 'Mon compte')})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBookingFor('other');
                          setStepError(null);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs sm:text-sm font-bold flex items-center gap-2 transition ${
                          bookingFor === 'other'
                            ? 'bg-white border-[var(--cf-primary)] text-[var(--cf-primary-dark)] ring-2 ring-[var(--cf-primary)]/15'
                            : 'bg-white/70 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <Users className="w-4 h-4 shrink-0" />
                        <span>{tr('Someone Else (Child, Family...)', 'Une autre personne (enfant, proche...)')}</span>
                      </button>
                    </div>

                    {bookingFor === 'other' && (
                      <div className="pt-1 space-y-2">
                        {currentUser.dependents && currentUser.dependents.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {currentUser.dependents.map((dep) => {
                              const active = selectedDependentId === dep.id;
                              return (
                                <button
                                  key={dep.id}
                                  type="button"
                                  onClick={() => handleSelectSavedDependent(dep)}
                                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                                    active
                                      ? 'bg-[var(--cf-primary)] border-[var(--cf-primary)] text-white'
                                      : 'bg-white border-slate-200 text-slate-700 hover:border-[var(--cf-primary)]'
                                  }`}
                                >
                                  {dep.name} ({translateTerm(dep.relationship, language)})
                                </button>
                              );
                            })}
                            {selectedDependentId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDependentId('');
                                  setOtherPatientName('');
                                  setPatientDateOfBirth('');
                                  setSaveDependentToProfile(true);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:bg-white"
                              >
                                {tr('+ Someone New', '+ Nouvelle personne')}
                              </button>
                            )}
                          </div>
                        )}
                        <p className="text-[11px] text-slate-600">
                          {tr(
                            `Confirmations and reminders will be sent to you (${currentUser.email || 'your account'}). You'll enter or review the patient's details in Step 3.`,
                            `Les confirmations et rappels vous seront envoyés (${currentUser.email || 'votre compte'}). Vous saisirez ou vérifierez les renseignements du patient à l’étape 3.`
                          )}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded-2xl bg-[var(--cf-primary-light)]/50 border border-[var(--cf-primary)]/30 space-y-3">
                    <div>
                      <label
                        htmlFor="clinic-search-input"
                        className="block text-sm sm:text-base font-bold text-slate-900"
                      >
                        {tr('1. Select the Clinic for Your Appointment', '1. Sélectionnez la clinique pour votre rendez-vous')}
                      </label>
                      <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                        {savedClinic
                          ? tr(
                              'Your saved usual clinic is selected below, or search any clinic address via Google Maps.',
                              'Votre clinique habituelle enregistrée est sélectionnée ci-dessous, ou recherchez une adresse via Google Maps.'
                            )
                          : tr(
                              'Type a clinic name or street address via Google Maps to see whether it is registered with ClinicFlow.',
                              'Entrez le nom ou l’adresse d’une clinique via Google Maps pour voir si elle est enregistrée sur ClinicFlow.'
                            )}
                      </p>
                    </div>

                    {clinicConfirmed && chosenClinic && (
                      <div className="p-3.5 rounded-xl bg-white border-2 border-emerald-500/80 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm sm:text-base text-slate-900">
                                {chosenClinic.name}
                              </span>
                              {savedClinic?.id === chosenClinic.id ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                                  <Check className="w-3 h-3" />
                                  {tr('Saved Usual Clinic', 'Clinique habituelle')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                                  <Check className="w-3 h-3" />
                                  {tr('Registered with ClinicFlow', 'Enregistrée sur ClinicFlow')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 flex items-start gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0 mt-0.5" />
                              <span>{chosenClinic.address} · {chosenClinic.city}</span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowAllClinics((v) => !v)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 shrink-0 transition"
                          >
                            {showAllClinics ? tr('Done Switching', 'Terminer') : tr('Switch Clinic', 'Changer de clinique')}
                          </button>
                        </div>

                        {savedClinic?.id !== chosenClinic.id && (
                          <label className="pt-2 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveAsUsualClinic}
                              onChange={(e) => setSaveAsUsualClinic(e.target.checked)}
                              className="w-4 h-4 rounded mt-0.5 shrink-0 text-[var(--cf-primary)]"
                            />
                            <span>
                              <strong className="text-slate-900">{tr('Save as my usual clinic', 'Enregistrer comme clinique habituelle')}</strong> —{' '}
                              {tr(
                                `pre-select ${chosenClinic.name} for future appointments.`,
                                `présélectionner ${chosenClinic.name} pour vos prochains rendez-vous.`
                              )}
                            </span>
                          </label>
                        )}
                      </div>
                    )}

                    {!clinicConfirmed && savedClinic && (
                      <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div>
                          <span className="font-bold text-slate-800 block">
                            {tr('Your Saved Usual Clinic:', 'Votre clinique habituelle :')} {savedClinic.name}
                          </span>
                          <span className="text-xs text-slate-500">{savedClinic.address}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectClinicProfile(savedClinic.id)}
                          className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[var(--cf-primary)] text-white text-xs sm:text-sm font-bold shrink-0 hover:brightness-95 transition text-center"
                        >
                          {tr('Use Usual Clinic', 'Utiliser cette clinique')}
                        </button>
                      </div>
                    )}

                    {(!clinicConfirmed || showAllClinics || Boolean(clinicQuery.trim())) && (
                      <ClinicAddressFinder
                        mode="select-registered"
                        inputId="clinic-search-input"
                        autoFocus={false}
                        selectedClinicId={clinicConfirmed ? selectedClinicId : undefined}
                        query={clinicQuery}
                        onQueryChange={(nextVal) => {
                          setClinicQuery(nextVal);
                          setStepError(null);
                        }}
                        onSelectRegisteredClinic={(clinic) => {
                          selectClinicProfile(clinic.id);
                          setClinicQuery('');
                        }}
                        showQuickRegisteredList={!clinicConfirmed || showAllClinics}
                      />
                    )}
                  </div>

                  {clinicConfirmed && chosenClinic && !chosenSiteConfig.bookingOpen && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 font-semibold">
                      {tr(
                        `Online booking is currently closed for ${chosenClinic.name}. Please call ${chosenClinic.phone}.`,
                        `La réservation en ligne est actuellement fermée pour ${chosenClinic.name}. Veuillez appeler au ${chosenClinic.phone}.`
                      )}
                    </div>
                  )}

                  {clinicConfirmed && chosenClinic && (
                    <div>
                      <label className="block text-sm font-bold text-slate-800 mb-1.5">
                        2. {t.modals.booking.selectDoctor} {tr('at', 'à')} {chosenClinic.name}
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {doctorOptions.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => setDoctorId(doc.id)}
                            className={`min-h-[56px] p-3 text-left rounded-xl border text-xs sm:text-sm transition ${
                              doctorId === doc.id
                                ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)] font-bold shadow-xs'
                                : 'border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <div className="font-bold">{doc.name}</div>
                            <div className="text-xs text-slate-500">
                              {translateTerm(doc.specialty, language)}
                            </div>
                          </button>
                        ))}

                        <button
                          type="button"
                          onClick={() => setDoctorId('unassigned')}
                          className={`sm:col-span-2 min-h-[60px] p-3.5 text-left rounded-xl border text-xs sm:text-sm transition ${
                            isUnassignedSelection
                              ? 'border-[#204070] bg-[#edf2f9] text-[#204070] font-bold shadow-xs'
                              : 'border-dashed border-slate-300 hover:border-slate-400 text-slate-700 bg-slate-50/70'
                          }`}
                        >
                          <div className="font-bold">
                            {tr(
                              'No Preference — Let the Front Desk Assign a Doctor',
                              'Aucune préférence — Laisser la réception assigner un médecin'
                            )}
                          </div>
                          <div className="text-xs font-normal text-slate-600 mt-0.5">
                            {tr(
                              'Our clinic desk can match you with an available doctor or contact you for a brief intake chat.',
                              'Notre réception peut vous attribuer un médecin disponible ou vous contacter brièvement pour l’admission.'
                            )}
                          </div>
                        </button>
                      </div>
                    </div>
                  )}

                  {clinicConfirmed && bookingFor === 'self' && !isUnassignedSelection && !currentUser.registeredDoctorId && selectedDocObj && (
                    <label className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs sm:text-sm flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={registerWithThisDoc}
                        onChange={(e) => setRegisterWithThisDoc(e.target.checked)}
                        className="w-5 h-5 rounded mt-0.5 shrink-0"
                      />
                      <span className="text-slate-800">
                        <UserCheck className="w-4 h-4 inline mr-1 text-amber-700" />
                        {tr('Register me with', 'M’inscrire auprès de')} <strong>{selectedDocObj.name}</strong> {tr('as my primary clinic doctor', 'comme médecin traitant principal')}
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* STEP 2: Pick Date & Open Slot */}
              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-800 mb-1.5">
                      {tr('1. Pick an Appointment Date', '1. Choisir la date du rendez-vous')}
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300"
                      required
                    />
                    <p className="text-xs text-slate-500 mt-1.5">
                      {tr('Clinic Hours:', 'Heures de la clinique :')}{' '}
                      <span className="font-semibold text-slate-700">
                        {translateTerm(chosenSiteConfig.receptionHours || chosenClinic?.hours || '', language)}
                      </span>
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-800 mb-1.5">
                      {tr(
                        `2. Pick an Available Time (${chosenSiteConfig.appointmentDurationMinutes || 30} min visit)`,
                        `2. Choisir une heure disponible (visite de ${chosenSiteConfig.appointmentDurationMinutes || 30} min)`
                      )}
                    </label>

                    {openOptions.length === 0 ? (
                      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm font-semibold text-amber-900">
                        {selectedDayAvailability?.status === 'closed'
                          ? tr(
                              `${chosenClinic?.name || 'The clinic'} is closed on ${date} (${chosenSiteConfig.receptionHours || chosenClinic?.hours || 'outside clinic operating days'}). Please choose an open day.`,
                              `${chosenClinic?.name || 'La clinique'} est fermée le ${date} (${translateTerm(chosenSiteConfig.receptionHours || chosenClinic?.hours || '', language)}). Veuillez choisir un jour ouvrable.`
                            )
                          : tr(
                              `All appointment spots on ${date} are booked or the clinic is closed. Please choose a different date.`,
                              `Tous les créneaux du ${date} sont réservés ou la clinique est fermée. Veuillez choisir une autre date.`
                            )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {timeSlotOptions.map((opt) => {
                          const selected = opt.rangeValue === time && opt.isOpen;
                          return (
                            <button
                              key={opt.rangeValue}
                              type="button"
                              disabled={!opt.isOpen}
                              onClick={() => setTime(opt.rangeValue)}
                              className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-between transition tabular-nums ${
                                !opt.isOpen
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed line-through'
                                  : selected
                                  ? 'bg-[var(--cf-primary)] border-[var(--cf-primary)] text-white shadow-xs'
                                  : 'bg-white border-slate-300 text-slate-800 hover:border-[var(--cf-primary)]'
                              }`}
                            >
                              <span className="flex items-center gap-1.5">
                                <Clock className="w-4 h-4 shrink-0" />
                                {opt.rangeValue}
                              </span>
                              <span className="text-[11px] font-semibold">
                                {opt.isBooked ? tr('Booked', 'Réservé') : opt.isOpen ? tr('Open', 'Libre') : tr('Closed', 'Fermé')}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: Patient, Contact Info + Visit Type & Optional Reason */}
              {step === 3 && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900">
                        {tr('Booking For', 'Réservation pour')}
                      </span>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setBookingFor('self');
                            setSelectedDependentId('');
                            setStepError(null);
                          }}
                          className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                            bookingFor === 'self'
                              ? 'bg-[var(--cf-primary)] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tr('Myself', 'Moi-même')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBookingFor('other');
                            setStepError(null);
                          }}
                          className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                            bookingFor === 'other'
                              ? 'bg-[var(--cf-primary)] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tr('Someone Else', 'Autre personne')}
                        </button>
                      </div>
                    </div>

                    {bookingFor === 'other' && (
                      <div className="space-y-3 pt-1 border-t border-slate-200">
                        {currentUser.dependents && currentUser.dependents.length > 0 && (
                          <div>
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                              {tr('Saved Family & Dependents', 'Famille et personnes à charge enregistrées')}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {currentUser.dependents.map((dep) => {
                                const active = selectedDependentId === dep.id;
                                return (
                                  <button
                                    key={dep.id}
                                    type="button"
                                    onClick={() => handleSelectSavedDependent(dep)}
                                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                                      active
                                        ? 'bg-[var(--cf-primary)] border-[var(--cf-primary)] text-white'
                                        : 'bg-white border-slate-200 text-slate-700 hover:border-[var(--cf-primary)]'
                                    }`}
                                  >
                                    {dep.name} ({translateTerm(dep.relationship, language)})
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDependentId('');
                                  setOtherPatientName('');
                                  setPatientRelationship('Child');
                                  setPatientDateOfBirth('');
                                  setSaveDependentToProfile(true);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                                  !selectedDependentId
                                    ? 'bg-slate-800 border-slate-800 text-white'
                                    : 'bg-white border-dashed border-slate-300 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {tr('+ New Person', '+ Nouvelle personne')}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-800 mb-1">
                              {tr("Patient's Full Name (Person Attending Visit) *", 'Nom complet du patient (personne qui consulte) *')}
                            </label>
                            <input
                              type="text"
                              value={otherPatientName}
                              onChange={(e) => {
                                setOtherPatientName(e.target.value);
                                if (selectedDependentId) setSelectedDependentId('');
                              }}
                              placeholder={tr('e.g. Leo Stark', 'ex. Léo Tremblay')}
                              className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white"
                              required={bookingFor === 'other'}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {tr('Your Relationship to Patient *', 'Votre lien avec le patient *')}
                            </label>
                            <select
                              value={patientRelationship}
                              onChange={(e) => setPatientRelationship(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
                            >
                              {RELATIONSHIP_OPTIONS.map((rel) => (
                                <option key={rel} value={rel}>
                                  {translateTerm(rel, language)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {tr('Patient Date of Birth', 'Date de naissance du patient')}{' '}
                              <span className="font-normal text-slate-500">({tr('Optional', 'Optionnel')})</span>
                            </label>
                            <input
                              type="date"
                              value={patientDateOfBirth}
                              onChange={(e) => setPatientDateOfBirth(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
                            />
                          </div>
                        </div>

                        {!selectedDependentId && (
                          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={saveDependentToProfile}
                              onChange={(e) => setSaveDependentToProfile(e.target.checked)}
                              className="w-4 h-4 rounded mt-0.5 shrink-0 text-[var(--cf-primary)]"
                            />
                            <span>
                              {tr('Save', 'Enregistrer')}{' '}
                              <strong>{otherPatientName.trim() || tr('this patient', 'ce patient')}</strong>{' '}
                              {tr(
                                'to my Family & Dependents list for faster booking next time',
                                'dans ma liste Famille et personnes à charge pour réserver plus vite la prochaine fois'
                              )}
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-bold text-slate-800 mb-1">
                        {bookingFor === 'other'
                          ? tr('Booked By (Your Full Name)', 'Réservé par (votre nom complet)')
                          : tr('Your Full Name', 'Votre nom complet')}
                      </label>
                      <input
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="w-full min-h-[46px] px-3.5 py-2 text-sm rounded-xl border border-slate-300"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {bookingFor === 'other'
                          ? tr('Confirmation & Reminder Email', 'Courriel de confirmation et rappels')
                          : tr('Email Address', 'Adresse courriel')}
                      </label>
                      <input
                        type="email"
                        value={notifyEmail}
                        onChange={(e) => setNotifyEmail(e.target.value)}
                        placeholder={tr('you@example.com', 'vous@exemple.com')}
                        className="w-full min-h-[46px] px-3.5 py-2 text-sm rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {bookingFor === 'other'
                          ? tr('Confirmation Mobile Number', 'Numéro mobile de confirmation')
                          : tr('Mobile Number', 'Numéro mobile')}{' '}
                        <span className="font-normal text-slate-500">({tr('Optional', 'Optionnel')})</span>
                      </label>
                      <input
                        type="tel"
                        value={notifyPhone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNotifyPhone(val);
                          if (!smsConsentTouched) {
                            setConsentSms(val.replace(/\D/g, '').length >= 7);
                          }
                        }}
                        placeholder="+15551234567"
                        className="w-full min-h-[46px] px-3.5 py-2 text-sm rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-800 mb-1.5">
                      {t.modals.booking.consultationType}
                    </label>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                      {appointmentTypeOptions.map((ct) => (
                        <button
                          key={ct}
                          type="button"
                          onClick={() => setType(ct)}
                          className={`sm:flex-1 sm:min-w-[130px] min-h-[44px] py-2 px-3 rounded-xl border text-xs sm:text-sm font-bold transition ${
                            type === ct
                              ? 'border-[var(--cf-primary)] bg-[var(--cf-primary-light)] text-[var(--cf-primary-dark)]'
                              : 'border-slate-200 hover:border-slate-300 text-slate-700'
                          }`}
                        >
                          {translateTerm(ct, language)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {chosenSiteConfig.bookingConfig.askReason && (
                    <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      {chosenSiteConfig.bookingConfig.enableInjuryDropdown && (
                        <div>
                          <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                            {chosenSiteConfig.bookingConfig.allowMultipleIssues
                              ? tr('Reason(s) for Visit (Optional — pick one or more)', 'Motif(s) de visite (Optionnel — un ou plusieurs)')
                              : tr('Primary Reason for Visit', 'Motif principal de visite')}
                          </label>
                          {chosenSiteConfig.bookingConfig.allowMultipleIssues ? (
                            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                              {chosenSiteConfig.bookingConfig.injuryAreas.map((area) => {
                                const checked = selectedInjuries.includes(area);
                                return (
                                  <label
                                    key={area}
                                    className={`flex items-center gap-2.5 p-2.5 min-h-[44px] rounded-lg border text-xs sm:text-sm cursor-pointer transition ${
                                      checked
                                        ? 'bg-white border-[var(--cf-primary)] font-semibold text-slate-900'
                                        : 'bg-white/70 border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleInjurySelection(area)}
                                      className="w-4 h-4 rounded"
                                    />
                                    <span>{translateTerm(area, language)}</span>
                                  </label>
                                );
                              })}
                              {chosenSiteConfig.bookingConfig.allowOtherWithMaxWords && (
                                <label className="flex items-center gap-2.5 p-2.5 min-h-[44px] rounded-lg border bg-white border-slate-200 text-xs sm:text-sm cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={otherSelected}
                                    onChange={(e) => setOtherSelected(e.target.checked)}
                                    className="w-4 h-4 rounded"
                                  />
                                  <span>
                                    {tr(
                                      `Other (specify within ${maxWords} words)`,
                                      `Autre (préciser en ${maxWords} mots max.)`
                                    )}
                                  </span>
                                </label>
                              )}
                            </div>
                          ) : (
                            <select
                              value={otherSelected ? 'Other' : selectedInjuries[0] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === 'Other') {
                                  setOtherSelected(true);
                                  setSelectedInjuries([]);
                                } else {
                                  setOtherSelected(false);
                                  toggleInjurySelection(val);
                                }
                              }}
                              className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white"
                            >
                              <option value="">{tr('Select reason...', 'Choisir un motif...')}</option>
                              {chosenSiteConfig.bookingConfig.injuryAreas.map((area) => (
                                <option key={area} value={area}>
                                  {translateTerm(area, language)}
                                </option>
                              ))}
                              {chosenSiteConfig.bookingConfig.allowOtherWithMaxWords && (
                                <option value="Other">
                                  {tr(`Other (within ${maxWords} words)`, `Autre (${maxWords} mots max.)`)}
                                </option>
                              )}
                            </select>
                          )}
                        </div>
                      )}

                      {(!chosenSiteConfig.bookingConfig.enableInjuryDropdown ||
                        chosenSiteConfig.bookingConfig.allowOtherWithMaxWords) && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs sm:text-sm font-bold text-slate-800">
                              {tr('Brief Note (Optional)', 'Courte note (Optionnel)')}
                            </label>
                            <span
                              className={`text-xs font-mono tabular-nums ${
                                wordCount >= maxWords ? 'text-amber-700 font-bold' : 'text-slate-500'
                              }`}
                            >
                              {wordCount} / {maxWords} {tr('words', 'mots')}
                            </span>
                          </div>
                          <textarea
                            rows={2}
                            value={reasonText}
                            onChange={(e) => handleReasonTextChange(e.target.value)}
                            placeholder={tr(
                              `Short non-sensitive note (max ${maxWords} words)`,
                              `Courte note non sensible (${maxWords} mots max.)`
                            )}
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[var(--cf-primary)] shrink-0 mt-0.5" />
                    <span>{translateTerm(chosenSiteConfig.privacyNotice, language)}</span>
                  </div>
                </div>
              )}

              {/* STEP 4: Notification & Reminder Timing Preferences */}
              {step === 4 && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentEmail}
                        onChange={(e) => setConsentEmail(e.target.checked)}
                        className="w-5 h-5 rounded mt-0.5 shrink-0"
                      />
                      <div className="flex-1">
                        <span className="block text-sm font-bold text-slate-900">
                          <Mail className="w-4 h-4 inline mr-1.5 text-[var(--cf-primary)]" />
                          {tr('Send Email Confirmation & Reminder', 'Envoyer la confirmation et le rappel par courriel')}
                        </span>
                        <span className="block text-xs text-slate-600 mt-0.5">
                          {tr('Sent to:', 'Envoyé à :')} <strong>{notifyEmail || tr('No email entered', 'Aucun courriel saisi')}</strong>
                        </span>
                      </div>
                    </label>

                    {consentEmail && (
                      <div className="pl-0 sm:pl-8">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {tr('When to send your Email reminder:', 'Quand envoyer votre rappel par courriel :')}
                        </label>
                        <select
                          value={emailReminderMinutes}
                          onChange={(e) => setEmailReminderMinutes(Number(e.target.value))}
                          className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white"
                        >
                          {EMAIL_REMINDER_OPTIONS.map((opt) => (
                            <option key={opt.minutes} value={opt.minutes}>
                              {language === 'FR' ? opt.labelFr : opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentSms}
                        onChange={(e) => {
                          setSmsConsentTouched(true);
                          setConsentSms(e.target.checked);
                        }}
                        className="w-5 h-5 rounded mt-0.5 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-slate-900">
                          <Phone className="w-4 h-4 inline mr-1.5 text-[var(--cf-primary)]" />
                          {tr('Send SMS Text Confirmation & Reminder', 'Envoyer la confirmation et le rappel par SMS')}
                        </span>
                        <span className="block text-xs text-slate-600 mt-0.5 break-words">
                          {tr('I agree to receive appointment text alerts at', 'J’accepte de recevoir les alertes SMS au')}{' '}
                          <strong>{notifyPhone || tr('No phone entered', 'Aucun téléphone saisi')}</strong>.
                        </span>
                      </div>
                    </label>

                    {smsProviderConfigured === false && consentSms && (
                      <div className="sm:ml-8 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                        <strong>{tr('Sandbox Mode:', 'Mode bac à sable :')}</strong>{' '}
                        {tr(
                          'Real phone SMS requires Twilio or Textbelt keys in AI Studio Secrets. Until configured, text alerts will appear in your Notification Log instead of your phone.',
                          'Les SMS réels nécessitent des clés Twilio ou Textbelt dans les Secrets. En attendant, les alertes s’afficheront dans votre journal de notifications.'
                        )}
                      </div>
                    )}

                    {consentSms && (
                      <div className="pl-0 sm:pl-8 space-y-2">
                        {!notifyPhone.trim() && (
                          <input
                            type="tel"
                            value={notifyPhone}
                            onChange={(e) => setNotifyPhone(e.target.value)}
                            placeholder={tr('Enter phone number e.g. +15551234567', 'Numéro de téléphone, ex. +15551234567')}
                            className="w-full min-h-[44px] px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                          />
                        )}
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {tr('When to send your SMS text reminder:', 'Quand envoyer votre rappel par SMS :')}
                        </label>
                        <select
                          value={smsReminderMinutes}
                          onChange={(e) => setSmsReminderMinutes(Number(e.target.value))}
                          className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white"
                        >
                          {SMS_REMINDER_OPTIONS.map((opt) => (
                            <option key={opt.minutes} value={opt.minutes}>
                              {language === 'FR' ? opt.labelFr : opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {browserPushPermission === 'default' && (
                    <button
                      type="button"
                      onClick={handleEnableBrowserAlerts}
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--cf-primary-dark)] hover:underline"
                    >
                      <Bell className="w-4 h-4" />
                      <span>{tr('Also allow browser pop-up alerts on this device', 'Autoriser également les alertes du navigateur sur cet appareil')}</span>
                    </button>
                  )}
                </div>
              )}

              {/* STEP 5: Review & Confirm */}
              {step === 5 && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs sm:text-sm">
                    <h4 className="font-bold text-slate-900 text-sm sm:text-base border-b border-slate-200 pb-2">
                      {tr('Please Review Your Appointment', 'Veuillez vérifier votre rendez-vous')}
                    </h4>
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Patient', 'Patient')}</span>
                      <span className="font-bold text-slate-900 text-right">
                        {bookingFor === 'other'
                          ? `${otherPatientName.trim()} (${translateTerm(patientRelationship, language)})`
                          : `${contactName || currentUser.name} (${tr('Myself', 'Moi-même')})`}
                      </span>
                    </div>
                    {bookingFor === 'other' && (
                      <div className="flex justify-between items-start gap-3">
                        <span className="text-slate-500 shrink-0">{tr('Booked By', 'Réservé par')}</span>
                        <span className="font-medium text-slate-700 text-right">
                          {contactName || currentUser.name}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Clinic', 'Clinique')}</span>
                      <span className="font-bold text-slate-900 text-right">{chosenClinic?.name}</span>
                    </div>
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Address', 'Adresse')}</span>
                      <span className="font-medium text-slate-700 text-right">{chosenClinic?.address}</span>
                    </div>
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Doctor', 'Médecin')}</span>
                      <span className="font-bold text-slate-900 text-right">
                        {isUnassignedSelection
                          ? translateTerm('Unassigned (Front Desk Matching)', language)
                          : selectedDocObj?.name}
                      </span>
                    </div>
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Visit Type', 'Type de visite')}</span>
                      <span className="font-medium text-slate-800 text-right">{translateTerm(type, language)}</span>
                    </div>
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Date & Time', 'Date et heure')}</span>
                      <span className="font-bold text-[var(--cf-primary-dark)] tabular-nums text-right">
                        {date} · {time}
                      </span>
                    </div>
                    <div className="flex justify-between items-start gap-3">
                      <span className="text-slate-500 shrink-0">{tr('Notifications', 'Notifications')}</span>
                      <span className="font-medium text-slate-800 text-right break-all sm:break-normal">
                        {[
                          consentEmail ? `${tr('Email', 'Courriel')} (${notifyEmail})` : null,
                          consentSms && notifyPhone ? `SMS (${notifyPhone})` : null,
                        ]
                          .filter(Boolean)
                          .join(' & ') || tr('In-app only', 'Dans l’application uniquement')}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong>{tr('Cancellation Policy:', 'Politique d’annulation :')}</strong>{' '}
                    {translateTerm(chosenSiteConfig.cancellationPolicy, language)}
                  </p>
                </div>
              )}

              {/* Step Navigation Buttons (>=44px height) */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStepError(null);
                      setStep((prev) => (prev - 1) as 1 | 2 | 3 | 4 | 5);
                    }}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{tr('Back', 'Retour')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleDiscardAndClose}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50"
                  >
                    {t.common.cancel}
                  </button>
                )}

                {step < 5 ? (
                  <button
                    type="button"
                    onClick={() => validateAndAdvance((step + 1) as 1 | 2 | 3 | 4 | 5)}
                    className="min-h-[48px] flex-1 py-3 px-5 bg-[var(--cf-button)] hover:brightness-95 text-white text-sm font-bold rounded-xl shadow-sm inline-flex items-center justify-center gap-2 transition"
                  >
                    <span>{tr('Next Step', 'Étape suivante')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    data-sound="confirm"
                    disabled={submitting || !chosenSiteConfig.bookingOpen}
                    className="min-h-[48px] flex-1 py-3 px-5 bg-[var(--cf-button)] hover:brightness-95 disabled:opacity-50 text-white text-sm font-bold rounded-xl shadow-sm transition"
                  >
                    {submitting ? tr('Booking Appointment...', 'Réservation en cours...') : t.modals.booking.confirmBooking}
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
