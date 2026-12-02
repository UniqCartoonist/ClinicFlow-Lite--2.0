import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  UserProfile,
  UserRole,
  Appointment,
  AppointmentStatus,
  QueueItem,
  ClinicQueueState,
  DayAvailability,
  ConsultationHistoryItem,
  ClinicNotification,
  WaitlistEntry,
  ClinicFacility,
  ClinicDoctor,
  ClinicPatientSummary,
  SiteConfig,
  StaffVerificationRequest,
  NotificationDispatchLog,
  PersonalReminder,
  ReferralRecord,
  ScheduledNotificationJob,
  AdminVerificationChannel,
  AdminVerificationRequest,
  AdminVerificationStatusResponse,
} from '../types/clinic';
import {
  NOVEMBER_2026_AVAILABILITY,
  DEFAULT_CLINIC_SLOTS,
  INITIAL_CLINICS,
  INITIAL_DOCTORS,
  DEFAULT_SITE_CONFIG,
  INITIAL_STAFF_VERIFICATIONS,
} from '../data/initialData';
import { AppLanguage, TRANSLATIONS, TranslationSet } from '../i18n/translations';
import { getLocalTodayDateString } from '../utils/appointmentProximity';
import { isDateOpenByClinicHours } from '../utils/clinicSchedule';

export const normalizeSlotKey = (slotOrRange: string): string => {
  const startPart = slotOrRange.split(' - ')[0].trim();
  const match = startPart.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return startPart.toUpperCase();
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  const period = match[3].toUpperCase();
  return `${hh}:${mm} ${period}`;
};

export interface RecognizedDeviceAccount {
  id: string;
  provider: 'google' | 'microsoft' | 'apple';
  email: string;
  displayName: string;
  lastUsed: string;
}

export type AppTab = 'dashboard' | 'myday' | 'calendar' | 'reminders' | 'profile' | 'queue' | 'patients' | 'admin';

export interface AddressVerificationResult {
  verified: boolean;
  provider: string;
  normalizedAddress?: string;
  coordinates?: { lat: number; lon: number };
  note: string;
}

interface ClinicContextType {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: TranslationSet;
  recognizedAccounts: RecognizedDeviceAccount[];
  connectWithProviderEmail: (
    provider: 'google' | 'microsoft' | 'apple',
    email: string,
    rememberOnDevice?: boolean,
    role?: UserRole
  ) => Promise<{ ok: boolean; error?: string }>;
  removeRecognizedAccount: (email: string, provider: 'google' | 'microsoft' | 'apple') => void;
  currentUser: UserProfile;
  userRole: UserRole;
  isAuthenticated: boolean;
  authBootstrapped: boolean;
  authView: 'login' | 'signup' | 'success' | null;
  activeTab: AppTab;
  appointments: Appointment[];
  queue: QueueItem[];
  queueState: ClinicQueueState;
  myQueueItem: QueueItem | undefined;
  myQueueItems: QueueItem[];
  calendarAvailability: DayAvailability[];
  selectedDate: string;
  consultationHistory: ConsultationHistoryItem[];
  notifications: ClinicNotification[];
  waitlist: WaitlistEntry[];
  personalReminders: PersonalReminder[];
  notificationJobs: ScheduledNotificationJob[];
  searchQuery: string;
  frontDeskHelpRequested: boolean;
  profileSubTab: 'general' | 'history';
  selectedConsultationId: string | null;
  highlightedAppointmentId: string | null;
  isGlobalBookingOpen: boolean;
  bookingPreselectedDoctor?: string;
  bookingPreselectedDate?: string;
  bookingPreselectedTime?: string;
  bookingReferralId?: string;
  isGlobalCheckInOpen: boolean;
  isGlobalWaitlistOpen: boolean;
  isGlobalRemindersOpen: boolean;
  isGlobalHelpOpen: boolean;
  doctorCalendars: Record<string, DayAvailability[]>;
  clinicBookedSlots: Record<string, Record<string, string[]>>;
  clinicPatients: ClinicPatientSummary[];
  referrals: ReferralRecord[];
  latestAutoEnrollToast: {
    appointment: Appointment;
    notification: ClinicNotification;
    date: string;
  } | null;
  dismissAutoEnrollToast: () => void;
  latestBookingConfirmation: {
    appointment: Appointment;
    deliveryDetail?: string;
  } | null;
  dismissBookingConfirmation: () => void;

  clinics: ClinicFacility[];
  clinicConfigs: Record<string, SiteConfig>;
  activeClinicId: string;
  activeClinic: ClinicFacility;
  savedClinic: ClinicFacility | null;
  setActiveClinicId: (clinicId: string) => void;
  savePreferredClinic: (clinicId: string | null) => Promise<void>;
  createClinicProfile: (data: {
    placeId: string;
    name?: string;
    city?: string;
    address?: string;
    phone?: string;
    adminEmail: string;
    adminPassword: string;
    hours?: string;
    specialties?: string[];
    rooms?: string[];
    addressVerified?: boolean;
    verifiedCoordinates?: { lat: number; lon: number };
  }) => Promise<{ ok: boolean; clinic?: ClinicFacility; error?: string }>;
  updateClinicFacility: (
    clinicId: string,
    updates: Partial<ClinicFacility>
  ) => Promise<{ ok: boolean; error?: string }>;
  verifyClinicAddress: (address: string, city?: string) => Promise<AddressVerificationResult>;

  doctors: ClinicDoctor[];
  addDoctorToClinic: (doc: Omit<ClinicDoctor, 'id'>) => Promise<ClinicDoctor | null>;
  removeDoctorFromClinic: (doctorId: string) => Promise<void>;

  siteConfig: SiteConfig;
  saveSiteConfig: (nextConfig: SiteConfig, clinicIdOverride?: string) => Promise<{ ok: boolean; error?: string }>;
  updateSiteConfig: (updates: Partial<SiteConfig>) => void;
  updateSiteTheme: (themeUpdates: Partial<SiteConfig['theme']>) => void;
  updateSiteFeatures: (featureUpdates: Partial<SiteConfig['features']>) => void;
  updateBookingConfig: (bookingUpdates: Partial<SiteConfig['bookingConfig']>) => void;
  resetThemeToDefaults: () => void;

  staffVerificationRequests: StaffVerificationRequest[];
  approveStaffVerification: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  rejectStaffVerification: (requestId: string) => Promise<{ ok: boolean; error?: string }>;

  adminVerificationStatus: AdminVerificationStatusResponse | null;
  clinicAdminVerificationRequests: AdminVerificationRequest[];
  registerClinicAdmin: (data: {
    fullName: string;
    email: string;
    position: string;
    clinicId: string;
    password: string;
  }) => Promise<{ ok: boolean; status?: AdminVerificationStatusResponse; error?: string }>;
  registerNewClinicAdmin: (data: {
    fullName: string;
    email: string;
    position: string;
    password: string;
    placeId: string;
    clinicName?: string;
    hours?: string;
  }) => Promise<{ ok: boolean; clinic?: ClinicFacility; status?: AdminVerificationStatusResponse; error?: string }>;
  refreshAdminVerificationStatus: () => Promise<AdminVerificationStatusResponse | null>;
  sendAdminVerificationCode: (
    channel: AdminVerificationChannel
  ) => Promise<{
    ok: boolean;
    configured?: boolean;
    missingFields?: string[];
    retryAfterSeconds?: number;
    redirectManual?: boolean;
    detail?: string;
    error?: string;
    status?: AdminVerificationStatusResponse;
  }>;
  verifyAdminPhoneCode: (
    code: string
  ) => Promise<{
    ok: boolean;
    expired?: boolean;
    lockedOut?: boolean;
    attemptsRemaining?: number;
    message?: string;
    error?: string;
    status?: AdminVerificationStatusResponse;
  }>;
  submitManualAdminVerification: (
    manualReason: string,
    manualContactNotes?: string
  ) => Promise<{ ok: boolean; error?: string; status?: AdminVerificationStatusResponse }>;
  approveAdminVerification: (
    requestId: string,
    authorityKey?: string
  ) => Promise<{ ok: boolean; error?: string; status?: AdminVerificationStatusResponse }>;
  rejectAdminVerification: (
    requestId: string,
    reason?: string
  ) => Promise<{ ok: boolean; error?: string }>;

  dispatchLogs: NotificationDispatchLog[];
  dispatchRealNotification: (params: {
    channel: 'email' | 'sms' | 'both' | 'push';
    recipientEmail?: string;
    recipientPhone?: string;
    subject: string;
    message: string;
  }) => Promise<NotificationDispatchLog>;
  scheduleTestNotification: (params: {
    channel: 'email' | 'sms' | 'both';
    recipientEmail?: string;
    recipientPhone?: string;
    subject: string;
    message: string;
    delaySeconds: number;
  }) => Promise<{ ok: boolean; job?: ScheduledNotificationJob; error?: string }>;
  refreshNotificationJobStatus: (jobId: string) => Promise<ScheduledNotificationJob | null>;

  // Personal Reminders CRUD
  createPersonalReminder: (data: {
    title: string;
    description?: string;
    date: string;
    time: string;
    timezone: string;
    frequency: PersonalReminder['frequency'];
    daysOfWeek?: number[];
    method: PersonalReminder['method'];
    recipientEmail?: string;
    recipientPhone?: string;
    enabled?: boolean;
    genericLockScreenText?: boolean;
  }) => Promise<{ ok: boolean; reminder?: PersonalReminder; error?: string }>;
  updatePersonalReminder: (
    id: string,
    updates: Partial<PersonalReminder>
  ) => Promise<{ ok: boolean; reminder?: PersonalReminder; error?: string }>;
  deletePersonalReminder: (id: string) => Promise<{ ok: boolean; error?: string }>;
  deleteAllPersonalReminders: () => Promise<{ ok: boolean; error?: string }>;

