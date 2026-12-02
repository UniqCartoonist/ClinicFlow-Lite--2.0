import express, { type Request, type Response } from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createSessionForUser,
  getClinicConfig,
  hashPassword,
  loadDatabase,
  resolveSessionUser,
  sanitizeQueueForUser,
  saveDatabase,
  verifyPassword,
} from './server/store.ts';
import {
  cancelPendingJobsForSource,
  dispatchThroughProviders,
  enqueueNotificationJob,
  executeNotificationJobNow,
  fetchTextbeltMessageStatus,
  fetchTextbeltQuota,
  fetchTwilioMessageStatus,
  formatJobToDispatchLog,
  getTwilioMissingFields,
  getTwilioVoiceMissingFields,
  isEmailConfigured,
  isSmsConfigured,
  isTextbeltConfigured,
  isTwilioConfigured,
  isTwilioVoiceConfigured,
  normalizePhoneNumber,
  placeVerificationCallViaTwilio,
  scheduleAndSendAppointmentNotifications,
  scheduleJobForPersonalReminder,
  sendVerificationSmsDirect,
} from './server/notifications.ts';
import type {
  AdminVerificationChannel,
  AdminVerificationRequest,
  AdminVerificationStatusResponse,
  Appointment,
  ClinicFacility,
  ClinicPatientSummary,
  ConsultationHistoryItem,
  DayAvailability,
  DependentProfile,
  PersonalReminder,
  QueueItem,
  ReferralRecord,
  SiteConfig,
  UserProfile,
} from './src/types/clinic.ts';
import { DEFAULT_CLINIC_SLOTS, DEFAULT_SITE_CONFIG } from './src/data/initialData.ts';
import { getAppointmentProximity } from './src/utils/appointmentProximity.ts';
import {
  buildMonthAvailabilityForSchedule,
  isDateOpenByClinicHours,
} from './src/utils/clinicSchedule.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const parseCookies = (cookieHeader: string | undefined): Record<string, string> => {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      map[k] = decodeURIComponent(v);
    }
  });
  return map;
};

const getSessionTokenFromRequest = (req: Request): string | undefined => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.cf_session;
};

const isSecureRequest = (req: Request): boolean => {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(forwardedProto)
    ? forwardedProto[0]
    : typeof forwardedProto === 'string'
    ? forwardedProto.split(',')[0].trim()
    : '';
  return (
    req.secure ||
    proto.toLowerCase() === 'https' ||
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.APP_URL?.startsWith('https://'))
  );
};

