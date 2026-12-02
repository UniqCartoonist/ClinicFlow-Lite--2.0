import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdminVerificationChannel,
  AdminVerificationRequest,
  Appointment,
  ClinicDoctor,
  ClinicFacility,
  ClinicQueueState,
  ConsultationHistoryItem,
  DayAvailability,
  NotificationDispatchLog,
  PersonalReminder,
  ReferralRecord,
  ScheduledNotificationJob,
  SiteConfig,
  StaffVerificationRequest,
  UserProfile,
} from '../src/types/clinic.ts';
import {
  DEFAULT_CLINIC_SLOTS,
  DEFAULT_SITE_CONFIG,
  INITIAL_CLINICS,
  INITIAL_CONSULTATION_HISTORY,
  INITIAL_DOCTORS,
  INITIAL_QUEUE,
  INITIAL_STAFF_VERIFICATIONS,
  INITIAL_USERS,
} from '../src/data/initialData.ts';
import {
  buildMonthAvailabilityForSchedule,
  isDateOpenByClinicHours,
} from '../src/utils/clinicSchedule.ts';

export interface StoredUserRecord {
  id: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  profile: UserProfile;
}

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface AdminPhoneOtpChallengeRecord {
  id: string;
  requestId: string;
  userId: string;
  clinicId: string;
  channel: AdminVerificationChannel;
  destinationPhone: string;
  codeSalt: string;
  codeHash: string;
  createdAt: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  used: boolean;
  invalidated: boolean;
}

export interface ClinicPhoneRateLimitEntry {
  id: string;
  clinicId: string;
  userId: string;
  channel: AdminVerificationChannel;
  createdAtMs: number;
}

export interface PersistedDatabase {
  version: number;
  users: StoredUserRecord[];
  sessions: SessionRecord[];
  clinics: ClinicFacility[];
  clinicConfigs: Record<string, SiteConfig>;
  doctors: ClinicDoctor[];
  staffVerificationRequests: StaffVerificationRequest[];
  adminVerificationRequests: AdminVerificationRequest[];
  adminPhoneOtpChallenges: AdminPhoneOtpChallengeRecord[];
  clinicPhoneRateLimits: ClinicPhoneRateLimitEntry[];
  appointments: Appointment[];
  clinicCalendars: Record<string, DayAvailability[]>;
  doctorCalendars: Record<string, Record<string, DayAvailability[]>>;
  clinicQueues: Record<string, ClinicQueueState>;
  referrals: ReferralRecord[];
  personalReminders: PersonalReminder[];
  notificationJobs: ScheduledNotificationJob[];
  dispatchLogs: NotificationDispatchLog[];
  consultationHistory: ConsultationHistoryItem[];
}

const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'clinicflow-db.json');

export const hashPassword = (password: string, existingSalt?: string): { salt: string; hash: string } => {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
};

