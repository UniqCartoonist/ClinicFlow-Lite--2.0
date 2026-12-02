export type UserRole = 'patient' | 'doctor' | 'admin';

export type VerificationStatus = 'approved' | 'pending' | 'rejected';

export type AdminVerificationStage =
  | 'phone-pending'
  | 'manual-pending'
  | 'authority-pending'
  | 'approved'
  | 'rejected';

export type AdminVerificationChannel = 'call' | 'sms';

export interface DependentProfile {
  id: string;
  name: string;
  relationship: string;
  dateOfBirth?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  smsOptIn?: boolean;
  dateOfBirth: string;
  role: UserRole;
  avatar?: string;
  specialty?: string;
  doctorId?: string;
  staffTitle?: string;
  adminPosition?: string;
  adminVerificationStage?: AdminVerificationStage;
  adminClinicLocked?: boolean;
  yearsExperience?: number;
  assignedRoom?: string;
  location: string;
  clinicId?: string;
  clinicName?: string;
  preferredClinicId?: string;
  preferredClinicName?: string;
  clinicHours?: string;
  isSchedulingActive?: boolean;
  verificationStatus?: VerificationStatus;
  registeredDoctorId?: string;
  registeredDoctorName?: string;
  dependents?: DependentProfile[];
  notificationsEnabled: boolean;
  timezone?: string;
}

export interface ClinicFacility {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  phoneVerified?: boolean;
  verifiedPhoneSource?: string;
  googlePlaceId?: string;
  adminEmail: string;
  hours: string;
  specialties: string[];
  rooms: string[];
  clinicLogo?: string;
  verificationStatus?: 'verified-public' | 'pending-verification';
  addressVerified?: boolean;
  addressVerificationNote?: string;
  verifiedCoordinates?: { lat: number; lon: number };
}

export interface GooglePlaceProfile {
  placeId: string;
  name: string;
  formattedAddress: string;
  shortAddress?: string;
  city?: string;
  phone?: string;
  internationalPhoneNumber?: string;
  nationalPhoneNumber?: string;
  hasListedPhone: boolean;
  hours?: string;
  primaryTypeLabel?: string;
  businessStatus?: string;
  googleMapsUri?: string;
  coordinates?: { lat: number; lon: number };
}

export interface ClinicLookupItem {
  key: string;
  registeredWithClinicFlow: boolean;
  clinic?: ClinicFacility & {
    clinicBrandName?: string;
    bookingOpen?: boolean;
  };
  googlePlace?: GooglePlaceProfile;
}

export interface AdminVerificationRequest {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  position: string;
  clinicId: string;
  clinicName: string;
  clinicHasVerifiedPhone: boolean;
  officialPhoneNumber: string; // Read-only from trusted clinic database; empty if unverified
  stage: AdminVerificationStage;
  phoneVerified: boolean;
  phoneVerifiedAt?: string;
  verificationChannelUsed?: AdminVerificationChannel;
  manualSubmittedAt?: string;
  manualReason?: string;
  manualContactNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  lastCodeSentAt?: string;
}

export interface AdminVerificationStatusResponse {
  request: AdminVerificationRequest | null;
  clinicHasVerifiedPhone: boolean;
  officialPhoneLocked: string;
  verifiedPhoneSource?: string;
  activeChallenge: {
    expiresAt: string;
    channel: AdminVerificationChannel;
    attemptsUsed: number;
    maxAttempts: number;
  } | null;
  cooldownSecondsRemaining: number;
  clinicHourlySentCount: number;
  clinicHourlyLimit: number;
  applicantHourlySentCount: number;
  applicantHourlyLimit: number;
  providers: {
    voiceConfigured: boolean;
    voiceProvider: string;
    voiceMissingFields: string[];
    smsConfigured: boolean;
    smsProvider: string;
    smsMissingFields: string[];
    authorityKeyConfigured: boolean;
  };
}

