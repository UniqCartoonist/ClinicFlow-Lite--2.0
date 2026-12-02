import type {
  Appointment,
  ClinicFacility,
  NotificationDispatchLog,
  NotificationJobStatus,
  PersonalReminder,
  ScheduledNotificationJob,
} from '../src/types/clinic.ts';
import { type PersistedDatabase, saveDatabase } from './store.ts';

export interface ProviderDeliveryResult {
  sent: boolean; // True only when real provider accepted or delivered
  accepted: boolean;
  delivered: boolean;
  configured: boolean;
  error?: boolean;
  status: NotificationJobStatus;
  provider: string;
  providerMessageId?: string;
  from?: string;
  detail: string;
}

export const normalizePhoneNumber = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/\D/g, '');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return digits.length >= 7 ? `+${digits}` : trimmed;
};

const readSecret = (name: string): string => {
  const direct = process.env[name];
  if (direct) return direct.trim().replace(/^["']|["']$/g, '');
  const target = name.trim().toLowerCase();
  for (const [k, v] of Object.entries(process.env)) {
    if (v && k.trim().toLowerCase() === target) {
      return v.trim().replace(/^["']|["']$/g, '');
    }
  }
  return '';
};

const readFirstSecret = (...names: string[]): string => {
  for (const name of names) {
    const val = readSecret(name);
    if (val) return val;
  }
  return '';
};

const getTwilioAuth = (): {
  accountSid: string;
  authUser: string;
  authPass: string;
  from: string;
  messagingServiceSid: string;
  ready: boolean;
  missingFields: string[];
} => {
  let accountSid = readFirstSecret(
    'TWILIO_ACCOUNT_SID',
    'TWILIO_SID',
    'ACCOUNT_SID'
  );
  let authToken = readFirstSecret(
    'TWILIO_AUTH_TOKEN',
    'TWILIO_TOKEN',
    'AUTH_TOKEN'
  );
  let apiKeySid = readFirstSecret(
    'TWILIO_API_KEY_SID',
    'TWILIO_KEY_SID',
    'API_KEY_SID'
  );
  let apiKeySecret = readFirstSecret(
    'TWILIO_API_KEY_SECRET',
    'TWILIO_API_SECRET',
    'TWILIO_KEY_SECRET',
    'TWILIO_SECRET',
    'API_KEY_SECRET'
  );
  const rawSmsSecret = readFirstSecret('sms', 'SMS', 'TWILIO_SMS_API_KEY');
  const rawFrom = readFirstSecret(
    'TWILIO_FROM_PHONE',
    'TWILIO_PHONENUMBER',
    'TWILIO_PHONE_NUMBER',
    'TWILIO_FROMPHONE',
    'TWILIO_PHONE',
    'TWILIO_NUMBER',
    'TWILIO_FROM',
    'FROM_PHONE',
    'PHONENUMBER'
  );
  const from = rawFrom ? normalizePhoneNumber(rawFrom) : '';
  const messagingServiceSid = readFirstSecret(
    'TWILIO_MESSAGING_SERVICE_SID',
    'MESSAGING_SERVICE_SID'
  );

  // Support single-field "sms" secret (SK... API Key SID, AC...:token, or SK...:secret)
  if (rawSmsSecret) {
    if (rawSmsSecret.includes(':')) {
      const [left, right] = rawSmsSecret.split(':', 2).map((s) => s.trim());
      if (left.startsWith('SK') && right) {
        if (!apiKeySid) apiKeySid = left;
        if (!apiKeySecret) apiKeySecret = right;
      } else if (left.startsWith('AC') && right) {
        if (!accountSid) accountSid = left;
        if (!authToken) authToken = right;
      }
    } else if (rawSmsSecret.startsWith('SK')) {
      if (!apiKeySid) apiKeySid = rawSmsSecret;
    } else if (rawSmsSecret.startsWith('AC')) {
      if (!accountSid) accountSid = rawSmsSecret;
    } else if (/^[a-f0-9]{32}$/i.test(rawSmsSecret)) {
      if (apiKeySid && !apiKeySecret) apiKeySecret = rawSmsSecret;
      else if (!authToken) authToken = rawSmsSecret;
    }
  }

  const hasApiKey = Boolean(apiKeySid && apiKeySecret);
  const authUser = hasApiKey ? apiKeySid : accountSid;
  const authPass = hasApiKey ? apiKeySecret : authToken;

  const missingFields: string[] = [];
  if (!accountSid) missingFields.push('TWILIO_ACCOUNT_SID (AC...)');
  if (!hasApiKey && !authToken) {
    if (apiKeySid && !apiKeySecret) {
      missingFields.push('TWILIO_API_KEY_SECRET');
    } else {
      missingFields.push('TWILIO_AUTH_TOKEN (or TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET)');
    }
  }
  if (!from && !messagingServiceSid) missingFields.push('TWILIO_FROM_PHONE (or TWILIO_MESSAGING_SERVICE_SID)');

  return {
    accountSid,
    authUser,
    authPass,
    from,
    messagingServiceSid,
    ready: Boolean(accountSid && authUser && authPass && (from || messagingServiceSid)),
    missingFields,
  };
};

const getTextbeltApiKey = (): string => {
  const explicit = readSecret('TEXTBELT_API_KEY');
  if (explicit) return explicit;
  const smsVal = readFirstSecret('sms', 'SMS', 'TEXTBELT_KEY');
  if (!smsVal) return '';
  if (smsVal.startsWith('SK') || smsVal.startsWith('AC') || smsVal.includes(':')) {
    return '';
  }
  return smsVal;
};

export const getTwilioMissingFields = (): string[] => getTwilioAuth().missingFields;
export const isEmailConfigured = (): boolean =>
  Boolean(readFirstSecret('RESEND_API_KEY', 'email', 'EMAIL', 'EMAIL_API_KEY'));
export const isTwilioConfigured = (): boolean => getTwilioAuth().ready;
export const isTextbeltConfigured = (): boolean => Boolean(getTextbeltApiKey());
export const isSmsConfigured = (): boolean => isTextbeltConfigured() || isTwilioConfigured();

const getTwilioVoiceAuth = () => {
  const base = getTwilioAuth();
  const missingFields: string[] = [];
  if (!base.accountSid) missingFields.push('TWILIO_ACCOUNT_SID (AC...)');
  if (!base.authPass) {
    missingFields.push('TWILIO_AUTH_TOKEN (or TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET)');
  }
  if (!base.from) {
    missingFields.push('TWILIO_FROM_PHONE (E.164 Twilio Voice number, e.g. +1...)');
  }
  return {
    ...base,
    ready: Boolean(base.accountSid && base.authUser && base.authPass && base.from),
    missingFields,
  };
};

export const isTwilioVoiceConfigured = (): boolean => getTwilioVoiceAuth().ready;
export const getTwilioVoiceMissingFields = (): string[] => getTwilioVoiceAuth().missingFields;

const escapeXmlText = (unsafe: string): string =>
  unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/**
 * Initiates a real automated voice call via Twilio Programmable Voice (/Calls.json)
 * reading the 6-digit admin verification code aloud with purpose and anti-phishing warning.
 * Never simulates a successful call when credentials are missing.
 */
export const placeVerificationCallViaTwilio = async (params: {
  to: string;
  clinicName: string;
  code: string;
}): Promise<ProviderDeliveryResult> => {
  const normalizedPhone = normalizePhoneNumber(params.to);
  const voiceAuth = getTwilioVoiceAuth();

  if (!normalizedPhone || normalizedPhone.replace(/\D/g, '').length < 7) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: voiceAuth.ready,
      error: true,
      status: 'failed',
      provider: 'Validation',
      detail: 'Clinic does not have a valid verified phone number.',
    };
  }

  if (!voiceAuth.ready) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: false,
      status: 'sandbox',
      provider: 'Twilio Voice (Not Configured)',
      detail: `Automated voice verification is not active because server secrets are missing: ${voiceAuth.missingFields.join(', ')}. Configure Twilio Voice secrets on the backend to place real calls.`,
    };
  }

  const safeClinicName = escapeXmlText(params.clinicName.trim() || 'your clinic');
  const spokenDigits = escapeXmlText(params.code.replace(/\D/g, '').split('').join(', '));
  const twiml = `<Response><Say voice="alice" language="en-US">Hello. This is an automated security verification call from ClinicFlow. A six digit code was requested to verify a ClinicFlow administrator registration request for ${safeClinicName}. Your verification code is: ${spokenDigits}. I repeat, your six digit verification code is: ${spokenDigits}. This code expires in five minutes. Security warning: do not share this verification code with unknown or unauthorized individuals.</Say></Response>`;

  const formData = new URLSearchParams({
    To: normalizedPhone,
    From: voiceAuth.from,
    Twiml: twiml,
  });

  try {
    const callRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${voiceAuth.accountSid}/Calls.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${voiceAuth.authUser}:${voiceAuth.authPass}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      }
    );

    const rawText = await callRes.text();
    let parsed: { sid?: string; status?: string; message?: string; code?: number } = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {}

    if (callRes.ok && parsed.sid) {
      return {
        sent: true,
        accepted: true,
        delivered: false,
        configured: true,
        status: 'accepted',
        provider: 'Twilio Voice',
        providerMessageId: parsed.sid,
        from: voiceAuth.from,
        detail: `Automated voice verification call initiated to ${normalizedPhone} (Twilio Call SID: ${parsed.sid}).`,
      };
    }

    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: true,
      error: true,
      status: 'failed',
      provider: 'Twilio Voice',
      from: voiceAuth.from,
      detail: `Twilio Voice rejected call (${callRes.status}${parsed.code ? ` / code ${parsed.code}` : ''}): ${(parsed.message || rawText).slice(0, 220)}`,
    };
  } catch (err: any) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: true,
      error: true,
      status: 'failed',
      provider: 'Twilio Voice',
      from: voiceAuth.from,
      detail: err?.message || 'Network error calling Twilio Voice API.',
    };
  }
};