export const verifyPassword = (password: string, salt: string, storedHash: string): boolean => {
  if (!password || !salt || !storedHash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (candidate.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidate, storedBuf);
};

const buildSeedUsers = (): StoredUserRecord[] => {
  const seeds: { key: keyof typeof INITIAL_USERS; pass: string }[] = [
    { key: 'tony-stark', pass: 'tonystark' },
    { key: 'jane-doe', pass: 'janedoe' },
    { key: 'amanda-clara', pass: 'amandaclara' },
    { key: 'clinic-admin', pass: 'clinicadmin' },
    { key: 'clinic-admin-downtown', pass: 'clinicadmin' },
    { key: 'clinic-admin-west', pass: 'clinicadmin' },
  ];
  return seeds.map(({ key, pass }) => {
    const profile = INITIAL_USERS[key];
    const { salt, hash } = hashPassword(pass);
    return {
      id: profile.id,
      email: profile.email.toLowerCase(),
      passwordSalt: salt,
      passwordHash: hash,
      profile,
    };
  });
};

const createSeedDatabase = (): PersistedDatabase => {
  const clinics: ClinicFacility[] = INITIAL_CLINICS.map((c) => ({
    ...c,
    phoneVerified: c.phoneVerified !== false && Boolean(c.phone),
    verificationStatus: c.phoneVerified === false ? 'pending-verification' : 'verified-public',
    addressVerified: true,
    addressVerificationNote: 'Verified clinic street address',
  }));

  const clinicConfigs: Record<string, SiteConfig> = {};
  const clinicCalendars: Record<string, DayAvailability[]> = {};
  const clinicQueues: Record<string, ClinicQueueState> = {};

  clinics.forEach((clinic) => {
    clinicConfigs[clinic.id] = {
      ...DEFAULT_SITE_CONFIG,
      clinicBrandName: clinic.id === 'clinic-main' ? 'ClinicFlow Lite' : clinic.name,
      receptionHours: clinic.hours,
      features: { ...DEFAULT_SITE_CONFIG.features },
      bookingConfig: {
        ...DEFAULT_SITE_CONFIG.bookingConfig,
        injuryAreas: [...DEFAULT_SITE_CONFIG.bookingConfig.injuryAreas],
        appointmentTypes: [...DEFAULT_SITE_CONFIG.bookingConfig.appointmentTypes],
      },
      theme: { ...DEFAULT_SITE_CONFIG.theme },
    };

    const now = new Date();
    clinicCalendars[clinic.id] = buildMonthAvailabilityForSchedule(
      now.getFullYear(),
      now.getMonth(),
      DEFAULT_CLINIC_SLOTS,
      clinic.hours
    );

    clinicQueues[clinic.id] = {
      clinicId: clinic.id,
      items: clinic.id === 'clinic-main' ? INITIAL_QUEUE.map((q) => ({ ...q })) : [],
      scheduleStatus: 'on-time',
      delayMinutes: 0,
      delayNote: '',
      lastUpdatedAt: new Date().toISOString(),
      activeUpdatesEnabled: clinic.id === 'clinic-main',
    };
  });

  return {
    version: 1,
    users: buildSeedUsers(),
    sessions: [],
    clinics,
    clinicConfigs,
    doctors: INITIAL_DOCTORS.map((d) => ({ ...d })),
    staffVerificationRequests: INITIAL_STAFF_VERIFICATIONS.map((v) => ({ ...v })),
    adminVerificationRequests: [],
    adminPhoneOtpChallenges: [],
    clinicPhoneRateLimits: [],
    appointments: [],
    clinicCalendars,
    doctorCalendars: {},
    clinicQueues,
    referrals: [],
    personalReminders: [],
    notificationJobs: [],
    dispatchLogs: [],
    consultationHistory: INITIAL_CONSULTATION_HISTORY.map((c) => ({ ...c })),
  };
};

let dbCache: PersistedDatabase | null = null;

export const loadDatabase = (): PersistedDatabase => {
  if (dbCache) return dbCache;
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedDatabase;
      if (parsed && Array.isArray(parsed.clinics) && parsed.clinics.length > 0) {
        // Hydrate any missing fields from defaults safely
        const seed = createSeedDatabase();
        let strippedPrivateFields =
          'patientDocuments' in (parsed as unknown as Record<string, unknown>);
        const cleanUsers: StoredUserRecord[] = (Array.isArray(parsed.users) ? parsed.users : [])
          .filter((u): u is StoredUserRecord => Boolean(u && u.id && u.email && u.profile))
          .map((u) => {
            const prof = u.profile as UserProfile & { preExistingConditions?: unknown };
            if ('preExistingConditions' in prof) {
              strippedPrivateFields = true;
              const { preExistingConditions: _removedConditions, ...restProfile } = prof;
              return { ...u, profile: restProfile as UserProfile };
            }
            return u;
          });
        for (const seedUser of seed.users) {
          if (!cleanUsers.some((u) => u.id === seedUser.id || (u.email === seedUser.email && u.profile.role === seedUser.profile.role))) {
            cleanUsers.push(seedUser);
          }
        }
        const cleanSessions = Array.isArray(parsed.sessions)
          ? parsed.sessions.filter((s): s is SessionRecord => Boolean(s && s.token && s.userId && s.expiresAt))
          : [];

        const rawHistory = Array.isArray(parsed.consultationHistory)
          ? parsed.consultationHistory
          : seed.consultationHistory;
        const cleanHistory: ConsultationHistoryItem[] = rawHistory
          .filter(Boolean)
          .map((item) => {
            const rec = item as ConsultationHistoryItem & {
              prescription?: unknown;
              clinicalNotes?: unknown;
            };
            if ('prescription' in rec || 'clinicalNotes' in rec) {
              strippedPrivateFields = true;
              const { prescription: _removedRx, clinicalNotes: _removedNotes, ...rest } = rec;
              return rest as ConsultationHistoryItem;
            }
            return rec;
          });

        // Ensure trusted clinic phoneVerified metadata & new seed clinics exist safely
        const seedClinicMap = new Map(seed.clinics.map((sc) => [sc.id, sc]));
        const hydratedClinics: ClinicFacility[] = parsed.clinics.map((c) => {
          const seedRec = seedClinicMap.get(c.id);
          if (seedRec) {
            return {
              ...c,
              phoneVerified: typeof c.phoneVerified === 'boolean' ? c.phoneVerified : seedRec.phoneVerified,
              verifiedPhoneSource: c.verifiedPhoneSource || seedRec.verifiedPhoneSource,
            };
          }
          return c;
        });
        for (const seedClinic of seed.clinics) {
          if (!hydratedClinics.some((c) => c.id === seedClinic.id)) {
            hydratedClinics.push(seedClinic);
          }
        }

        const mergedConfigs = { ...seed.clinicConfigs, ...(parsed.clinicConfigs || {}) };
        for (const cfgKey of Object.keys(mergedConfigs)) {
          const feats = mergedConfigs[cfgKey]?.features as
            | (SiteConfig['features'] & { enablePatientDocuments?: unknown })
            | undefined;
          if (feats && 'enablePatientDocuments' in feats) {
            strippedPrivateFields = true;
            const { enablePatientDocuments: _removedDocFlag, ...restFeats } = feats;
            mergedConfigs[cfgKey] = {
              ...mergedConfigs[cfgKey],
              features: restFeats,
            };
          }
        }

        let repairedCalendars = false;
        const normalizedCalendars: Record<string, DayAvailability[]> = {
          ...seed.clinicCalendars,
          ...(parsed.clinicCalendars || {}),
        };
        const activeAppointments = Array.isArray(parsed.appointments)
          ? parsed.appointments.filter((a) => a && a.status !== 'cancelled')
          : [];

        for (const clinic of hydratedClinics) {
          const cal = normalizedCalendars[clinic.id];
          if (!Array.isArray(cal)) continue;
          const cfg = mergedConfigs[clinic.id];
          const effectiveHours = cfg?.receptionHours || clinic.hours;
          const defaultSlots =
            cfg?.availableTimeSlots && cfg.availableTimeSlots.length > 0
              ? cfg.availableTimeSlots
              : DEFAULT_CLINIC_SLOTS;
          const defaultSlotKeySet = new Set(defaultSlots.map((s) => s.trim().toLowerCase()));

          normalizedCalendars[clinic.id] = cal.map((day) => {
            if (!day || !day.date) return day;
            if (isDateOpenByClinicHours(day.date, effectiveHours)) return day;
            if (day.status === 'closed') return day;
            const hasBookedApt = activeAppointments.some(
              (a) => (a.clinicId || 'clinic-main') === clinic.id && a.date === day.date
            );
            if (hasBookedApt) return day;
            const matchesDefaultTemplate =
              day.status === 'available' &&
              Array.isArray(day.slots) &&
              day.slots.length === defaultSlots.length &&
              day.slots.every((s) => defaultSlotKeySet.has(String(s).trim().toLowerCase()));
            if (matchesDefaultTemplate) {
              repairedCalendars = true;
              return {
                ...day,
                status: 'closed',
                slotsRemaining: 0,
                slots: [],
              };
            }
            return day;
          });
        }

        const nextDb = {
          ...seed,
          ...parsed,
          clinics: hydratedClinics,
          users: cleanUsers,
          sessions: cleanSessions,
          adminVerificationRequests: Array.isArray(parsed.adminVerificationRequests)
            ? parsed.adminVerificationRequests.filter(Boolean)
            : [],
          adminPhoneOtpChallenges: Array.isArray(parsed.adminPhoneOtpChallenges)
            ? parsed.adminPhoneOtpChallenges.filter(Boolean)
            : [],
          clinicPhoneRateLimits: Array.isArray(parsed.clinicPhoneRateLimits)
            ? parsed.clinicPhoneRateLimits.filter(Boolean)
            : [],
          clinicConfigs: mergedConfigs,
          clinicCalendars: normalizedCalendars,
          doctorCalendars: parsed.doctorCalendars && typeof parsed.doctorCalendars === 'object' ? parsed.doctorCalendars : {},
          clinicQueues: { ...seed.clinicQueues, ...(parsed.clinicQueues || {}) },
          referrals: Array.isArray(parsed.referrals) ? parsed.referrals.filter(Boolean) : [],
          personalReminders: Array.isArray(parsed.personalReminders) ? parsed.personalReminders.filter(Boolean) : [],
          notificationJobs: Array.isArray(parsed.notificationJobs) ? parsed.notificationJobs.filter(Boolean) : [],
          dispatchLogs: Array.isArray(parsed.dispatchLogs) ? parsed.dispatchLogs.filter(Boolean) : [],
          consultationHistory: cleanHistory,
        } as PersistedDatabase & { patientDocuments?: unknown };
        delete nextDb.patientDocuments;
        dbCache = nextDb;
        if (
          strippedPrivateFields ||
          repairedCalendars ||
          hydratedClinics.length !== parsed.clinics.length ||
          cleanUsers.length !== (Array.isArray(parsed.users) ? parsed.users.length : 0) ||
          cleanSessions.length !== (Array.isArray(parsed.sessions) ? parsed.sessions.length : 0)
        ) {
          saveDatabase(dbCache);
        }
        return dbCache;
      }
    }
  } catch (err) {
    console.error('Failed to read database, initializing fresh store:', err);
  }
  dbCache = createSeedDatabase();
  saveDatabase(dbCache);
  return dbCache;
};