export interface StaffVerificationRequest {
  id: string;
  staffUserId: string;
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  doctorId: string;
  staffTitle: string;
  specialty: string;
  clinicId: string;
  clinicName: string;
  assignedRoom: string;
  yearsExperience: number;
  requestedAt: string;
  status: VerificationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface ClinicDoctor {
  id: string;
  name: string;
  specialty: string;
  clinicId: string;
  clinicName: string;
  room: string;
}

export type NotificationJobStatus =
  | 'pending'
  | 'processing'
  | 'accepted'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'cancelled'
  | 'sandbox';

export interface NotificationDispatchLog {
  id: string;
  recipientEmail?: string;
  recipientPhone?: string;
  channel: 'email' | 'sms' | 'both' | 'push';
  subject: string;
  message: string;
  sentAt: string;
  status: 'delivered' | 'accepted' | 'recorded' | 'failed' | 'sandbox';
  detail: string;
  providerMessageId?: string;
  emailResult?: {
    sent: boolean;
    accepted?: boolean;
    delivered?: boolean;
    configured?: boolean;
    error?: boolean;
    provider: string;
    providerMessageId?: string;
    from?: string;
    detail: string;
  };
  smsResult?: {
    sent: boolean;
    accepted?: boolean;
    delivered?: boolean;
    configured?: boolean;
    error?: boolean;
    provider: string;
    providerMessageId?: string;
    from?: string;
    detail: string;
  };
}

export interface ScheduledNotificationJob {
  id: string;
  dedupeKey: string;
  userId: string;
  clinicId?: string;
  sourceType:
    | 'appointment-confirmation'
    | 'appointment-reminder'
    | 'appointment-update'
    | 'personal-reminder'
    | 'manual-test';
  sourceId?: string;
  channel: 'email' | 'sms' | 'both';
  recipientEmail?: string;
  recipientPhone?: string;
  subject: string;
  message: string;
  scheduledFor: string; // ISO UTC
  timezone: string;
  status: NotificationJobStatus;
  emailStatus?: NotificationJobStatus;
  smsStatus?: NotificationJobStatus;
  providerMessageId?: string;
  emailMessageId?: string;
  smsMessageId?: string;
  provider?: string;
  detail: string;
  attempts: number;
  createdAt: string;
  processedAt?: string;
}

export type ReminderFrequency = 'once' | 'daily' | 'weekly' | 'custom-days';

export interface PersonalReminder {
  id: string;
  userId: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM (24h)
  timezone: string;
  frequency: ReminderFrequency;
  daysOfWeek?: number[]; // 0=Sun..6=Sat
  method: 'email' | 'sms' | 'both';
  recipientEmail?: string;
  recipientPhone?: string;
  enabled: boolean;
  genericLockScreenText: boolean;
  createdAt: string;
  updatedAt: string;
  nextRunAt?: string;
  lastSentAt?: string;
}

export interface SiteConfig {
  clinicBrandName: string;
  clinicLogo?: string;
  heroTitle: string;
  heroSubtitle: string;
  emergencyPhone: string;
  receptionStation: string;
  receptionHours: string;
  queueDisclaimer: string;
  privacyNotice: string;
  cancellationPolicy: string;
  appointmentDurationMinutes: number;
  availableTimeSlots: string[];
  bookingOpen: boolean;
  defaultEmailReminderMinutes: number; // default 10080 (7 days)
  defaultSmsReminderMinutes: number; // default 120 (2 hours)
  features: {
    showHeroBanner: boolean;
    enableSmartWaitlist: boolean;
    enableVirtualCheckIn: boolean;
    enableReminders: boolean;
    enableLiveQueue: boolean;
    enableConsultationHistory: boolean;
  };
  bookingConfig: {
    askReason: boolean;
    requireReason: boolean;
    enableInjuryDropdown: boolean;
    injuryAreas: string[];
    allowOtherWithMaxWords: boolean;
    maxReasonWords: number;
    allowMultipleIssues: boolean;
    appointmentTypes: string[];
  };
  theme: {
    primaryColor: string;
    primaryDarkColor: string;
    primaryLightColor: string;
    secondaryColor: string;
    buttonColor: string;
    accentColor: string;
    bannerColor: string;
    canvasBg: string;
    surfaceMode: 'light' | 'dark';
    borderRadius: 'sharp' | 'rounded' | 'soft';
    fontFamily: 'Plus Jakarta Sans' | 'DM Sans' | 'Manrope' | 'Public Sans';
  };
}

export type AppointmentStatus =
  | 'upcoming'
  | 'checked-in'
  | 'in-progress'
  | 'completed'
  | 'cancelled';

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  patientAvatar?: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  clinicId?: string;
  clinicName?: string;
  clinicAddress?: string;
  date: string; // YYYY-MM-DD
  dayLabel: string; // e.g. "Tues 1", "Wed 2"
  time: string; // e.g. "10:00am - 11:00am"
  timezone?: string;
  type: string;
  injuryAreas?: string[];
  room?: string;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  notificationEmail?: string;
  notificationPhone?: string;
  consentEmail?: boolean;
  consentSms?: boolean;
  emailReminderMinutes?: number;
  smsReminderMinutes?: number;
  unassigned?: boolean;
  intakeStatus?: 'none' | 'pending-assignment' | 'intake-requested' | 'assigned';
  intakeRequestMessage?: string;
  intakeRequestedAt?: string;
  intakeRequestedBy?: string;
  intakeMeetingPreference?: string;
  patientIntakeReply?: string;
  bookedForOther?: boolean;
  bookedByUserId?: string;
  bookedByName?: string;
  patientRelationship?: string;
  patientDateOfBirth?: string;
  bookedByStaffId?: string;
  bookedByStaffName?: string;
  referralId?: string;
  referredByDoctorId?: string;
  referredByDoctorName?: string;
  referralReason?: string;
}