  // Auth & Profile Actions
  setCurrentUser: (user: UserProfile) => void;
  loginUser: (
    email: string,
    role: UserRole,
    password?: string,
    skipPasswordCheck?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  signupUser: (userData: {
    email: string;
    phone: string;
    smsOptIn?: boolean;
    password?: string;
    dateOfBirth: string;
    role?: UserRole;
    name?: string;
    doctorId?: string;
    specialty?: string;
    staffTitle?: string;
    clinicId?: string;
    clinicName?: string;
    assignedRoom?: string;
    yearsExperience?: number;
  }) => Promise<{ ok: boolean; user?: UserProfile; requiresVerification?: boolean; error?: string }>;
  logout: () => Promise<void>;
  goToHomeOrDashboard: () => void;
  authNotice: string | null;
  clearAuthNotice: () => void;
  setAuthView: (view: 'login' | 'signup' | 'success' | null) => void;
  setActiveTab: (tab: AppTab) => void;
  setSelectedDate: (date: string) => void;
  setSearchQuery: (q: string) => void;
  setProfileSubTab: (tab: 'general' | 'history') => void;
  setSelectedConsultationId: (id: string | null) => void;
  setHighlightedAppointmentId: (id: string | null) => void;
  setIsGlobalBookingOpen: (open: boolean) => void;
  setBookingPreselectedDoctor: (doc: string | undefined) => void;
  setBookingPreselectedDate: (date: string | undefined) => void;
  setBookingPreselectedTime: (time: string | undefined) => void;
  setBookingReferralId: (id: string | undefined) => void;
  openBookingModal: (options?: {
    doctor?: string;
    date?: string;
    time?: string;
    referralId?: string;
  }) => void;
  setIsGlobalCheckInOpen: (open: boolean) => void;
  setIsGlobalWaitlistOpen: (open: boolean) => void;
  setIsGlobalRemindersOpen: (open: boolean) => void;
  setIsGlobalHelpOpen: (open: boolean) => void;
  registerPatientWithDoctor: (doctorId: string, doctorName: string) => Promise<void>;
  changeUserPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  navigateToSearchTarget: (target: {
    type: 'appointment' | 'consultation' | 'page' | 'doctor' | 'feature' | 'date';
    id?: string;
    tab?: AppTab;
    subTab?: 'general' | 'history';
    date?: string;
    doctorName?: string;
    feature?: 'booking' | 'checkin' | 'waitlist' | 'reminders' | 'help';
    title: string;
  }) => void;

  // Appointment actions
  bookAppointment: (data: {
    doctorId: string;
    doctorName: string;
    doctorSpecialty: string;
    clinicId?: string;
    date: string;
    time: string;
    timezone?: string;
    type: string;
    reason: string;
    otherReasonText?: string;
    injuryAreas?: string[];
    notificationEmail?: string;
    notificationPhone?: string;
    smsOptIn?: boolean;
    consentEmail?: boolean;
    emailReminderMinutes?: number;
    smsReminderMinutes?: number;
    unassigned?: boolean;
    intakeStatus?: Appointment['intakeStatus'];
    patientName?: string;
    bookedForOther?: boolean;
    patientRelationship?: string;
    patientDateOfBirth?: string;
    referralId?: string;
  }) => Promise<{ ok: boolean; appointment?: Appointment; error?: string }>;
  cancelAppointment: (id: string) => Promise<{ ok: boolean; error?: string }>;
  rescheduleAppointment: (
    id: string,
    newDate: string,
    newTime: string
  ) => Promise<{ ok: boolean; error?: string }>;
  checkInAppointment: (appointmentId: string) => Promise<{ ok: boolean; item?: QueueItem; error?: string }>;
  getMonthAvailability: (year: number, monthIndexZeroBased: number, clinicIdOverride?: string) => DayAvailability[];
  getDoctorMonthAvailability: (
    doctorId: string,
    year: number,
    monthIndexZeroBased: number,
    clinicIdOverride?: string
  ) => DayAvailability[];
  staffBookAppointment: (data: {
    clinicId?: string;
    doctorId: string;
    date: string;
    time: string;
    patientId?: string;
    patientName: string;
    notificationEmail?: string;
    notificationPhone?: string;
    type?: string;
    reason?: string;
    referralId?: string;
  }) => Promise<{ ok: boolean; appointment?: Appointment; error?: string }>;
  moveAppointment: (
    appointmentId: string,
    data: { date: string; time: string; doctorId?: string; note?: string }
  ) => Promise<{ ok: boolean; appointment?: Appointment; error?: string }>;
  createReferral: (data: {
    clinicId?: string;
    patientId?: string;
    patientName: string;
    patientEmail?: string;
    patientPhone?: string;
    fromDoctorId?: string;
    fromDoctorName?: string;
    toDoctorId: string;
    priority: 'routine' | 'urgent';
    reason: string;
    notes?: string;
    bookDate?: string;
    bookTime?: string;
  }) => Promise<{ ok: boolean; referral?: ReferralRecord; appointment?: Appointment; error?: string }>;
  updateReferralStatus: (referralId: string, status: 'pending' | 'completed' | 'cancelled') => Promise<void>;
  assignDoctorToAppointment: (appointmentId: string, doctorId: string, staffNote?: string) => Promise<void>;
  requestPatientIntakeMeeting: (
    appointmentId: string,
    message: string,
    meetingPreference?: string
  ) => Promise<void>;
  submitPatientIntakeResponse: (appointmentId: string, details: string) => Promise<void>;

  // Queue actions
  advanceQueueStep: () => Promise<void>;
  updateQueueDelayStatus: (
    scheduleStatus: 'on-time' | 'delayed',
    delayMinutes: number,
    delayNote?: string
  ) => Promise<void>;
  requestFrontDeskHelp: (message?: string) => void;
  dismissFrontDeskHelp: () => void;

  // Waitlist actions
  joinWaitlist: (data: {
    doctorSpecialty: string;
    preferredTime: string;
    phone: string;
    email?: string;
    date?: string;
    doctorId?: string;
    doctorName?: string;
    autoEnroll?: boolean;
  }) => WaitlistEntry;
  leaveWaitlist: (waitlistIdOrDate: string) => void;
  simulateSlotOpeningAndAutoEnroll: (date: string, timeSlot?: string, doctorId?: string) => Appointment | null;

  // Profile actions
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;

  // Notification actions
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Staff operational actions
  updateAppointmentStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  addWalkInToQueue: (data: {
    patientName: string;
    reasonForVisit: string;
    assignedDoctor?: string;
    room?: string;
  }) => Promise<QueueItem | null>;
  callQueuePatientToExam: (queueId: string) => Promise<void>;
  removeFromQueue: (queueId: string) => Promise<void>;
  toggleDayStatus: (date: string, status: DayAvailability['status'], doctorId?: string) => Promise<void>;
  addSlotToDay: (date: string, slot: string, doctorId?: string) => Promise<void>;
  removeSlotFromDay: (date: string, slot: string, doctorId?: string) => Promise<void>;
}

const ClinicContext = createContext<ClinicContextType | undefined>(undefined);

const EMPTY_GUEST_USER: UserProfile = {
  id: '',
  name: '',
  email: '',
  phone: '',
  dateOfBirth: '',
  role: 'patient',
  location: '',
  notificationsEnabled: true,
};

const EMPTY_QUEUE_STATE: ClinicQueueState = {
  clinicId: '',
  items: [],
  scheduleStatus: 'on-time',
  delayMinutes: 0,
  delayNote: '',
  lastUpdatedAt: new Date().toISOString(),
  activeUpdatesEnabled: true,
};

const formatNameFromEmail = (email: string): string => {
  const local = email.split('@')[0] || 'Patient';
  return local
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
};

export const ClinicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(() => {
    const saved = localStorage.getItem('clinic_language');
    return saved === 'FR' ? 'FR' : 'EN';
  });

  const setLanguage = (lang: AppLanguage) => {
    setLanguageState(lang);
    localStorage.setItem('clinic_language', lang);
  };

  useEffect(() => {
    document.documentElement.lang = language === 'FR' ? 'fr' : 'en';
  }, [language]);

  const t = TRANSLATIONS[language] as TranslationSet;

  // Session token held in React memory (HttpOnly cookie handles reload persistence)
  const sessionTokenRef = useRef<string | null>(null);
  const authEpochRef = useRef<number>(0);
  const isAuthenticatedRef = useRef<boolean>(false);
  const languageRef = useRef<AppLanguage>(language);
  languageRef.current = language;

  useEffect(() => {
    try {
      localStorage.removeItem('cf_session_token');
    } catch {}
  }, []);