/**
 * Sends a 6-digit admin verification SMS directly via Textbelt or Twilio SMS without
 * substituting unrelated trial templates. Never simulates delivery if unconfigured.
 */
export const sendVerificationSmsDirect = async (params: {
  to: string;
  clinicName: string;
  code: string;
}): Promise<ProviderDeliveryResult> => {
  const normalizedPhone = normalizePhoneNumber(params.to);
  const textbeltKey = getTextbeltApiKey();
  const twilio = getTwilioAuth();
  const configured = Boolean(textbeltKey) || twilio.ready;

  if (!normalizedPhone || normalizedPhone.replace(/\D/g, '').length < 7) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured,
      error: true,
      status: 'failed',
      provider: 'Validation',
      detail: 'Clinic does not have a valid verified phone number.',
    };
  }

  if (!configured) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: false,
      status: 'sandbox',
      provider: 'SMS (Not Configured)',
      detail: `SMS verification is not active because server secrets are missing (${twilio.missingFields.join(', ')} or TEXTBELT_API_KEY). Configure Twilio or Textbelt secrets on the backend to send real texts.`,
    };
  }

  const smsBody = `ClinicFlow Admin Verification (${params.clinicName}): Code ${params.code}. Intended solely for verifying a ClinicFlow administrator registration request (expires in 5 min). Do NOT share this code with unknown or unauthorized individuals.`;

  if (textbeltKey) {
    try {
      const tbRes = await fetch('https://textbelt.com/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          message: smsBody,
          key: textbeltKey,
        }),
      });
      const tbJson = (await tbRes.json().catch(() => ({}))) as {
        success?: boolean;
        textId?: string;
        error?: string;
      };
      if (tbRes.ok && tbJson.success) {
        return {
          sent: true,
          accepted: true,
          delivered: false,
          configured: true,
          status: 'accepted',
          provider: 'Textbelt SMS',
          providerMessageId: tbJson.textId ? String(tbJson.textId) : undefined,
          from: 'Textbelt SMS',
          detail: `Verification SMS accepted by Textbelt for ${normalizedPhone}.`,
        };
      }
      return {
        sent: false,
        accepted: false,
        delivered: false,
        configured: true,
        error: true,
        status: 'failed',
        provider: 'Textbelt SMS',
        detail: `Textbelt rejected verification SMS: ${tbJson.error || `HTTP ${tbRes.status}`}`,
      };
    } catch (err: any) {
      return {
        sent: false,
        accepted: false,
        delivered: false,
        configured: true,
        error: true,
        status: 'failed',
        provider: 'Textbelt SMS',
        detail: err?.message || 'Network error calling Textbelt SMS API.',
      };
    }
  }

  const formData = new URLSearchParams({
    To: normalizedPhone,
    Body: smsBody,
  });
  if (twilio.messagingServiceSid) {
    formData.set('MessagingServiceSid', twilio.messagingServiceSid);
  } else if (twilio.from) {
    formData.set('From', twilio.from);
  }

  try {
    const smsRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilio.accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${twilio.authUser}:${twilio.authPass}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      }
    );
    const rawText = await smsRes.text();
    let parsed: { sid?: string; status?: string; message?: string; code?: number } = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {}

    if (smsRes.ok && parsed.sid) {
      return {
        sent: true,
        accepted: true,
        delivered: false,
        configured: true,
        status: 'accepted',
        provider: 'Twilio SMS',
        providerMessageId: parsed.sid,
        from: twilio.from || twilio.messagingServiceSid,
        detail: `Verification SMS dispatched via Twilio to ${normalizedPhone} (SID: ${parsed.sid}).`,
      };
    }

    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: true,
      error: true,
      status: 'failed',
      provider: 'Twilio SMS',
      detail: `Twilio SMS rejected message (${smsRes.status}${parsed.code ? ` / code ${parsed.code}` : ''}): ${(parsed.message || rawText).slice(0, 220)}`,
    };
  } catch (err: any) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: true,
      error: true,
      status: 'failed',
      provider: 'Twilio SMS',
      detail: err?.message || 'Network error calling Twilio SMS API.',
    };
  }
};