export const saveDatabase = (db: PersistedDatabase): void => {
  dbCache = db;
  try {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('Failed to write persistent database:', err);
  }
};

export const getClinicConfig = (db: PersistedDatabase, clinicId: string): SiteConfig => {
  const existing = db.clinicConfigs[clinicId];
  if (existing) {
    return {
      ...DEFAULT_SITE_CONFIG,
      ...existing,
      features: { ...DEFAULT_SITE_CONFIG.features, ...(existing.features || {}) },
      bookingConfig: { ...DEFAULT_SITE_CONFIG.bookingConfig, ...(existing.bookingConfig || {}) },
      theme: { ...DEFAULT_SITE_CONFIG.theme, ...(existing.theme || {}) },
    };
  }
  const fresh: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    features: { ...DEFAULT_SITE_CONFIG.features },
    bookingConfig: {
      ...DEFAULT_SITE_CONFIG.bookingConfig,
      injuryAreas: [...DEFAULT_SITE_CONFIG.bookingConfig.injuryAreas],
      appointmentTypes: [...DEFAULT_SITE_CONFIG.bookingConfig.appointmentTypes],
    },
    theme: { ...DEFAULT_SITE_CONFIG.theme },
  };
  db.clinicConfigs[clinicId] = fresh;
  return fresh;
};