  const [clinics, setClinics] = useState<ClinicFacility[]>(INITIAL_CLINICS);
  const [clinicConfigs, setClinicConfigs] = useState<Record<string, SiteConfig>>({
    'clinic-main': DEFAULT_SITE_CONFIG,
  });
  const [activeClinicId, setActiveClinicIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('clinic_active_clinic_id') || '';
    } catch {
      return '';
    }
  });
  const activeClinic = clinics.find((c) => c.id === activeClinicId) || clinics[0];
  const siteConfig = clinicConfigs[activeClinic?.id || activeClinicId] || DEFAULT_SITE_CONFIG;

  const setActiveClinicId = (clinicId: string) => {
    setActiveClinicIdState(clinicId);
    try {
      if (clinicId) {
        localStorage.setItem('clinic_active_clinic_id', clinicId);
      } else {
        localStorage.removeItem('clinic_active_clinic_id');
      }
    } catch {}
  };

  // Sync CSS theme variables and Light/Dark surface mode
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--cf-primary', siteConfig.theme.primaryColor);
    root.style.setProperty('--cf-primary-dark', siteConfig.theme.primaryDarkColor);
    root.style.setProperty('--cf-primary-light', siteConfig.theme.primaryLightColor);
    root.style.setProperty('--cf-secondary', siteConfig.theme.secondaryColor || '#204070');
    root.style.setProperty('--cf-button', siteConfig.theme.buttonColor || siteConfig.theme.primaryColor);
    root.style.setProperty('--cf-accent', siteConfig.theme.accentColor || '#f0604c');
    root.style.setProperty('--cf-banner', siteConfig.theme.bannerColor);
    root.style.setProperty(
      '--cf-canvas',
      siteConfig.theme.surfaceMode === 'dark' ? '#0f172a' : siteConfig.theme.canvasBg
    );
    root.style.setProperty(
      '--cf-font',
      `'${siteConfig.theme.fontFamily}', system-ui, -apple-system, sans-serif`
    );
    root.dataset.surface = siteConfig.theme.surfaceMode === 'dark' ? 'dark' : 'light';
  }, [siteConfig]);

  const [doctors, setDoctors] = useState<ClinicDoctor[]>(INITIAL_DOCTORS);
  const [staffVerificationRequests, setStaffVerificationRequests] = useState<StaffVerificationRequest[]>(
    INITIAL_STAFF_VERIFICATIONS
  );
  const [adminVerificationStatus, setAdminVerificationStatus] =
    useState<AdminVerificationStatusResponse | null>(null);
  const [clinicAdminVerificationRequests, setClinicAdminVerificationRequests] = useState<
    AdminVerificationRequest[]
  >([]);
  const [dispatchLogs, setDispatchLogs] = useState<NotificationDispatchLog[]>([]);
  const [notificationJobs, setNotificationJobs] = useState<ScheduledNotificationJob[]>([]);
  const [personalReminders, setPersonalReminders] = useState<PersonalReminder[]>([]);
  const [recognizedAccounts, setRecognizedAccounts] = useState<RecognizedDeviceAccount[]>(() => {
    try {
      const saved = localStorage.getItem('clinic_recognized_accounts_v2');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  useEffect(() => {
    localStorage.setItem('clinic_recognized_accounts_v2', JSON.stringify(recognizedAccounts));
  }, [recognizedAccounts]);

  const [currentUser, setCurrentUser] = useState<UserProfile>(EMPTY_GUEST_USER);
  const currentUserIdRef = useRef<string>('');
  currentUserIdRef.current = currentUser.id;
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  isAuthenticatedRef.current = isAuthenticated;
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);
  const [authBootstrapped, setAuthBootstrapped] = useState<boolean>(false);
  const [authView, setAuthView] = useState<'login' | 'signup' | 'success' | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalTodayDateString());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [frontDeskHelpRequested, setFrontDeskHelpRequested] = useState<boolean>(false);
  const [profileSubTab, setProfileSubTab] = useState<'general' | 'history'>('general');
  const [selectedConsultationId, setSelectedConsultationId] = useState<string | null>(null);
  const [highlightedAppointmentId, setHighlightedAppointmentId] = useState<string | null>(null);
  const [isGlobalBookingOpen, setIsGlobalBookingOpen] = useState<boolean>(false);
  const [bookingPreselectedDoctor, setBookingPreselectedDoctor] = useState<string | undefined>(undefined);
  const [bookingPreselectedDate, setBookingPreselectedDate] = useState<string | undefined>(undefined);
  const [bookingPreselectedTime, setBookingPreselectedTime] = useState<string | undefined>(undefined);
  const [bookingReferralId, setBookingReferralId] = useState<string | undefined>(undefined);
  const [isGlobalCheckInOpen, setIsGlobalCheckInOpen] = useState<boolean>(false);
  const [isGlobalWaitlistOpen, setIsGlobalWaitlistOpen] = useState<boolean>(false);
  const [isGlobalRemindersOpen, setIsGlobalRemindersOpen] = useState<boolean>(false);
  const [isGlobalHelpOpen, setIsGlobalHelpOpen] = useState<boolean>(false);

  const [latestAutoEnrollToast, setLatestAutoEnrollToast] = useState<{
    appointment: Appointment;
    notification: ClinicNotification;
    date: string;
  } | null>(null);
  const dismissAutoEnrollToast = () => setLatestAutoEnrollToast(null);

  const [latestBookingConfirmation, setLatestBookingConfirmation] = useState<{
    appointment: Appointment;
    deliveryDetail?: string;
  } | null>(null);
  const dismissBookingConfirmation = () => setLatestBookingConfirmation(null);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [queueState, setQueueState] = useState<ClinicQueueState>(EMPTY_QUEUE_STATE);
  const queue = queueState.items;

  const savedClinic: ClinicFacility | null =
    currentUser.role === 'doctor' || currentUser.role === 'admin'
      ? clinics.find((c) => c.id === currentUser.clinicId) || activeClinic
      : clinics.find((c) => c.id === (currentUser.preferredClinicId || currentUser.clinicId)) || null;

  const [calendarAvailability, setCalendarAvailability] = useState<DayAvailability[]>(NOVEMBER_2026_AVAILABILITY);
  const [clinicCalendarsByClinic, setClinicCalendarsByClinic] = useState<Record<string, DayAvailability[]>>({});
  const [doctorCalendars, setDoctorCalendars] = useState<Record<string, DayAvailability[]>>({});
  const [doctorCalendarsByClinic, setDoctorCalendarsByClinic] = useState<Record<string, Record<string, DayAvailability[]>>>({});
  const [clinicBookedSlots, setClinicBookedSlots] = useState<Record<string, Record<string, string[]>>>({});
  const [clinicBookedSlotsByClinic, setClinicBookedSlotsByClinic] = useState<
    Record<string, Record<string, Record<string, string[]>>>
  >({});
  const [clinicPatients, setClinicPatients] = useState<ClinicPatientSummary[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [consultationHistory, setConsultationHistory] = useState<ConsultationHistoryItem[]>([]);
  const [notifications, setNotifications] = useState<ClinicNotification[]>([]);
  const [rawWaitlist, setRawWaitlist] = useState<WaitlistEntry[]>(() => {
    try {
      const saved = localStorage.getItem('clinic_waitlist');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  useEffect(() => {
    localStorage.setItem('clinic_waitlist', JSON.stringify(rawWaitlist));
  }, [rawWaitlist]);

  const waitlist = rawWaitlist.filter((w) => w.patientId === currentUser.id);

  const clearAuthenticatedClientState = useCallback((notice?: string) => {
    authEpochRef.current += 1;
    sessionTokenRef.current = null;
    isAuthenticatedRef.current = false;
    setIsAuthenticated(false);
    setCurrentUser(EMPTY_GUEST_USER);
    setAppointments([]);
    setPersonalReminders([]);
    setNotificationJobs([]);
    setDispatchLogs([]);
    setNotifications([]);
    setConsultationHistory([]);
    setClinicPatients([]);
    setReferrals([]);
    setQueueState(EMPTY_QUEUE_STATE);
    setFrontDeskHelpRequested(false);
    setLatestBookingConfirmation(null);
    setLatestAutoEnrollToast(null);
    setAdminVerificationStatus(null);
    setClinicAdminVerificationRequests([]);
    setIsGlobalBookingOpen(false);
    setIsGlobalCheckInOpen(false);
    setIsGlobalWaitlistOpen(false);
    setIsGlobalRemindersOpen(false);
    setIsGlobalHelpOpen(false);
    if (notice) {
      setAuthNotice(notice);
    }
  }, []);

  const apiFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
        headers.set('Content-Type', 'application/json');
      }
      if (!headers.has('X-Requested-With')) {
        headers.set('X-Requested-With', 'ClinicFlow-Client');
      }
      if (sessionTokenRef.current) {
        headers.set('Authorization', `Bearer ${sessionTokenRef.current}`);
      }
      const res = await fetch(url, {
        ...init,
        headers,
        credentials: 'include',
      });
      const isAuthCredentialRoute =
        url.startsWith('/api/auth/login') ||
        url.startsWith('/api/auth/signup') ||
        url.startsWith('/api/auth/change-password') ||
        url.startsWith('/api/admin-auth/register');
      if (res.status === 401 && !isAuthCredentialRoute && isAuthenticatedRef.current) {
        clearAuthenticatedClientState(
          languageRef.current === 'FR'
            ? 'Votre session a expiré ou a été réinitialisée. Veuillez vous reconnecter pour continuer.'
            : 'Your session expired or was reset. Please sign in again to continue.'
        );
        setAuthView('login');
      }
      return res;
    },
    [clearAuthenticatedClientState]
  );

  // Hydrate full clinic & session state from backend
  const bootstrapFromServer = useCallback(
    async (clinicOverride?: string) => {
      const epochAtStart = authEpochRef.current;
      try {
        const targetClinic = clinicOverride || activeClinicId;
        const res = await apiFetch(`/api/bootstrap?clinicId=${encodeURIComponent(targetClinic)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (authEpochRef.current !== epochAtStart) return;

        if (Array.isArray(data.clinics) && data.clinics.length > 0) setClinics(data.clinics);
        if (data.clinicConfigs) setClinicConfigs(data.clinicConfigs);
        if (Array.isArray(data.doctors)) setDoctors(data.doctors);
        if (Array.isArray(data.calendarAvailability)) setCalendarAvailability(data.calendarAvailability);
        if (data.clinicCalendars && typeof data.clinicCalendars === 'object') {
          setClinicCalendarsByClinic(data.clinicCalendars);
        }
        if (data.doctorCalendars && typeof data.doctorCalendars === 'object') {
          setDoctorCalendars(data.doctorCalendars);
        }
        if (data.allDoctorCalendars && typeof data.allDoctorCalendars === 'object') {
          setDoctorCalendarsByClinic(data.allDoctorCalendars);
        }
        if (data.clinicBookedSlots && typeof data.clinicBookedSlots === 'object') {
          setClinicBookedSlots(data.clinicBookedSlots);
        }
        if (data.clinicBookedSlotsByClinic && typeof data.clinicBookedSlotsByClinic === 'object') {
          setClinicBookedSlotsByClinic(data.clinicBookedSlotsByClinic);
        }
        if (data.queueState) setQueueState(data.queueState);

        if (data.authenticated && data.currentUser) {
          setCurrentUser(data.currentUser);
          isAuthenticatedRef.current = true;
          setIsAuthenticated(true);
          setAuthNotice(null);
          const resolvedSavedId =
            data.currentUser.preferredClinicId || data.currentUser.clinicId || '';
          if (data.currentUser.role === 'patient') {
            setActiveClinicIdState(resolvedSavedId);
            try {
              if (resolvedSavedId) {
                localStorage.setItem('clinic_active_clinic_id', resolvedSavedId);
              } else {
                localStorage.removeItem('clinic_active_clinic_id');
              }
            } catch {}
          } else if (resolvedSavedId) {
            setActiveClinicIdState(resolvedSavedId);
            try {
              localStorage.setItem('clinic_active_clinic_id', resolvedSavedId);
            } catch {}
          }
          if (Array.isArray(data.appointments)) setAppointments(data.appointments);
          if (Array.isArray(data.referrals)) setReferrals(data.referrals);
          if (Array.isArray(data.clinicPatients)) setClinicPatients(data.clinicPatients);
          if (Array.isArray(data.personalReminders)) setPersonalReminders(data.personalReminders);
          if (Array.isArray(data.notificationJobs)) setNotificationJobs(data.notificationJobs);
          if (Array.isArray(data.dispatchLogs)) setDispatchLogs(data.dispatchLogs);
          if (Array.isArray(data.staffVerificationRequests)) {
            setStaffVerificationRequests(data.staffVerificationRequests);
          }
          setAdminVerificationStatus(data.adminVerificationStatus || null);
          if (Array.isArray(data.clinicAdminVerificationRequests)) {
            setClinicAdminVerificationRequests(data.clinicAdminVerificationRequests);
          } else {
            setClinicAdminVerificationRequests([]);
          }
          if (Array.isArray(data.consultationHistory)) setConsultationHistory(data.consultationHistory);
          try {
            const rawDraft = localStorage.getItem(`cf_booking_draft_v1:${data.currentUser.id}`);
            if (rawDraft) {
              const parsedDraft = JSON.parse(rawDraft) as { isOpen?: boolean; updatedAt?: number };
              if (
                parsedDraft?.isOpen &&
                (!parsedDraft.updatedAt || Date.now() - parsedDraft.updatedAt < 86_400_000)
              ) {
                setIsGlobalBookingOpen(true);
              }
            }
          } catch {}
        } else {
          sessionTokenRef.current = null;
          isAuthenticatedRef.current = false;
          setIsAuthenticated(false);
          setCurrentUser(EMPTY_GUEST_USER);
          setAppointments([]);
          setPersonalReminders([]);
          setNotificationJobs([]);
          setDispatchLogs([]);
          setClinicPatients([]);
          setReferrals([]);
          setConsultationHistory([]);
          setAdminVerificationStatus(null);
          setClinicAdminVerificationRequests([]);
        }
      } catch {
        // Ignore transient offline bootstrap failure
      } finally {
        setAuthBootstrapped(true);
      }
    },
    [activeClinicId, apiFetch]
  );

  useEffect(() => {
    void bootstrapFromServer();
  }, [bootstrapFromServer]);

  // Re-validate session when tab regains visibility (catches expired/reset server sessions early)
  const lastSessionCheckRef = useRef<number>(0);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible' || !isAuthenticatedRef.current) return;
      const now = Date.now();
      if (now - lastSessionCheckRef.current < 15_000) return;
      lastSessionCheckRef.current = now;
      void bootstrapFromServer();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [bootstrapFromServer]);

  // Real-time SSE sync for queue, appointments, clinic config, and scheduled notifications
  useEffect(() => {
    if (typeof window === 'undefined' || !('EventSource' in window)) return;
    const tokenParam = sessionTokenRef.current ? `?token=${encodeURIComponent(sessionTokenRef.current)}` : '';
    const es = new EventSource(`/api/events${tokenParam}`);

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void bootstrapFromServer();
      }, 150);
    };

    es.addEventListener('queue_updated', scheduleRefresh);
    es.addEventListener('appointments_updated', scheduleRefresh);
    es.addEventListener('clinic_updated', scheduleRefresh);
    es.addEventListener('reminders_updated', scheduleRefresh);
    es.addEventListener('notifications_updated', scheduleRefresh);

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      es.close();
    };
  }, [isAuthenticated, activeClinicId, bootstrapFromServer]);

  const myQueueItems = currentUser.id
    ? queue.filter((q) => q.isCurrentUser || q.patientId === currentUser.id)
    : [];
  const myQueueItem = myQueueItems[0];

  const dispatchRealNotification = async (params: {
    channel: 'email' | 'sms' | 'both' | 'push';
    recipientEmail?: string;
    recipientPhone?: string;
    subject: string;
    message: string;
  }): Promise<NotificationDispatchLog> => {
    let status: NotificationDispatchLog['status'] = 'sandbox';
    let detail = 'Notification processed.';
    let emailResult: NotificationDispatchLog['emailResult'];
    let smsResult: NotificationDispatchLog['smsResult'];

    try {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(params.subject, { body: params.message });
      }
    } catch {}

    try {
      const res = await apiFetch('/api/notifications/dispatch', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        emailResult = data.results?.email;
        smsResult = data.results?.sms;
        const jobStatus = data.job?.status;
        status =
          jobStatus === 'delivered'
            ? 'delivered'
            : jobStatus === 'accepted' || jobStatus === 'sent'
            ? 'accepted'
            : jobStatus === 'failed'
            ? 'failed'
            : 'sandbox';
        detail = data.job?.detail || 'Processed';
        if (data.job) {
          setNotificationJobs((prev) => [data.job, ...prev.slice(0, 59)]);
        }
      } else {
        status = 'failed';
        detail = data.error || `Server returned status ${res.status}.`;
      }
    } catch {
      status = 'failed';
      detail = 'Saved in app alerts only — could not reach notification backend.';
    }

    const logEntry: NotificationDispatchLog = {
      id: `log-${Date.now()}`,
      recipientEmail: params.recipientEmail,
      recipientPhone: params.recipientPhone,
      channel: params.channel,
      subject: params.subject,
      message: params.message,
      sentAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status,
      detail,
      emailResult,
      smsResult,
    };
    setDispatchLogs((prev) => [logEntry, ...prev.slice(0, 49)]);
    return logEntry;
  };

  const scheduleTestNotification = async (params: {
    channel: 'email' | 'sms' | 'both';
    recipientEmail?: string;
    recipientPhone?: string;
    subject: string;
    message: string;
    delaySeconds: number;
  }) => {
    try {
      const res = await apiFetch('/api/notifications/schedule-test', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Failed to schedule test.' };
      if (data.job) setNotificationJobs((prev) => [data.job, ...prev]);
      return { ok: true, job: data.job };
    } catch {
      return { ok: false, error: 'Network error scheduling test.' };
    }
  };

  const refreshNotificationJobStatus = async (jobId: string): Promise<ScheduledNotificationJob | null> => {
    try {
      const res = await apiFetch(`/api/notifications/jobs/${encodeURIComponent(jobId)}/refresh`, {
        method: 'POST',
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.job) {
        setNotificationJobs((prev) => prev.map((j) => (j.id === jobId ? data.job : j)));
        return data.job;
      }
    } catch {}
    return null;
  };

  // Explicit server save for Admin SiteConfig (strict clinic isolation)
  const saveSiteConfig = async (
    nextConfig: SiteConfig,
    clinicIdOverride?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const targetClinicId = clinicIdOverride || currentUser.clinicId || activeClinicId;
    try {
      const res = await apiFetch(`/api/clinics/${encodeURIComponent(targetClinicId)}/config`, {
        method: 'PUT',
        body: JSON.stringify(nextConfig),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not save clinic configuration.' };
      }
      setClinicConfigs((prev) => ({ ...prev, [targetClinicId]: data.config || nextConfig }));
      if (data.clinic) {
        setClinics((prev) => prev.map((c) => (c.id === targetClinicId ? data.clinic : c)));
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error saving clinic configuration.' };
    }
  };

  const patchActiveConfigLocal = (updater: (prev: SiteConfig) => SiteConfig) => {
    const targetId = activeClinic?.id || activeClinicId;
    setClinicConfigs((prev) => {
      const cur = prev[targetId] || DEFAULT_SITE_CONFIG;
      return { ...prev, [targetId]: updater(cur) };
    });
  };

  const updateSiteConfig = (updates: Partial<SiteConfig>) => {
    patchActiveConfigLocal((prev) => ({ ...prev, ...updates }));
  };

  const updateSiteTheme = (themeUpdates: Partial<SiteConfig['theme']>) => {
    patchActiveConfigLocal((prev) => ({
      ...prev,
      theme: { ...prev.theme, ...themeUpdates },
    }));
  };

  const updateSiteFeatures = (featureUpdates: Partial<SiteConfig['features']>) => {
    patchActiveConfigLocal((prev) => ({
      ...prev,
      features: { ...prev.features, ...featureUpdates },
    }));
  };

  const updateBookingConfig = (bookingUpdates: Partial<SiteConfig['bookingConfig']>) => {
    patchActiveConfigLocal((prev) => ({
      ...prev,
      bookingConfig: { ...prev.bookingConfig, ...bookingUpdates },
    }));
  };

  const resetThemeToDefaults = () => {
    patchActiveConfigLocal((prev) => ({
      ...prev,
      theme: DEFAULT_SITE_CONFIG.theme,
    }));
  };

  const verifyClinicAddress = async (address: string, city?: string): Promise<AddressVerificationResult> => {
    try {
      const res = await apiFetch('/api/address/verify', {
        method: 'POST',
        body: JSON.stringify({ address, city }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 || data?.quotaExceeded) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
      return {
        verified: Boolean(data.verified),
        provider: data.provider || 'Address Check',
        normalizedAddress: data.normalizedAddress,
        coordinates: data.coordinates,
        note: data.note || data.error || 'Could not verify address.',
      };
    } catch {
      return {
        verified: false,
        provider: 'Network',
        note: 'Address check service unreachable right now.',
      };
    }
  };

  const createClinicProfile: ClinicContextType['createClinicProfile'] = async (data) => {
    try {
      const res = await apiFetch('/api/clinics', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 429 || json?.quotaExceeded) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
      if (!res.ok) return { ok: false, error: json.error || 'Failed to create clinic.' };
      if (json.sessionToken) {
        authEpochRef.current += 1;
        sessionTokenRef.current = json.sessionToken;
      }
      if (json.clinic) {
        setClinics((prev) => [...prev, json.clinic]);
        if (!isAuthenticated) {
          setActiveClinicId(json.clinic.id);
        }
      }
      await bootstrapFromServer(json.clinic?.id);
      return { ok: true, clinic: json.clinic };
    } catch {
      return { ok: false, error: 'Network error creating clinic.' };
    }
  };

  const updateClinicFacility = async (
    clinicId: string,
    updates: Partial<ClinicFacility>
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Update denied.' };
      setClinics((prev) => prev.map((c) => (c.id === clinicId ? data.clinic : c)));
      if (data.config) {
        setClinicConfigs((prev) => ({ ...prev, [clinicId]: data.config }));
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error updating clinic.' };
    }
  };

  const addDoctorToClinic = async (doc: Omit<ClinicDoctor, 'id'>): Promise<ClinicDoctor | null> => {
    const targetClinicId = currentUser.clinicId || doc.clinicId || activeClinicId;
    try {
      const res = await apiFetch(`/api/clinics/${encodeURIComponent(targetClinicId)}/doctors`, {
        method: 'POST',
        body: JSON.stringify(doc),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.doctor) {
        setDoctors((prev) => [...prev, data.doctor]);
        return data.doctor;
      }
    } catch {}
    return null;
  };

  const removeDoctorFromClinic = async (doctorId: string): Promise<void> => {
    const targetClinicId = currentUser.clinicId || activeClinicId;
    const res = await apiFetch(
      `/api/clinics/${encodeURIComponent(targetClinicId)}/doctors/${encodeURIComponent(doctorId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      setDoctors((prev) => prev.filter((d) => d.id !== doctorId));
    }
  };

  const approveStaffVerification = async (requestId: string) => {
    const res = await apiFetch(`/api/staff-verifications/${encodeURIComponent(requestId)}/approve`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Could not approve request.' };
    await bootstrapFromServer();
    return { ok: true };
  };

  const rejectStaffVerification = async (requestId: string) => {
    const res = await apiFetch(`/api/staff-verifications/${encodeURIComponent(requestId)}/reject`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Could not reject request.' };
    await bootstrapFromServer();
    return { ok: true };
  };

  const registerClinicAdmin: ClinicContextType['registerClinicAdmin'] = async (payload) => {
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto';
      const res = await apiFetch('/api/admin-auth/register', {
        method: 'POST',
        body: JSON.stringify({ ...payload, timezone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error || 'Could not submit administrator registration.' };
      }
      authEpochRef.current += 1;
      if (data.sessionToken) {
        sessionTokenRef.current = data.sessionToken;
      }
      setAuthNotice(null);
      setNotifications([]);
      setDispatchLogs([]);
      setConsultationHistory([]);
      setAppointments([]);
      setPersonalReminders([]);
      setNotificationJobs([]);
      setQueueState(EMPTY_QUEUE_STATE);
      setFrontDeskHelpRequested(false);
      setLatestBookingConfirmation(null);
      setLatestAutoEnrollToast(null);
      setCurrentUser(data.user);
      isAuthenticatedRef.current = true;
      setIsAuthenticated(true);
      setAuthView(null);
      if (data.status) {
        setAdminVerificationStatus(data.status);
      }
      const userClinicId = data.user.clinicId || payload.clinicId;
      setActiveClinicId(userClinicId);
      setActiveTab('admin');
      await bootstrapFromServer(userClinicId);
      return { ok: true, status: data.status };
    } catch {
      return { ok: false, error: 'Network error submitting administrator registration.' };
    }
  };

  const registerNewClinicAdmin: ClinicContextType['registerNewClinicAdmin'] = async (payload) => {
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto';
      const res = await apiFetch('/api/admin-auth/register-new-clinic', {
        method: 'POST',
        body: JSON.stringify({ ...payload, timezone }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 || data?.quotaExceeded) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error || 'Could not sign up new clinic and administrator account.' };
      }
      authEpochRef.current += 1;
      if (data.sessionToken) {
        sessionTokenRef.current = data.sessionToken;
      }
      setAuthNotice(null);
      setNotifications([]);
      setDispatchLogs([]);
      setConsultationHistory([]);
      setAppointments([]);
      setPersonalReminders([]);
      setNotificationJobs([]);
      setQueueState(EMPTY_QUEUE_STATE);
      setFrontDeskHelpRequested(false);
      setLatestBookingConfirmation(null);
      setLatestAutoEnrollToast(null);
      if (data.clinic) {
        setClinics((prev) => [...prev, data.clinic]);
      }
      setCurrentUser(data.user);
      isAuthenticatedRef.current = true;
      setIsAuthenticated(true);
      setAuthView(null);
      if (data.status) {
        setAdminVerificationStatus(data.status);
      }
      const userClinicId = data.user.clinicId || data.clinic?.id || activeClinicId;
      setActiveClinicId(userClinicId);
      setActiveTab('admin');
      await bootstrapFromServer(userClinicId);
      return { ok: true, clinic: data.clinic, status: data.status };
    } catch {
      return { ok: false, error: 'Network error registering new clinic.' };
    }
  };

  const refreshAdminVerificationStatus = async (): Promise<AdminVerificationStatusResponse | null> => {
    try {
      const res = await apiFetch('/api/admin-verification/status');
      if (!res.ok) return null;
      const data = (await res.json()) as AdminVerificationStatusResponse;
      setAdminVerificationStatus(data);
      return data;
    } catch {
      return null;
    }
  };

  const sendAdminVerificationCode: ClinicContextType['sendAdminVerificationCode'] = async (channel) => {
    try {
      const res = await apiFetch('/api/admin-verification/send-code', {
        method: 'POST',
        body: JSON.stringify({ channel }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status) {
        setAdminVerificationStatus(data.status);
      }
      if (!res.ok) {
        return {
          ok: false,
          configured: data.configured,
          missingFields: data.missingFields,
          retryAfterSeconds: data.retryAfterSeconds,
          redirectManual: data.redirectManual,
          error: data.error || 'Could not dispatch verification code.',
          status: data.status,
        };
      }
      return {
        ok: true,
        detail: data.detail,
        status: data.status,
      };
    } catch {
      return { ok: false, error: 'Network error contacting verification server.' };
    }
  };

  const verifyAdminPhoneCode: ClinicContextType['verifyAdminPhoneCode'] = async (code) => {
    try {
      const res = await apiFetch('/api/admin-verification/verify-code', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status) {
        setAdminVerificationStatus(data.status);
      }
      if (!res.ok) {
        return {
          ok: false,
          expired: data.expired,
          lockedOut: data.lockedOut,
          attemptsRemaining: data.attemptsRemaining,
          error: data.error || 'Verification code did not match.',
          status: data.status,
        };
      }
      await bootstrapFromServer();
      return {
        ok: true,
        message: data.message,
        status: data.status,
      };
    } catch {
      return { ok: false, error: 'Network error verifying code.' };
    }
  };

  const submitManualAdminVerification: ClinicContextType['submitManualAdminVerification'] = async (
    manualReason,
    manualContactNotes
  ) => {
    try {
      const res = await apiFetch('/api/admin-verification/manual-submit', {
        method: 'POST',
        body: JSON.stringify({ manualReason, manualContactNotes }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status) {
        setAdminVerificationStatus(data.status);
      }
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not submit manual verification.' };
      }
      await bootstrapFromServer();
      return { ok: true, status: data.status };
    } catch {
      return { ok: false, error: 'Network error submitting manual verification.' };
    }
  };

  const approveAdminVerification: ClinicContextType['approveAdminVerification'] = async (
    requestId,
    authorityKey
  ) => {
    try {
      const res = await apiFetch(`/api/admin-verifications/${encodeURIComponent(requestId)}/approve`, {
        method: 'POST',
        body: JSON.stringify(authorityKey ? { authorityKey } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (data.status) {
        setAdminVerificationStatus(data.status);
      }
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not approve administrator authority.' };
      }
      await bootstrapFromServer();
      return { ok: true, status: data.status };
    } catch {
      return { ok: false, error: 'Network error confirming administrator authority.' };
    }
  };

  const rejectAdminVerification: ClinicContextType['rejectAdminVerification'] = async (
    requestId,
    reason
  ) => {
    try {
      const res = await apiFetch(`/api/admin-verifications/${encodeURIComponent(requestId)}/reject`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not decline administrator request.' };
      }
      await bootstrapFromServer();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error declining administrator request.' };
    }
  };

  const openBookingModal = useCallback(
    (options?: { doctor?: string; date?: string; time?: string; referralId?: string }) => {
      setBookingPreselectedDoctor(options?.doctor);
      setBookingPreselectedDate(options?.date);
      setBookingPreselectedTime(options?.time);
      setBookingReferralId(options?.referralId);
      setIsGlobalBookingOpen(true);
    },
    []
  );

  // Auth Actions (Backed by scrypt + session tokens)
  const loginUser = async (
    email: string,
    role: UserRole,
    password?: string,
    skipPasswordCheck: boolean = false
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          role,
          password,
          providerLogin: skipPasswordCheck,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error || 'Invalid credentials.' };
      }
      authEpochRef.current += 1;
      if (data.sessionToken) {
        sessionTokenRef.current = data.sessionToken;
      }
      setAuthNotice(null);
      setNotifications([]);
      setDispatchLogs([]);
      setConsultationHistory([]);
      setQueueState(EMPTY_QUEUE_STATE);
      setFrontDeskHelpRequested(false);
      setLatestBookingConfirmation(null);
      setLatestAutoEnrollToast(null);
      setAdminVerificationStatus(null);
      setClinicAdminVerificationRequests([]);
      setCurrentUser(data.user);
      isAuthenticatedRef.current = true;
      setIsAuthenticated(true);
      setAuthView(null);
      const userClinicId = data.user.preferredClinicId || data.user.clinicId || '';
      setActiveClinicId(userClinicId);
      setActiveTab(data.user.role === 'admin' ? 'admin' : 'dashboard');
      await bootstrapFromServer(userClinicId);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to reach server for sign-in.' };
    }
  };

  const connectWithProviderEmail = async (
    provider: 'google' | 'microsoft' | 'apple',
    email: string,
    rememberOnDevice: boolean = true,
    role: UserRole = 'patient'
  ) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) return { ok: false, error: 'Email required' };

    if (rememberOnDevice) {
      const displayName = formatNameFromEmail(cleanEmail);
      setRecognizedAccounts((prev) => {
        const filtered = prev.filter(
          (acc) => !(acc.email.toLowerCase() === cleanEmail.toLowerCase() && acc.provider === provider)
        );
        return [
          {
            id: `rec-${provider}-${Date.now()}`,
            provider,
            email: cleanEmail,
            displayName,
            lastUsed:
              provider === 'google'
                ? 'Google Account'
                : provider === 'microsoft'
                ? 'Microsoft Account'
                : 'Apple ID',
          },
          ...filtered,
        ];
      });
    }

    const resolvedLoginEmail =
      cleanEmail.toLowerCase() === 'tonystark@icloud.com' ? 'tonystark@gmail.com' : cleanEmail;

    return loginUser(resolvedLoginEmail, role, undefined, true);
  };

  const removeRecognizedAccount = (email: string, provider: 'google' | 'microsoft' | 'apple') => {
    setRecognizedAccounts((prev) =>
      prev.filter(
        (acc) => !(acc.email.toLowerCase() === email.toLowerCase() && acc.provider === provider)
      )
    );
  };

  const signupUser = async (userData: {
    email: string;
    phone: string;
    smsOptIn?: boolean;
    password?: string;
    dateOfBirth: string;
    role?: UserRole;
    name?: string;
    doctorId?: string;
    specialty?: string;
    staffTitle?: string;
    clinicId?: string;
    clinicName?: string;
    assignedRoom?: string;
    yearsExperience?: number;
  }) => {
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto';
      const res = await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ ...userData, timezone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error || 'Could not create account.' };
      }
      authEpochRef.current += 1;
      if (data.sessionToken) {
        sessionTokenRef.current = data.sessionToken;
      }
      setAuthNotice(null);
      setNotifications([]);
      setDispatchLogs([]);
      setConsultationHistory([]);
      setAppointments([]);
      setPersonalReminders([]);
      setNotificationJobs([]);
      setQueueState(EMPTY_QUEUE_STATE);
      setFrontDeskHelpRequested(false);
      setLatestBookingConfirmation(null);
      setLatestAutoEnrollToast(null);
      setCurrentUser(data.user);
      isAuthenticatedRef.current = true;
      setIsAuthenticated(true);
      const userClinicId = data.user.preferredClinicId || data.user.clinicId || '';
      setActiveClinicId(userClinicId);
      setActiveTab('dashboard');
      setAuthView('success');
      await bootstrapFromServer(userClinicId);
      return {
        ok: true,
        user: data.user,
        requiresVerification: Boolean(data.requiresVerification),
      };
    } catch {
      return { ok: false, error: 'Network error creating account.' };
    }
  };

  const logout = async () => {
    const closingUserId = currentUserIdRef.current;
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    try {
      localStorage.removeItem('cf_session_token');
      localStorage.removeItem('clinic_active_clinic_id');
      if (closingUserId) {
        localStorage.removeItem(`cf_booking_draft_v1:${closingUserId}`);
      }
    } catch {}
    clearAuthenticatedClientState();
    setAuthNotice(null);
    setActiveClinicIdState('');
    setAuthView('login');
  };

  const goToHomeOrDashboard = () => {
    setIsGlobalBookingOpen(false);
    setIsGlobalCheckInOpen(false);
    setIsGlobalWaitlistOpen(false);
    setIsGlobalRemindersOpen(false);
    setIsGlobalHelpOpen(false);
    setSelectedConsultationId(null);
    setHighlightedAppointmentId(null);
    setSearchQuery('');
    if (!isAuthenticated) {
      setAuthView('login');
    } else {
      setAuthView(null);
      setActiveTab(currentUser.role === 'admin' ? 'admin' : 'dashboard');
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    setCurrentUser((prev) => ({ ...prev, ...updates }));
    try {
      const res = await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) setCurrentUser(data.user);
      }
    } catch {}
  };

  const registerPatientWithDoctor = async (docId: string, docName: string) => {
    await updateProfile({ registeredDoctorId: docId, registeredDoctorName: docName });
  };

  const savePreferredClinic = async (clinicId: string | null) => {
    if (!clinicId) {
      setActiveClinicId('');
      await updateProfile({
        preferredClinicId: '',
        preferredClinicName: '',
        clinicId: '',
        clinicName: '',
      });
      return;
    }
    const matched = clinics.find((c) => c.id === clinicId);
    if (!matched) return;
    setActiveClinicId(matched.id);
    await updateProfile({
      preferredClinicId: matched.id,
      preferredClinicName: matched.name,
      clinicId: matched.id,
      clinicName: matched.name,
      location: currentUser.location || matched.city,
    });
  };

  const changeUserPassword = async (currentPassword: string, newPassword: string) => {
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Failed to change password.' };
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error updating password.' };
    }
  };

  // Personal Reminders CRUD
  const createPersonalReminder: ClinicContextType['createPersonalReminder'] = async (data) => {
    try {
      const res = await apiFetch('/api/reminders', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: json.error || 'Could not create reminder.' };
      if (json.reminder) {
        setPersonalReminders((prev) => [json.reminder, ...prev]);
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: 'Reminder Scheduled',
            message: `${json.reminder.title} — ${json.reminder.date} at ${json.reminder.time}`,
            time: 'Just now',
            read: false,
            type: 'reminder',
          },
          ...prev,
        ]);
      }
      if (json.scheduledJob) {
        setNotificationJobs((prev) => [json.scheduledJob, ...prev]);
      }
      return { ok: true, reminder: json.reminder };
    } catch {
      return { ok: false, error: 'Network error creating reminder.' };
    }
  };

  const updatePersonalReminder: ClinicContextType['updatePersonalReminder'] = async (id, updates) => {
    try {
      const res = await apiFetch(`/api/reminders/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: json.error || 'Could not update reminder.' };
      if (json.reminder) {
        setPersonalReminders((prev) => prev.map((r) => (r.id === id ? json.reminder : r)));
      }
      await bootstrapFromServer();
      return { ok: true, reminder: json.reminder };
    } catch {
      return { ok: false, error: 'Network error updating reminder.' };
    }
  };

  const deletePersonalReminder: ClinicContextType['deletePersonalReminder'] = async (id) => {
    try {
      const res = await apiFetch(`/api/reminders/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return { ok: false, error: j.error || 'Could not delete reminder.' };
      }
      setPersonalReminders((prev) => prev.filter((r) => r.id !== id));
      await bootstrapFromServer();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error deleting reminder.' };
    }
  };

  const deleteAllPersonalReminders: ClinicContextType['deleteAllPersonalReminders'] = async () => {
    try {
      const res = await apiFetch('/api/reminders', { method: 'DELETE' });
      if (!res.ok) return { ok: false, error: 'Could not delete reminders.' };
      setPersonalReminders([]);
      await bootstrapFromServer();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error deleting reminders.' };
    }
  };

  // Appointments
  const bookAppointment: ClinicContextType['bookAppointment'] = async (data) => {
    try {
      const timezone = data.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto';
      const targetClinicId = data.clinicId || activeClinic.id;
      const res = await apiFetch('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({ ...data, clinicId: targetClinicId, timezone }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.appointment) {
        return { ok: false, error: json.error || 'Could not confirm booking.' };
      }
      const newAppointment: Appointment = json.appointment;
      setAppointments((prev) => [newAppointment, ...prev]);
      setSelectedDate(newAppointment.date);
      setHighlightedAppointmentId(newAppointment.id);
      setLatestBookingConfirmation({
        appointment: newAppointment,
        deliveryDetail:
          Array.isArray(json.dispatchLogs) && json.dispatchLogs[0]?.detail
            ? json.dispatchLogs[0].detail
            : undefined,
      });
      if (json.autoQueued && json.queueState) {
        setQueueState(json.queueState);
      }
      if (Array.isArray(json.dispatchLogs) && json.dispatchLogs.length > 0) {
        setDispatchLogs((prev) => [...json.dispatchLogs, ...prev].slice(0, 50));
      }
      if (Array.isArray(json.notificationJobs)) {
        setNotificationJobs((prev) => [...json.notificationJobs, ...prev].slice(0, 80));
      }
      const forLabel = newAppointment.bookedForOther
        ? ` for ${newAppointment.patientName}`
        : '';
      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: newAppointment.unassigned
            ? `Booking Received${forLabel} — Pending Doctor Match`
            : json.autoQueued
            ? `Appointment Booked${forLabel} & Live Queue Activated`
            : `Appointment Booked${forLabel}`,
          message: json.autoQueued
            ? `${newAppointment.clinicName} · ${newAppointment.date} at ${newAppointment.time} — ${newAppointment.bookedForOther ? `${newAppointment.patientName} has` : 'you have'} been added to the live queue.`
            : `${newAppointment.clinicName} · ${newAppointment.date} at ${newAppointment.time}${newAppointment.bookedForOther ? ` · Patient: ${newAppointment.patientName}` : ''}`,
          time: 'Just now',
          read: false,
          type: json.autoQueued ? 'queue' : 'appointment',
          appointmentId: newAppointment.id,
          date: newAppointment.date,
        },
        ...prev,
      ]);
      return { ok: true, appointment: newAppointment };
    } catch {
      return { ok: false, error: 'Network error confirming booking.' };
    }
  };

  const cancelAppointment = async (id: string) => {
    try {
      const targetApt = appointments.find((a) => a.id === id);
      const res = await apiFetch(`/api/appointments/${encodeURIComponent(id)}/cancel`, {
        method: 'PATCH',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Could not cancel appointment.' };
      setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'cancelled' } : a)));
      if (data.queueState) {
        setQueueState(data.queueState);
      }
      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          title: 'Appointment Cancelled',
          message: 'Your appointment was cancelled and reminder updates were dispatched.',
          time: 'Just now',
          read: false,
          type: 'alert',
        },
        ...prev,
      ]);
      if (targetApt) {
        const waitlisted = waitlist.find(
          (w) => (w.date === targetApt.date || !w.date) && w.status === 'active' && w.autoEnroll !== false
        );
        if (waitlisted) {
          setTimeout(() => {
            simulateSlotOpeningAndAutoEnroll(targetApt.date, targetApt.time, targetApt.doctorId);
          }, 500);
        }
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error cancelling appointment.' };
    }
  };

  const rescheduleAppointment = async (id: string, newDate: string, newTime: string) => {
    try {
      const res = await apiFetch(`/api/appointments/${encodeURIComponent(id)}/reschedule`, {
        method: 'PATCH',
        body: JSON.stringify({ date: newDate, time: newTime }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Could not reschedule.' };
      setAppointments((prev) => prev.map((a) => (a.id === id ? data.appointment : a)));
      await bootstrapFromServer();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error rescheduling.' };
    }
  };

  const checkInAppointment = async (
    appointmentId: string
  ): Promise<{ ok: boolean; item?: QueueItem; error?: string }> => {
    try {
      const targetApt = appointments.find((a) => a.id === appointmentId);
      const clinicId = targetApt?.clinicId || activeClinic.id;
      const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/queue/check-in`, {
        method: 'POST',
        body: JSON.stringify({ appointmentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.queueState) {
        setQueueState(data.queueState);
        setAppointments((prev) =>
          prev.map((a) => (a.id === appointmentId ? { ...a, status: 'checked-in' } : a))
        );
        const checkedInName = data.item?.patientName || targetApt?.patientName || currentUser.name;
        const forOther = Boolean(data.item?.bookedForOther || targetApt?.bookedForOther);
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: forOther
              ? `Checked In (${checkedInName}) — Live Queue Active`
              : 'Checked In — Live Queue Active',
            message: `${forOther ? `${checkedInName} is` : 'You are'} #${data.item?.position || 1} in line for ${data.item?.assignedDoctor || 'your doctor'}.`,
            time: 'Just now',
            read: false,
            type: 'queue',
          },
          ...prev,
        ]);
        setActiveTab('queue');
        return { ok: true, item: data.item };
      }
      return {
        ok: false,
        error: data.error || 'Check-in is only available on the day of your appointment.',
      };
    } catch {
      return { ok: false, error: 'Network error completing check-in.' };
    }
  };

  const getDoctorMonthAvailability = (
    doctorId: string,
    year: number,
    monthIndexZeroBased: number,
    clinicIdOverride?: string
  ): DayAvailability[] => {
    const targetClinicId = clinicIdOverride || activeClinic.id;
    const targetClinicObj = clinics.find((c) => c.id === targetClinicId);
    const targetCfg = clinicConfigs[targetClinicId] || siteConfig;
    const effectiveHours = targetCfg.receptionHours || targetClinicObj?.hours;
    const daysInMonth = new Date(year, monthIndexZeroBased + 1, 0).getDate();
    const mm = String(monthIndexZeroBased + 1).padStart(2, '0');
    const results: DayAvailability[] = [];
    const configuredSlots =
      targetCfg.availableTimeSlots && targetCfg.availableTimeSlots.length > 0
        ? targetCfg.availableTimeSlots
        : DEFAULT_CLINIC_SLOTS;

    const targetClinicCal =
      clinicCalendarsByClinic[targetClinicId] ||
      (targetClinicId === activeClinic.id ? calendarAvailability : []);
    const targetDoctorCals =
      doctorCalendarsByClinic[targetClinicId] ||
      (targetClinicId === activeClinic.id ? doctorCalendars : {});
    const targetBookedSlotsMap =
      clinicBookedSlotsByClinic[targetClinicId] ||
      (targetClinicId === activeClinic.id ? clinicBookedSlots : {});

    const docCal =
      doctorId && doctorId !== 'clinic' && doctorId !== 'unassigned'
        ? targetDoctorCals[doctorId]
        : undefined;

    for (let day = 1; day <= daysInMonth; day++) {
      const dd = String(day).padStart(2, '0');
      const dateStr = `${year}-${mm}-${dd}`;
      const clinicDay = targetClinicCal.find((d) => d.date === dateStr);
      if (clinicDay && clinicDay.status === 'closed') {
        results.push({ date: dateStr, dayNumber: day, status: 'closed', slotsRemaining: 0, slots: [] });
        continue;
      }

      const docDay = docCal?.find((d) => d.date === dateStr);
      const existing = docDay || clinicDay;

      if (!existing && !isDateOpenByClinicHours(dateStr, effectiveHours)) {
        results.push({ date: dateStr, dayNumber: day, status: 'closed', slotsRemaining: 0, slots: [] });
        continue;
      }

      const baseStatus = existing ? existing.status : 'available';

      if (baseStatus === 'closed') {
        results.push({ date: dateStr, dayNumber: day, status: 'closed', slotsRemaining: 0, slots: [] });
        continue;
      }

      if (baseStatus === 'unavailable' && existing && existing.slots.length === 0) {
        results.push({ date: dateStr, dayNumber: day, status: 'unavailable', slotsRemaining: 0, slots: [] });
        continue;
      }

      const baseSlots = existing ? existing.slots : [...configuredSlots];
      // Combine privacy-safe server booked slots + visible appointments
      const serverDocBooked =
        doctorId && doctorId !== 'clinic'
          ? targetBookedSlotsMap[doctorId]?.[dateStr] || []
          : Object.values(targetBookedSlotsMap).flatMap((byDate) => byDate[dateStr] || []);
      const localDocBooked = appointments
        .filter(
          (apt) =>
            (apt.clinicId || 'clinic-main') === targetClinicId &&
            apt.date === dateStr &&
            apt.status !== 'cancelled' &&
            (!doctorId || doctorId === 'clinic' || apt.doctorId === doctorId)
        )
        .map((apt) => normalizeSlotKey(apt.time));

      const bookedSet = new Set([...serverDocBooked, ...localDocBooked]);
      const openSlots = baseSlots.filter((slot) => !bookedSet.has(normalizeSlotKey(slot)));

      const slotsRemaining = openSlots.length;
      const derivedStatus: DayAvailability['status'] =
        slotsRemaining === 0
          ? 'unavailable'
          : slotsRemaining <= 2 || baseStatus === 'limited'
          ? 'limited'
          : 'available';

      results.push({
        date: dateStr,
        dayNumber: day,
        status: derivedStatus,
        slotsRemaining,
        slots: openSlots,
      });
    }
    return results;
  };

  const getMonthAvailability = (
    year: number,
    monthIndexZeroBased: number,
    clinicIdOverride?: string
  ): DayAvailability[] => {
    return getDoctorMonthAvailability('clinic', year, monthIndexZeroBased, clinicIdOverride);
  };

  const staffBookAppointment: ClinicContextType['staffBookAppointment'] = async (data) => {
    try {
      const targetClinicId = data.clinicId || currentUser.clinicId || activeClinic.id;
      const res = await apiFetch('/api/staff/appointments', {
        method: 'POST',
        body: JSON.stringify({ ...data, clinicId: targetClinicId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.appointment) {
        return { ok: false, error: json.error || 'Could not schedule patient appointment.' };
      }
      await bootstrapFromServer();
      return { ok: true, appointment: json.appointment };
    } catch {
      return { ok: false, error: 'Network error scheduling appointment.' };
    }
  };

  const moveAppointment: ClinicContextType['moveAppointment'] = async (appointmentId, data) => {
    try {
      const res = await apiFetch(`/api/appointments/${encodeURIComponent(appointmentId)}/move`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.appointment) {
        return { ok: false, error: json.error || 'Could not move appointment.' };
      }
      await bootstrapFromServer();
      return { ok: true, appointment: json.appointment };
    } catch {
      return { ok: false, error: 'Network error moving appointment.' };
    }
  };

  const createReferral: ClinicContextType['createReferral'] = async (data) => {
    try {
      const targetClinicId = data.clinicId || currentUser.clinicId || activeClinic.id;
      const res = await apiFetch('/api/referrals', {
        method: 'POST',
        body: JSON.stringify({ ...data, clinicId: targetClinicId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.referral) {
        return { ok: false, error: json.error || 'Could not create referral.' };
      }
      await bootstrapFromServer();
      return { ok: true, referral: json.referral, appointment: json.appointment };
    } catch {
      return { ok: false, error: 'Network error creating referral.' };
    }
  };

  const updateReferralStatus: ClinicContextType['updateReferralStatus'] = async (referralId, status) => {
    const res = await apiFetch(`/api/referrals/${encodeURIComponent(referralId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) await bootstrapFromServer();
  };

  const advanceQueueStep = async () => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/queue/advance`, {
      method: 'POST',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.queueState) setQueueState(data.queueState);
  };

  const updateQueueDelayStatus = async (
    scheduleStatus: 'on-time' | 'delayed',
    delayMinutes: number,
    delayNote?: string
  ) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/queue/delay`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduleStatus, delayMinutes, delayNote }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.queueState) setQueueState(data.queueState);
  };

  const requestFrontDeskHelp = (message?: string) => {
    setFrontDeskHelpRequested(true);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Front Desk Alert Sent',
        message: message || 'A nurse or receptionist has been alerted and will assist you shortly.',
        time: 'Just now',
        read: false,
        type: 'alert',
      },
      ...prev,
    ]);
  };

  const dismissFrontDeskHelp = () => setFrontDeskHelpRequested(false);

  const formatDayLabel = (dateStr: string) => {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      const dayNames = ['Sun', 'Mon', 'Tues', 'Wed', 'Thu', 'Fri', 'Sat'];
      return `${dayNames[dateObj.getDay()]} ${Number(parts[2])}`;
    }
    return dateStr;
  };

  const joinWaitlist = (data: {
    doctorSpecialty: string;
    preferredTime: string;
    phone: string;
    email?: string;
    date?: string;
    doctorId?: string;
    doctorName?: string;
    autoEnroll?: boolean;
  }): WaitlistEntry => {
    const newEntry: WaitlistEntry = {
      id: `wl-${Date.now()}`,
      patientId: currentUser.id,
      patientName: currentUser.name,
      phone: data.phone,
      email: data.email || currentUser.email,
      doctorSpecialty: data.doctorSpecialty,
      doctorId: data.doctorId,
      doctorName: data.doctorName,
      date: data.date,
      preferredTime: data.preferredTime,
      status: 'active',
      requestedAt: 'Just now',
      autoEnroll: data.autoEnroll !== false,
    };
    setRawWaitlist((prev) => {
      const filtered = data.date
        ? prev.filter((w) => !(w.patientId === currentUser.id && w.date === data.date))
        : prev;
      return [newEntry, ...filtered];
    });
    return newEntry;
  };

  const leaveWaitlist = (waitlistIdOrDate: string) => {
    setRawWaitlist((prev) =>
      prev.filter(
        (w) => !(w.patientId === currentUser.id && (w.id === waitlistIdOrDate || w.date === waitlistIdOrDate))
      )
    );
  };

  const simulateSlotOpeningAndAutoEnroll = (
    date: string,
    timeSlot?: string,
    doctorId?: string
  ): Appointment | null => {
    const targetTime = timeSlot || '10:00am - 11:00am';
    const dayLabel = formatDayLabel(date);
    const targetWaitlist =
      waitlist.find((w) => w.date === date && w.status === 'active') ||
      waitlist.find((w) => w.status === 'active');

    const assignedDocId = doctorId || targetWaitlist?.doctorId || 'amanda-clara';
    const assignedDocName =
      targetWaitlist?.doctorName || doctors.find((d) => d.id === assignedDocId)?.name || 'Dr. Amanda Clara';
    const assignedSpecialty =
      targetWaitlist?.doctorSpecialty || doctors.find((d) => d.id === assignedDocId)?.specialty || 'ENT Specialist';

    const newApt: Appointment = {
      id: `apt-auto-${Date.now()}`,
      patientId: targetWaitlist?.patientId || currentUser.id,
      patientName: targetWaitlist?.patientName || currentUser.name,
      doctorId: assignedDocId,
      doctorName: assignedDocName,
      doctorSpecialty: assignedSpecialty,
      clinicId: activeClinic.id,
      clinicName: activeClinic.name,
      clinicAddress: activeClinic.address,
      date,
      dayLabel,
      time: targetTime,
      type: `${assignedSpecialty} (Waitlist Auto-Enrolled)`,
      room: 'Room 1',
      status: 'upcoming',
      reason: `Automated enrollment from Smart Waitlist for ${date}`,
      notificationEmail: targetWaitlist?.email || currentUser.email,
      notificationPhone: targetWaitlist?.phone || (currentUser.smsOptIn ? currentUser.phone : undefined),
    };

    void bookAppointment({
      doctorId: assignedDocId,
      doctorName: assignedDocName,
      doctorSpecialty: assignedSpecialty,
      date,
      time: targetTime,
      type: newApt.type,
      reason: newApt.reason || '',
      notificationEmail: newApt.notificationEmail,
      notificationPhone: newApt.notificationPhone,
      smsOptIn: Boolean(newApt.notificationPhone),
    });

    const notif: ClinicNotification = {
      id: `notif-${Date.now()}`,
      title: 'Slot Opened & Auto-Enrolled!',
      message: `A consultation slot opened on ${dayLabel} (${date}). You have been booked with ${assignedDocName} at ${targetTime}.`,
      time: 'Just now',
      read: false,
      type: 'waitlist',
      appointmentId: newApt.id,
      date,
    };
    setLatestAutoEnrollToast({ appointment: newApt, notification: notif, date });
    setSelectedDate(date);
    return newApt;
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const updateAppointmentStatus = async (id: string, status: AppointmentStatus) => {
    const res = await apiFetch(`/api/appointments/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) await bootstrapFromServer();
  };

  const assignDoctorToAppointment = async (appointmentId: string, doctorId: string, staffNote?: string) => {
    const res = await apiFetch(`/api/appointments/${encodeURIComponent(appointmentId)}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ doctorId, staffNote }),
    });
    if (res.ok) await bootstrapFromServer();
  };

  const requestPatientIntakeMeeting = async (
    appointmentId: string,
    message: string,
    meetingPreference?: string
  ) => {
    const res = await apiFetch(`/api/appointments/${encodeURIComponent(appointmentId)}/intake-request`, {
      method: 'PATCH',
      body: JSON.stringify({ message, meetingPreference }),
    });
    if (res.ok) await bootstrapFromServer();
  };

  const submitPatientIntakeResponse = async (appointmentId: string, details: string) => {
    const res = await apiFetch(`/api/appointments/${encodeURIComponent(appointmentId)}/intake-reply`, {
      method: 'PATCH',
      body: JSON.stringify({ details }),
    });
    if (res.ok) await bootstrapFromServer();
  };

  const addWalkInToQueue = async (data: {
    patientName: string;
    reasonForVisit: string;
    assignedDoctor?: string;
    room?: string;
  }) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/queue/walk-in`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.queueState) {
      setQueueState(json.queueState);
      return json.item;
    }
    return null;
  };

  const callQueuePatientToExam = async (queueId: string) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(
      `/api/clinics/${encodeURIComponent(clinicId)}/queue/${encodeURIComponent(queueId)}/call`,
      { method: 'POST' }
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.queueState) setQueueState(json.queueState);
  };

  const removeFromQueue = async (queueId: string) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(
      `/api/clinics/${encodeURIComponent(clinicId)}/queue/${encodeURIComponent(queueId)}`,
      { method: 'DELETE' }
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.queueState) setQueueState(json.queueState);
  };

  const toggleDayStatus = async (date: string, status: DayAvailability['status'], doctorId?: string) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/calendar/day`, {
      method: 'PATCH',
      body: JSON.stringify({ date, action: 'toggleStatus', status, ...(doctorId ? { doctorId } : {}) }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      if (Array.isArray(json.calendarAvailability)) {
        setCalendarAvailability(json.calendarAvailability);
        setClinicCalendarsByClinic((prev) => ({ ...prev, [clinicId]: json.calendarAvailability }));
      }
      if (json.doctorCalendars && typeof json.doctorCalendars === 'object') {
        setDoctorCalendars(json.doctorCalendars);
        setDoctorCalendarsByClinic((prev) => ({ ...prev, [clinicId]: json.doctorCalendars }));
      }
    }
  };

  const addSlotToDay = async (date: string, slot: string, doctorId?: string) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/calendar/day`, {
      method: 'PATCH',
      body: JSON.stringify({ date, action: 'addSlot', slot, ...(doctorId ? { doctorId } : {}) }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      if (Array.isArray(json.calendarAvailability)) {
        setCalendarAvailability(json.calendarAvailability);
        setClinicCalendarsByClinic((prev) => ({ ...prev, [clinicId]: json.calendarAvailability }));
      }
      if (json.doctorCalendars && typeof json.doctorCalendars === 'object') {
        setDoctorCalendars(json.doctorCalendars);
        setDoctorCalendarsByClinic((prev) => ({ ...prev, [clinicId]: json.doctorCalendars }));
      }
    }
  };

  const removeSlotFromDay = async (date: string, slot: string, doctorId?: string) => {
    const clinicId = currentUser.clinicId || activeClinic.id;
    const res = await apiFetch(`/api/clinics/${encodeURIComponent(clinicId)}/calendar/day`, {
      method: 'PATCH',
      body: JSON.stringify({ date, action: 'removeSlot', slot, ...(doctorId ? { doctorId } : {}) }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      if (Array.isArray(json.calendarAvailability)) {
        setCalendarAvailability(json.calendarAvailability);
        setClinicCalendarsByClinic((prev) => ({ ...prev, [clinicId]: json.calendarAvailability }));
      }
      if (json.doctorCalendars && typeof json.doctorCalendars === 'object') {
        setDoctorCalendars(json.doctorCalendars);
        setDoctorCalendarsByClinic((prev) => ({ ...prev, [clinicId]: json.doctorCalendars }));
      }
    }
  };

  const navigateToSearchTarget: ClinicContextType['navigateToSearchTarget'] = (target) => {
    if (target.date) setSelectedDate(target.date);
    if (target.type === 'appointment') {
      if (target.id) {
        setHighlightedAppointmentId(target.id);
        setTimeout(() => setHighlightedAppointmentId(null), 4000);
      }
      setActiveTab(target.tab || 'calendar');
      return;
    }
    if (target.type === 'consultation') {
      if (currentUser.role === 'doctor') setActiveTab('patients');
      else {
        setActiveTab('profile');
        setProfileSubTab('history');
      }
      if (target.id) setSelectedConsultationId(target.id);
      return;
    }
    if (target.type === 'doctor') {
      openBookingModal({ doctor: target.doctorName });
      return;
    }
    if (target.feature === 'booking') {
      openBookingModal();
      return;
    }
    if (target.feature === 'checkin') {
      setIsGlobalCheckInOpen(true);
      return;
    }
    if (target.feature === 'waitlist') {
      setIsGlobalWaitlistOpen(true);
      return;
    }
    if (target.feature === 'reminders') {
      setActiveTab('reminders');
      return;
    }
    if (target.feature === 'help') {
      setIsGlobalHelpOpen(true);
      return;
    }
    if (target.subTab) {
      setActiveTab('profile');
      setProfileSubTab(target.subTab);
      return;
    }
    if (target.tab) setActiveTab(target.tab);
  };

  return (
    <ClinicContext.Provider
      value={{
        language,
        setLanguage,
        t,
        recognizedAccounts,
        connectWithProviderEmail,
        removeRecognizedAccount,
        currentUser,
        userRole: currentUser.role,
        isAuthenticated,
        authBootstrapped,
        authView,
        activeTab,
        appointments,
        queue,
        queueState,
        myQueueItem,
        myQueueItems,
        calendarAvailability,
        selectedDate,
        consultationHistory,
        notifications,
        waitlist,
        personalReminders,
        notificationJobs,
        searchQuery,
        frontDeskHelpRequested,
        profileSubTab,
        selectedConsultationId,
        highlightedAppointmentId,
        isGlobalBookingOpen,
        bookingPreselectedDoctor,
        bookingPreselectedDate,
        bookingPreselectedTime,
        bookingReferralId,
        isGlobalCheckInOpen,
        isGlobalWaitlistOpen,
        isGlobalRemindersOpen,
        isGlobalHelpOpen,
        doctorCalendars,
        clinicBookedSlots,
        clinicPatients,
        referrals,
        latestAutoEnrollToast,
        dismissAutoEnrollToast,
        latestBookingConfirmation,
        dismissBookingConfirmation,

        clinics,
        clinicConfigs,
        activeClinicId,
        activeClinic,
        savedClinic,
        setActiveClinicId,
        savePreferredClinic,
        createClinicProfile,
        updateClinicFacility,
        verifyClinicAddress,
        doctors,
        addDoctorToClinic,
        removeDoctorFromClinic,
        siteConfig,
        saveSiteConfig,
        updateSiteConfig,
        updateSiteTheme,
        updateSiteFeatures,
        updateBookingConfig,
        resetThemeToDefaults,
        staffVerificationRequests,
        approveStaffVerification,
        rejectStaffVerification,
        adminVerificationStatus,
        clinicAdminVerificationRequests,
        registerClinicAdmin,
        registerNewClinicAdmin,
        refreshAdminVerificationStatus,
        sendAdminVerificationCode,
        verifyAdminPhoneCode,
        submitManualAdminVerification,
        approveAdminVerification,
        rejectAdminVerification,
        dispatchLogs,
        dispatchRealNotification,
        scheduleTestNotification,
        refreshNotificationJobStatus,

        createPersonalReminder,
        updatePersonalReminder,
        deletePersonalReminder,
        deleteAllPersonalReminders,

        setCurrentUser,
        loginUser,
        signupUser,
        logout,
        goToHomeOrDashboard,
        authNotice,
        clearAuthNotice,
        setAuthView,
        setActiveTab,
        setSelectedDate,
        setSearchQuery,
        setProfileSubTab,
        setSelectedConsultationId,
        setHighlightedAppointmentId,
        setIsGlobalBookingOpen,
        setBookingPreselectedDoctor,
        setBookingPreselectedDate,
        setBookingPreselectedTime,
        setBookingReferralId,
        openBookingModal,
        setIsGlobalCheckInOpen,
        setIsGlobalWaitlistOpen,
        setIsGlobalRemindersOpen,
        setIsGlobalHelpOpen,
        registerPatientWithDoctor,
        changeUserPassword,
        navigateToSearchTarget,

        bookAppointment,
        cancelAppointment,
        rescheduleAppointment,
        checkInAppointment,
        getMonthAvailability,
        getDoctorMonthAvailability,
        staffBookAppointment,
        moveAppointment,
        createReferral,
        updateReferralStatus,
        assignDoctorToAppointment,
        requestPatientIntakeMeeting,
        submitPatientIntakeResponse,

        advanceQueueStep,
        updateQueueDelayStatus,
        requestFrontDeskHelp,
        dismissFrontDeskHelp,

        joinWaitlist,
        leaveWaitlist,
        simulateSlotOpeningAndAutoEnroll,
        updateProfile,

        markNotificationRead,
        markAllNotificationsRead,
        updateAppointmentStatus,
        addWalkInToQueue,
        callQueuePatientToExam,
        removeFromQueue,
        toggleDayStatus,
        addSlotToDay,
        removeSlotFromDay,
      }}
    >
      {children}
    </ClinicContext.Provider>
  );
};

export const useClinic = () => {
  const context = useContext(ClinicContext);
  if (!context) {
    throw new Error('useClinic must be used within a ClinicProvider');
  }
  return context;
};