export const sendEmailViaResend = async (params: {
  to: string;
  subject: string;
  text: string;
}): Promise<ProviderDeliveryResult> => {
  const cleanEmail = params.to.trim();
  const apiKey = readFirstSecret('RESEND_API_KEY', 'email', 'EMAIL', 'EMAIL_API_KEY');
  const configured = Boolean(apiKey);
  const fromEmail = readSecret('RESEND_FROM_EMAIL') || 'ClinicFlow Lite <onboarding@resend.dev>';

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured,
      error: true,
      status: 'failed',
      provider: 'Validation',
      detail: 'Invalid or missing recipient email address.',
    };
  }

  if (!configured) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: false,
      status: 'sandbox',
      provider: 'Sandbox Preview',
      from: 'ClinicFlow Lite Alerts <alerts@clinicflow.local>',
      detail: `Sandbox preview only — email NOT sent externally to ${cleanEmail}. Configure RESEND_API_KEY in Secrets for real inbox delivery.`,
    };
  }

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [cleanEmail],
        subject: params.subject,
        text: params.text,
      }),
    });

    const rawText = await emailRes.text();
    let parsed: { id?: string; message?: string } = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {}

    if (emailRes.ok) {
      return {
        sent: true,
        accepted: true,
        delivered: false,
        configured: true,
        status: 'accepted',
        provider: 'Resend',
        providerMessageId: parsed.id,
        from: fromEmail,
        detail: `Accepted by Resend for ${cleanEmail}${parsed.id ? ` (ID: ${parsed.id})` : ''}. Inbox delivery completes asynchronously.`,
      };
    }

    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: true,
      error: true,
      status: 'failed',
      provider: 'Resend',
      from: fromEmail,
      detail: `Resend rejected request (${emailRes.status}): ${(parsed.message || rawText).slice(0, 350)}`,
    };
  } catch (err: any) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: true,
      error: true,
      status: 'failed',
      provider: 'Resend',
      from: fromEmail,
      detail: err?.message || 'Network error calling Resend API.',
    };
  }
};

export const TWILIO_TRIAL_SMS_TEMPLATE =
  'Reminder: Appt Tue Oct 29, 3:00 PM. Reply C to confirm or R to reschedule. Test message from Twilio.';

let twilioRequiresTrialTemplate = false;