export const createSessionForUser = (db: PersistedDatabase, userId: string): SessionRecord => {
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const record: SessionRecord = {
    token: crypto.randomBytes(32).toString('hex'),
    userId,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  };
  // Prune expired sessions and cap active sessions
  const nowIso = now.toISOString();
  db.sessions = [
    record,
    ...db.sessions.filter((s) => Boolean(s && s.expiresAt && s.expiresAt > nowIso)).slice(0, 99),
  ];
  saveDatabase(db);
  return record;
};

export const resolveSessionUser = (
  db: PersistedDatabase,
  token: string | undefined
): UserProfile | null => {
  if (!token) return null;
  const nowIso = new Date().toISOString();
  const sess = db.sessions.find((s) => Boolean(s && s.token === token && s.expiresAt > nowIso));
  if (!sess) return null;
  const userRec = db.users.find((u) => Boolean(u && u.id === sess.userId));
  return userRec ? userRec.profile : null;
};

export const sanitizeQueueForUser = (
  queueState: ClinicQueueState,
  viewer: UserProfile | null
): ClinicQueueState => {
  if (
    viewer &&
    (viewer.role === 'doctor' || viewer.role === 'admin') &&
    viewer.verificationStatus === 'approved'
  ) {
    return queueState;
  }
  const isViewerInQueue = Boolean(
    viewer && queueState.items.some((item) => item.patientId === viewer.id)
  );
  if (!isViewerInQueue) {
    return {
      ...queueState,
      items: [],
    };
  }
  return {
    ...queueState,
    items: queueState.items.map((item) => {
      const isOwner = Boolean(viewer && item.patientId === viewer.id);
      return {
        ...item,
        patientName: isOwner ? item.patientName : `Patient #${item.position}`,
        reasonForVisit: isOwner ? item.reasonForVisit : 'Private Clinic Visit',
        isCurrentUser: isOwner,
      };
    }),
  };
};