const setSessionCookie = (req: Request, res: Response, token: string) => {
  const isSecure = isSecureRequest(req);
  const parts = [
    `cf_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isSecure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
};

const clearSessionCookie = (req: Request, res: Response) => {
  const isSecure = isSecureRequest(req);
  const parts = ['cf_session=', 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isSecure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
};

const normalizeSlotKey = (slotOrRange: string): string => {
  const startPart = slotOrRange.split(' - ')[0].trim();
  const match = startPart.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return startPart.toUpperCase();
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  const period = match[3].toUpperCase();
  return `${hh}:${mm} ${period}`;
};

const countWords = (text: string): number => {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
};

const evaluatePasswordStrengthServer = (password: string): string | null => {
  if (password.length <= 8) return 'Password must be more than 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one capital letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must contain at least one special character.';
  return null;
};

const isAtLeast18 = (dobStr: string): boolean => {
  if (!dobStr) return false;
  const dob = new Date(dobStr + 'T00:00:00');
  if (Number.isNaN(dob.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age >= 18;
};

const formatDayLabel = (dateStr: string): string => {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  const dayNames = ['Sun', 'Mon', 'Tues', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${dayNames[d.getDay()]} ${d.getDate()}`;
};

const getClinicBookedSlotsMap = (
  db: ReturnType<typeof loadDatabase>,
  clinicId: string
): Record<string, Record<string, string[]>> => {
  const result: Record<string, Record<string, string[]>> = {};
  for (const apt of db.appointments) {
    if ((apt.clinicId || 'clinic-main') !== clinicId) continue;
    if (apt.status === 'cancelled') continue;
    const docKey = apt.doctorId || 'unassigned';
    if (!result[docKey]) result[docKey] = {};
    if (!result[docKey][apt.date]) result[docKey][apt.date] = [];
    result[docKey][apt.date].push(normalizeSlotKey(apt.time));
  }
  return result;
};

const getEffectiveClinicHours = (
  db: ReturnType<typeof loadDatabase>,
  clinicId: string
): string => {
  const cfg = getClinicConfig(db, clinicId);
  const clinic = db.clinics.find((c) => c.id === clinicId);
  return cfg.receptionHours || clinic?.hours || 'Mon to Fri • 8:00 AM – 6:00 PM';
};

const syncClinicCalendarForHoursChange = (
  db: ReturnType<typeof loadDatabase>,
  clinicId: string,
  hours: string
): void => {
  const cal = db.clinicCalendars[clinicId];
  if (!Array.isArray(cal)) return;
  const nextCal: DayAvailability[] = [];
  for (const day of cal) {
    if (!day || !day.date) continue;
    const isOpen = isDateOpenByClinicHours(day.date, hours);
    const hasBooked = db.appointments.some(
      (a) => (a.clinicId || 'clinic-main') === clinicId && a.date === day.date && a.status !== 'cancelled'
    );
    if (!isOpen && !hasBooked) {
      nextCal.push({
        ...day,
        status: 'closed',
        slotsRemaining: 0,
        slots: [],
      });
    } else if (isOpen && day.status === 'closed' && day.slots.length === 0) {
      // Remove default closed entry so the day follows the updated clinic operating schedule
      continue;
    } else {
      nextCal.push(day);
    }
  }
  db.clinicCalendars[clinicId] = nextCal;
};

const getDoctorDayAvailabilityEntry = (
  db: ReturnType<typeof loadDatabase>,
  clinicId: string,
  doctorId: string,
  date: string
): { closed: boolean; status: DayAvailability['status']; slots: string[] } => {
  const clinicCal = db.clinicCalendars[clinicId] || [];
  const clinicDay = clinicCal.find((d) => d.date === date);
  if (clinicDay && clinicDay.status === 'closed') {
    return { closed: true, status: 'closed', slots: [] };
  }
  const docCal = db.doctorCalendars?.[clinicId]?.[doctorId];
  const docDay = docCal?.find((d) => d.date === date);
  if (docDay) {
    return {
      closed: docDay.status === 'closed' || docDay.status === 'unavailable' || docDay.slots.length === 0,
      status: docDay.status,
      slots: docDay.slots,
    };
  }
  const effectiveHours = getEffectiveClinicHours(db, clinicId);
  if (!clinicDay && !isDateOpenByClinicHours(date, effectiveHours)) {
    return { closed: true, status: 'closed', slots: [] };
  }
  const cfg = getClinicConfig(db, clinicId);
  const fallbackSlots =
    clinicDay?.slots && clinicDay.slots.length > 0
      ? clinicDay.slots
      : cfg.availableTimeSlots?.length > 0
      ? cfg.availableTimeSlots
      : DEFAULT_CLINIC_SLOTS;
  return {
    closed: false,
    status: clinicDay?.status || 'available',
    slots: fallbackSlots,
  };
};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));
  app.use(express.urlencoded({ extended: false }));

  // Verify Origin or custom X-Requested-With header on cookie-authenticated state-changing routes
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (req.path.startsWith('/webhooks/')) {
      next();
      return;
    }
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ') && authHeader.slice(7).trim()) {
      next();
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    if (!cookies.cf_session) {
      next();
      return;
    }
    const hasCustomHeader = Boolean(req.headers['x-requested-with']);
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
        : '';
    const hostHeader = typeof req.headers.host === 'string' ? req.headers.host.toLowerCase() : '';
    const expectedHost = forwardedHost || hostHeader;
    let originMatchesHost = false;
    if (originHeader && expectedHost) {
      try {
        originMatchesHost = new URL(originHeader).host.toLowerCase() === expectedHost;
      } catch {
        originMatchesHost = false;
      }
    }
    if (hasCustomHeader || originMatchesHost) {
      next();
      return;
    }
    res.status(403).json({ error: 'Cross-origin request rejected.' });
  });

  const db = loadDatabase();

  // Connected SSE listeners
  const sseClients = new Set<{ res: Response; userId?: string; role?: string; clinicId?: string }>();

  const broadcastEvent = (event: string, payload: Record<string, unknown>) => {
    const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.res.write(serialized);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  // Background Persistent Scheduler (runs every 10s independent of open browsers)
  let schedulerBusy = false;
  const runSchedulerTick = async () => {
    if (schedulerBusy) return;
    schedulerBusy = true;
    try {
      const nowMs = Date.now();
      const dueJobs = db.notificationJobs.filter(
        (j) => j.status === 'pending' && new Date(j.scheduledFor).getTime() <= nowMs
      );
      for (const job of dueJobs) {
        await executeNotificationJobNow(db, job);
        broadcastEvent('notifications_updated', {
          jobId: job.id,
          userId: job.userId,
          status: job.status,
          sourceType: job.sourceType,
          sourceId: job.sourceId,
        });
      }
    } catch (err) {
      console.error('Notification scheduler tick error:', err);
    } finally {
      schedulerBusy = false;
    }
  };

  const schedulerInterval = setInterval(() => {
    void runSchedulerTick();
  }, 10_000);

  // Security helpers for Clinic Admin verification & strict clinic-scoped RBAC
  const ADMIN_OTP_TTL_MS = 5 * 60 * 1000;
  const ADMIN_OTP_MAX_ATTEMPTS = 5;
  const ADMIN_OTP_COOLDOWN_MS = 60 * 1000;
  const CLINIC_HOURLY_DISPATCH_LIMIT = 5;
  const CLINIC_DAILY_DISPATCH_LIMIT = 12;
  const APPLICANT_HOURLY_DISPATCH_LIMIT = 4;

  const isApprovedAdmin = (user: UserProfile | null | undefined): boolean =>
    Boolean(user && user.role === 'admin' && user.verificationStatus === 'approved' && user.clinicId);

  const isApprovedAdminForClinic = (
    user: UserProfile | null | undefined,
    clinicId: string | undefined
  ): boolean => Boolean(user && isApprovedAdmin(user) && clinicId && user.clinicId === clinicId);

  const isVerifiedStaffOrAdminForClinic = (
    user: UserProfile | null | undefined,
    clinicId: string | undefined
  ): boolean =>
    Boolean(
      user &&
        clinicId &&
        user.clinicId === clinicId &&
        user.verificationStatus === 'approved' &&
        (user.role === 'admin' || user.role === 'doctor')
    );

  const constantTimeEquals = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    const h1 = crypto.createHash('sha256').update(a).digest();
    const h2 = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(h1, h2);
  };

  const getAuthoritySecret = (): string => (process.env.CLINICFLOW_AUTHORITY_KEY || '').trim();
  const authorityFailedAttempts = new Map<string, number[]>();
  const DEMO_PHONE_VERIFICATION_CODES = ['WX2750', 'GNG103'];
  const DEMO_ADMIN_INTERFACE_CODE = 'GNG103';

  const isDemoPhoneVerificationCode = (candidate: string): boolean => {
    const normalized = candidate.trim().toUpperCase();
    return DEMO_PHONE_VERIFICATION_CODES.some((code) => constantTimeEquals(normalized, code));
  };

  const verifyAuthorityKeyConstantTime = (candidate: string): boolean => {
    const cleaned = candidate.trim();
    if (!cleaned) return false;
    const secret = getAuthoritySecret();
    if (secret && constantTimeEquals(cleaned, secret)) return true;
    return constantTimeEquals(cleaned.toUpperCase(), DEMO_ADMIN_INTERFACE_CODE);
  };

  const clinicHasTrustedPhone = (clinic: ClinicFacility | undefined): boolean => {
    if (!clinic || clinic.phoneVerified === false || !clinic.phone) return false;
    const digits = normalizePhoneNumber(clinic.phone).replace(/\D/g, '');
    return digits.length >= 7;
  };

  const buildAdminVerificationStatusPayload = (
    user: UserProfile
  ): AdminVerificationStatusResponse => {
    const req =
      db.adminVerificationRequests.find((r) => r.userId === user.id) || null;
    const targetClinicId = req?.clinicId || user.clinicId || '';
    const clinic = db.clinics.find((c) => c.id === targetClinicId);
    const hasVerifiedPhone = clinicHasTrustedPhone(clinic);
    const officialPhoneLocked = hasVerifiedPhone && clinic ? normalizePhoneNumber(clinic.phone) : '';

    const nowMs = Date.now();
    const oneHourAgo = nowMs - 60 * 60 * 1000;
    const recentLimits = (db.clinicPhoneRateLimits || []).filter(
      (entry) => entry.createdAtMs > oneHourAgo
    );
    const clinicHourlySentCount = targetClinicId
      ? recentLimits.filter((e) => e.clinicId === targetClinicId).length
      : 0;
    const applicantHourlySentCount = recentLimits.filter((e) => e.userId === user.id).length;

    let cooldownSecondsRemaining = 0;
    if (req?.lastCodeSentAt) {
      const elapsed = nowMs - Date.parse(req.lastCodeSentAt);
      if (elapsed >= 0 && elapsed < ADMIN_OTP_COOLDOWN_MS) {
        cooldownSecondsRemaining = Math.ceil((ADMIN_OTP_COOLDOWN_MS - elapsed) / 1000);
      }
    }

    const activeRaw = (db.adminPhoneOtpChallenges || []).find(
      (c) =>
        c.userId === user.id &&
        c.clinicId === targetClinicId &&
        !c.used &&
        !c.invalidated &&
        Date.parse(c.expiresAt) > nowMs
    );

    const textbeltActive = isTextbeltConfigured();
    return {
      request: req
        ? {
            ...req,
            clinicHasVerifiedPhone: hasVerifiedPhone,
            officialPhoneNumber: officialPhoneLocked,
          }
        : null,
      clinicHasVerifiedPhone: hasVerifiedPhone,
      officialPhoneLocked,
      verifiedPhoneSource: clinic?.verifiedPhoneSource,
      activeChallenge: activeRaw
        ? {
            expiresAt: activeRaw.expiresAt,
            channel: activeRaw.channel,
            attemptsUsed: activeRaw.attempts,
            maxAttempts: activeRaw.maxAttempts,
          }
        : null,
      cooldownSecondsRemaining,
      clinicHourlySentCount,
      clinicHourlyLimit: CLINIC_HOURLY_DISPATCH_LIMIT,
      applicantHourlySentCount,
      applicantHourlyLimit: APPLICANT_HOURLY_DISPATCH_LIMIT,
      providers: {
        voiceConfigured: isTwilioVoiceConfigured(),
        voiceProvider: isTwilioVoiceConfigured() ? 'Twilio Voice' : 'Unconfigured',
        voiceMissingFields: isTwilioVoiceConfigured() ? [] : getTwilioVoiceMissingFields(),
        smsConfigured: isSmsConfigured(),
        smsProvider: textbeltActive
          ? 'Textbelt SMS'
          : isTwilioConfigured()
          ? 'Twilio SMS'
          : 'Unconfigured',
        smsMissingFields: isSmsConfigured() ? [] : getTwilioMissingFields(),
        authorityKeyConfigured: true,
      },
    };
  };

  const getGoogleMapsApiKey = (): string =>
    (
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.MAPS_API_KEY ||
      ''
    ).trim();

  const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

  // Health & Provider Status
  app.get('/api/health', async (_req, res) => {
    const pendingJobsCount = db.notificationJobs.filter((j) => j.status === 'pending').length;
    const textbeltActive = isTextbeltConfigured();
    const smsQuotaRemaining = textbeltActive ? await fetchTextbeltQuota() : null;
    res.json({
      status: 'ok',
      mapsProviderConfigured: Boolean(getGoogleMapsApiKey()),
      emailProviderConfigured: isEmailConfigured(),
      emailProvider: isEmailConfigured() ? 'Resend' : null,
      emailFrom: process.env.RESEND_FROM_EMAIL || 'ClinicFlow Lite <onboarding@resend.dev>',
      smsProviderConfigured: isSmsConfigured(),
      smsProvider: textbeltActive ? 'Textbelt' : isTwilioConfigured() ? 'Twilio' : null,
      smsQuotaRemaining,
      smsMissingFields: !isSmsConfigured() ? getTwilioMissingFields() : [],
      smsFrom: textbeltActive ? 'Textbelt SMS' : isTwilioConfigured() ? 'Configured' : undefined,
      voiceProviderConfigured: isTwilioVoiceConfigured(),
      voiceProvider: isTwilioVoiceConfigured() ? 'Twilio Voice' : null,
      voiceMissingFields: !isTwilioVoiceConfigured() ? getTwilioVoiceMissingFields() : [],
      webhookConfigured: Boolean(process.env.NOTIFICATION_WEBHOOK_URL),
      schedulerActive: true,
      pendingJobsCount,
    });
  });

  // Real-Time Server-Sent Events Stream
  app.get('/api/events', (req, res) => {
    const token = getSessionTokenFromRequest(req) || (typeof req.query.token === 'string' ? req.query.token : undefined);
    const user = resolveSessionUser(db, token);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client = { res, userId: user?.id, role: user?.role, clinicId: user?.clinicId };
    sseClients.add(client);

    res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);

    const hb = setInterval(() => {
      try {
        res.write(`event: heartbeat\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      } catch {
        clearInterval(hb);
        sseClients.delete(client);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(hb);
      sseClients.delete(client);
    });
  });

  // Bootstrap State (Scoped & Sanitized by Session Role & Clinic)
  app.get('/api/bootstrap', (req, res) => {
    const token = getSessionTokenFromRequest(req);
    const user = resolveSessionUser(db, token);
    const explicitClinicId =
      typeof req.query.clinicId === 'string' && db.clinics.some((c) => c.id === req.query.clinicId)
        ? req.query.clinicId
        : '';
    const userAssignedClinicId =
      user && (user.preferredClinicId || user.clinicId) && db.clinics.some((c) => c.id === (user.preferredClinicId || user.clinicId))
        ? (user.preferredClinicId || user.clinicId)!
        : '';
    const requestedClinicId =
      explicitClinicId ||
      userAssignedClinicId ||
      (user?.role === 'patient' ? '' : db.clinics[0]?.id || 'clinic-main');
    const calendarClinicId = requestedClinicId || db.clinics[0]?.id || 'clinic-main';

    const clinicConfigs: Record<string, SiteConfig> = {};
    for (const c of db.clinics) {
      clinicConfigs[c.id] = getClinicConfig(db, c.id);
    }

    const patientActiveQueue =
      user?.role === 'patient'
        ? Object.values(db.clinicQueues).find((q) =>
            q.items.some((item) => item.patientId === user.id)
          )
        : undefined;

    const rawQueue =
      patientActiveQueue ||
      (requestedClinicId ? db.clinicQueues[requestedClinicId] : undefined) || {
        clinicId: requestedClinicId || '',
        items: [],
        scheduleStatus: 'on-time' as const,
        delayMinutes: 0,
        delayNote: '',
        lastUpdatedAt: new Date().toISOString(),
        activeUpdatesEnabled: true,
      };

    const clinicBookedSlotsByClinic: Record<string, Record<string, Record<string, string[]>>> = {};
    for (const c of db.clinics) {
      clinicBookedSlotsByClinic[c.id] = getClinicBookedSlotsMap(db, c.id);
    }
    const nowForFallback = new Date();
    const fallbackCalendar = buildMonthAvailabilityForSchedule(
      nowForFallback.getFullYear(),
      nowForFallback.getMonth(),
      DEFAULT_CLINIC_SLOTS,
      getEffectiveClinicHours(db, calendarClinicId)
    );

    if (!user) {
      res.json({
        authenticated: false,
        clinics: db.clinics,
        clinicConfigs,
        doctors: db.doctors,
        activeClinicId: requestedClinicId,
        calendarAvailability: db.clinicCalendars[calendarClinicId] || fallbackCalendar,
        clinicCalendars: db.clinicCalendars,
        doctorCalendars: db.doctorCalendars?.[calendarClinicId] || {},
        allDoctorCalendars: db.doctorCalendars || {},
        clinicBookedSlots: clinicBookedSlotsByClinic[calendarClinicId] || getClinicBookedSlotsMap(db, calendarClinicId),
        clinicBookedSlotsByClinic,
        queueState: sanitizeQueueForUser(rawQueue, null),
      });
      return;
    }

    const isApprovedStaff = user.role === 'doctor' && user.verificationStatus === 'approved';
    const isAdmin = isApprovedAdmin(user);

    // Strict clinic + role scoping for appointments (unverified admins get ZERO clinical records)
    const visibleAppointments =
      isAdmin || isApprovedStaff
        ? db.appointments.filter((a) => !a.clinicId || a.clinicId === (user.clinicId || requestedClinicId))
        : user.role === 'admin'
        ? []
        : db.appointments.filter((a) => a.patientId === user.id);

    const visibleVerifications =
      isAdmin && user.clinicId
        ? db.staffVerificationRequests.filter((v) => v.clinicId === user.clinicId)
        : [];

    const visibleAdminVerifications =
      isAdmin && user.clinicId
        ? (db.adminVerificationRequests || []).filter((v) => v.clinicId === user.clinicId)
        : [];

    const visibleReminders = db.personalReminders.filter((r) => r.userId === user.id);
    const visibleJobs = isAdmin
      ? db.notificationJobs.filter((j) => j.userId === user.id || j.clinicId === user.clinicId).slice(0, 80)
      : db.notificationJobs.filter((j) => j.userId === user.id).slice(0, 60);

    const normalizedUserEmail = user.email ? user.email.trim().toLowerCase() : '';
    const normalizedUserPhone = user.phone ? normalizePhoneNumber(user.phone) : '';
    const visibleLogs = isAdmin
      ? db.dispatchLogs.slice(0, 50)
      : db.dispatchLogs
          .filter((l) => {
            const emailMatch =
              normalizedUserEmail &&
              l.recipientEmail &&
              l.recipientEmail.trim().toLowerCase() === normalizedUserEmail;
            const phoneMatch =
              normalizedUserPhone &&
              l.recipientPhone &&
              normalizePhoneNumber(l.recipientPhone) === normalizedUserPhone;
            return Boolean(emailMatch || phoneMatch);
          })
          .slice(0, 50);

    const rawVisibleHistory =
      isApprovedStaff || isAdmin
        ? db.consultationHistory
        : user.role === 'admin'
        ? []
        : db.consultationHistory.filter(
            (c) =>
              c.patientId === user.id ||
              (user.name && c.patientName.trim().toLowerCase() === user.name.trim().toLowerCase())
          );
    const visibleHistory = rawVisibleHistory.map((item) => {
      const { prescription: _removedRx, clinicalNotes: _removedNotes, ...rest } =
        item as ConsultationHistoryItem & {
          prescription?: unknown;
          clinicalNotes?: unknown;
        };
      return rest as ConsultationHistoryItem;
    });

    const visibleReferrals =
      isAdmin || isApprovedStaff
        ? (db.referrals || []).filter((r) => r.clinicId === (user.clinicId || requestedClinicId))
        : user.role === 'admin'
        ? []
        : (db.referrals || []).filter((r) => r.patientId === user.id);

    const staffClinicId = user.clinicId || requestedClinicId;
    const clinicPatients: ClinicPatientSummary[] =
      isAdmin || isApprovedStaff
        ? db.users
            .filter((u) => {
              if (!u || !u.profile || u.profile.role !== 'patient') return false;
              const matchesClinic =
                u.profile.clinicId === staffClinicId ||
                u.profile.preferredClinicId === staffClinicId ||
                db.appointments.some(
                  (a) => a.patientId === u.id && (a.clinicId || 'clinic-main') === staffClinicId
                ) ||
                (db.referrals || []).some((r) => r.patientId === u.id && r.clinicId === staffClinicId);
              return matchesClinic;
            })
            .map((u) => ({
              id: u.profile.id,
              name: u.profile.name,
              email: u.profile.email,
              phone: u.profile.phone,
              dateOfBirth: u.profile.dateOfBirth,
              dependents: u.profile.dependents,
            }))
        : [];

    const adminVerificationStatus =
      user.role === 'admin' ? buildAdminVerificationStatusPayload(user) : null;

    res.json({
      authenticated: true,
      currentUser: user,
      clinics: db.clinics,
      clinicConfigs,
      doctors: db.doctors,
      activeClinicId: requestedClinicId,
      calendarAvailability: db.clinicCalendars[calendarClinicId] || fallbackCalendar,
      clinicCalendars: db.clinicCalendars,
      doctorCalendars: db.doctorCalendars?.[calendarClinicId] || {},
      allDoctorCalendars: db.doctorCalendars || {},
      clinicBookedSlots: clinicBookedSlotsByClinic[calendarClinicId] || getClinicBookedSlotsMap(db, calendarClinicId),
      clinicBookedSlotsByClinic,
      queueState: sanitizeQueueForUser(rawQueue, user),
      appointments: visibleAppointments,
      referrals: visibleReferrals,
      clinicPatients,
      personalReminders: visibleReminders,
      notificationJobs: visibleJobs,
      dispatchLogs: visibleLogs,
      staffVerificationRequests: visibleVerifications,
      clinicAdminVerificationRequests: visibleAdminVerifications,
      adminVerificationStatus,
      consultationHistory: visibleHistory,
    });
  });

  // Auth: Login
  app.post('/api/auth/login', async (req, res) => {
    const { email, role, password, providerLogin } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail) {
      res.status(400).json({ error: 'Email or Doctor ID is required.' });
      return;
    }

    // Never allow passwordless SSO bypass for admin role
    if (providerLogin && role === 'admin') {
      res.status(403).json({ error: 'Admin login requires explicit email and password.' });
      return;
    }

    let matchedRecord = db.users.find((u) => {
      if (!u || !u.profile) return false;
      if (u.profile.role !== role) return false;
      if (u.email.toLowerCase() === cleanEmail) return true;
      if (role === 'doctor' && u.profile.doctorId && u.profile.doctorId.toLowerCase() === cleanEmail) {
        return true;
      }
      if (cleanEmail === 'amanda.clara@example.com' && u.email === 'amandaclara@gmail.com') return true;
      if (cleanEmail === 'jane.doe@icloud.com' && u.email === 'jane.doe@example.com') return true;
      if (cleanEmail === 'tonystark@icloud.com' && u.email === 'tonystark@gmail.com') return true;
      return false;
    });

    if (!matchedRecord && providerLogin && (role === 'patient' || role === 'doctor')) {
      const clinic = db.clinics[0];
      const baseName = cleanEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
      const newProfile: UserProfile =
        role === 'doctor'
          ? {
              id: `usr-${Date.now()}`,
              name: baseName.startsWith('Dr.') ? baseName : `Dr. ${baseName}`,
              email: email.trim(),
              phone: '',
              dateOfBirth: '1988-05-15',
              role: 'doctor',
              location: clinic.city,
              doctorId: `MD-${Math.floor(10000 + Math.random() * 89999)}`,
              specialty: 'General Practice',
              staffTitle: 'Attending Physician',
              yearsExperience: 5,
              assignedRoom: clinic.rooms[0] || 'Room 1',
              clinicId: clinic.id,
              clinicName: clinic.name,
              clinicHours: clinic.hours,
              isSchedulingActive: false,
              verificationStatus: 'pending',
              notificationsEnabled: true,
              timezone: 'America/Toronto',
            }
          : {
              id: `usr-${Date.now()}`,
              name: baseName || 'Patient',
              email: email.trim(),
              phone: '',
              smsOptIn: false,
              dateOfBirth: '1990-05-15',
              role: 'patient',
              location: '',
              notificationsEnabled: true,
              timezone: 'America/Toronto',
            };

      const { salt, hash } = hashPassword(`Provider#${Date.now()}!`);
      matchedRecord = {
        id: newProfile.id,
        email: cleanEmail,
        passwordSalt: salt,
        passwordHash: hash,
        profile: newProfile,
      };
      db.users.push(matchedRecord);

      if (role === 'doctor') {
        db.staffVerificationRequests.unshift({
          id: `ver-${Date.now()}`,
          staffUserId: newProfile.id,
          staffName: newProfile.name,
          staffEmail: newProfile.email,
          staffPhone: 'Not provided',
          doctorId: newProfile.doctorId!,
          staffTitle: newProfile.staffTitle!,
          specialty: newProfile.specialty!,
          clinicId: clinic.id,
          clinicName: clinic.name,
          assignedRoom: newProfile.assignedRoom!,
          yearsExperience: 5,
          requestedAt: 'Just now',
          status: 'pending',
        });
      }
      saveDatabase(db);
    }

    if (!matchedRecord) {
      res.status(401).json({ error: 'Invalid credentials for the selected portal role.' });
      return;
    }

    if (!providerLogin) {
      const ok = verifyPassword(String(password || ''), matchedRecord.passwordSalt, matchedRecord.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
    }

    const session = createSessionForUser(db, matchedRecord.id);
    setSessionCookie(req, res, session.token);

    res.json({
      user: matchedRecord.profile,
      sessionToken: session.token,
    });
  });

  // Auth: Signup (Patient or Staff)
  app.post('/api/auth/signup', async (req, res) => {
    const data = req.body || {};
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const password = typeof data.password === 'string' ? data.password : '';
    const role = data.role === 'doctor' ? 'doctor' : 'patient';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const pwdErr = evaluatePasswordStrengthServer(password);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }
    if (!isAtLeast18(String(data.dateOfBirth || ''))) {
      res.status(400).json({ error: 'You must be 18 years or older to register.' });
      return;
    }

    if (db.users.some((u) => Boolean(u && u.profile && u.email.toLowerCase() === email.toLowerCase() && u.profile.role === role))) {
      res.status(409).json({ error: 'An account with this email already exists for this role.' });
      return;
    }

    const explicitClinic =
      db.clinics.find((c) => c.id === data.clinicId) ||
      db.clinics.find((c) => c.name === data.clinicName);
    const staffClinic = explicitClinic || db.clinics[0];
    const patientClinic = explicitClinic || undefined;

    const cleanPhone = data.phone ? normalizePhoneNumber(String(data.phone)) : '';
    const derivedName: string =
      (typeof data.name === 'string' && data.name.trim()) ||
      String(email.split('@')[0] || 'Patient')
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c: string) => c.toUpperCase())
        .trim();

    const newUser: UserProfile = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: derivedName,
      email,
      phone: cleanPhone,
      smsOptIn: Boolean(data.smsOptIn && cleanPhone),
      dateOfBirth: String(data.dateOfBirth),
      role,
      location:
        role === 'doctor'
          ? staffClinic.city || 'Canada'
          : patientClinic?.city || (typeof data.location === 'string' ? data.location.trim() : ''),
      ...(role === 'doctor'
        ? {
            clinicId: staffClinic.id,
            clinicName: staffClinic.name,
            doctorId: String(data.doctorId || `MD-${Math.floor(10000 + Math.random() * 89999)}`).toUpperCase(),
            specialty: String(data.specialty || 'General Practice'),
            staffTitle: String(data.staffTitle || 'Attending Physician'),
            yearsExperience: Number(data.yearsExperience) || 5,
            assignedRoom: String(data.assignedRoom || staffClinic.rooms[0] || 'Room 1'),
            clinicHours: staffClinic.hours,
            isSchedulingActive: false,
            verificationStatus: 'pending' as const,
          }
        : {
            ...(patientClinic
              ? {
                  clinicId: patientClinic.id,
                  clinicName: patientClinic.name,
                  preferredClinicId: patientClinic.id,
                  preferredClinicName: patientClinic.name,
                }
              : {}),
          }),
      timezone: typeof data.timezone === 'string' ? data.timezone : 'America/Toronto',
      notificationsEnabled: true,
    };

    const { salt, hash } = hashPassword(password);
    db.users.push({
      id: newUser.id,
      email: email.toLowerCase(),
      passwordSalt: salt,
      passwordHash: hash,
      profile: newUser,
    });

    const requiresVerification = role === 'doctor';
    if (requiresVerification) {
      db.staffVerificationRequests.unshift({
        id: `ver-${Date.now()}`,
        staffUserId: newUser.id,
        staffName: newUser.name,
        staffEmail: newUser.email,
        staffPhone: newUser.phone || 'Not provided',
        doctorId: newUser.doctorId!,
        staffTitle: newUser.staffTitle!,
        specialty: newUser.specialty!,
        clinicId: staffClinic.id,
        clinicName: staffClinic.name,
        assignedRoom: newUser.assignedRoom!,
        yearsExperience: newUser.yearsExperience ?? 5,
        requestedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        status: 'pending',
      });

      void dispatchThroughProviders({
        channel: 'email',
        recipientEmail: staffClinic.adminEmail,
        subject: `Staff Verification Required: ${newUser.name} (${staffClinic.name})`,
        message: `${newUser.name} (${newUser.staffTitle}, License ${newUser.doctorId}) requested staff access for ${staffClinic.name}. Log in to Clinic Admin mode to approve or deny access.`,
      });
    } else {
      const cfg = getClinicConfig(db, patientClinic?.id || db.clinics[0]?.id || 'clinic-main');
      void dispatchThroughProviders({
        channel: newUser.smsOptIn && newUser.phone ? 'both' : 'email',
        recipientEmail: newUser.email,
        recipientPhone: newUser.smsOptIn ? newUser.phone : undefined,
        subject: `Welcome to ${cfg.clinicBrandName}`,
        message: patientClinic
          ? `Your patient account (${newUser.email}) is active at ${patientClinic.name}. You can now book appointments and set personal reminders.`
          : `Your ClinicFlow Lite patient account (${newUser.email}) is active. You can choose a clinic whenever you book an appointment and save your usual clinic for faster future visits.`,
      });
    }

    saveDatabase(db);
    const session = createSessionForUser(db, newUser.id);
    setSessionCookie(req, res, session.token);

    res.status(201).json({
      user: newUser,
      sessionToken: session.token,
      requiresVerification,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getSessionTokenFromRequest(req);
    if (token) {
      db.sessions = db.sessions.filter((s) => Boolean(s && s.token !== token));
      saveDatabase(db);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', (req, res) => {
    const token = getSessionTokenFromRequest(req);
    const user = resolveSessionUser(db, token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const { currentPassword, newPassword } = req.body || {};
    const pwdErr = evaluatePasswordStrengthServer(String(newPassword || ''));
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }
    const userRec = db.users.find((u) => Boolean(u && u.id === user.id));
    if (!userRec) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (!verifyPassword(String(currentPassword || ''), userRec.passwordSalt, userRec.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { salt, hash } = hashPassword(String(newPassword));
    userRec.passwordSalt = salt;
    userRec.passwordHash = hash;
    saveDatabase(db);
    res.json({ ok: true });
  });

  // Update Own Profile (never allows changing role or verificationStatus)
  app.patch('/api/profile', (req, res) => {
    const token = getSessionTokenFromRequest(req);
    const user = resolveSessionUser(db, token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const userRec = db.users.find((u) => Boolean(u && u.id === user.id));
    if (!userRec) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const updates = req.body || {};
    const safeFields: Partial<UserProfile> = {};
    if (typeof updates.name === 'string' && updates.name.trim()) safeFields.name = updates.name.trim();
    if (typeof updates.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email.trim())) {
      safeFields.email = updates.email.trim();
      userRec.email = updates.email.trim().toLowerCase();
    }
    if (typeof updates.phone === 'string') {
      safeFields.phone = updates.phone.trim() ? normalizePhoneNumber(updates.phone) : '';
    }
    if (typeof updates.smsOptIn === 'boolean') safeFields.smsOptIn = updates.smsOptIn;
    if (typeof updates.location === 'string') safeFields.location = updates.location.trim();
    if (typeof updates.notificationsEnabled === 'boolean') safeFields.notificationsEnabled = updates.notificationsEnabled;
    if (typeof updates.timezone === 'string') safeFields.timezone = updates.timezone;
    if (typeof updates.registeredDoctorId === 'string') safeFields.registeredDoctorId = updates.registeredDoctorId;
    if (typeof updates.registeredDoctorName === 'string') safeFields.registeredDoctorName = updates.registeredDoctorName;
    if (typeof updates.clinicHours === 'string' && user.role === 'doctor') safeFields.clinicHours = updates.clinicHours;
    if (Array.isArray(updates.dependents)) {
      const cleanedDependents: DependentProfile[] = [];
      for (const raw of updates.dependents.slice(0, 20)) {
        if (!raw || typeof raw !== 'object') continue;
        const depName = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
        if (!depName) continue;
        const relationship =
          typeof raw.relationship === 'string' && raw.relationship.trim()
            ? raw.relationship.trim().slice(0, 40)
            : 'Family Member';
        const dateOfBirth =
          typeof raw.dateOfBirth === 'string' && raw.dateOfBirth.trim()
            ? raw.dateOfBirth.trim().slice(0, 20)
            : undefined;
        cleanedDependents.push({
          id:
            typeof raw.id === 'string' && raw.id.trim()
              ? raw.id.trim().slice(0, 64)
              : `dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: depName,
          relationship,
          ...(dateOfBirth ? { dateOfBirth } : {}),
        });
      }
      safeFields.dependents = cleanedDependents;
    }

    if (user.role === 'patient' && ('preferredClinicId' in updates || 'clinicId' in updates)) {
      const incomingClinicId = updates.preferredClinicId ?? updates.clinicId;
      if (incomingClinicId === null || incomingClinicId === '') {
        safeFields.preferredClinicId = undefined;
        safeFields.preferredClinicName = undefined;
        safeFields.clinicId = undefined;
        safeFields.clinicName = undefined;
      } else if (typeof incomingClinicId === 'string') {
        const matchedClinic = db.clinics.find((c) => c.id === incomingClinicId);
        if (matchedClinic) {
          safeFields.preferredClinicId = matchedClinic.id;
          safeFields.preferredClinicName = matchedClinic.name;
          safeFields.clinicId = matchedClinic.id;
          safeFields.clinicName = matchedClinic.name;
          if (!userRec.profile.location && !safeFields.location) {
            safeFields.location = matchedClinic.city;
          }
        }
      }
    }

    userRec.profile = { ...userRec.profile, ...safeFields };
    saveDatabase(db);
    res.json({ user: userRec.profile });
  });

  const normalizeClinicQueryText = (input: string): string => {
    return input
      .toLowerCase()
      .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, ' ')
      .replace(/\bave\b/g, 'avenue')
      .replace(/\bst\b/g, 'street')
      .replace(/\brd\b/g, 'road')
      .replace(/\bblvd\b/g, 'boulevard')
      .replace(/\bdr\b/g, 'drive')
      .replace(/\bln\b/g, 'lane')
      .replace(/\bw\b/g, 'west')
      .replace(/\be\b/g, 'east')
      .replace(/\bn\b/g, 'north')
      .replace(/\bs\b/g, 'south')
      .replace(/\s+/g, ' ')
      .trim();
  };

  interface RawGooglePlace {
    id?: string;
    displayName?: { text?: string; languageCode?: string };
    formattedAddress?: string;
    shortFormattedAddress?: string;
    addressComponents?: Array<{
      longText?: string;
      shortText?: string;
      types?: string[];
    }>;
    location?: { latitude?: number; longitude?: number };
    nationalPhoneNumber?: string;
    internationalPhoneNumber?: string;
    regularOpeningHours?: { weekdayDescriptions?: string[] };
    primaryType?: string;
    primaryTypeDisplayName?: { text?: string };
    businessStatus?: string;
    googleMapsUri?: string;
  }

  class MapsQuotaError extends Error {
    statusCode: number;
    constructor(message: string, statusCode = 429) {
      super(message);
      this.statusCode = statusCode;
    }
  }

  const extractCityFromPlace = (place: RawGooglePlace): string => {
    const comps = place.addressComponents || [];
    const locality = comps.find((c) => c.types?.includes('locality'))?.longText;
    const sublocality = comps.find((c) => c.types?.includes('sublocality_level_1'))?.longText;
    const region = comps.find((c) => c.types?.includes('administrative_area_level_1'))?.shortText;
    const cityName = locality || sublocality || '';
    if (cityName && region) return `${cityName}, ${region}`;
    if (cityName) return cityName;
    const parts = (place.formattedAddress || '').split(',').map((s) => s.trim());
    if (parts.length >= 2) return parts[1];
    return '';
  };

  const mapPlaceToProfile = (place: RawGooglePlace) => {
    const phone = place.internationalPhoneNumber || place.nationalPhoneNumber || '';
    const weekdaySummary = place.regularOpeningHours?.weekdayDescriptions?.[0];
    return {
      placeId: place.id || '',
      name: place.displayName?.text || place.shortFormattedAddress || place.formattedAddress || 'Medical Clinic',
      formattedAddress: place.formattedAddress || place.shortFormattedAddress || '',
      shortAddress: place.shortFormattedAddress,
      city: extractCityFromPlace(place),
      phone,
      internationalPhoneNumber: place.internationalPhoneNumber,
      nationalPhoneNumber: place.nationalPhoneNumber,
      hasListedPhone: Boolean(phone && phone.replace(/\D/g, '').length >= 7),
      hours: weekdaySummary ? place.regularOpeningHours?.weekdayDescriptions?.slice(0, 2).join(' · ') : undefined,
      primaryTypeLabel: place.primaryTypeDisplayName?.text || place.primaryType?.replace(/_/g, ' '),
      businessStatus: place.businessStatus,
      googleMapsUri: place.googleMapsUri,
      coordinates:
        typeof place.location?.latitude === 'number' && typeof place.location?.longitude === 'number'
          ? { lat: place.location.latitude, lon: place.location.longitude }
          : undefined,
    };
  };

  const checkGooglePlacesQuotaError = (status: number, bodyText: string) => {
    if (
      status === 429 ||
      bodyText.includes('RESOURCE_EXHAUSTED') ||
      bodyText.includes('OVER_QUERY_LIMIT')
    ) {
      throw new MapsQuotaError('Google Maps Platform quota reached.');
    }
  };

  const googlePlacesAutocomplete = async (
    input: string,
    sessionToken?: string,
    languageCode: string = 'en'
  ) => {
    const apiKey = getGoogleMapsApiKey();
    if (!apiKey || !input.trim()) return [];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          'X-Goog-FieldMask':
            'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types',
        },
        body: JSON.stringify({
          input: input.trim(),
          languageCode: languageCode === 'fr' ? 'fr' : 'en',
          ...(sessionToken ? { sessionToken } : {}),
        }),
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        checkGooglePlacesQuotaError(response.status, errText);
        return [];
      }
      const data = (await response.json()) as {
        suggestions?: Array<{
          placePrediction?: {
            placeId?: string;
            text?: { text?: string };
            structuredFormat?: {
              mainText?: { text?: string };
              secondaryText?: { text?: string };
            };
            types?: string[];
          };
        }>;
      };
      return (data.suggestions || [])
        .map((s) => s.placePrediction)
        .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
        .map((p) => ({
          placeId: p.placeId!,
          description: p.text?.text || '',
          mainText: p.structuredFormat?.mainText?.text || p.text?.text || '',
          secondaryText: p.structuredFormat?.secondaryText?.text || '',
          types: p.types || [],
        }));
    } finally {
      clearTimeout(timeout);
    }
  };

  const googlePlacesTextSearch = async (textQuery: string, languageCode: string = 'en') => {
    const apiKey = getGoogleMapsApiKey();
    if (!apiKey || !textQuery.trim()) return [];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.addressComponents,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber,places.regularOpeningHours,places.primaryType,places.primaryTypeDisplayName,places.businessStatus,places.googleMapsUri',
        },
        body: JSON.stringify({
          textQuery: textQuery.trim(),
          maxResultCount: 6,
          languageCode: languageCode === 'fr' ? 'fr' : 'en',
        }),
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        checkGooglePlacesQuotaError(response.status, errText);
        return [];
      }
      const data = (await response.json()) as { places?: RawGooglePlace[] };
      return (data.places || []).map(mapPlaceToProfile).filter((p) => Boolean(p.placeId));
    } finally {
      clearTimeout(timeout);
    }
  };

  const googlePlaceDetails = async (
    placeId: string,
    sessionToken?: string,
    languageCode: string = 'en'
  ) => {
    const apiKey = getGoogleMapsApiKey();
    if (!apiKey || !placeId.trim()) return null;
    const cleanPlaceId = placeId.replace(/^places\//, '').trim();
    const qs = new URLSearchParams({
      languageCode: languageCode === 'fr' ? 'fr' : 'en',
    });
    if (sessionToken) qs.set('sessionToken', sessionToken);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanPlaceId)}?${qs.toString()}`,
        {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'X-Goog-Api-Key': apiKey,
            'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
            'X-Goog-FieldMask':
              'id,displayName,formattedAddress,shortFormattedAddress,addressComponents,location,nationalPhoneNumber,internationalPhoneNumber,regularOpeningHours,primaryType,primaryTypeDisplayName,businessStatus,googleMapsUri',
          },
        }
      );
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        checkGooglePlacesQuotaError(response.status, errText);
        return null;
      }
      const data = (await response.json()) as RawGooglePlace;
      return mapPlaceToProfile(data);
    } finally {
      clearTimeout(timeout);
    }
  };

  const matchPlaceToClinicFlow = (
    place: ReturnType<typeof mapPlaceToProfile>
  ): ClinicFacility | undefined => {
    const byPlaceId = db.clinics.find(
      (c) => c.googlePlaceId && place.placeId && c.googlePlaceId === place.placeId
    );
    if (byPlaceId) return byPlaceId;

    const placePhoneDigits = place.phone ? normalizePhoneNumber(place.phone).replace(/\D/g, '') : '';
    if (placePhoneDigits.length >= 10) {
      const byPhone = db.clinics.find((c) => {
        const cDigits = c.phone ? normalizePhoneNumber(c.phone).replace(/\D/g, '') : '';
        return cDigits.length >= 10 && cDigits.slice(-10) === placePhoneDigits.slice(-10);
      });
      if (byPhone) return byPhone;
    }

    const normPlaceAddr = normalizeClinicQueryText(place.formattedAddress || place.shortAddress || '');
    const streetMatch = normPlaceAddr.match(/^(\d+\s+[a-z0-9]+(?:\s+[a-z0-9]+)?)/);
    if (streetMatch) {
      const streetPrefix = streetMatch[1];
      const byAddress = db.clinics.find((c) =>
        normalizeClinicQueryText(`${c.address} ${c.city}`).includes(streetPrefix)
      );
      if (byAddress) return byAddress;
    }
    return undefined;
  };

  // Real Address Verification (Google Maps Places API New primary, OpenStreetMap Nominatim fallback)
  app.post('/api/address/verify', async (req, res) => {
    const { address, city, placeId } = req.body || {};
    const rawAddr = String(address || '').trim();
    const rawCity = String(city || '').trim();
    const rawPlaceId = String(placeId || '').trim();

    if (!rawPlaceId && rawAddr.length < 5) {
      res.status(400).json({
        verified: false,
        error: 'Please enter a full street address (at least 5 characters) to verify.',
      });
      return;
    }

    const query = [rawAddr, rawCity].filter(Boolean).join(', ');
    if (getGoogleMapsApiKey()) {
      try {
        const place = rawPlaceId
          ? await googlePlaceDetails(rawPlaceId)
          : (await googlePlacesTextSearch(query))[0] || null;
        if (place) {
          res.json({
            verified: true,
            provider: 'Google Maps Places API',
            placeId: place.placeId,
            normalizedAddress: place.formattedAddress || query,
            coordinates: place.coordinates,
            hasListedPhone: place.hasListedPhone,
            phone: place.phone,
            note: place.hasListedPhone
              ? 'Street address and publicly listed phone number verified via Google Maps.'
              : 'Street address located via Google Maps (no publicly listed clinic phone number found).',
          });
          return;
        }
      } catch (err) {
        if (err instanceof MapsQuotaError) {
          res.status(429).json({
            verified: false,
            quotaExceeded: true,
            error: 'Google Maps Platform quota reached.',
          });
          return;
        }
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const geoRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(query)}`,
        {
          headers: { 'User-Agent': 'ClinicFlowLite/1.0 (clinic-booking-address-check)' },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (geoRes.ok) {
        const items = (await geoRes.json()) as {
          display_name?: string;
          lat?: string;
          lon?: string;
          type?: string;
        }[];
        if (Array.isArray(items) && items.length > 0) {
          const hit = items[0];
          res.json({
            verified: true,
            provider: 'OpenStreetMap Nominatim',
            normalizedAddress: hit.display_name || query,
            coordinates:
              hit.lat && hit.lon ? { lat: parseFloat(hit.lat), lon: parseFloat(hit.lon) } : undefined,
            note:
              'Street address located via geocoding. Note: address verification confirms the street address exists and does not prove legal clinic ownership.',
          });
          return;
        }
        res.json({
          verified: false,
          provider: 'OpenStreetMap Nominatim',
          note: 'No exact street match returned by geocoder. Double-check street number, city, and postal code.',
        });
        return;
      }
    } catch {
      // Network timeout or offline
    }

    const hasStreetFormat = /\d+\s+[A-Za-z]+/.test(rawAddr);
    res.json({
      verified: false,
      provider: 'Format Check (Offline Fallback)',
      note: hasStreetFormat
        ? 'Address format looks valid, but live map geocoding could not be reached right now.'
        : 'Include a street number and street name (e.g., "210 University Ave").',
    });
  });

  // Google Maps Places Autocomplete Proxy
  app.get('/api/maps/autocomplete', async (req, res) => {
    const input = String(req.query.q || '').trim();
    const sessionToken = typeof req.query.sessionToken === 'string' ? req.query.sessionToken : undefined;
    const lang = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : 'en';
    if (input.length < 2) {
      res.json({ predictions: [], mapsConfigured: Boolean(getGoogleMapsApiKey()) });
      return;
    }
    try {
      const predictions = await googlePlacesAutocomplete(input, sessionToken, lang);
      res.json({
        predictions,
        mapsConfigured: Boolean(getGoogleMapsApiKey()),
      });
    } catch (err) {
      if (err instanceof MapsQuotaError) {
        res.status(429).json({
          quotaExceeded: true,
          error: err.message,
        });
        return;
      }
      res.json({ predictions: [], mapsConfigured: Boolean(getGoogleMapsApiKey()) });
    }
  });

  // Google Maps Place Details Proxy (enriched with ClinicFlow registration check)
  app.get('/api/maps/place-details', async (req, res) => {
    const placeId = String(req.query.placeId || '').trim();
    const sessionToken = typeof req.query.sessionToken === 'string' ? req.query.sessionToken : undefined;
    const lang = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : 'en';
    if (!placeId) {
      res.status(400).json({ error: 'placeId is required.' });
      return;
    }
    if (!getGoogleMapsApiKey()) {
      res.status(503).json({
        error: 'Google Maps API key is not configured on the server.',
        mapsConfigured: false,
      });
      return;
    }
    try {
      const place = await googlePlaceDetails(placeId, sessionToken, lang);
      if (!place) {
        res.status(404).json({ error: 'Place not found on Google Maps.' });
        return;
      }
      const matchedClinic = matchPlaceToClinicFlow(place);
      const cfg = matchedClinic ? getClinicConfig(db, matchedClinic.id) : undefined;
      res.json({
        item: {
          key: matchedClinic ? `cf:${matchedClinic.id}` : `gmp:${place.placeId}`,
          registeredWithClinicFlow: Boolean(matchedClinic),
          clinic: matchedClinic
            ? {
                ...matchedClinic,
                clinicLogo: cfg?.clinicLogo || matchedClinic.clinicLogo,
                clinicBrandName: cfg?.clinicBrandName,
                bookingOpen: cfg?.bookingOpen,
              }
            : undefined,
          googlePlace: place,
        },
      });
    } catch (err) {
      if (err instanceof MapsQuotaError) {
        res.status(429).json({
          quotaExceeded: true,
          error: err.message,
        });
        return;
      }
      res.status(502).json({ error: 'Could not retrieve place details from Google Maps.' });
    }
  });

  // Unified Clinic Search: Combines ClinicFlow Directory + Google Maps Places API (New)
  app.get('/api/maps/clinic-search', async (req, res) => {
    const rawQuery = String(req.query.q || '').trim();
    const lang = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : 'en';
    const mapsConfigured = Boolean(getGoogleMapsApiKey());

    if (!rawQuery) {
      res.json({
        query: '',
        mapsConfigured,
        results: db.clinics.map((clinic) => {
          const cfg = getClinicConfig(db, clinic.id);
          return {
            key: `cf:${clinic.id}`,
            registeredWithClinicFlow: true,
            clinic: {
              ...clinic,
              clinicLogo: cfg.clinicLogo || clinic.clinicLogo,
              clinicBrandName: cfg.clinicBrandName,
              bookingOpen: cfg.bookingOpen,
            },
          };
        }),
      });
      return;
    }

    const normalizedQuery = normalizeClinicQueryText(rawQuery);
    const tokens = normalizedQuery.split(' ').filter(Boolean);
    const localClinics = db.clinics.filter((clinic) => {
      const cfg = getClinicConfig(db, clinic.id);
      const haystack = normalizeClinicQueryText(
        [
          clinic.name,
          cfg.clinicBrandName || '',
          clinic.address,
          clinic.city,
          clinic.phone,
          ...(clinic.specialties || []),
        ].join(' ')
      );
      return tokens.every((tok) => haystack.includes(tok));
    });

    let googlePlaces: ReturnType<typeof mapPlaceToProfile>[] = [];
    if (mapsConfigured && rawQuery.length >= 2) {
      try {
        googlePlaces = await googlePlacesTextSearch(rawQuery, lang);
      } catch (err) {
        if (err instanceof MapsQuotaError) {
          res.status(429).json({
            quotaExceeded: true,
            error: err.message,
          });
          return;
        }
      }
    }

    const seenClinicIds = new Set<string>();
    const results: Array<{
      key: string;
      registeredWithClinicFlow: boolean;
      clinic?: ClinicFacility & { clinicBrandName?: string; bookingOpen?: boolean };
      googlePlace?: ReturnType<typeof mapPlaceToProfile>;
    }> = [];

    // 1. Registered ClinicFlow clinics matching locally
    for (const clinic of localClinics) {
      seenClinicIds.add(clinic.id);
      const cfg = getClinicConfig(db, clinic.id);
      const matchingPlace = googlePlaces.find((p) => matchPlaceToClinicFlow(p)?.id === clinic.id);
      results.push({
        key: `cf:${clinic.id}`,
        registeredWithClinicFlow: true,
        clinic: {
          ...clinic,
          clinicLogo: cfg.clinicLogo || clinic.clinicLogo,
          clinicBrandName: cfg.clinicBrandName,
          bookingOpen: cfg.bookingOpen,
        },
        ...(matchingPlace ? { googlePlace: matchingPlace } : {}),
      });
    }

    // 2. Google Places results (either matching a ClinicFlow clinic not already matched by token, or unregistered)
    for (const place of googlePlaces) {
      const matched = matchPlaceToClinicFlow(place);
      if (matched) {
        if (!seenClinicIds.has(matched.id)) {
          seenClinicIds.add(matched.id);
          const cfg = getClinicConfig(db, matched.id);
          results.push({
            key: `cf:${matched.id}`,
            registeredWithClinicFlow: true,
            clinic: {
              ...matched,
              clinicLogo: cfg.clinicLogo || matched.clinicLogo,
              clinicBrandName: cfg.clinicBrandName,
              bookingOpen: cfg.bookingOpen,
            },
            googlePlace: place,
          });
        }
      } else {
        results.push({
          key: `gmp:${place.placeId}`,
          registeredWithClinicFlow: false,
          googlePlace: place,
        });
      }
    }

    res.json({
      query: rawQuery,
      mapsConfigured,
      results,
    });
  });

  // Clinic Administrator Registration & Secure Phone/Voice/SMS Verification Flow
  app.post('/api/admin-auth/register', (req, res) => {
    const data = req.body || {};
    const fullName = typeof data.fullName === 'string' ? data.fullName.trim().slice(0, 100) : '';
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    const position = typeof data.position === 'string' ? data.position.trim().slice(0, 100) : '';
    const clinicId = typeof data.clinicId === 'string' ? data.clinicId.trim() : '';
    const password = typeof data.password === 'string' ? data.password : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please provide your full name.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid work email address.' });
      return;
    }
    if (position.length < 2) {
      res.status(400).json({ error: 'Please enter your position within the clinic.' });
      return;
    }
    const clinic = db.clinics.find((c) => c.id === clinicId);
    if (!clinic) {
      res.status(400).json({ error: 'Please select a valid clinic from the trusted clinic directory.' });
      return;
    }
    const pwdErr = evaluatePasswordStrengthServer(password);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }

    if (
      db.users.some(
        (u) =>
          Boolean(
            u &&
              u.profile &&
              u.email.toLowerCase() === email.toLowerCase() &&
              u.profile.role === 'admin'
          )
      )
    ) {
      res.status(409).json({
        error: 'An administrator registration or account with this email already exists.',
      });
      return;
    }

    const hasVerifiedPhone = clinicHasTrustedPhone(clinic);
    const officialPhone = hasVerifiedPhone ? normalizePhoneNumber(clinic.phone) : '';
    const initialStage = hasVerifiedPhone ? 'phone-pending' : 'manual-pending';
    const nowIso = new Date().toISOString();

    // CRITICAL: Never grant admin privileges upon registration
    const newUser: UserProfile = {
      id: `admin-app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: fullName,
      email,
      phone: '',
      smsOptIn: false,
      dateOfBirth: '1985-01-01',
      role: 'admin',
      staffTitle: position,
      adminPosition: position,
      adminVerificationStage: initialStage,
      adminClinicLocked: false,
      location: clinic.city,
      clinicId: clinic.id,
      clinicName: clinic.name,
      clinicHours: clinic.hours,
      verificationStatus: 'pending',
      notificationsEnabled: true,
      timezone: typeof data.timezone === 'string' ? data.timezone : 'America/Toronto',
    };

    const { salt, hash } = hashPassword(password);
    db.users.push({
      id: newUser.id,
      email: email.toLowerCase(),
      passwordSalt: salt,
      passwordHash: hash,
      profile: newUser,
    });

    const requestRecord: AdminVerificationRequest = {
      id: `adm-req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: newUser.id,
      fullName,
      email,
      position,
      clinicId: clinic.id,
      clinicName: clinic.name,
      clinicHasVerifiedPhone: hasVerifiedPhone,
      officialPhoneNumber: officialPhone,
      stage: initialStage,
      phoneVerified: false,
      createdAt: nowIso,
    };

    if (!db.adminVerificationRequests) db.adminVerificationRequests = [];
    db.adminVerificationRequests.unshift(requestRecord);

    saveDatabase(db);
    const session = createSessionForUser(db, newUser.id);
    setSessionCookie(req, res, session.token);

    res.status(201).json({
      user: newUser,
      sessionToken: session.token,
      status: buildAdminVerificationStatusPayload(newUser),
    });
  });

  // Register a Brand-New Clinic + Admin Applicant (Strictly Requires Google Maps Listed Public Telephone Number)
  app.post('/api/admin-auth/register-new-clinic', async (req, res) => {
    const data = req.body || {};
    const fullName = typeof data.fullName === 'string' ? data.fullName.trim().slice(0, 100) : '';
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    const position = typeof data.position === 'string' ? data.position.trim().slice(0, 100) : '';
    const password = typeof data.password === 'string' ? data.password : '';
    const placeId = typeof data.placeId === 'string' ? data.placeId.trim() : '';
    const customClinicName = typeof data.clinicName === 'string' ? data.clinicName.trim().slice(0, 120) : '';
    const customHours = typeof data.hours === 'string' ? data.hours.trim().slice(0, 120) : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please provide your full name.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid work email address.' });
      return;
    }
    if (position.length < 2) {
      res.status(400).json({ error: 'Please enter your position within the clinic.' });
      return;
    }
    const pwdErr = evaluatePasswordStrengthServer(password);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }
    if (!placeId) {
      res.status(400).json({
        error: 'Please look up and select the clinic address from Google Maps before signing up a new clinic.',
      });
      return;
    }
    if (!getGoogleMapsApiKey()) {
      res.status(503).json({
        error: 'Google Maps verification is not configured on the server right now.',
      });
      return;
    }
    if (
      db.users.some(
        (u) =>
          Boolean(
            u &&
              u.profile &&
              u.email.toLowerCase() === email &&
              u.profile.role === 'admin'
          )
      )
    ) {
      res.status(409).json({
        error: 'An administrator registration or account with this email already exists.',
      });
      return;
    }

    let place: ReturnType<typeof mapPlaceToProfile> | null = null;
    try {
      place = await googlePlaceDetails(placeId);
    } catch (err) {
      if (err instanceof MapsQuotaError) {
        res.status(429).json({
          quotaExceeded: true,
          error: 'Google Maps Platform quota reached.',
        });
        return;
      }
    }

    if (!place) {
      res.status(404).json({
        error: 'Could not verify that clinic address via Google Maps. Please pick a valid clinic listing.',
      });
      return;
    }

    // Strict rule: new clinic MUST have a publicly listed telephone number on Google Maps
    if (!place.hasListedPhone || !place.phone) {
      res.status(400).json({
        error:
          'This clinic address does not have a publicly listed telephone number on Google Maps. Signing up a new clinic requires a publicly listed clinic phone number.',
      });
      return;
    }

    const alreadyRegistered = matchPlaceToClinicFlow(place);
    if (alreadyRegistered) {
      res.status(409).json({
        error: `${alreadyRegistered.name} is already registered with ClinicFlow. Switch to "Manage Existing Clinic" to apply as an administrator there.`,
      });
      return;
    }

    const officialPhone = normalizePhoneNumber(place.phone);
    const resolvedClinicName = customClinicName || place.name;
    const resolvedCity = place.city || 'Canada';
    const resolvedAddress = place.formattedAddress || place.shortAddress || resolvedCity;
    const resolvedHours = customHours || place.hours || 'Mon to Fri • 8:00 AM – 5:00 PM';
    const nowIso = new Date().toISOString();

    const newClinic: ClinicFacility = {
      id: `clinic-${Date.now()}`,
      name: resolvedClinicName,
      city: resolvedCity,
      address: resolvedAddress,
      phone: officialPhone,
      phoneVerified: true,
      verifiedPhoneSource: 'Google Maps Places Public Listing',
      googlePlaceId: place.placeId,
      adminEmail: email,
      hours: resolvedHours,
      specialties: ['General Practice', 'Urgent Triage'],
      rooms: ['Room 1', 'Room 2'],
      verificationStatus: 'pending-verification',
      addressVerified: true,
      addressVerificationNote: 'Verified via Google Maps Places public listing with listed telephone number',
    };

    db.clinics.push(newClinic);
    db.clinicConfigs[newClinic.id] = {
      ...DEFAULT_SITE_CONFIG,
      clinicBrandName: newClinic.name,
      receptionHours: newClinic.hours,
      features: { ...DEFAULT_SITE_CONFIG.features },
      bookingConfig: {
        ...DEFAULT_SITE_CONFIG.bookingConfig,
        injuryAreas: [...DEFAULT_SITE_CONFIG.bookingConfig.injuryAreas],
        appointmentTypes: [...DEFAULT_SITE_CONFIG.bookingConfig.appointmentTypes],
      },
      theme: { ...DEFAULT_SITE_CONFIG.theme },
    };
    const regNow = new Date();
    db.clinicCalendars[newClinic.id] = buildMonthAvailabilityForSchedule(
      regNow.getFullYear(),
      regNow.getMonth(),
      DEFAULT_CLINIC_SLOTS,
      newClinic.hours
    );
    db.clinicQueues[newClinic.id] = {
      clinicId: newClinic.id,
      items: [],
      scheduleStatus: 'on-time',
      delayMinutes: 0,
      delayNote: '',
      lastUpdatedAt: nowIso,
      activeUpdatesEnabled: true,
    };

    // CRITICAL: Keep verificationStatus = 'pending' until official phone OTP + authority confirmation
    const newUser: UserProfile = {
      id: `admin-app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: fullName,
      email,
      phone: '',
      smsOptIn: false,
      dateOfBirth: '1985-01-01',
      role: 'admin',
      staffTitle: position,
      adminPosition: position,
      adminVerificationStage: 'phone-pending',
      adminClinicLocked: false,
      location: newClinic.city,
      clinicId: newClinic.id,
      clinicName: newClinic.name,
      clinicHours: newClinic.hours,
      verificationStatus: 'pending',
      notificationsEnabled: true,
      timezone: typeof data.timezone === 'string' ? data.timezone : 'America/Toronto',
    };

    const { salt, hash } = hashPassword(password);
    db.users.push({
      id: newUser.id,
      email,
      passwordSalt: salt,
      passwordHash: hash,
      profile: newUser,
    });

    if (!db.adminVerificationRequests) db.adminVerificationRequests = [];
    db.adminVerificationRequests.unshift({
      id: `adm-req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: newUser.id,
      fullName,
      email,
      position,
      clinicId: newClinic.id,
      clinicName: newClinic.name,
      clinicHasVerifiedPhone: true,
      officialPhoneNumber: officialPhone,
      stage: 'phone-pending',
      phoneVerified: false,
      createdAt: nowIso,
    });

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: newClinic.id });

    const session = createSessionForUser(db, newUser.id);
    setSessionCookie(req, res, session.token);

    res.status(201).json({
      user: newUser,
      clinic: newClinic,
      sessionToken: session.token,
      status: buildAdminVerificationStatusPayload(newUser),
    });
  });

  app.get('/api/admin-verification/status', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Clinic administrator applicant session required.' });
      return;
    }
    res.json(buildAdminVerificationStatusPayload(user));
  });

  app.post('/api/admin-verification/send-code', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Clinic administrator session required.' });
      return;
    }

    const userRec = db.users.find((u) => Boolean(u && u.id === user.id));
    const adminReq = (db.adminVerificationRequests || []).find((r) => r.userId === user.id);
    if (!userRec || !adminReq) {
      res.status(404).json({ error: 'Administrator verification request not found.' });
      return;
    }

    if (user.verificationStatus === 'approved' || adminReq.stage === 'approved') {
      res.status(400).json({ error: 'This administrator account is already approved.' });
      return;
    }
    if (adminReq.stage === 'rejected' || user.verificationStatus === 'rejected') {
      res.status(403).json({ error: 'This administrator request was declined.' });
      return;
    }
    if (adminReq.phoneVerified || adminReq.stage === 'authority-pending') {
      res.status(400).json({
        error: 'Official clinic phone verification is already completed. Awaiting authority confirmation.',
      });
      return;
    }

    // Always look up the official phone strictly from the trusted clinic DB (never from req.body!)
    const clinic = db.clinics.find((c) => c.id === adminReq.clinicId);
    if (!clinicHasTrustedPhone(clinic) || !clinic) {
      adminReq.stage = 'manual-pending';
      adminReq.clinicHasVerifiedPhone = false;
      adminReq.officialPhoneNumber = '';
      userRec.profile.adminVerificationStage = 'manual-pending';
      saveDatabase(db);
      res.status(400).json({
        error:
          'This clinic does not have a verified official phone number on file. Please complete the manual verification process.',
        redirectManual: true,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }

    const officialPhone = normalizePhoneNumber(clinic.phone);
    const channel: AdminVerificationChannel = req.body?.channel === 'sms' ? 'sms' : 'call';
    const nowMs = Date.now();

    // 1. 60-second cooldown check
    if (adminReq.lastCodeSentAt) {
      const elapsedMs = nowMs - Date.parse(adminReq.lastCodeSentAt);
      if (elapsedMs >= 0 && elapsedMs < ADMIN_OTP_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((ADMIN_OTP_COOLDOWN_MS - elapsedMs) / 1000);
        res.status(429).json({
          error: `Please wait ${retryAfterSeconds} seconds before requesting another verification ${
            channel === 'call' ? 'call' : 'text message'
          }.`,
          retryAfterSeconds,
          status: buildAdminVerificationStatusPayload(userRec.profile),
        });
        return;
      }
    }

    // 2. Clinic & applicant rolling rate-limits (persisted server-side)
    const oneHourAgo = nowMs - 60 * 60 * 1000;
    const oneDayAgo = nowMs - 24 * 60 * 60 * 1000;
    const clinicDayEntries = (db.clinicPhoneRateLimits || []).filter(
      (e) => e.clinicId === clinic.id && e.createdAtMs > oneDayAgo
    );
    const clinicHourCount = clinicDayEntries.filter((e) => e.createdAtMs > oneHourAgo).length;
    const applicantHourCount = (db.clinicPhoneRateLimits || []).filter(
      (e) => e.userId === user.id && e.createdAtMs > oneHourAgo
    ).length;

    if (applicantHourCount >= APPLICANT_HOURLY_DISPATCH_LIMIT) {
      res.status(429).json({
        error: `Hourly applicant limit reached (${APPLICANT_HOURLY_DISPATCH_LIMIT} verification requests per hour). Please wait before requesting another code.`,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }
    if (clinicHourCount >= CLINIC_HOURLY_DISPATCH_LIMIT || clinicDayEntries.length >= CLINIC_DAILY_DISPATCH_LIMIT) {
      res.status(429).json({
        error: `To prevent unwanted calls to ${clinic.name}, the hourly or daily phone verification limit for this clinic has been reached. Please try again later or contact ClinicFlow support.`,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }

    // 3. Honest provider credential check before generating an OTP challenge
    if (channel === 'call' && !isTwilioVoiceConfigured()) {
      res.status(503).json({
        configured: false,
        provider: 'Twilio Voice',
        missingFields: getTwilioVoiceMissingFields(),
        error: `Automated voice verification calls cannot be placed until server-side Twilio Voice credentials are configured (${getTwilioVoiceMissingFields().join(', ')}).`,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }
    if (channel === 'sms' && !isSmsConfigured()) {
      res.status(503).json({
        configured: false,
        provider: 'SMS',
        missingFields: getTwilioMissingFields(),
        error: `Verification text messages cannot be sent until server-side Twilio SMS or Textbelt credentials are configured.`,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }

    // 4. Generate cryptographically secure 6-digit code & hash on backend (single-use, 5-min TTL)
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const { salt: codeSalt, hash: codeHash } = hashPassword(otpCode);
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ADMIN_OTP_TTL_MS).toISOString();

    // Record dispatch attempt in persistent rate limiter before contacting carrier
    if (!db.clinicPhoneRateLimits) db.clinicPhoneRateLimits = [];
    db.clinicPhoneRateLimits.unshift({
      id: `rl-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      clinicId: clinic.id,
      userId: user.id,
      channel,
      createdAtMs: nowMs,
    });
    // Prune entries older than 48h
    const twoDaysAgo = nowMs - 48 * 60 * 60 * 1000;
    db.clinicPhoneRateLimits = db.clinicPhoneRateLimits.filter((e) => e.createdAtMs > twoDaysAgo);
    adminReq.lastCodeSentAt = nowIso;

    // 5. Place real call or send real SMS
    const delivery =
      channel === 'call'
        ? await placeVerificationCallViaTwilio({
            to: officialPhone,
            clinicName: clinic.name,
            code: otpCode,
          })
        : await sendVerificationSmsDirect({
            to: officialPhone,
            clinicName: clinic.name,
            code: otpCode,
          });

    if (!delivery.sent) {
      saveDatabase(db);
      res.status(delivery.configured ? 502 : 503).json({
        configured: delivery.configured,
        provider: delivery.provider,
        error: delivery.detail,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }

    // Invalidate all prior active challenges for this applicant + clinic
    if (!db.adminPhoneOtpChallenges) db.adminPhoneOtpChallenges = [];
    db.adminPhoneOtpChallenges = db.adminPhoneOtpChallenges
      .map((c) =>
        c.userId === user.id && c.clinicId === clinic.id && !c.used && !c.invalidated
          ? { ...c, invalidated: true }
          : c
      )
      .slice(0, 299);

    db.adminPhoneOtpChallenges.unshift({
      id: `otp-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      requestId: adminReq.id,
      userId: user.id,
      clinicId: clinic.id,
      channel,
      destinationPhone: officialPhone,
      codeSalt,
      codeHash,
      createdAt: nowIso,
      expiresAt,
      attempts: 0,
      maxAttempts: ADMIN_OTP_MAX_ATTEMPTS,
      used: false,
      invalidated: false,
    });

    saveDatabase(db);
    res.json({
      ok: true,
      channel,
      provider: delivery.provider,
      detail: delivery.detail,
      status: buildAdminVerificationStatusPayload(userRec.profile),
    });
  });

  app.post('/api/admin-verification/verify-code', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Clinic administrator session required.' });
      return;
    }

    const rawCode = String(req.body?.code || '').trim().toUpperCase();
    const isNumericOtp = /^\d{6}$/.test(rawCode);
    const isDemoCode = isDemoPhoneVerificationCode(rawCode);
    if (!isNumericOtp && !isDemoCode) {
      res.status(400).json({ error: 'Please enter a valid 6-character verification code.' });
      return;
    }

    const userRec = db.users.find((u) => Boolean(u && u.id === user.id));
    const adminReq = (db.adminVerificationRequests || []).find((r) => r.userId === user.id);
    if (!userRec || !adminReq) {
      res.status(404).json({ error: 'Administrator verification request not found.' });
      return;
    }
    if (adminReq.clinicId !== user.clinicId) {
      res.status(403).json({ error: 'Verification request does not match your assigned clinic.' });
      return;
    }
    if (adminReq.phoneVerified || adminReq.stage === 'authority-pending') {
      res.json({
        ok: true,
        alreadyVerified: true,
        status: buildAdminVerificationStatusPayload(userRec.profile),
      });
      return;
    }
    if (adminReq.stage !== 'phone-pending') {
      res.status(400).json({ error: 'Phone OTP verification is not active for your current stage.' });
      return;
    }

    const challenge = (db.adminPhoneOtpChallenges || []).find(
      (c) =>
        c.userId === user.id &&
        c.clinicId === adminReq.clinicId &&
        c.requestId === adminReq.id &&
        !c.used &&
        !c.invalidated
    );

    const nowMs = Date.now();
    if (!isDemoCode) {
      if (!challenge) {
        res.status(400).json({
          error: 'No active verification code found. Please request a verification call or text message.',
          status: buildAdminVerificationStatusPayload(userRec.profile),
        });
        return;
      }

      if (nowMs > Date.parse(challenge.expiresAt)) {
        challenge.invalidated = true;
        saveDatabase(db);
        res.status(400).json({
          error: 'Verification code expired (5-minute limit). Please request a new verification code.',
          expired: true,
          status: buildAdminVerificationStatusPayload(userRec.profile),
        });
        return;
      }

      if (challenge.attempts >= challenge.maxAttempts) {
        challenge.invalidated = true;
        saveDatabase(db);
        res.status(429).json({
          error: 'Maximum attempts reached (5 failed attempts). Request a new verification code.',
          lockedOut: true,
          status: buildAdminVerificationStatusPayload(userRec.profile),
        });
        return;
      }

      const matches = verifyPassword(rawCode, challenge.codeSalt, challenge.codeHash);
      if (!matches) {
        challenge.attempts += 1;
        const remaining = Math.max(0, challenge.maxAttempts - challenge.attempts);
        if (remaining === 0) {
          challenge.invalidated = true;
        }
        saveDatabase(db);
        res.status(400).json({
          error:
            remaining > 0
              ? `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining for this code.`
              : 'Incorrect verification code. Maximum attempts (5) exceeded — please request a new code.',
          attemptsRemaining: remaining,
          status: buildAdminVerificationStatusPayload(userRec.profile),
        });
        return;
      }
    }

    // Success: Single-use invalidate OTP (if present) and transition to Stage 2 (authority-pending)
    // IMPORTANT: Keep userRec.profile.verificationStatus = 'pending' until authority confirmation!
    const nowIso = new Date(nowMs).toISOString();
    const channelUsed: AdminVerificationChannel = challenge?.channel || 'call';
    if (challenge) {
      challenge.used = true;
      challenge.invalidated = true;
    }
    adminReq.phoneVerified = true;
    adminReq.phoneVerifiedAt = nowIso;
    adminReq.verificationChannelUsed = channelUsed;
    adminReq.stage = 'authority-pending';
    userRec.profile.adminVerificationStage = 'authority-pending';
    userRec.profile.verificationStatus = 'pending';
    saveDatabase(db);

    const clinic = db.clinics.find((c) => c.id === adminReq.clinicId);
    if (clinic?.adminEmail) {
      void dispatchThroughProviders({
        channel: 'email',
        recipientEmail: clinic.adminEmail,
        subject: `ClinicFlow Admin Authority Confirmation Required — ${adminReq.fullName}`,
        message: `${adminReq.fullName} (${adminReq.position}, ${adminReq.email}) verified the official clinic phone line for ${clinic.name} via ${channelUsed.toUpperCase()}. Review and confirm their administrative authority inside the Clinic Admin Console before their account is activated.`,
      });
    }

    broadcastEvent('clinic_updated', { clinicId: adminReq.clinicId });
    res.json({
      ok: true,
      message:
        'Official clinic phone line verified. Awaiting administrative authority confirmation before clinic records can be accessed.',
      status: buildAdminVerificationStatusPayload(userRec.profile),
    });
  });

  app.post('/api/admin-verification/manual-submit', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Clinic administrator session required.' });
      return;
    }

    const userRec = db.users.find((u) => Boolean(u && u.id === user.id));
    const adminReq = (db.adminVerificationRequests || []).find((r) => r.userId === user.id);
    if (!userRec || !adminReq) {
      res.status(404).json({ error: 'Administrator verification request not found.' });
      return;
    }
    if (adminReq.stage !== 'manual-pending') {
      res.status(400).json({ error: 'Manual verification submission is only required for clinics without a verified official phone.' });
      return;
    }

    const manualReason = String(req.body?.manualReason || '').trim().slice(0, 600);
    const manualContactNotes = String(req.body?.manualContactNotes || '').trim().slice(0, 400);
    if (manualReason.length < 10) {
      res.status(400).json({
        error: 'Please provide verification details (clinic registry number, management contact, or authorization notes, at least 10 characters).',
      });
      return;
    }

    adminReq.manualReason = manualReason;
    adminReq.manualContactNotes = manualContactNotes || undefined;
    adminReq.manualSubmittedAt = new Date().toISOString();
    saveDatabase(db);

    const clinic = db.clinics.find((c) => c.id === adminReq.clinicId);
    if (clinic?.adminEmail) {
      void dispatchThroughProviders({
        channel: 'email',
        recipientEmail: clinic.adminEmail,
        subject: `Manual Clinic Admin Verification Submitted — ${adminReq.clinicName}`,
        message: `${adminReq.fullName} (${adminReq.position}, ${adminReq.email}) submitted a manual clinic administrator verification request for ${adminReq.clinicName}. Details: ${manualReason}`,
      });
    }

    broadcastEvent('clinic_updated', { clinicId: adminReq.clinicId });
    res.json({
      ok: true,
      status: buildAdminVerificationStatusPayload(userRec.profile),
    });
  });

  // Approve or Reject Clinic Administrator Authority (Verified Clinic Admin of same clinic OR ClinicFlow Personnel with CLINICFLOW_AUTHORITY_KEY)
  app.post('/api/admin-verifications/:requestId/approve', (req, res) => {
    const caller = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const targetReq = (db.adminVerificationRequests || []).find((r) => r.id === req.params.requestId);
    if (!targetReq) {
      res.status(404).json({ error: 'Administrator verification request not found.' });
      return;
    }

    const providedAuthorityKey = String(
      req.headers['x-authority-key'] || req.body?.authorityKey || ''
    ).trim();

    const callerIsClinicAdmin =
      isApprovedAdminForClinic(caller, targetReq.clinicId) && caller.id !== targetReq.userId;

    let callerIsClinicFlowPersonnel = false;
    if (!callerIsClinicAdmin && providedAuthorityKey) {
      // Rate limit failed authority passphrase attempts per caller
      const nowMs = Date.now();
      const windowStart = nowMs - 15 * 60 * 1000;
      const recentFails = (authorityFailedAttempts.get(caller.id) || []).filter((t) => t > windowStart);
      if (recentFails.length >= 5) {
        res.status(429).json({
          error: 'Too many failed authorization key attempts. Please wait 15 minutes before trying again.',
        });
        return;
      }
      if (verifyAuthorityKeyConstantTime(providedAuthorityKey)) {
        callerIsClinicFlowPersonnel = true;
      } else {
        authorityFailedAttempts.set(caller.id, [...recentFails, nowMs]);
        res.status(403).json({ error: 'Invalid ClinicFlow Personnel authorization key.' });
        return;
      }
    }

    if (!callerIsClinicAdmin && !callerIsClinicFlowPersonnel) {
      res.status(403).json({
        error:
          'Forbidden: Authority confirmation requires either an approved administrator at this clinic or authorized ClinicFlow personnel.',
      });
      return;
    }

    const clinic = db.clinics.find((c) => c.id === targetReq.clinicId);
    const requiresPhoneCheck = clinicHasTrustedPhone(clinic);
    if (requiresPhoneCheck && !targetReq.phoneVerified) {
      res.status(400).json({
        error:
          'Cannot approve yet: applicant has not completed official clinic phone verification.',
      });
      return;
    }
    if (!requiresPhoneCheck && targetReq.stage === 'manual-pending' && !targetReq.manualSubmittedAt && !callerIsClinicFlowPersonnel) {
      res.status(400).json({
        error: 'Applicant must submit manual verification details first.',
      });
      return;
    }

    const applicantRec = db.users.find((u) => Boolean(u && u.id === targetReq.userId));
    if (!applicantRec) {
      res.status(404).json({ error: 'Applicant user account not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reviewerLabel = callerIsClinicFlowPersonnel
      ? 'Authorized ClinicFlow Personnel'
      : `${caller.name} (${caller.email})`;

    targetReq.stage = 'approved';
    targetReq.reviewedBy = reviewerLabel;
    targetReq.reviewedAt = nowIso;

    // Permanently associate admin with the specific clinic ID & activate privileges
    applicantRec.profile.verificationStatus = 'approved';
    applicantRec.profile.adminVerificationStage = 'approved';
    applicantRec.profile.clinicId = targetReq.clinicId;
    applicantRec.profile.clinicName = targetReq.clinicName;
    applicantRec.profile.adminClinicLocked = true;

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: targetReq.clinicId });

    void dispatchThroughProviders({
      channel: 'email',
      recipientEmail: targetReq.email,
      subject: `ClinicFlow Administrator Account Activated — ${targetReq.clinicName}`,
      message: `Your administrator authority for ${targetReq.clinicName} has been confirmed by ${reviewerLabel}. Your ClinicFlow admin console is now active.`,
    });

    res.json({
      ok: true,
      request: targetReq,
      status:
        caller.id === applicantRec.id
          ? buildAdminVerificationStatusPayload(applicantRec.profile)
          : undefined,
    });
  });

  app.post('/api/admin-verifications/:requestId/reject', (req, res) => {
    const caller = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!caller) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const targetReq = (db.adminVerificationRequests || []).find((r) => r.id === req.params.requestId);
    if (!targetReq) {
      res.status(404).json({ error: 'Administrator verification request not found.' });
      return;
    }
    if (!isApprovedAdminForClinic(caller, targetReq.clinicId)) {
      res.status(403).json({ error: 'Forbidden: Approved clinic administrator required.' });
      return;
    }

    targetReq.stage = 'rejected';
    targetReq.reviewedBy = `${caller.name} (${caller.email})`;
    targetReq.reviewedAt = new Date().toISOString();
    targetReq.rejectionReason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : 'Administrative authority could not be confirmed by clinic management.';

    const applicantRec = db.users.find((u) => Boolean(u && u.id === targetReq.userId));
    if (applicantRec) {
      applicantRec.profile.verificationStatus = 'rejected';
      applicantRec.profile.adminVerificationStage = 'rejected';
    }

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: targetReq.clinicId });
    res.json({ ok: true, request: targetReq });
  });

  // Search Clinics by Name or Street Address (returns matching ClinicFlow profiles)
  app.get('/api/clinics/search', (req, res) => {
    const rawQuery = String(req.query.q || '').trim();
    if (!rawQuery) {
      res.json({ query: '', matches: [] });
      return;
    }

    const normalizedQuery = normalizeClinicQueryText(rawQuery);
    const tokens = normalizedQuery.split(' ').filter(Boolean);

    const matches = db.clinics.filter((clinic) => {
      const cfg = getClinicConfig(db, clinic.id);
      const haystack = normalizeClinicQueryText(
        [
          clinic.name,
          cfg.clinicBrandName || '',
          clinic.address,
          clinic.city,
          clinic.phone,
          ...(clinic.specialties || []),
        ].join(' ')
      );
      return tokens.every((tok) => haystack.includes(tok));
    });

    res.json({
      query: rawQuery,
      matches: matches.map((clinic) => {
        const cfg = getClinicConfig(db, clinic.id);
        return {
          ...clinic,
          clinicLogo: cfg.clinicLogo || clinic.clinicLogo,
          clinicBrandName: cfg.clinicBrandName,
          bookingOpen: cfg.bookingOpen,
        };
      }),
    });
  });

  // Create New Clinic Profile (Approved Admin Console — Requires Google Maps Listed Public Phone)
  app.post('/api/clinics', async (req, res) => {
    const caller = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const callerIsApprovedAdmin = isApprovedAdmin(caller);
    const data = req.body || {};
    const placeId = typeof data.placeId === 'string' ? data.placeId.trim() : '';
    const adminEmail = String(data.adminEmail || '').trim().toLowerCase();
    const adminPassword = String(data.adminPassword || '');
    const customHours = String(data.hours || '').trim();

    if (!placeId) {
      res.status(400).json({
        error: 'Please look up and select a clinic address on Google Maps with a publicly listed telephone number.',
      });
      return;
    }
    if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      res.status(400).json({ error: 'A valid clinic admin email is required.' });
      return;
    }
    const pwdErr = evaluatePasswordStrengthServer(adminPassword);
    if (pwdErr) {
      res.status(400).json({ error: pwdErr });
      return;
    }
    if (db.users.some((u) => Boolean(u && u.email.toLowerCase() === adminEmail))) {
      res.status(409).json({ error: 'That admin email is already registered.' });
      return;
    }

    if (!getGoogleMapsApiKey()) {
      res.status(503).json({ error: 'Google Maps verification is not configured on the server.' });
      return;
    }

    let place: ReturnType<typeof mapPlaceToProfile> | null = null;
    try {
      place = await googlePlaceDetails(placeId);
    } catch (err) {
      if (err instanceof MapsQuotaError) {
        res.status(429).json({ quotaExceeded: true, error: 'Google Maps Platform quota reached.' });
        return;
      }
    }

    if (!place) {
      res.status(404).json({ error: 'Could not verify that clinic address via Google Maps.' });
      return;
    }
    if (!place.hasListedPhone || !place.phone) {
      res.status(400).json({
        error:
          'This clinic address does not have a publicly listed telephone number on Google Maps. Signing up a new clinic requires a publicly listed clinic phone number.',
      });
      return;
    }
    const existingClinic = matchPlaceToClinicFlow(place);
    if (existingClinic) {
      res.status(409).json({ error: `${existingClinic.name} is already registered with ClinicFlow.` });
      return;
    }

    const name = String(data.name || '').trim() || place.name;
    const city = String(data.city || '').trim() || place.city || 'Canada';
    const address = place.formattedAddress || place.shortAddress || String(data.address || '').trim() || `${city} Clinic Center`;
    const phone = normalizePhoneNumber(place.phone);
    const hours = customHours || place.hours || 'Mon to Fri • 8:00 AM – 5:00 PM';

    const newClinic: ClinicFacility = {
      id: `clinic-${Date.now()}`,
      name,
      city,
      address,
      phone,
      phoneVerified: true,
      verifiedPhoneSource: 'Google Maps Places Public Listing',
      googlePlaceId: place.placeId,
      adminEmail,
      hours,
      specialties: Array.isArray(data.specialties) && data.specialties.length > 0 ? data.specialties : ['General Practice', 'Urgent Triage'],
      rooms: Array.isArray(data.rooms) && data.rooms.length > 0 ? data.rooms : ['Room 1', 'Room 2'],
      verificationStatus: 'pending-verification',
      addressVerified: true,
      addressVerificationNote: 'Verified via Google Maps Places public listing with listed telephone number',
    };

    db.clinics.push(newClinic);
    db.clinicConfigs[newClinic.id] = {
      ...DEFAULT_SITE_CONFIG,
      clinicBrandName: newClinic.name,
      receptionHours: newClinic.hours,
      features: { ...DEFAULT_SITE_CONFIG.features },
      bookingConfig: {
        ...DEFAULT_SITE_CONFIG.bookingConfig,
        injuryAreas: [...DEFAULT_SITE_CONFIG.bookingConfig.injuryAreas],
        appointmentTypes: [...DEFAULT_SITE_CONFIG.bookingConfig.appointmentTypes],
      },
      theme: { ...DEFAULT_SITE_CONFIG.theme },
    };
    const clinicNow = new Date();
    db.clinicCalendars[newClinic.id] = buildMonthAvailabilityForSchedule(
      clinicNow.getFullYear(),
      clinicNow.getMonth(),
      DEFAULT_CLINIC_SLOTS,
      newClinic.hours
    );
    db.clinicQueues[newClinic.id] = {
      clinicId: newClinic.id,
      items: [],
      scheduleStatus: 'on-time',
      delayMinutes: 0,
      delayNote: '',
      lastUpdatedAt: new Date().toISOString(),
      activeUpdatesEnabled: true,
    };

    // Do not auto-approve newly created unverified clinic admins from unauthenticated requests
    const initialStatus = callerIsApprovedAdmin ? 'approved' : 'pending';
    const initialStage = callerIsApprovedAdmin ? 'approved' : 'phone-pending';

    const adminUser: UserProfile = {
      id: `admin-${Date.now()}`,
      name: `${newClinic.name} Admin`,
      email: adminEmail,
      phone: '',
      smsOptIn: false,
      dateOfBirth: '1985-01-01',
      role: 'admin',
      staffTitle: 'Clinic Administrator',
      adminPosition: 'Clinic Administrator',
      adminVerificationStage: initialStage,
      adminClinicLocked: callerIsApprovedAdmin,
      location: newClinic.city,
      clinicId: newClinic.id,
      clinicName: newClinic.name,
      clinicHours: newClinic.hours,
      verificationStatus: initialStatus,
      notificationsEnabled: true,
      timezone: 'America/Toronto',
    };
    const { salt, hash } = hashPassword(adminPassword);
    db.users.push({
      id: adminUser.id,
      email: adminEmail,
      passwordSalt: salt,
      passwordHash: hash,
      profile: adminUser,
    });

    if (!callerIsApprovedAdmin) {
      if (!db.adminVerificationRequests) db.adminVerificationRequests = [];
      db.adminVerificationRequests.unshift({
        id: `adm-req-${Date.now()}`,
        userId: adminUser.id,
        fullName: adminUser.name,
        email: adminUser.email,
        position: 'Clinic Administrator',
        clinicId: newClinic.id,
        clinicName: newClinic.name,
        clinicHasVerifiedPhone: true,
        officialPhoneNumber: phone,
        stage: 'phone-pending',
        phoneVerified: false,
        createdAt: new Date().toISOString(),
      });
    }

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: newClinic.id });

    if (!caller) {
      const session = createSessionForUser(db, adminUser.id);
      setSessionCookie(req, res, session.token);
      res.status(201).json({ clinic: newClinic, adminUser, sessionToken: session.token });
      return;
    }

    res.status(201).json({ clinic: newClinic, adminUser });
  });

  // Update Clinic Details (Strict Clinic Isolation & Approved Admin Required)
  app.patch('/api/clinics/:clinicId', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const { clinicId } = req.params;
    if (!isApprovedAdminForClinic(user, clinicId)) {
      res.status(403).json({
        error: 'Forbidden: Only an approved administrator assigned to this clinic can update its details.',
      });
      return;
    }
    const idx = db.clinics.findIndex((c) => c.id === clinicId);
    if (idx === -1) {
      res.status(404).json({ error: 'Clinic not found.' });
      return;
    }
    const updates = req.body || {};
    if (typeof updates.clinicLogo === 'string' && updates.clinicLogo.length > 2_800_000) {
      res.status(400).json({ error: 'Logo file is too large. Please upload an image under 2 MB.' });
      return;
    }

    // Note: official phoneVerified & verifiedPhoneSource remain trusted-registry controlled
    db.clinics[idx] = {
      ...db.clinics[idx],
      ...(typeof updates.name === 'string' && updates.name.trim() ? { name: updates.name.trim() } : {}),
      ...(typeof updates.city === 'string' && updates.city.trim() ? { city: updates.city.trim() } : {}),
      ...(typeof updates.address === 'string' && updates.address.trim() ? { address: updates.address.trim() } : {}),
      ...(typeof updates.phone === 'string' && !db.clinics[idx].phoneVerified
        ? { phone: updates.phone.trim() }
        : {}),
      ...(typeof updates.hours === 'string' ? { hours: updates.hours.trim() } : {}),
      ...(typeof updates.clinicLogo === 'string' ? { clinicLogo: updates.clinicLogo } : {}),
      ...(typeof updates.addressVerified === 'boolean' ? { addressVerified: updates.addressVerified } : {}),
      ...(typeof updates.addressVerificationNote === 'string' ? { addressVerificationNote: updates.addressVerificationNote } : {}),
      ...(updates.verificationStatus === 'verified-public' || updates.verificationStatus === 'pending-verification'
        ? { verificationStatus: updates.verificationStatus }
        : {}),
      ...(updates.verifiedCoordinates ? { verifiedCoordinates: updates.verifiedCoordinates } : {}),
    };

    if (typeof updates.clinicLogo === 'string' || (typeof updates.hours === 'string' && updates.hours.trim())) {
      const cfg = getClinicConfig(db, clinicId);
      if (typeof updates.clinicLogo === 'string') cfg.clinicLogo = updates.clinicLogo;
      if (typeof updates.hours === 'string' && updates.hours.trim()) {
        cfg.receptionHours = db.clinics[idx].hours;
        syncClinicCalendarForHoursChange(db, clinicId, db.clinics[idx].hours);
      }
      db.clinicConfigs[clinicId] = cfg;
    }

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId });
    res.json({ clinic: db.clinics[idx], config: getClinicConfig(db, clinicId) });
  });

  // Update Clinic Configuration (Theme, Logo, Features, Booking Form Rules) — Approved Admin Only
  app.put('/api/clinics/:clinicId/config', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const { clinicId } = req.params;
    if (!isApprovedAdminForClinic(user, clinicId)) {
      res.status(403).json({
        error: 'Forbidden: Verified and approved clinic administrator access is required for this clinic.',
      });
      return;
    }

    const payload = req.body || {};
    const current = getClinicConfig(db, clinicId);

    if (typeof payload.clinicLogo === 'string' && payload.clinicLogo.length > 2_800_000) {
      res.status(400).json({ error: 'Uploaded clinic logo exceeds 2 MB size limit.' });
      return;
    }

    // Privacy-by-design check on custom booking reason dropdown options
    const blockedTerms = ['social security', 'ssn', 'sin number', 'credit card', 'full medical history', 'medication history'];
    if (Array.isArray(payload.bookingConfig?.injuryAreas)) {
      const unsafe = payload.bookingConfig.injuryAreas.find((opt: string) =>
        blockedTerms.some((term) => String(opt).toLowerCase().includes(term))
      );
      if (unsafe) {
        res.status(400).json({
          error: `Privacy guard: "${unsafe}" collects overly sensitive personal or medical history data not permitted in ClinicFlow Lite booking intake.`,
        });
        return;
      }
    }

    const nextMaxWords = payload.bookingConfig?.maxReasonWords
      ? Math.max(5, Math.min(100, Number(payload.bookingConfig.maxReasonWords) || 30))
      : current.bookingConfig.maxReasonWords;

    const updated: SiteConfig = {
      ...current,
      ...(typeof payload.clinicBrandName === 'string' ? { clinicBrandName: payload.clinicBrandName.trim() || current.clinicBrandName } : {}),
      ...(typeof payload.clinicLogo === 'string' ? { clinicLogo: payload.clinicLogo } : {}),
      ...(typeof payload.heroTitle === 'string' ? { heroTitle: payload.heroTitle } : {}),
      ...(typeof payload.heroSubtitle === 'string' ? { heroSubtitle: payload.heroSubtitle } : {}),
      ...(typeof payload.emergencyPhone === 'string' ? { emergencyPhone: payload.emergencyPhone } : {}),
      ...(typeof payload.receptionStation === 'string' ? { receptionStation: payload.receptionStation } : {}),
      ...(typeof payload.receptionHours === 'string' ? { receptionHours: payload.receptionHours } : {}),
      ...(typeof payload.queueDisclaimer === 'string' ? { queueDisclaimer: payload.queueDisclaimer } : {}),
      ...(typeof payload.privacyNotice === 'string' ? { privacyNotice: payload.privacyNotice } : {}),
      ...(typeof payload.cancellationPolicy === 'string' ? { cancellationPolicy: payload.cancellationPolicy } : {}),
      ...(typeof payload.appointmentDurationMinutes === 'number'
        ? { appointmentDurationMinutes: Math.max(10, Math.min(120, payload.appointmentDurationMinutes)) }
        : {}),
      ...(Array.isArray(payload.availableTimeSlots)
        ? { availableTimeSlots: payload.availableTimeSlots.map((s: string) => String(s).trim()).filter(Boolean) }
        : {}),
      ...(typeof payload.bookingOpen === 'boolean' ? { bookingOpen: payload.bookingOpen } : {}),
      ...(typeof payload.defaultEmailReminderMinutes === 'number'
        ? { defaultEmailReminderMinutes: Math.max(0, payload.defaultEmailReminderMinutes) }
        : {}),
      ...(typeof payload.defaultSmsReminderMinutes === 'number'
        ? { defaultSmsReminderMinutes: Math.max(0, payload.defaultSmsReminderMinutes) }
        : {}),
      features: { ...current.features, ...(payload.features || {}) },
      bookingConfig: {
        ...current.bookingConfig,
        ...(payload.bookingConfig || {}),
        maxReasonWords: nextMaxWords,
      },
      theme: { ...current.theme, ...(payload.theme || {}) },
    };

    db.clinicConfigs[clinicId] = updated;
    const clinicObj = db.clinics.find((c) => c.id === clinicId);
    if (clinicObj && typeof payload.clinicLogo === 'string') {
      clinicObj.clinicLogo = payload.clinicLogo;
    }
    if (clinicObj && typeof payload.receptionHours === 'string' && payload.receptionHours.trim()) {
      clinicObj.hours = payload.receptionHours.trim();
      syncClinicCalendarForHoursChange(db, clinicId, clinicObj.hours);
    }

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId });
    res.json({ config: updated, clinic: clinicObj });
  });

  // Clinic Doctors Roster (Approved Admin of that clinic only)
  app.post('/api/clinics/:clinicId/doctors', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!isApprovedAdminForClinic(user, req.params.clinicId)) {
      res.status(403).json({ error: 'Forbidden: Approved Clinic Admin required for this clinic.' });
      return;
    }
    const clinic = db.clinics.find((c) => c.id === req.params.clinicId);
    if (!clinic) {
      res.status(404).json({ error: 'Clinic not found.' });
      return;
    }
    const { name, specialty, room } = req.body || {};
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: 'Doctor name is required.' });
      return;
    }
    const doc = {
      id: `doc-${Date.now()}`,
      name: String(name).trim(),
      specialty: String(specialty || 'General Practice').trim(),
      clinicId: clinic.id,
      clinicName: clinic.name,
      room: String(room || clinic.rooms[0] || 'Room 1').trim(),
    };
    db.doctors.push(doc);
    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: clinic.id });
    res.status(201).json({ doctor: doc });
  });

  app.delete('/api/clinics/:clinicId/doctors/:doctorId', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!isApprovedAdminForClinic(user, req.params.clinicId)) {
      res.status(403).json({ error: 'Forbidden: Approved Clinic Admin required for this clinic.' });
      return;
    }
    db.doctors = db.doctors.filter(
      (d) => !(d.id === req.params.doctorId && (!d.clinicId || d.clinicId === req.params.clinicId))
    );
    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: req.params.clinicId });
    res.json({ ok: true });
  });

  // Staff Verifications (Strict Clinic Isolation & Approved Admin Only)
  app.post('/api/staff-verifications/:requestId/approve', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || !isApprovedAdmin(user)) {
      res.status(403).json({ error: 'Forbidden: Approved Clinic Admin access required.' });
      return;
    }
    const targetReq = db.staffVerificationRequests.find((r) => r.id === req.params.requestId);
    if (!targetReq) {
      res.status(404).json({ error: 'Verification request not found.' });
      return;
    }
    if (user.clinicId !== targetReq.clinicId) {
      res.status(403).json({ error: 'Forbidden: Cannot review staff requests for a different clinic.' });
      return;
    }

    targetReq.status = 'approved';
    targetReq.reviewedBy = user.name;
    targetReq.reviewedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const staffUser = db.users.find(
      (u) => Boolean(u && (u.id === targetReq.staffUserId || u.email.toLowerCase() === targetReq.staffEmail.toLowerCase()))
    );
    if (staffUser) {
      staffUser.profile.verificationStatus = 'approved';
    }

    if (!db.doctors.some((d) => d.name.toLowerCase() === targetReq.staffName.toLowerCase() && d.clinicId === targetReq.clinicId)) {
      db.doctors.push({
        id: targetReq.staffUserId,
        name: targetReq.staffName,
        specialty: targetReq.specialty,
        clinicId: targetReq.clinicId,
        clinicName: targetReq.clinicName,
        room: targetReq.assignedRoom,
      });
    }

    saveDatabase(db);
    void dispatchThroughProviders({
      channel: 'email',
      recipientEmail: targetReq.staffEmail,
      subject: `ClinicFlow Staff Verification Approved — ${targetReq.clinicName}`,
      message: `Hello ${targetReq.staffName}, your staff credentials (${targetReq.doctorId}) for ${targetReq.clinicName} have been approved by ${user.name}.`,
    });

    broadcastEvent('clinic_updated', { clinicId: targetReq.clinicId });
    res.json({ request: targetReq });
  });

  app.post('/api/staff-verifications/:requestId/reject', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || !isApprovedAdmin(user)) {
      res.status(403).json({ error: 'Forbidden: Approved Clinic Admin access required.' });
      return;
    }
    const targetReq = db.staffVerificationRequests.find((r) => r.id === req.params.requestId);
    if (!targetReq) {
      res.status(404).json({ error: 'Verification request not found.' });
      return;
    }
    if (user.clinicId !== targetReq.clinicId) {
      res.status(403).json({ error: 'Forbidden: Cannot review staff requests for a different clinic.' });
      return;
    }
    targetReq.status = 'rejected';
    targetReq.reviewedBy = user.name;
    targetReq.reviewedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const staffUser = db.users.find(
      (u) => Boolean(u && (u.id === targetReq.staffUserId || u.email.toLowerCase() === targetReq.staffEmail.toLowerCase()))
    );
    if (staffUser) staffUser.profile.verificationStatus = 'rejected';

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId: targetReq.clinicId });
    res.json({ request: targetReq });
  });

  // Appointments: Book (Double-booking lock + backend word limit enforcement + scheduled notifications)
  app.post('/api/appointments', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Please sign in before booking an appointment.' });
      return;
    }

    const body = req.body || {};
    const clinicId = String(body.clinicId || user.clinicId || db.clinics[0].id);
    const clinic = db.clinics.find((c) => c.id === clinicId);
    if (!clinic) {
      res.status(404).json({ error: 'Selected clinic was not found.' });
      return;
    }
    const cfg = getClinicConfig(db, clinic.id);
    if (!cfg.bookingOpen) {
      res.status(403).json({ error: `${clinic.name} currently has online booking paused.` });
      return;
    }

    const date = String(body.date || '').trim();
    const time = String(body.time || '').trim();
    if (!date || !time) {
      res.status(400).json({ error: 'Appointment date and time slot are required.' });
      return;
    }

    // Backend word limit enforcement for "Other" / free-text reason
    const rawOtherText = String(body.otherReasonText || '');
    const maxWords = cfg.bookingConfig.maxReasonWords || 30;
    if (rawOtherText.trim() && countWords(rawOtherText) > maxWords) {
      res.status(400).json({
        error: `Other reason exceeds the clinic limit of ${maxWords} words (${countWords(rawOtherText)} words submitted).`,
      });
      return;
    }

    // Check clinic-level closed day (explicit closed override or outside clinic operating days)
    const cal = db.clinicCalendars[clinic.id] || [];
    const dayEntry = cal.find((d) => d.date === date);
    const effectiveHours = cfg.receptionHours || clinic.hours;
    const isScheduledOpenDay = isDateOpenByClinicHours(date, effectiveHours);
    if (dayEntry && dayEntry.status === 'closed') {
      res.status(409).json({ error: `${clinic.name} is closed on ${date}.` });
      return;
    }

    const isUnassigned = Boolean(body.unassigned || body.doctorId === 'unassigned');
    const doc = isUnassigned
      ? null
      : db.doctors.find((d) => d.id === body.doctorId) || db.doctors[0];

    if (!dayEntry && !isScheduledOpenDay) {
      const hasDoctorOpenOverride =
        !isUnassigned &&
        doc &&
        Boolean(
          db.doctorCalendars?.[clinic.id]?.[doc.id]?.find(
            (d) => d.date === date && d.status !== 'closed' && d.status !== 'unavailable' && d.slots.length > 0
          )
        );
      if (!hasDoctorOpenOverride) {
        res.status(409).json({ error: `${clinic.name} is closed on ${date}.` });
        return;
      }
    }

    // Check per-doctor day availability if a specific doctor is chosen
    if (!isUnassigned && doc) {
      const docAvail = getDoctorDayAvailabilityEntry(db, clinic.id, doc.id, date);
      if (docAvail.closed) {
        res.status(409).json({
          error: `${doc.name} has no open availability on ${date}. Please choose another date or clinician.`,
        });
        return;
      }
    }

    // Double-booking lock scoped per (clinic + date + doctor + normalized slot time)
    const slotKey = normalizeSlotKey(time);
    const conflicting = db.appointments.find((a) => {
      if ((a.clinicId || 'clinic-main') !== clinic.id) return false;
      if (a.date !== date || a.status === 'cancelled') return false;
      if (normalizeSlotKey(a.time) !== slotKey) return false;
      if (!isUnassigned && doc) {
        return a.doctorId === doc.id;
      }
      return a.doctorId === 'unassigned';
    });
    if (conflicting) {
      res.status(409).json({
        error: `${doc ? doc.name + "'s" : 'The'} ${time} time slot on ${date} is already booked. Please choose another open slot.`,
      });
      return;
    }

    const targetEmail = String(body.notificationEmail || user.email || '').trim();
    const consentEmail = body.consentEmail !== false && Boolean(targetEmail);
    const rawPhone = String(body.notificationPhone || '').trim();
    const consentSms = Boolean(body.smsOptIn && rawPhone);
    const targetPhone = consentSms ? normalizePhoneNumber(rawPhone) : undefined;
    const timezone = String(body.timezone || user.timezone || 'America/Toronto');

    const bookedForOther = Boolean(body.bookedForOther);
    const rawPatientName = typeof body.patientName === 'string' ? body.patientName.trim().slice(0, 80) : '';
    if (bookedForOther && rawPatientName.length < 2) {
      res.status(400).json({
        error: "Please enter the attending patient's full name when booking on behalf of someone else.",
      });
      return;
    }
    const resolvedPatientName = bookedForOther ? rawPatientName : rawPatientName || user.name;
    const resolvedRelationship = bookedForOther
      ? String(body.patientRelationship || 'Family Member').trim().slice(0, 40) || 'Family Member'
      : undefined;
    const resolvedPatientDob =
      bookedForOther && typeof body.patientDateOfBirth === 'string' && body.patientDateOfBirth.trim()
        ? body.patientDateOfBirth.trim().slice(0, 20)
        : undefined;

    const newApt: Appointment = {
      id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      patientId: user.id,
      patientName: resolvedPatientName,
      doctorId: isUnassigned ? 'unassigned' : doc!.id,
      doctorName: isUnassigned ? 'Unassigned (Front Desk Matching)' : doc!.name,
      doctorSpecialty: isUnassigned ? 'Staff / Front Desk Assignment' : doc!.specialty,
      clinicId: clinic.id,
      clinicName: clinic.name,
      clinicAddress: clinic.address,
      date,
      dayLabel: formatDayLabel(date),
      time,
      timezone,
      type: String(body.type || cfg.bookingConfig.appointmentTypes[0] || 'General Consultation'),
      injuryAreas: Array.isArray(body.injuryAreas) ? body.injuryAreas : [],
      room: isUnassigned ? 'Front Desk Intake' : doc?.room || 'Room 1',
      status: 'upcoming',
      reason: String(body.reason || '').trim(),
      notificationEmail: targetEmail,
      notificationPhone: targetPhone,
      consentEmail,
      consentSms,
      emailReminderMinutes:
        typeof body.emailReminderMinutes === 'number'
          ? body.emailReminderMinutes
          : cfg.defaultEmailReminderMinutes ?? 10080,
      smsReminderMinutes:
        typeof body.smsReminderMinutes === 'number'
          ? body.smsReminderMinutes
          : cfg.defaultSmsReminderMinutes ?? 120,
      unassigned: isUnassigned,
      intakeStatus: isUnassigned ? 'pending-assignment' : 'none',
      ...(bookedForOther
        ? {
            bookedForOther: true,
            bookedByUserId: user.id,
            bookedByName: user.name,
            patientRelationship: resolvedRelationship,
            ...(resolvedPatientDob ? { patientDateOfBirth: resolvedPatientDob } : {}),
          }
        : {}),
    };

    // Only activate Live Queue automatically when booking is close to the day/time and soon to be called up
    const proximity = getAppointmentProximity(date, time, timezone);
    let autoQueued = false;
    let updatedQueueState = db.clinicQueues[clinic.id];
    if (proximity.isSoonToBeCalled) {
      if (!db.clinicQueues[clinic.id]) {
        db.clinicQueues[clinic.id] = {
          clinicId: clinic.id,
          items: [],
          scheduleStatus: 'on-time',
          delayMinutes: 0,
          delayNote: '',
          lastUpdatedAt: new Date().toISOString(),
          activeUpdatesEnabled: true,
        };
      }
      const qState = db.clinicQueues[clinic.id];
      const alreadyQueued = qState.items.some((q) =>
        q.appointmentId
          ? q.appointmentId === newApt.id
          : q.patientId === user.id && q.patientName === newApt.patientName
      );
      if (!alreadyQueued) {
        const nextPos = qState.items.length + 1;
        qState.items.push({
          id: `q-${Date.now()}`,
          appointmentId: newApt.id,
          patientId: user.id,
          patientName: newApt.patientName,
          position: nextPos,
          estWaitMinutes: nextPos === 1 ? 0 : nextPos * 5 + (qState.delayMinutes || 0),
          assignedDoctor: newApt.doctorName,
          room: newApt.room || 'Room 1',
          status: nextPos === 1 ? 'in-exam' : nextPos === 2 ? 'in-queue' : 'checked-in',
          reasonForVisit: newApt.reason || newApt.type,
          checkedInTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          ...(newApt.bookedForOther
            ? {
                bookedForOther: true,
                bookedByName: newApt.bookedByName,
                patientRelationship: newApt.patientRelationship,
              }
            : {}),
        });
        qState.lastUpdatedAt = new Date().toISOString();
      }
      newApt.status = 'checked-in';
      autoQueued = true;
      updatedQueueState = qState;
    }

    const linkedReferral =
      typeof body.referralId === 'string' && body.referralId.trim()
        ? (db.referrals || []).find((r) => r.id === body.referralId && r.patientId === user.id)
        : undefined;
    if (linkedReferral) {
      newApt.referralId = linkedReferral.id;
      newApt.referredByDoctorId = linkedReferral.fromDoctorId;
      newApt.referredByDoctorName = linkedReferral.fromDoctorName;
      newApt.referralReason = linkedReferral.reason;
      linkedReferral.status = 'scheduled';
      linkedReferral.appointmentId = newApt.id;
      linkedReferral.scheduledDate = newApt.date;
      linkedReferral.scheduledTime = newApt.time;
    }

    db.appointments.unshift(newApt);

    const jobs = await scheduleAndSendAppointmentNotifications(db, newApt, clinic, { eventType: 'booked' });
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: clinic.id, appointmentId: newApt.id });
    if (autoQueued) {
      broadcastEvent('queue_updated', { clinicId: clinic.id });
    }

    res.status(201).json({
      appointment: newApt,
      autoQueued,
      queueState: updatedQueueState ? sanitizeQueueForUser(updatedQueueState, user) : undefined,
      notificationJobs: jobs,
      dispatchLogs: jobs.filter((j) => j.status !== 'pending').map(formatJobToDispatchLog),
    });
  });

  app.patch('/api/appointments/:id/cancel', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const isStaff = isVerifiedStaffOrAdminForClinic(user, apt.clinicId || 'clinic-main');
    if (apt.patientId !== user.id && !isStaff) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    apt.status = 'cancelled';
    const clinicId = apt.clinicId || 'clinic-main';
    const qState = db.clinicQueues[clinicId];
    let removedFromQueue = false;
    const isQueueMatch = (q: QueueItem) =>
      q.appointmentId
        ? q.appointmentId === apt.id
        : apt.bookedForOther
        ? q.patientId === apt.patientId && q.patientName === apt.patientName
        : q.patientId === apt.patientId && !q.bookedForOther;
    if (qState && qState.items.some(isQueueMatch)) {
      qState.items = qState.items
        .filter((q) => !isQueueMatch(q))
        .map((item, idx) => ({
          ...item,
          position: idx + 1,
          estWaitMinutes: idx === 0 ? 0 : idx * 5 + (qState.delayMinutes || 0),
          status: idx === 0 ? 'in-exam' : idx === 1 ? 'in-queue' : 'checked-in',
        }));
      qState.lastUpdatedAt = new Date().toISOString();
      removedFromQueue = true;
    }
    const clinic = db.clinics.find((c) => c.id === clinicId) || db.clinics[0];
    const jobs = await scheduleAndSendAppointmentNotifications(db, apt, clinic, { eventType: 'cancelled' });
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: clinic.id, appointmentId: apt.id });
    if (removedFromQueue) {
      broadcastEvent('queue_updated', { clinicId: clinic.id });
    }

    res.json({
      appointment: apt,
      notificationJobs: jobs,
      queueState: removedFromQueue && qState ? sanitizeQueueForUser(qState, user) : undefined,
    });
  });

  app.patch('/api/appointments/:id/reschedule', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const isStaff = isVerifiedStaffOrAdminForClinic(user, apt.clinicId || 'clinic-main');
    if (apt.patientId !== user.id && !isStaff) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const newDate = String(req.body?.date || '').trim();
    const newTime = String(req.body?.time || '').trim();
    if (!newDate || !newTime) {
      res.status(400).json({ error: 'New date and time are required.' });
      return;
    }

    const slotKey = normalizeSlotKey(newTime);
    const conflict = db.appointments.find(
      (a) =>
        a.id !== apt.id &&
        (a.clinicId || 'clinic-main') === (apt.clinicId || 'clinic-main') &&
        a.date === newDate &&
        a.status !== 'cancelled' &&
        a.doctorId === apt.doctorId &&
        normalizeSlotKey(a.time) === slotKey
    );
    if (conflict) {
      res.status(409).json({ error: `Slot ${newTime} on ${newDate} is already booked for ${apt.doctorName}.` });
      return;
    }

    apt.date = newDate;
    apt.dayLabel = formatDayLabel(newDate);
    apt.time = newTime;
    apt.status = 'upcoming';

    const clinicId = apt.clinicId || 'clinic-main';
    const clinic = db.clinics.find((c) => c.id === clinicId) || db.clinics[0];
    const proximity = getAppointmentProximity(newDate, newTime, apt.timezone || user.timezone);
    const qState = db.clinicQueues[clinicId];
    let queueChanged = false;
    const isQueueMatch = (q: QueueItem) =>
      q.appointmentId
        ? q.appointmentId === apt.id
        : apt.bookedForOther
        ? q.patientId === apt.patientId && q.patientName === apt.patientName
        : q.patientId === apt.patientId && !q.bookedForOther;
    if (qState && qState.items.some(isQueueMatch) && !proximity.isSoonToBeCalled) {
      qState.items = qState.items
        .filter((q) => !isQueueMatch(q))
        .map((item, idx) => ({
          ...item,
          position: idx + 1,
          estWaitMinutes: idx === 0 ? 0 : idx * 5 + (qState.delayMinutes || 0),
          status: idx === 0 ? 'in-exam' : idx === 1 ? 'in-queue' : 'checked-in',
        }));
      qState.lastUpdatedAt = new Date().toISOString();
      queueChanged = true;
    } else if (proximity.isSoonToBeCalled) {
      if (!db.clinicQueues[clinicId]) {
        db.clinicQueues[clinicId] = {
          clinicId,
          items: [],
          scheduleStatus: 'on-time',
          delayMinutes: 0,
          delayNote: '',
          lastUpdatedAt: new Date().toISOString(),
          activeUpdatesEnabled: true,
        };
      }
      const targetQueue = db.clinicQueues[clinicId];
      if (!targetQueue.items.some(isQueueMatch)) {
        const nextPos = targetQueue.items.length + 1;
        targetQueue.items.push({
          id: `q-${Date.now()}`,
          appointmentId: apt.id,
          patientId: apt.patientId,
          patientName: apt.patientName,
          position: nextPos,
          estWaitMinutes: nextPos === 1 ? 0 : nextPos * 5 + (targetQueue.delayMinutes || 0),
          assignedDoctor: apt.doctorName,
          room: apt.room || 'Room 1',
          status: nextPos === 1 ? 'in-exam' : nextPos === 2 ? 'in-queue' : 'checked-in',
          reasonForVisit: apt.reason || apt.type,
          checkedInTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          ...(apt.bookedForOther
            ? {
                bookedForOther: true,
                bookedByName: apt.bookedByName,
                patientRelationship: apt.patientRelationship,
              }
            : {}),
        });
        targetQueue.lastUpdatedAt = new Date().toISOString();
        queueChanged = true;
      }
      apt.status = 'checked-in';
    }

    const jobs = await scheduleAndSendAppointmentNotifications(db, apt, clinic, { eventType: 'rescheduled' });
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: clinic.id, appointmentId: apt.id });
    if (queueChanged) {
      broadcastEvent('queue_updated', { clinicId: clinic.id });
    }

    res.json({ appointment: apt, notificationJobs: jobs });
  });

  app.patch('/api/appointments/:id/status', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.verificationStatus !== 'approved' || (user.role !== 'admin' && user.role !== 'doctor')) {
      res.status(403).json({ error: 'Verified clinic staff or admin access required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (user.clinicId !== (apt.clinicId || 'clinic-main')) {
      res.status(403).json({ error: 'Forbidden: Cannot update appointments outside your clinic.' });
      return;
    }
    const status = req.body?.status;
    if (status) apt.status = status;

    const clinicId = apt.clinicId || 'clinic-main';
    if (status === 'checked-in') {
      const qState = db.clinicQueues[clinicId];
      const alreadyQueued = qState?.items.some((q) =>
        q.appointmentId
          ? q.appointmentId === apt.id
          : apt.bookedForOther
          ? q.patientId === apt.patientId && q.patientName === apt.patientName
          : q.patientId === apt.patientId && !q.bookedForOther
      );
      if (qState && !alreadyQueued) {
        const nextPos = qState.items.length + 1;
        qState.items.push({
          id: `q-${Date.now()}`,
          appointmentId: apt.id,
          patientId: apt.patientId,
          patientName: apt.patientName,
          position: nextPos,
          estWaitMinutes: nextPos * 5 + (qState.delayMinutes || 0),
          assignedDoctor: apt.doctorName,
          room: apt.room || user.assignedRoom || 'Room 1',
          status: nextPos === 1 ? 'in-exam' : 'checked-in',
          reasonForVisit: apt.reason || apt.type,
          checkedInTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          ...(apt.bookedForOther
            ? {
                bookedForOther: true,
                bookedByName: apt.bookedByName,
                patientRelationship: apt.patientRelationship,
              }
            : {}),
        });
        qState.lastUpdatedAt = new Date().toISOString();
      }
    }

    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId, appointmentId: apt.id });
    broadcastEvent('queue_updated', { clinicId });
    res.json({ appointment: apt });
  });

  app.patch('/api/appointments/:id/assign', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.verificationStatus !== 'approved' || (user.role !== 'admin' && user.role !== 'doctor')) {
      res.status(403).json({ error: 'Verified clinic staff or admin access required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (user.clinicId !== (apt.clinicId || 'clinic-main')) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const doc = db.doctors.find((d) => d.id === req.body?.doctorId);
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }
    apt.doctorId = doc.id;
    apt.doctorName = doc.name;
    apt.doctorSpecialty = doc.specialty;
    apt.room = doc.room || apt.room;
    apt.unassigned = false;
    apt.intakeStatus = 'assigned';
    if (req.body?.staffNote) {
      apt.notes = `${apt.notes ? apt.notes + ' · ' : ''}Assigned by ${user.name}: ${String(req.body.staffNote).trim()}`;
    }
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: apt.clinicId, appointmentId: apt.id });
    res.json({ appointment: apt });
  });

  app.patch('/api/appointments/:id/intake-request', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.verificationStatus !== 'approved' || (user.role !== 'admin' && user.role !== 'doctor')) {
      res.status(403).json({ error: 'Verified clinic staff or admin access required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt || user.clinicId !== (apt.clinicId || 'clinic-main')) {
      res.status(403).json({ error: 'Forbidden or not found.' });
      return;
    }
    apt.intakeStatus = 'intake-requested';
    apt.intakeRequestMessage =
      String(req.body?.message || '').trim() ||
      'Front desk would like a brief check-in to match you with the best doctor.';
    apt.intakeRequestedAt = 'Just now';
    apt.intakeRequestedBy = user.name;
    apt.intakeMeetingPreference = String(req.body?.meetingPreference || '15 min before visit / Front Desk Call');
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: apt.clinicId, appointmentId: apt.id });
    res.json({ appointment: apt });
  });

  app.patch('/api/appointments/:id/intake-reply', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt || apt.patientId !== user.id) {
      res.status(403).json({ error: 'Forbidden or not found.' });
      return;
    }
    apt.patientIntakeReply = String(req.body?.details || '').trim();
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: apt.clinicId, appointmentId: apt.id });
    res.json({ appointment: apt });
  });

  // Staff: Book Appointment on Behalf of Patient (with self or another doctor at same clinic)
  app.post('/api/staff/appointments', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.verificationStatus !== 'approved' || (user.role !== 'admin' && user.role !== 'doctor')) {
      res.status(403).json({ error: 'Verified clinic staff or admin access required.' });
      return;
    }

    const body = req.body || {};
    const clinicId = String(body.clinicId || user.clinicId || db.clinics[0].id);
    if (user.clinicId && user.clinicId !== clinicId) {
      res.status(403).json({ error: 'Forbidden: Cannot book appointments for a different clinic.' });
      return;
    }
    const clinic = db.clinics.find((c) => c.id === clinicId);
    if (!clinic) {
      res.status(404).json({ error: 'Clinic not found.' });
      return;
    }

    const doc = db.doctors.find((d) => d.id === body.doctorId && (!d.clinicId || d.clinicId === clinic.id));
    if (!doc) {
      res.status(404).json({ error: 'Selected clinician was not found at this clinic.' });
      return;
    }

    const date = String(body.date || '').trim();
    const time = String(body.time || '').trim();
    if (!date || !time) {
      res.status(400).json({ error: 'Date and time slot are required.' });
      return;
    }

    const docAvail = getDoctorDayAvailabilityEntry(db, clinic.id, doc.id, date);
    if (docAvail.closed) {
      res.status(409).json({ error: `${doc.name} is unavailable or closed on ${date}.` });
      return;
    }

    const slotKey = normalizeSlotKey(time);
    const conflict = db.appointments.find(
      (a) =>
        (a.clinicId || 'clinic-main') === clinic.id &&
        a.date === date &&
        a.status !== 'cancelled' &&
        a.doctorId === doc.id &&
        normalizeSlotKey(a.time) === slotKey
    );
    if (conflict) {
      res.status(409).json({ error: `${doc.name} already has a booking at ${time} on ${date}.` });
      return;
    }

    const matchedPatientUser =
      typeof body.patientId === 'string' && body.patientId.trim()
        ? db.users.find((u) => u && u.id === body.patientId.trim())?.profile
        : undefined;

    const rawPatientName =
      typeof body.patientName === 'string' && body.patientName.trim()
        ? body.patientName.trim().slice(0, 80)
        : matchedPatientUser?.name || '';
    if (rawPatientName.length < 2) {
      res.status(400).json({ error: 'Please select a patient or enter the patient name.' });
      return;
    }

    const cfg = getClinicConfig(db, clinic.id);
    const targetEmail = String(body.notificationEmail || matchedPatientUser?.email || '').trim();
    const rawPhone = String(body.notificationPhone || matchedPatientUser?.phone || '').trim();
    const consentEmail = Boolean(targetEmail);
    const consentSms = Boolean(rawPhone && (body.smsOptIn !== false && (matchedPatientUser ? matchedPatientUser.smsOptIn : true)));
    const targetPhone = consentSms ? normalizePhoneNumber(rawPhone) : undefined;
    const timezone = String(body.timezone || matchedPatientUser?.timezone || user.timezone || 'America/Toronto');

    const newApt: Appointment = {
      id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      patientId: matchedPatientUser?.id || `walkin-patient-${Date.now()}`,
      patientName: rawPatientName,
      doctorId: doc.id,
      doctorName: doc.name,
      doctorSpecialty: doc.specialty,
      clinicId: clinic.id,
      clinicName: clinic.name,
      clinicAddress: clinic.address,
      date,
      dayLabel: formatDayLabel(date),
      time,
      timezone,
      type: String(body.type || cfg.bookingConfig.appointmentTypes[0] || 'General Consultation').slice(0, 80),
      room: doc.room || clinic.rooms[0] || 'Room 1',
      status: 'upcoming',
      reason: String(body.reason || '').trim().slice(0, 300),
      notes: `Scheduled by ${user.name}`,
      notificationEmail: targetEmail || undefined,
      notificationPhone: targetPhone,
      consentEmail,
      consentSms,
      emailReminderMinutes: cfg.defaultEmailReminderMinutes ?? 10080,
      smsReminderMinutes: cfg.defaultSmsReminderMinutes ?? 120,
      unassigned: false,
      intakeStatus: 'assigned',
      bookedByStaffId: user.id,
      bookedByStaffName: user.name,
    };

    if (typeof body.referralId === 'string' && body.referralId.trim()) {
      const ref = (db.referrals || []).find((r) => r.id === body.referralId.trim() && r.clinicId === clinic.id);
      if (ref) {
        newApt.referralId = ref.id;
        newApt.referredByDoctorId = ref.fromDoctorId;
        newApt.referredByDoctorName = ref.fromDoctorName;
        newApt.referralReason = ref.reason;
        ref.status = 'scheduled';
        ref.appointmentId = newApt.id;
        ref.scheduledDate = newApt.date;
        ref.scheduledTime = newApt.time;
      }
    }

    db.appointments.unshift(newApt);
    const jobs = newApt.notificationEmail || newApt.notificationPhone
      ? await scheduleAndSendAppointmentNotifications(db, newApt, clinic, { eventType: 'booked' })
      : [];
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: clinic.id, appointmentId: newApt.id });
    res.status(201).json({ appointment: newApt, notificationJobs: jobs });
  });

  // Staff: Move / Reassign Appointment to another time, date, or clinician
  app.patch('/api/appointments/:id/move', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.verificationStatus !== 'approved' || (user.role !== 'admin' && user.role !== 'doctor')) {
      res.status(403).json({ error: 'Verified clinic staff or admin access required.' });
      return;
    }
    const apt = db.appointments.find((a) => a.id === req.params.id);
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const clinicId = apt.clinicId || 'clinic-main';
    if (user.clinicId && user.clinicId !== clinicId) {
      res.status(403).json({ error: 'Forbidden: Cannot modify appointments for another clinic.' });
      return;
    }

    const newDate = String(req.body?.date || apt.date).trim();
    const newTime = String(req.body?.time || apt.time).trim();
    const targetDocId = String(req.body?.doctorId || apt.doctorId).trim();
    const doc = db.doctors.find((d) => d.id === targetDocId && (!d.clinicId || d.clinicId === clinicId));
    if (!doc) {
      res.status(404).json({ error: 'Target clinician was not found at this clinic.' });
      return;
    }

    const docAvail = getDoctorDayAvailabilityEntry(db, clinicId, doc.id, newDate);
    if (docAvail.closed) {
      res.status(409).json({ error: `${doc.name} is unavailable or closed on ${newDate}.` });
      return;
    }

    const slotKey = normalizeSlotKey(newTime);
    const conflict = db.appointments.find(
      (a) =>
        a.id !== apt.id &&
        (a.clinicId || 'clinic-main') === clinicId &&
        a.date === newDate &&
        a.status !== 'cancelled' &&
        a.doctorId === doc.id &&
        normalizeSlotKey(a.time) === slotKey
    );
    if (conflict) {
      res.status(409).json({ error: `${doc.name} already has a booking at ${newTime} on ${newDate}.` });
      return;
    }

    apt.date = newDate;
    apt.dayLabel = formatDayLabel(newDate);
    apt.time = newTime;
    apt.doctorId = doc.id;
    apt.doctorName = doc.name;
    apt.doctorSpecialty = doc.specialty;
    apt.room = doc.room || apt.room || 'Room 1';
    apt.unassigned = false;
    apt.intakeStatus = 'assigned';
    if (apt.status === 'cancelled') apt.status = 'upcoming';
    if (typeof req.body?.note === 'string' && req.body.note.trim()) {
      apt.notes = `${apt.notes ? apt.notes + ' · ' : ''}Moved by ${user.name}: ${req.body.note.trim().slice(0, 160)}`;
    }

    // Sync any matching queue item's doctor & room
    const qState = db.clinicQueues[clinicId];
    let queueChanged = false;
    if (qState) {
      const qMatch = qState.items.find((q) =>
        q.appointmentId ? q.appointmentId === apt.id : q.patientId === apt.patientId && q.patientName === apt.patientName
      );
      if (qMatch) {
        qMatch.assignedDoctor = apt.doctorName;
        qMatch.room = apt.room || qMatch.room;
        qState.lastUpdatedAt = new Date().toISOString();
        queueChanged = true;
      }
    }

    const clinic = db.clinics.find((c) => c.id === clinicId) || db.clinics[0];
    const jobs =
      apt.notificationEmail || apt.notificationPhone
        ? await scheduleAndSendAppointmentNotifications(db, apt, clinic, { eventType: 'rescheduled' })
        : [];
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId, appointmentId: apt.id });
    if (queueChanged) broadcastEvent('queue_updated', { clinicId });
    res.json({ appointment: apt, notificationJobs: jobs });
  });

  // Staff: Create Referral (optionally booking directly into the receiving clinician's open slot)
  app.post('/api/referrals', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user || user.verificationStatus !== 'approved' || (user.role !== 'admin' && user.role !== 'doctor')) {
      res.status(403).json({ error: 'Verified clinic staff or admin access required.' });
      return;
    }
    const body = req.body || {};
    const clinicId = String(body.clinicId || user.clinicId || db.clinics[0].id);
    if (user.clinicId && user.clinicId !== clinicId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const clinic = db.clinics.find((c) => c.id === clinicId);
    if (!clinic) {
      res.status(404).json({ error: 'Clinic not found.' });
      return;
    }

    const toDoc = db.doctors.find((d) => d.id === body.toDoctorId && (!d.clinicId || d.clinicId === clinic.id));
    if (!toDoc) {
      res.status(404).json({ error: 'Target specialist was not found at this clinic.' });
      return;
    }

    const matchedPatient =
      typeof body.patientId === 'string' && body.patientId.trim()
        ? db.users.find((u) => u && u.id === body.patientId.trim())?.profile
        : undefined;
    const patientName =
      typeof body.patientName === 'string' && body.patientName.trim()
        ? body.patientName.trim().slice(0, 80)
        : matchedPatient?.name || '';
    if (patientName.length < 2) {
      res.status(400).json({ error: 'Patient name is required for a referral.' });
      return;
    }

    const reason = String(body.reason || '').trim().slice(0, 300);
    if (!reason) {
      res.status(400).json({ error: 'Please include a brief referral reason.' });
      return;
    }

    const priority = body.priority === 'urgent' ? 'urgent' : 'routine';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : undefined;
    const fromDoctorId = String(body.fromDoctorId || user.id);
    const fromDoctorName = String(body.fromDoctorName || user.name);

    const referral: ReferralRecord = {
      id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clinicId: clinic.id,
      clinicName: clinic.name,
      patientId: matchedPatient?.id || String(body.patientId || `walkin-patient-${Date.now()}`),
      patientName,
      patientEmail: String(body.patientEmail || matchedPatient?.email || '').trim() || undefined,
      patientPhone: String(body.patientPhone || matchedPatient?.phone || '').trim() || undefined,
      fromDoctorId,
      fromDoctorName,
      toDoctorId: toDoc.id,
      toDoctorName: toDoc.name,
      toDoctorSpecialty: toDoc.specialty,
      priority,
      reason,
      ...(notes ? { notes } : {}),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    let createdAppointment: Appointment | undefined;
    const bookDate = typeof body.bookDate === 'string' ? body.bookDate.trim() : '';
    const bookTime = typeof body.bookTime === 'string' ? body.bookTime.trim() : '';

    if (bookDate && bookTime) {
      const docAvail = getDoctorDayAvailabilityEntry(db, clinic.id, toDoc.id, bookDate);
      if (docAvail.closed) {
        res.status(409).json({ error: `${toDoc.name} is unavailable on ${bookDate}.` });
        return;
      }
      const slotKey = normalizeSlotKey(bookTime);
      const conflict = db.appointments.find(
        (a) =>
          (a.clinicId || 'clinic-main') === clinic.id &&
          a.date === bookDate &&
          a.status !== 'cancelled' &&
          a.doctorId === toDoc.id &&
          normalizeSlotKey(a.time) === slotKey
      );
      if (conflict) {
        res.status(409).json({ error: `${toDoc.name} already has a booking at ${bookTime} on ${bookDate}.` });
        return;
      }

      const cfg = getClinicConfig(db, clinic.id);
      const targetEmail = referral.patientEmail || '';
      const rawPhone = referral.patientPhone || '';
      const consentSms = Boolean(rawPhone && (matchedPatient ? matchedPatient.smsOptIn : true));
      createdAppointment = {
        id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        patientId: referral.patientId,
        patientName: referral.patientName,
        doctorId: toDoc.id,
        doctorName: toDoc.name,
        doctorSpecialty: toDoc.specialty,
        clinicId: clinic.id,
        clinicName: clinic.name,
        clinicAddress: clinic.address,
        date: bookDate,
        dayLabel: formatDayLabel(bookDate),
        time: bookTime,
        timezone: matchedPatient?.timezone || user.timezone || 'America/Toronto',
        type: 'Specialist Consultation',
        room: toDoc.room || clinic.rooms[0] || 'Room 1',
        status: 'upcoming',
        reason: `Referral (${priority}): ${reason}`,
        notes: notes || `Referred by ${fromDoctorName}`,
        notificationEmail: targetEmail || undefined,
        notificationPhone: consentSms ? normalizePhoneNumber(rawPhone) : undefined,
        consentEmail: Boolean(targetEmail),
        consentSms,
        emailReminderMinutes: cfg.defaultEmailReminderMinutes ?? 10080,
        smsReminderMinutes: cfg.defaultSmsReminderMinutes ?? 120,
        unassigned: false,
        intakeStatus: 'assigned',
        bookedByStaffId: user.id,
        bookedByStaffName: user.name,
        referralId: referral.id,
        referredByDoctorId: fromDoctorId,
        referredByDoctorName: fromDoctorName,
        referralReason: reason,
      };
      db.appointments.unshift(createdAppointment);
      referral.status = 'scheduled';
      referral.appointmentId = createdAppointment.id;
      referral.scheduledDate = bookDate;
      referral.scheduledTime = bookTime;

      if (createdAppointment.notificationEmail || createdAppointment.notificationPhone) {
        await scheduleAndSendAppointmentNotifications(db, createdAppointment, clinic, { eventType: 'booked' });
      }
    }

    if (!db.referrals) db.referrals = [];
    db.referrals.unshift(referral);
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: clinic.id, referralId: referral.id });
    res.status(201).json({ referral, appointment: createdAppointment });
  });

  app.patch('/api/referrals/:id/status', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ref = (db.referrals || []).find((r) => r.id === req.params.id);
    if (!ref) {
      res.status(404).json({ error: 'Referral not found.' });
      return;
    }
    const isStaff = isVerifiedStaffOrAdminForClinic(user, ref.clinicId);
    if (!isStaff && ref.patientId !== user.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus === 'cancelled' || nextStatus === 'completed' || nextStatus === 'pending') {
      ref.status = nextStatus;
    }
    saveDatabase(db);
    broadcastEvent('appointments_updated', { clinicId: ref.clinicId, referralId: ref.id });
    res.json({ referral: ref });
  });

  // Personal Reminders (Privacy-by-design + Full CRUD + Persistent Scheduling)
  app.get('/api/reminders', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.json({
      reminders: db.personalReminders.filter((r) => r.userId === user.id),
      jobs: db.notificationJobs.filter((j) => j.userId === user.id && j.sourceType === 'personal-reminder'),
    });
  });

  app.post('/api/reminders', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Please sign in to create a reminder.' });
      return;
    }

    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 120);
    const description = String(body.description || '').trim().slice(0, 240);
    const date = String(body.date || '').trim();
    const time = String(body.time || '').trim();
    const timezone = String(body.timezone || user.timezone || 'America/Toronto');
    const frequency = ['once', 'daily', 'weekly', 'custom-days'].includes(body.frequency)
      ? body.frequency
      : 'once';
    const method = ['email', 'sms', 'both'].includes(body.method) ? body.method : 'email';

    if (!title || !date || !time) {
      res.status(400).json({ error: 'Reminder title, date, and time are required.' });
      return;
    }

    const recipientEmail = String(body.recipientEmail || user.email || '').trim();
    const recipientPhone = String(body.recipientPhone || user.phone || '').trim();

    if ((method === 'email' || method === 'both') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      res.status(400).json({ error: 'A valid email address is required for email reminders.' });
      return;
    }
    if ((method === 'sms' || method === 'both') && recipientPhone.replace(/\D/g, '').length < 7) {
      res.status(400).json({ error: 'A valid phone number is required for SMS reminders.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reminder: PersonalReminder = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: user.id,
      title,
      description: description || undefined,
      date,
      time,
      timezone,
      frequency,
      daysOfWeek: Array.isArray(body.daysOfWeek) ? body.daysOfWeek.map(Number) : undefined,
      method,
      recipientEmail: recipientEmail || undefined,
      recipientPhone: recipientPhone ? normalizePhoneNumber(recipientPhone) : undefined,
      enabled: body.enabled !== false,
      genericLockScreenText: body.genericLockScreenText !== false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.personalReminders.unshift(reminder);
    const job = scheduleJobForPersonalReminder(db, reminder);
    saveDatabase(db);
    broadcastEvent('reminders_updated', { userId: user.id, reminderId: reminder.id });

    res.status(201).json({ reminder, scheduledJob: job });
  });

  app.patch('/api/reminders/:id', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const idx = db.personalReminders.findIndex((r) => r.id === req.params.id && r.userId === user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const prev = db.personalReminders[idx];
    const body = req.body || {};

    const updated: PersonalReminder = {
      ...prev,
      ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim().slice(0, 120) } : {}),
      ...(typeof body.description === 'string' ? { description: body.description.trim().slice(0, 240) || undefined } : {}),
      ...(typeof body.date === 'string' && body.date ? { date: body.date } : {}),
      ...(typeof body.time === 'string' && body.time ? { time: body.time } : {}),
      ...(typeof body.timezone === 'string' && body.timezone ? { timezone: body.timezone } : {}),
      ...( ['once', 'daily', 'weekly', 'custom-days'].includes(body.frequency) ? { frequency: body.frequency } : {}),
      ...(Array.isArray(body.daysOfWeek) ? { daysOfWeek: body.daysOfWeek.map(Number) } : {}),
      ...( ['email', 'sms', 'both'].includes(body.method) ? { method: body.method } : {}),
      ...(typeof body.recipientEmail === 'string' ? { recipientEmail: body.recipientEmail.trim() || undefined } : {}),
      ...(typeof body.recipientPhone === 'string'
        ? { recipientPhone: body.recipientPhone.trim() ? normalizePhoneNumber(body.recipientPhone) : undefined }
        : {}),
      ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
      ...(typeof body.genericLockScreenText === 'boolean'
        ? { genericLockScreenText: body.genericLockScreenText }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    db.personalReminders[idx] = updated;
    const job = scheduleJobForPersonalReminder(db, updated);
    saveDatabase(db);
    broadcastEvent('reminders_updated', { userId: user.id, reminderId: updated.id });
    res.json({ reminder: updated, scheduledJob: job });
  });

  app.delete('/api/reminders/:id', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const existing = db.personalReminders.find((r) => r.id === req.params.id && r.userId === user.id);
    if (!existing) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    cancelPendingJobsForSource(db, existing.id);
    db.personalReminders = db.personalReminders.filter((r) => r.id !== existing.id);
    saveDatabase(db);
    broadcastEvent('reminders_updated', { userId: user.id, reminderId: existing.id });
    res.json({ ok: true });
  });

  app.delete('/api/reminders', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const userRemIds = db.personalReminders.filter((r) => r.userId === user.id).map((r) => r.id);
    userRemIds.forEach((id) => cancelPendingJobsForSource(db, id));
    db.personalReminders = db.personalReminders.filter((r) => r.userId !== user.id);
    saveDatabase(db);
    broadcastEvent('reminders_updated', { userId: user.id });
    res.json({ ok: true, deletedCount: userRemIds.length });
  });

  // Live Queue Endpoints (Privacy-Protected + Real-Time SSE Broadcast)
  app.get('/api/clinics/:clinicId/queue', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    const qState = db.clinicQueues[clinicId] || {
      clinicId,
      items: [],
      scheduleStatus: 'on-time' as const,
      delayMinutes: 0,
      delayNote: '',
      lastUpdatedAt: new Date().toISOString(),
      activeUpdatesEnabled: true,
    };
    res.json({ queueState: sanitizeQueueForUser(qState, user) });
  });

  app.post('/api/clinics/:clinicId/queue/check-in', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const clinicId = req.params.clinicId;
    const { appointmentId } = req.body || {};

    const apt = appointmentId
      ? db.appointments.find((a) => a.id === appointmentId && a.patientId === user.id)
      : db.appointments.find(
          (a) =>
            a.patientId === user.id &&
            (a.clinicId || 'clinic-main') === clinicId &&
            a.status === 'upcoming' &&
            getAppointmentProximity(a.date, a.time, a.timezone || user.timezone).canCheckIn
        );

    if (!apt) {
      res.status(400).json({
        error: appointmentId
          ? 'Appointment not found for check-in.'
          : 'Virtual check-in requires an upcoming appointment scheduled for today.',
      });
      return;
    }

    if (apt.status === 'cancelled' || apt.status === 'completed') {
      res.status(400).json({ error: `Cannot check in for a ${apt.status} appointment.` });
      return;
    }

    const proximity = getAppointmentProximity(apt.date, apt.time, apt.timezone || user.timezone);
    if (!proximity.canCheckIn) {
      res.status(400).json({ error: proximity.reasonText });
      return;
    }

    apt.status = 'checked-in';
    const targetClinicId = apt.clinicId || clinicId;

    if (!db.clinicQueues[targetClinicId]) {
      db.clinicQueues[targetClinicId] = {
        clinicId: targetClinicId,
        items: [],
        scheduleStatus: 'on-time',
        delayMinutes: 0,
        delayNote: '',
        lastUpdatedAt: new Date().toISOString(),
        activeUpdatesEnabled: true,
      };
    }
    const qState = db.clinicQueues[targetClinicId];
    let item = qState.items.find((q) =>
      q.appointmentId
        ? q.appointmentId === apt.id
        : apt.bookedForOther
        ? q.patientId === user.id && q.patientName === apt.patientName
        : q.patientId === user.id && !q.bookedForOther
    );
    if (!item) {
      const nextPos = qState.items.length + 1;
      item = {
        id: `q-${Date.now()}`,
        appointmentId: apt.id,
        patientId: user.id,
        patientName: apt.patientName,
        position: nextPos,
        estWaitMinutes: nextPos === 1 ? 0 : nextPos * 5 + (qState.delayMinutes || 0),
        assignedDoctor: apt.doctorName || 'Clinic Physician',
        room: apt.room || 'Room 1',
        status: nextPos === 1 ? 'in-exam' : nextPos === 2 ? 'in-queue' : 'checked-in',
        reasonForVisit: apt.reason || apt.type || 'Clinical Consultation',
        checkedInTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ...(apt.bookedForOther
          ? {
              bookedForOther: true,
              bookedByName: apt.bookedByName,
              patientRelationship: apt.patientRelationship,
            }
          : {}),
      };
      qState.items.push(item);
    }
    qState.lastUpdatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcastEvent('queue_updated', { clinicId: targetClinicId });
    broadcastEvent('appointments_updated', { clinicId: targetClinicId, appointmentId: apt.id });
    res.json({ item, queueState: sanitizeQueueForUser(qState, user) });
  });

  app.post('/api/clinics/:clinicId/queue/advance', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    if (!isVerifiedStaffOrAdminForClinic(user, clinicId)) {
      res.status(403).json({ error: 'Forbidden: Verified staff or approved admin at this clinic required.' });
      return;
    }

    const qState = db.clinicQueues[clinicId];
    if (!qState || qState.items.length === 0) {
      res.status(400).json({ error: 'Queue is empty.' });
      return;
    }

    const [, ...rest] = qState.items;
    qState.items = rest.map((item, idx) => ({
      ...item,
      position: idx + 1,
      estWaitMinutes: Math.max(0, (idx + 1) * 5 + (qState.delayMinutes || 0)),
      status: idx === 0 ? 'in-exam' : idx === 1 ? 'in-queue' : 'checked-in',
    }));
    qState.lastUpdatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcastEvent('queue_updated', { clinicId });
    res.json({ queueState: qState });
  });

  app.post('/api/clinics/:clinicId/queue/walk-in', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    if (!user || !isVerifiedStaffOrAdminForClinic(user, clinicId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const { patientName, reasonForVisit, assignedDoctor, room } = req.body || {};
    if (!patientName || !String(patientName).trim()) {
      res.status(400).json({ error: 'Patient name is required.' });
      return;
    }
    if (!db.clinicQueues[clinicId]) {
      db.clinicQueues[clinicId] = {
        clinicId,
        items: [],
        scheduleStatus: 'on-time',
        delayMinutes: 0,
        delayNote: '',
        lastUpdatedAt: new Date().toISOString(),
        activeUpdatesEnabled: true,
      };
    }
    const qState = db.clinicQueues[clinicId];
    const nextPos = qState.items.length + 1;
    const item: QueueItem = {
      id: `q-walkin-${Date.now()}`,
      patientId: `walkin-${Date.now()}`,
      patientName: String(patientName).trim(),
      position: nextPos,
      estWaitMinutes: nextPos * 5 + (qState.delayMinutes || 0),
      assignedDoctor: String(assignedDoctor || user.name),
      room: String(room || user.assignedRoom || 'Room 1'),
      status: qState.items.length === 0 ? 'in-exam' : 'checked-in',
      reasonForVisit: String(reasonForVisit || 'Walk-in Triage').trim(),
      checkedInTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    qState.items.push(item);
    qState.lastUpdatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcastEvent('queue_updated', { clinicId });
    res.status(201).json({ item, queueState: qState });
  });

  app.post('/api/clinics/:clinicId/queue/:queueId/call', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    if (!isVerifiedStaffOrAdminForClinic(user, clinicId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const qState = db.clinicQueues[clinicId];
    if (!qState) {
      res.status(404).json({ error: 'Queue not found.' });
      return;
    }
    const target = qState.items.find((q) => q.id === req.params.queueId);
    if (!target) {
      res.status(404).json({ error: 'Queue entry not found.' });
      return;
    }
    const others = qState.items.filter((q) => q.id !== req.params.queueId);
    qState.items = [target, ...others].map((item, idx) => ({
      ...item,
      position: idx + 1,
      estWaitMinutes: idx === 0 ? 0 : idx * 5 + (qState.delayMinutes || 0),
      status: idx === 0 ? 'in-exam' : idx === 1 ? 'in-queue' : 'checked-in',
    }));
    qState.lastUpdatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcastEvent('queue_updated', { clinicId });
    res.json({ queueState: qState });
  });

  app.delete('/api/clinics/:clinicId/queue/:queueId', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    if (!isVerifiedStaffOrAdminForClinic(user, clinicId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const qState = db.clinicQueues[clinicId];
    if (!qState) {
      res.status(404).json({ error: 'Queue not found.' });
      return;
    }
    qState.items = qState.items
      .filter((q) => q.id !== req.params.queueId)
      .map((item, idx) => ({
        ...item,
        position: idx + 1,
        estWaitMinutes: idx === 0 ? 0 : idx * 5 + (qState.delayMinutes || 0),
        status: idx === 0 ? 'in-exam' : idx === 1 ? 'in-queue' : 'checked-in',
      }));
    qState.lastUpdatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcastEvent('queue_updated', { clinicId });
    res.json({ queueState: qState });
  });

  app.patch('/api/clinics/:clinicId/queue/delay', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    if (!isVerifiedStaffOrAdminForClinic(user, clinicId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (!db.clinicQueues[clinicId]) {
      db.clinicQueues[clinicId] = {
        clinicId,
        items: [],
        scheduleStatus: 'on-time',
        delayMinutes: 0,
        delayNote: '',
        lastUpdatedAt: new Date().toISOString(),
        activeUpdatesEnabled: true,
      };
    }
    const qState = db.clinicQueues[clinicId];
    const scheduleStatus = req.body?.scheduleStatus === 'delayed' ? 'delayed' : 'on-time';
    const delayMinutes = scheduleStatus === 'delayed' ? Math.max(5, Number(req.body?.delayMinutes) || 15) : 0;
    const delayNote = scheduleStatus === 'delayed' ? String(req.body?.delayNote || '').trim() : '';

    qState.scheduleStatus = scheduleStatus;
    qState.delayMinutes = delayMinutes;
    qState.delayNote = delayNote;
    qState.lastUpdatedAt = new Date().toISOString();
    qState.items = qState.items.map((item, idx) => ({
      ...item,
      estWaitMinutes: idx === 0 ? 0 : idx * 5 + delayMinutes,
    }));
    saveDatabase(db);
    broadcastEvent('queue_updated', { clinicId });
    res.json({ queueState: qState });
  });

  // Calendar Management (Staff / Admin — Supports both Clinic Default & Per-Doctor Open Slots)
  app.patch('/api/clinics/:clinicId/calendar/day', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const clinicId = req.params.clinicId;
    if (!user || !isVerifiedStaffOrAdminForClinic(user, clinicId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const { date, action, status, slot, doctorId } = req.body || {};
    if (!date) {
      res.status(400).json({ error: 'Date is required.' });
      return;
    }
    if (!db.clinicCalendars[clinicId]) {
      const calNow = new Date();
      db.clinicCalendars[clinicId] = buildMonthAvailabilityForSchedule(
        calNow.getFullYear(),
        calNow.getMonth(),
        DEFAULT_CLINIC_SLOTS,
        getEffectiveClinicHours(db, clinicId)
      );
    }

    const applyDayMutation = (cal: DayAvailability[]) => {
      let dayObj = cal.find((d) => d.date === date);
      if (!dayObj) {
        const cfg = getClinicConfig(db, clinicId);
        const effectiveHours = getEffectiveClinicHours(db, clinicId);
        const openByHours = isDateOpenByClinicHours(date, effectiveHours);
        const seedSlots = cfg.availableTimeSlots?.length ? [...cfg.availableTimeSlots] : [...DEFAULT_CLINIC_SLOTS];
        dayObj = openByHours
          ? {
              date,
              dayNumber: parseInt(String(date).split('-')[2] || '1', 10),
              status: 'available',
              slotsRemaining: seedSlots.length,
              slots: seedSlots,
            }
          : {
              date,
              dayNumber: parseInt(String(date).split('-')[2] || '1', 10),
              status: 'closed',
              slotsRemaining: 0,
              slots: [],
            };
        cal.push(dayObj);
      }

      if (action === 'toggleStatus' && status) {
        dayObj.status = status;
        if (status === 'closed' || status === 'unavailable') {
          dayObj.slots = [];
          dayObj.slotsRemaining = 0;
        } else if (dayObj.slots.length === 0) {
          const cfg = getClinicConfig(db, clinicId);
          const seedSlots = cfg.availableTimeSlots?.length ? [...cfg.availableTimeSlots] : [...DEFAULT_CLINIC_SLOTS];
          dayObj.slots = status === 'limited' ? ['10:00 AM', '02:30 PM'] : seedSlots;
          dayObj.slotsRemaining = dayObj.slots.length;
        }
      } else if (action === 'addSlot' && slot) {
        const cleanSlot = String(slot).trim();
        if (!dayObj.slots.includes(cleanSlot)) dayObj.slots.push(cleanSlot);
        dayObj.slotsRemaining = dayObj.slots.length;
        dayObj.status = dayObj.slots.length <= 2 ? 'limited' : 'available';
      } else if (action === 'removeSlot' && slot) {
        dayObj.slots = dayObj.slots.filter((s) => s !== slot);
        dayObj.slotsRemaining = dayObj.slots.length;
        dayObj.status = dayObj.slots.length === 0 ? 'unavailable' : dayObj.slots.length <= 2 ? 'limited' : 'available';
      }
    };

    const targetDoctorId = typeof doctorId === 'string' && doctorId.trim() && doctorId !== 'clinic' ? doctorId.trim() : '';
    if (targetDoctorId) {
      const validDoc = db.doctors.some(
        (d) => d.id === targetDoctorId && (!d.clinicId || d.clinicId === clinicId)
      ) || targetDoctorId === user.id;
      if (!validDoc) {
        res.status(404).json({ error: 'Clinician not found at this clinic.' });
        return;
      }
      if (!db.doctorCalendars) db.doctorCalendars = {};
      if (!db.doctorCalendars[clinicId]) db.doctorCalendars[clinicId] = {};
      if (!db.doctorCalendars[clinicId][targetDoctorId]) {
        db.doctorCalendars[clinicId][targetDoctorId] = [];
      }
      applyDayMutation(db.doctorCalendars[clinicId][targetDoctorId]);
    } else {
      applyDayMutation(db.clinicCalendars[clinicId]);
    }

    saveDatabase(db);
    broadcastEvent('clinic_updated', { clinicId });
    res.json({
      calendarAvailability: db.clinicCalendars[clinicId],
      doctorCalendars: db.doctorCalendars?.[clinicId] || {},
    });
  });

  // Real-time Notification Dispatch (Immediate or Scheduled Test)
  app.post('/api/notifications/dispatch', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    const { recipientEmail, recipientPhone, channel, subject, message } = req.body || {};

    if (!subject || !message) {
      res.status(400).json({ error: 'Missing subject or message' });
      return;
    }

    const ch: 'email' | 'sms' | 'both' = channel === 'sms' ? 'sms' : channel === 'both' ? 'both' : 'email';
    const job = enqueueNotificationJob(db, {
      dedupeKey: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: user?.id || 'guest-test',
      clinicId: user?.clinicId,
      sourceType: 'manual-test',
      channel: ch,
      recipientEmail: typeof recipientEmail === 'string' ? recipientEmail.trim() : undefined,
      recipientPhone: typeof recipientPhone === 'string' ? normalizePhoneNumber(recipientPhone) : undefined,
      subject: String(subject),
      message: String(message),
      scheduledFor: new Date().toISOString(),
      timezone: user?.timezone || 'America/Toronto',
    });

    if (!job) {
      res.status(500).json({ error: 'Could not enqueue notification job.' });
      return;
    }

    await executeNotificationJobNow(db, job);
    const log = formatJobToDispatchLog(job);

    res.json({
      id: job.id,
      job,
      timestamp: job.processedAt || job.createdAt,
      results: {
        email: log.emailResult,
        sms: log.smsResult,
      },
    });
  });

  app.post('/api/notifications/schedule-test', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Sign in required to schedule a future test reminder.' });
      return;
    }
    const { recipientEmail, recipientPhone, channel, subject, message, delaySeconds } = req.body || {};
    const delayMs = Math.max(10, Math.min(3600, Number(delaySeconds) || 60)) * 1000;
    const ch: 'email' | 'sms' | 'both' = channel === 'sms' ? 'sms' : channel === 'both' ? 'both' : 'email';
    const fireAtIso = new Date(Date.now() + delayMs).toISOString();

    const job = enqueueNotificationJob(db, {
      dedupeKey: `sched-test-${user.id}-${Date.now()}`,
      userId: user.id,
      clinicId: user.clinicId,
      sourceType: 'manual-test',
      channel: ch,
      recipientEmail: typeof recipientEmail === 'string' ? recipientEmail.trim() : undefined,
      recipientPhone: typeof recipientPhone === 'string' ? normalizePhoneNumber(recipientPhone) : undefined,
      subject: String(subject || 'ClinicFlow Lite — Scheduled Reminder Test'),
      message: String(message || 'This is your scheduled reminder test executed automatically by the ClinicFlow Lite backend.'),
      scheduledFor: fireAtIso,
      timezone: user.timezone || 'America/Toronto',
    });

    saveDatabase(db);
    res.status(201).json({ job, firesInSeconds: Math.round(delayMs / 1000) });
  });

  app.get('/api/notifications/jobs', (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const jobs =
      isApprovedAdmin(user)
        ? db.notificationJobs.filter((j) => j.userId === user.id || j.clinicId === user.clinicId).slice(0, 80)
        : db.notificationJobs.filter((j) => j.userId === user.id).slice(0, 60);
    res.json({ jobs });
  });

  app.post('/api/notifications/jobs/:jobId/refresh', async (req, res) => {
    const user = resolveSessionUser(db, getSessionTokenFromRequest(req));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const job = db.notificationJobs.find((j) => j.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    if (job.userId !== user.id && !isApprovedAdminForClinic(user, job.clinicId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    if (job.smsMessageId) {
      const live = isTextbeltConfigured()
        ? await fetchTextbeltMessageStatus(job.smsMessageId)
        : isTwilioConfigured()
        ? await fetchTwilioMessageStatus(job.smsMessageId)
        : null;
      if (live) {
        job.smsStatus = live.status;
        if (job.channel === 'sms') job.status = live.status;
        job.detail = live.detail;
        saveDatabase(db);
      }
    }
    res.json({ job });
  });

  // Webhooks for Live Carrier & Email Delivery Confirmations
  app.post('/api/webhooks/twilio', (req, res) => {
    const sid = String(req.body?.MessageSid || '').trim();
    const st = String(req.body?.MessageStatus || '').toLowerCase();
    if (sid) {
      const job = db.notificationJobs.find((j) => j.smsMessageId === sid || j.providerMessageId === sid);
      if (job) {
        const mapped =
          st === 'delivered'
            ? 'delivered'
            : st === 'sent'
            ? 'sent'
            : st === 'failed' || st === 'undelivered'
            ? 'failed'
            : 'accepted';
        job.smsStatus = mapped;
        if (job.channel === 'sms' || mapped === 'failed') job.status = mapped;
        else if (mapped === 'delivered' && (!job.emailStatus || job.emailStatus === 'delivered')) {
          job.status = 'delivered';
        }
        job.detail = `Twilio webhook status: ${st}${req.body?.ErrorMessage ? ` (${req.body.ErrorMessage})` : ''}`;
        saveDatabase(db);
        broadcastEvent('notifications_updated', { jobId: job.id, userId: job.userId, status: job.status });
      }
    }
    res.status(200).send('OK');
  });

  app.post('/api/webhooks/resend', (req, res) => {
    const type = String(req.body?.type || '');
    const emailId = String(req.body?.data?.email_id || '').trim();
    if (emailId) {
      const job = db.notificationJobs.find((j) => j.emailMessageId === emailId || j.providerMessageId === emailId);
      if (job) {
        if (type === 'email.delivered') {
          job.emailStatus = 'delivered';
          if (job.channel === 'email' || job.smsStatus === 'delivered') job.status = 'delivered';
          job.detail = 'Resend webhook confirmed inbox delivery.';
        } else if (type === 'email.bounced' || type === 'email.complained') {
          job.emailStatus = 'failed';
          job.status = 'failed';
          job.detail = `Resend webhook reported ${type}.`;
        }
        saveDatabase(db);
        broadcastEvent('notifications_updated', { jobId: job.id, userId: job.userId, status: job.status });
      }
    }
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClinicFlow Lite server running on http://localhost:${PORT}`);
  });

  process.on('SIGTERM', () => {
    clearInterval(schedulerInterval);
    server.close();
  });
}

startServer();