export const sendSmsViaTwilio = async (params: {
  to: string;
  body: string;
}): Promise<ProviderDeliveryResult> => {
  const normalizedPhone = normalizePhoneNumber(params.to);
  const textbeltKey = getTextbeltApiKey();
  const twilio = getTwilioAuth();
  const twilioReady = twilio.ready;
  const configured = Boolean(textbeltKey) || twilioReady;

  if (!normalizedPhone || normalizedPhone.replace(/\D/g, '').length < 7) {
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured,
      error: true,
      status: 'failed',
      provider: 'Validation',
      detail: 'Invalid or missing recipient phone number.',
    };
  }

  if (!configured) {
    const hasPartialTwilio = Boolean(
      readFirstSecret(
        'sms',
        'SMS',
        'TWILIO_SMS_API_KEY',
        'TWILIO_API_KEY_SID',
        'TWILIO_API_KEY_SECRET',
        'TWILIO_ACCOUNT_SID',
        'TWILIO_AUTH_TOKEN'
      )
    );
    return {
      sent: false,
      accepted: false,
      delivered: false,
      configured: false,
      status: 'sandbox',
      provider: 'Sandbox Preview',
      from: 'ClinicFlow Lite SMS',
      detail: hasPartialTwilio
        ? `Sandbox preview only — Twilio is missing ${twilio.missingFields.join(', ')}. Add the remaining values in Secrets for real phone texts.`
        : `Sandbox preview only — SMS NOT sent to ${normalizedPhone}. Add TEXTBELT_API_KEY (or "sms" secret), or Twilio credentials in Secrets for real phone texts.`,
    };
  }

  // Prefer Textbelt when configured (e.g., TEXTBELT_API_KEY or "sms" secret)
  if (textbeltKey) {
    try {
      const tbRes = await fetch('https://textbelt.com/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          message: params.body,
          key: textbeltKey,
        }),
      });
      const tbJson = (await tbRes.json().catch(() => ({}))) as {
        success?: boolean;
        textId?: string;
        error?: string;
        quotaRemaining?: number;
      };
      if (tbRes.ok && tbJson.success) {
        const quotaInfo =
          typeof tbJson.quotaRemaining === 'number'
            ? ` (Quota remaining: ${tbJson.quotaRemaining})`
            : '';
        return {
          sent: true,
          accepted: true,
          delivered: false,
          configured: true,
          status: 'accepted',
          provider: 'Textbelt',
          providerMessageId: tbJson.textId ? String(tbJson.textId) : undefined,
          from: 'Textbelt SMS',
          detail: `Accepted by Textbelt for ${normalizedPhone}${tbJson.textId ? ` (ID: ${tbJson.textId})` : ''}${quotaInfo}.`,
        };
      }
      const safeTbError = (tbJson.error || `HTTP ${tbRes.status}`).replace(
        /([?&]key=)[^&\s]+/gi,
        '$1[REDACTED]'
      );
      return {
        sent: false,
        accepted: false,
        delivered: false,
        configured: true,
        error: true,
        status: 'failed',
        provider: 'Textbelt',
        from: 'Textbelt SMS',
        detail: `Textbelt rejected request: ${safeTbError}${
          typeof tbJson.quotaRemaining === 'number' ? ` (Quota remaining: ${tbJson.quotaRemaining})` : ''
        }`,
      };
    } catch (err: any) {
      return {
        sent: false,
        accepted: false,
        delivered: false,
        configured: true,
        error: true,
        status: 'failed',
        provider: 'Textbelt',
        from: 'Textbelt SMS',
        detail: err?.message || 'Network error calling Textbelt SMS API.',
      };
    }
  }

  if (twilioReady) {
    const { accountSid: sid, authUser, authPass, from, messagingServiceSid } = twilio;
    const postToTwilio = async (smsBody: string) => {
      const formData = new URLSearchParams({
        To: normalizedPhone,
        Body: smsBody,
      });
      if (messagingServiceSid) {
        formData.set('MessagingServiceSid', messagingServiceSid);
      } else if (from) {
        formData.set('From', from);
      }

      const appUrl = readSecret('APP_URL');
      if (appUrl && appUrl.startsWith('https://') && !appUrl.includes('MY_APP_URL')) {
        formData.set('StatusCallback', `${appUrl.replace(/\/$/, '')}/api/webhooks/twilio`);
      }

      const smsRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${authUser}:${authPass}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData.toString(),
        }
      );

      const rawText = await smsRes.text();
      let parsed: { sid?: string; status?: string; message?: string; code?: number } = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {}
      return { smsRes, rawText, parsed };
    };

    try {
      const initialBody = twilioRequiresTrialTemplate ? TWILIO_TRIAL_SMS_TEMPLATE : params.body;
      let usedTrialTemplate = initialBody === TWILIO_TRIAL_SMS_TEMPLATE;
      let attempt = await postToTwilio(initialBody);

      if (
        !attempt.smsRes.ok &&
        !usedTrialTemplate &&
        (attempt.parsed.code === 572006 ||
          /invalid template name|predefined sms templates/i.test(
            attempt.parsed.message || attempt.rawText
          ))
      ) {
        twilioRequiresTrialTemplate = true;
        usedTrialTemplate = true;
        attempt = await postToTwilio(TWILIO_TRIAL_SMS_TEMPLATE);
      }

      const { smsRes, rawText, parsed } = attempt;

      if (smsRes.ok) {
        const twilioStatus = (parsed.status || 'queued').toLowerCase();
        const mappedStatus: NotificationJobStatus =
          twilioStatus === 'delivered'
            ? 'delivered'
            : twilioStatus === 'sent'
            ? 'sent'
            : twilioStatus === 'failed' || twilioStatus === 'undelivered'
            ? 'failed'
            : 'accepted';
        return {
          sent: mappedStatus !== 'failed',
          accepted: true,
          delivered: mappedStatus === 'delivered',
          configured: true,
          status: mappedStatus,
          provider: 'Twilio',
          providerMessageId: parsed.sid,
          from: twilio.from || twilio.messagingServiceSid,
          detail: `Accepted by Twilio (${twilioStatus}) for ${normalizedPhone}${
            usedTrialTemplate ? ' using Twilio trial SMS template' : ''
          }${parsed.sid ? ` (SID: ${parsed.sid})` : ''}.`,
        };
      }

      return {
        sent: false,
        accepted: false,
        delivered: false,
        configured: true,
        error: true,
        status: 'failed',
        provider: 'Twilio',
        from: twilio.from || twilio.messagingServiceSid,
        detail: `Twilio error (${smsRes.status}${parsed.code ? ` / code ${parsed.code}` : ''}): ${(parsed.message || rawText).slice(0, 180)}`,
      };
    } catch (err: any) {
      return {
        sent: false,
        accepted: false,
        delivered: false,
        configured: true,
        error: true,
        status: 'failed',
        provider: 'Twilio',
        from: twilio.from || twilio.messagingServiceSid,
        detail: err?.message || 'Network error calling Twilio API.',
      };
    }
  }

  return {
    sent: false,
    accepted: false,
    delivered: false,
    configured: false,
    status: 'sandbox',
    provider: 'Sandbox Preview',
    from: 'ClinicFlow Lite SMS',
    detail: `Sandbox preview only — SMS NOT sent to ${normalizedPhone}.`,
  };
};