export interface ReferralRecord {
  id: string;
  clinicId: string;
  clinicName: string;
  patientId: string;
  patientName: string;
  patientEmail?: string;
  patientPhone?: string;
  fromDoctorId: string;
  fromDoctorName: string;
  toDoctorId: string;
  toDoctorName: string;
  toDoctorSpecialty: string;
  priority: 'routine' | 'urgent';
  reason: string;
  notes?: string;
  status: 'pending' | 'scheduled' | 'completed' | 'cancelled';
  appointmentId?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  createdAt: string;
}

export interface ClinicPatientSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
  dateOfBirth?: string;
  dependents?: DependentProfile[];
}

export interface QueueItem {
  id: string;
  appointmentId?: string;
  patientId: string;
  patientName: string;
  position: number;
  estWaitMinutes: number;
  assignedDoctor: string;
  room: string;
  status: 'checked-in' | 'in-queue' | 'in-exam' | 'completed';
  reasonForVisit: string;
  checkedInTime: string;
  isCurrentUser?: boolean;
  bookedForOther?: boolean;
  bookedByName?: string;
  patientRelationship?: string;
}

export interface ClinicQueueState {
  clinicId: string;
  items: QueueItem[];
  scheduleStatus: 'on-time' | 'delayed';
  delayMinutes: number;
  delayNote?: string;
  lastUpdatedAt: string;
  activeUpdatesEnabled: boolean;
}

export interface DayAvailability {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  status: 'available' | 'limited' | 'unavailable' | 'closed';
  slotsRemaining?: number;
  slots: string[];
}

export interface ConsultationHistoryItem {
  id: string;
  patientId: string;
  patientName: string;
  patientAvatar?: string;
  doctorName: string;
  doctorSpecialty: string;
  dateGroup: string;
  date: string;
  time: string;
  diagnosis: string;
  symptoms: string;
  followUp: string;
}

export interface WaitlistEntry {
  id: string;
  patientId?: string;
  patientName: string;
  phone: string;
  email?: string;
  doctorSpecialty: string;
  doctorId?: string;
  doctorName?: string;
  date?: string;
  preferredTime: string;
  status: 'active' | 'notified' | 'enrolled';
  requestedAt: string;
  autoEnroll?: boolean;
  enrolledAppointmentId?: string;
  bookedForOther?: boolean;
  patientRelationship?: string;
}

export interface ClinicNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  type: 'queue' | 'appointment' | 'alert' | 'system' | 'waitlist' | 'verification' | 'reminder';
  appointmentId?: string;
  date?: string;
}