export const fetchTwilioMessageStatus = async (
  messageSid: string
): Promise<{ status: NotificationJobStatus; detail: string } | null> => {
  const twilio = getTwilioAuth();
  if (!twilio.accountSid || !twilio.authUser || !twilio.authPass || !messageSid) return null;

  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilio.accountSid}/Messages/${encodeURIComponent(messageSid)}.json`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${twilio.authUser}:${twilio.authPass}`).toString('base64')}`,
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: string; error_message?: string };
    const st = (data.status || '').toLowerCase();
    const mapped: NotificationJobStatus =
      st === 'delivered'
        ? 'delivered'
        : st === 'sent' || st === 'sending'
        ? 'sent'
        : st === 'failed' || st === 'undelivered'
        ? 'failed'
        : 'accepted';
    return {
      status: mapped,
      detail: data.error_message
        ? `Twilio status: ${st} — ${data.error_message}`
        : `Twilio live carrier status: ${st}`,
    };
  } catch {
    return null;
  }
};

export const fetchTextbeltMessageStatus = async (
  textId: string
): Promise<{ status: NotificationJobStatus; detail: string } | null> => {
  if (!textId || !isTextbeltConfigured()) return null;

  try {
    const res = await fetch(`https://textbelt.com/status/${encodeURIComponent(textId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: string };
    const st = (data.status || '').toUpperCase();
    const mapped: NotificationJobStatus =
      st === 'DELIVERED'
        ? 'delivered'
        : st === 'SENT' || st === 'SENDING'
        ? 'sent'
        : st === 'FAILED'
        ? 'failed'
        : 'accepted';
    return {
      status: mapped,
      detail: `Textbelt live carrier status: ${st || 'UNKNOWN'}`,
    };
  } catch {
    return null;
  }
};

export const fetchTextbeltQuota = async (): Promise<number | null> => {
  const key = getTextbeltApiKey();
  if (!key) return null;
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`https://textbelt.com/quota/${encodeURIComponent(key)}`, {
      signal: controller.signal,
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; quotaRemaining?: number };
    return data.success && typeof data.quotaRemaining === 'number' ? data.quotaRemaining : null;
  } catch {
    return null;
  }
};

export const dispatchThroughProviders = async (params: {
  channel: 'email' | 'sms' | 'both' | 'push';
  recipientEmail?: string;
  recipientPhone?: string;
  subject: string;
  message: string;
}): Promise<{
  email?: ProviderDeliveryResult;
  sms?: ProviderDeliveryResult;
  webhook?: { sent: boolean; detail: string };
}> => {
  const out: {
    email?: ProviderDeliveryResult;
    sms?: ProviderDeliveryResult;
    webhook?: { sent: boolean; detail: string };
  } = {};

  if (params.channel === 'email' || params.channel === 'both') {
    out.email = await sendEmailViaResend({
      to: params.recipientEmail || '',
      subject: params.subject,
      text: params.message,
    });
  }

  if (params.channel === 'sms' || params.channel === 'both') {
    out.sms = await sendSmsViaTwilio({
      to: params.recipientPhone || '',
      body: `${params.subject}: ${params.message}`,
    });
  }

  if (process.env.NOTIFICATION_WEBHOOK_URL) {
    try {
      const hookRes = await fetch(process.env.NOTIFICATION_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientEmail: params.recipientEmail || undefined,
          recipientPhone: params.recipientPhone || undefined,
          channel: params.channel,
          subject: params.subject,
          message: params.message,
          timestamp: new Date().toISOString(),
        }),
      });
      out.webhook = {
        sent: hookRes.ok,
        detail: hookRes.ok ? 'Forwarded to webhook' : `Webhook HTTP ${hookRes.status}`,
      };
    } catch (err: any) {
      out.webhook = { sent: false, detail: err?.message || 'Webhook error' };
    }
  }

  return out;
};

// Parse "10:00am - 11:00am" or "02:30 PM" or "20:00" into { hour: 0..23, minute: 0..59 }
export const parseTimeTo24Hour = (timeStr: string): { hour: number; minute: number } => {
  const startPart = timeStr.split(' - ')[0].trim();
  const ampm = startPart.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (ampm) {
    let h = parseInt(ampm[1], 10);
    const m = parseInt(ampm[2], 10);
    const period = ampm[3].toLowerCase();
    if (period === 'pm' && h < 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    return { hour: h, minute: m };
  }
  const h24 = startPart.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    return {
      hour: Math.min(23, Math.max(0, parseInt(h24[1], 10))),
      minute: Math.min(59, Math.max(0, parseInt(h24[2], 10))),
    };
  }
  return { hour: 9, minute: 0 };
};

export const isValidTimeZone = (tz: string): boolean => {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

// Converts local YYYY-MM-DD + HH:MM in given IANA timeZone into UTC ISO timestamp
export const zonedDateTimeToUtcIso = (
  dateStr: string,
  timeStr: string,
  timeZone: string = 'America/Toronto'
): string => {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date().toISOString();
  const { hour, minute } = parseTimeTo24Hour(timeStr);

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const getLocalMs = (utcMs: number) => {
    const parts = formatter.formatToParts(new Date(utcMs));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = parseInt(p.value, 10);
    }
    const hh = (map.hour || 0) % 24;
    return Date.UTC(map.year, (map.month || 1) - 1, map.day || 1, hh, map.minute || 0, 0);
  };

  const desiredLocalMs = Date.UTC(y, m - 1, d, hour, minute, 0);
  let guess = desiredLocalMs;
  for (let i = 0; i < 2; i++) {
    const renderedLocal = getLocalMs(guess);
    guess += desiredLocalMs - renderedLocal;
  }
  return new Date(guess).toISOString();
};

export const computeNextReminderOccurrenceIso = (
  reminder: PersonalReminder,
  afterDate: Date = new Date()
): string | null => {
  if (!reminder.enabled) return null;
  const tz = isValidTimeZone(reminder.timezone) ? reminder.timezone : 'America/Toronto';
  const baseUtcIso = zonedDateTimeToUtcIso(reminder.date, reminder.time, tz);
  const baseDate = new Date(baseUtcIso);

  if (reminder.frequency === 'once') {
    return baseDate.getTime() >= afterDate.getTime() - 10_000 ? baseUtcIso : null;
  }

  // Advance day-by-day up to 370 days in target timezone until strictly > afterDate
  const [startY, startM, startD] = reminder.date.split('-').map(Number);
  const startUtcNoon = new Date(Date.UTC(startY, startM - 1, startD, 12, 0, 0));
  const afterMs = afterDate.getTime();

  for (let offset = 0; offset <= 370; offset++) {
    const candDay = new Date(startUtcNoon.getTime() + offset * 86_400_000);
    const yyyy = candDay.getUTCFullYear();
    const mm = String(candDay.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(candDay.getUTCDate()).padStart(2, '0');
    const candDateStr = `${yyyy}-${mm}-${dd}`;
    const dow = candDay.getUTCDay();

    if (reminder.frequency === 'weekly' && offset % 7 !== 0) continue;
    if (
      reminder.frequency === 'custom-days' &&
      reminder.daysOfWeek &&
      reminder.daysOfWeek.length > 0 &&
      !reminder.daysOfWeek.includes(dow)
    ) {
      continue;
    }

    const occIso = zonedDateTimeToUtcIso(candDateStr, reminder.time, tz);
    if (new Date(occIso).getTime() > afterMs) {
      return occIso;
    }
  }
  return null;
};

export const formatJobToDispatchLog = (job: ScheduledNotificationJob): NotificationDispatchLog => {
  const status: NotificationDispatchLog['status'] =
    job.status === 'delivered'
      ? 'delivered'
      : job.status === 'accepted' || job.status === 'sent'
      ? 'accepted'
      : job.status === 'failed'
      ? 'failed'
      : 'sandbox';

  return {
    id: `log-${job.id}`,
    recipientEmail: job.recipientEmail,
    recipientPhone: job.recipientPhone,
    channel: job.channel,
    subject: job.subject,
    message: job.message,
    sentAt: new Date(job.processedAt || job.createdAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    status,
    detail: job.detail,
    providerMessageId: job.providerMessageId,
    emailResult:
      job.channel === 'email' || job.channel === 'both'
        ? {
            sent: job.emailStatus === 'accepted' || job.emailStatus === 'delivered',
            accepted: job.emailStatus === 'accepted' || job.emailStatus === 'delivered',
            delivered: job.emailStatus === 'delivered',
            configured: isEmailConfigured(),
            error: job.emailStatus === 'failed',
            provider: isEmailConfigured() ? 'Resend' : 'Sandbox Preview',
            providerMessageId: job.emailMessageId,
            detail: job.detail,
          }
        : undefined,
    smsResult:
      job.channel === 'sms' || job.channel === 'both'
        ? {
            sent:
              job.smsStatus === 'accepted' ||
              job.smsStatus === 'sent' ||
              job.smsStatus === 'delivered',
            accepted:
              job.smsStatus === 'accepted' ||
              job.smsStatus === 'sent' ||
              job.smsStatus === 'delivered',
            delivered: job.smsStatus === 'delivered',
            configured: isSmsConfigured(),
            error: job.smsStatus === 'failed',
            provider: isTextbeltConfigured()
              ? 'Textbelt'
              : isTwilioConfigured()
              ? 'Twilio'
              : 'Sandbox Preview',
            providerMessageId: job.smsMessageId,
            detail: job.detail,
          }
        : undefined,
  };
};

export const enqueueNotificationJob = (
  db: PersistedDatabase,
  params: {
    dedupeKey: string;
    userId: string;
    clinicId?: string;
    sourceType: ScheduledNotificationJob['sourceType'];
    sourceId?: string;
    channel: 'email' | 'sms' | 'both';
    recipientEmail?: string;
    recipientPhone?: string;
    subject: string;
    message: string;
    scheduledFor: string;
    timezone: string;
  }
): ScheduledNotificationJob | null => {
  // Duplicate prevention: do not create two non-cancelled jobs with same dedupeKey
  const duplicate = db.notificationJobs.find(
    (j) => j.dedupeKey === params.dedupeKey && j.status !== 'cancelled'
  );
  if (duplicate) return duplicate;

  const job: ScheduledNotificationJob = {
    id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dedupeKey: params.dedupeKey,
    userId: params.userId,
    clinicId: params.clinicId,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    channel: params.channel,
    recipientEmail: params.recipientEmail,
    recipientPhone: params.recipientPhone,
    subject: params.subject,
    message: params.message,
    scheduledFor: params.scheduledFor,
    timezone: params.timezone || 'America/Toronto',
    status: 'pending',
    detail: `Scheduled for ${new Date(params.scheduledFor).toLocaleString()}`,
    attempts: 0,
    createdAt: new Date().toISOString(),
  };

  db.notificationJobs = [job, ...db.notificationJobs.slice(0, 499)];
  return job;
};

export const cancelPendingJobsForSource = (db: PersistedDatabase, sourceId: string): number => {
  let count = 0;
  db.notificationJobs = db.notificationJobs.map((job) => {
    if (job.sourceId === sourceId && job.status === 'pending') {
      count++;
      return {
        ...job,
        status: 'cancelled',
        detail: 'Cancelled because appointment or reminder was updated/deleted.',
      };
    }
    return job;
  });
  return count;
};

export const executeNotificationJobNow = async (
  db: PersistedDatabase,
  job: ScheduledNotificationJob
): Promise<ScheduledNotificationJob> => {
  job.status = 'processing';
  job.attempts += 1;
  saveDatabase(db);

  const res = await dispatchThroughProviders({
    channel: job.channel,
    recipientEmail: job.recipientEmail,
    recipientPhone: job.recipientPhone,
    subject: job.subject,
    message: job.message,
  });

  const emailSt = res.email?.status;
  const smsSt = res.sms?.status;
  job.emailStatus = emailSt;
  job.smsStatus = smsSt;
  job.emailMessageId = res.email?.providerMessageId;
  job.smsMessageId = res.sms?.providerMessageId;
  job.providerMessageId = res.sms?.providerMessageId || res.email?.providerMessageId;
  job.provider = [res.email?.provider, res.sms?.provider].filter(Boolean).join(' + ');
  job.processedAt = new Date().toISOString();

  const statuses = [emailSt, smsSt].filter(Boolean) as NotificationJobStatus[];
  if (statuses.some((s) => s === 'delivered')) {
    job.status = statuses.some((s) => s === 'failed') ? 'failed' : 'delivered';
  } else if (statuses.some((s) => s === 'sent')) {
    job.status = statuses.some((s) => s === 'failed') ? 'failed' : 'sent';
  } else if (statuses.some((s) => s === 'accepted')) {
    job.status = statuses.some((s) => s === 'failed') ? 'failed' : 'accepted';
  } else if (statuses.some((s) => s === 'failed')) {
    job.status = 'failed';
  } else {
    job.status = 'sandbox';
  }

  const parts: string[] = [];
  if (res.email?.detail) parts.push(`Email: ${res.email.detail}`);
  if (res.sms?.detail) parts.push(`SMS: ${res.sms.detail}`);
  if (res.webhook?.detail) parts.push(`Webhook: ${res.webhook.detail}`);
  job.detail = parts.join(' | ') || 'Processed';

  const log = formatJobToDispatchLog(job);
  db.dispatchLogs = [log, ...db.dispatchLogs.slice(0, 99)];

  // If this was a personal reminder, update lastSentAt and schedule next recurring occurrence
  if (job.sourceType === 'personal-reminder' && job.sourceId) {
    const rem = db.personalReminders.find((r) => r.id === job.sourceId);
    if (rem) {
      rem.lastSentAt = job.processedAt;
      if (rem.enabled && rem.frequency !== 'once') {
        const nextIso = computeNextReminderOccurrenceIso(rem, new Date(Date.now() + 2000));
        rem.nextRunAt = nextIso || undefined;
        if (nextIso) {
          enqueueNotificationJob(db, {
            dedupeKey: `rem-${rem.id}-${nextIso}`,
            userId: rem.userId,
            sourceType: 'personal-reminder',
            sourceId: rem.id,
            channel: rem.method,
            recipientEmail: rem.recipientEmail,
            recipientPhone: rem.recipientPhone,
            subject: job.subject,
            message: job.message,
            scheduledFor: nextIso,
            timezone: rem.timezone,
          });
        }
      } else {
        rem.nextRunAt = undefined;
      }
    }
  }

  saveDatabase(db);
  return job;
};

export const scheduleAndSendAppointmentNotifications = async (
  db: PersistedDatabase,
  appointment: Appointment,
  clinic: ClinicFacility,
  opts: { eventType: 'booked' | 'rescheduled' | 'cancelled' }
): Promise<ScheduledNotificationJob[]> => {
  const tz = appointment.timezone || 'America/Toronto';
  const clinicAddress = appointment.clinicAddress || clinic.address;
  const clinicName = appointment.clinicName || clinic.name;
  const wantEmail = Boolean(appointment.consentEmail !== false && appointment.notificationEmail);
  const wantSms = Boolean(appointment.consentSms && appointment.notificationPhone);
  const channel: 'email' | 'sms' | 'both' | null =
    wantEmail && wantSms ? 'both' : wantSms ? 'sms' : wantEmail ? 'email' : null;

  const createdJobs: ScheduledNotificationJob[] = [];
  if (!channel) return createdJobs;

  // Cancel any prior pending reminder jobs if rescheduled or cancelled
  if (opts.eventType === 'cancelled' || opts.eventType === 'rescheduled') {
    cancelPendingJobsForSource(db, appointment.id);
  }

  // 1. Immediate Confirmation / Update / Cancellation Notification
  const actionLabel =
    opts.eventType === 'booked'
      ? 'Appointment Confirmed'
      : opts.eventType === 'rescheduled'
      ? 'Appointment Rescheduled'
      : 'Appointment Cancelled';

  const patientSuffix = appointment.bookedForOther
    ? ` for ${appointment.patientName}${appointment.patientRelationship ? ` (${appointment.patientRelationship})` : ''}`
    : '';

  const bodyMessage =
    opts.eventType === 'cancelled'
      ? `The appointment${patientSuffix} at ${clinicName} (${clinicAddress}) on ${appointment.date} at ${appointment.time} has been cancelled.`
      : `Confirmed${patientSuffix}: ${clinicName} (${clinicAddress}) on ${appointment.date} at ${appointment.time}. We look forward to seeing ${appointment.bookedForOther ? appointment.patientName : 'you'}.`;

  const immediateJob = enqueueNotificationJob(db, {
    dedupeKey: `apt-${appointment.id}-${opts.eventType}-${appointment.date}-${appointment.time}-${Date.now()}`,
    userId: appointment.patientId,
    clinicId: appointment.clinicId,
    sourceType: opts.eventType === 'booked' ? 'appointment-confirmation' : 'appointment-update',
    sourceId: appointment.id,
    channel,
    recipientEmail: wantEmail ? appointment.notificationEmail : undefined,
    recipientPhone: wantSms ? appointment.notificationPhone : undefined,
    subject: `${clinicName} — ${actionLabel}${appointment.bookedForOther ? ` for ${appointment.patientName}` : ''} (${appointment.date})`,
    message: bodyMessage,
    scheduledFor: new Date().toISOString(),
    timezone: tz,
  });

  if (immediateJob) {
    await executeNotificationJobNow(db, immediateJob);
    createdJobs.push(immediateJob);
  }

  if (opts.eventType === 'cancelled') {
    saveDatabase(db);
    return createdJobs;
  }

  // 2. Scheduled Appointment Reminders (only if in the future)
  const aptStartIso = zonedDateTimeToUtcIso(appointment.date, appointment.time, tz);
  const aptStartMs = new Date(aptStartIso).getTime();
  const nowMs = Date.now();

  const emailMins = appointment.emailReminderMinutes ?? 10080; // 7 days default
  if (wantEmail && emailMins > 0) {
    const emailFireMs = aptStartMs - emailMins * 60_000;
    if (emailFireMs > nowMs + 15_000) {
      const remJob = enqueueNotificationJob(db, {
        dedupeKey: `apt-${appointment.id}-email-rem-${appointment.date}-${appointment.time}-${emailMins}`,
        userId: appointment.patientId,
        clinicId: appointment.clinicId,
        sourceType: 'appointment-reminder',
        sourceId: appointment.id,
        channel: 'email',
        recipientEmail: appointment.notificationEmail,
        subject: `Reminder: Upcoming Visit${appointment.bookedForOther ? ` for ${appointment.patientName}` : ''} at ${clinicName} on ${appointment.date}`,
        message: `Reminder: The clinic visit${patientSuffix} at ${clinicName} (${clinicAddress}) is scheduled for ${appointment.date} at ${appointment.time}.`,
        scheduledFor: new Date(emailFireMs).toISOString(),
        timezone: tz,
      });
      if (remJob) createdJobs.push(remJob);
    }
  }

  const smsMins = appointment.smsReminderMinutes ?? 120; // 2 hours default
  if (wantSms && smsMins > 0) {
    const smsFireMs = aptStartMs - smsMins * 60_000;
    if (smsFireMs > nowMs + 15_000) {
      const remJob = enqueueNotificationJob(db, {
        dedupeKey: `apt-${appointment.id}-sms-rem-${appointment.date}-${appointment.time}-${smsMins}`,
        userId: appointment.patientId,
        clinicId: appointment.clinicId,
        sourceType: 'appointment-reminder',
        sourceId: appointment.id,
        channel: 'sms',
        recipientPhone: appointment.notificationPhone,
        subject: `${clinicName} Reminder`,
        message: `Reminder: ${appointment.bookedForOther ? `${appointment.patientName}'s` : 'Your'} visit at ${clinicName} (${clinicAddress}) is on ${appointment.date} at ${appointment.time}.`,
        scheduledFor: new Date(smsFireMs).toISOString(),
        timezone: tz,
      });
      if (remJob) createdJobs.push(remJob);
    }
  }

  saveDatabase(db);
  return createdJobs;
};

export const scheduleJobForPersonalReminder = (
  db: PersistedDatabase,
  reminder: PersonalReminder
): ScheduledNotificationJob | null => {
  cancelPendingJobsForSource(db, reminder.id);
  if (!reminder.enabled) {
    reminder.nextRunAt = undefined;
    saveDatabase(db);
    return null;
  }

  const nextIso = computeNextReminderOccurrenceIso(reminder, new Date());
  reminder.nextRunAt = nextIso || undefined;
  if (!nextIso) {
    saveDatabase(db);
    return null;
  }

  // Privacy-by-design: default lock-screen safe message omits specific health/title details
  const safeSubject = reminder.genericLockScreenText
    ? 'ClinicFlow Lite — Personal Reminder'
    : `ClinicFlow Reminder: ${reminder.title}`;
  const safeMessage = reminder.genericLockScreenText
    ? `You have a scheduled personal reminder for ${reminder.time}. Open ClinicFlow Lite to view details.`
    : `${reminder.title}${reminder.description ? ` — ${reminder.description}` : ''} (Scheduled for ${reminder.time})`;

  const job = enqueueNotificationJob(db, {
    dedupeKey: `rem-${reminder.id}-${nextIso}`,
    userId: reminder.userId,
    sourceType: 'personal-reminder',
    sourceId: reminder.id,
    channel: reminder.method,
    recipientEmail:
      reminder.method === 'email' || reminder.method === 'both'
        ? reminder.recipientEmail
        : undefined,
    recipientPhone:
      reminder.method === 'sms' || reminder.method === 'both'
        ? reminder.recipientPhone
        : undefined,
    subject: safeSubject,
    message: safeMessage,
    scheduledFor: nextIso,
    timezone: reminder.timezone,
  });

  saveDatabase(db);
  return job;
};
