// Soft, gentle Web Audio API UI sound effects for ClinicFlow Lite.
// Tuned specifically for low volume, warm rounded transients, and zero jarring buzzers.

const STORAGE_KEY = 'cf_sound_effects_enabled';
const PREF_EVENT = 'cf-sound-pref-changed';

let sharedAudioCtx: AudioContext | null = null;
let lastClickTimestamp = 0;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }

  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
};

export const isSoundEnabled = (): boolean => {
  if (typeof window === 'undefined') return true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === null) return true;
    return stored !== 'false';
  } catch {
    return true;
  }
};

export const setSoundEnabled = (enabled: boolean): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(PREF_EVENT, { detail: enabled }));
  } catch {
    // Ignore storage quota errors
  }
};

export const subscribeSoundPreference = (listener: (enabled: boolean) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<boolean>).detail;
    listener(typeof detail === 'boolean' ? detail : isSoundEnabled());
  };
  window.addEventListener(PREF_EVENT, handler);
  return () => window.removeEventListener(PREF_EVENT, handler);
};

// Helper to play a single soft, low-passed tone with smooth attack & exponential fade
const playTone = (options: {
  startFreq: number;
  endFreq?: number;
  durationSec: number;
  peakGain: number;
  delaySec?: number;
  type?: OscillatorType;
}) => {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime + (options.delaySec || 0);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = options.type || 'sine';
    osc.frequency.setValueAtTime(options.startFreq, now);
    if (options.endFreq && options.endFreq !== options.startFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(40, options.endFreq),
        now + options.durationSec
      );
    }

    // Gentle low-pass filter strips high-frequency click harshness
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);

    // Smooth envelope: subtle 4ms fade-in prevents speaker pop, soft tail decay
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(options.peakGain, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + options.durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + options.durationSec + 0.015);
  } catch {
    // Ignore blocked Web Audio errors silently
  }
};

/**
 * Satisfying, muted soft wooden/marimba tap for buttons, navigation tabs, and list rows.
 */
export const playSoftClick = (): void => {
  if (!isSoundEnabled()) return;
  const nowMs = Date.now();
  if (nowMs - lastClickTimestamp < 45) return; // debounce rapid double events
  lastClickTimestamp = nowMs;

  playTone({
    startFreq: 540,
    endFreq: 310,
    durationSec: 0.042,
    peakGain: 0.068,
    type: 'sine',
  });
};

/**
 * Subtle soft pitch tick for checkboxes, switches, and radio options.
 */
export const playSoftToggle = (checked: boolean): void => {
  if (!isSoundEnabled()) return;
  const nowMs = Date.now();
  if (nowMs - lastClickTimestamp < 40) return;
  lastClickTimestamp = nowMs;

  playTone({
    startFreq: checked ? 460 : 520,
    endFreq: checked ? 640 : 380,
    durationSec: 0.055,
    peakGain: 0.058,
    type: 'sine',
  });
};

/**
 * Warm, gentle two-note major ascending chime (C5 -> E5) for bookings, saves, & check-ins.
 */
export const playConfirmChime = (): void => {
  if (!isSoundEnabled()) return;

  // Root note: C5 (523.25 Hz)
  playTone({
    startFreq: 523.25,
    durationSec: 0.16,
    peakGain: 0.072,
    delaySec: 0,
    type: 'sine',
  });

  // Soft major-third harmonic note: E5 (659.25 Hz)
  playTone({
    startFreq: 659.25,
    durationSec: 0.24,
    peakGain: 0.084,
    delaySec: 0.07,
    type: 'sine',
  });

  // Soft triangle overtone for warmth
  playTone({
    startFreq: 1046.5,
    durationSec: 0.18,
    peakGain: 0.022,
    delaySec: 0.075,
    type: 'triangle',
  });
};

/**
 * Mild, non-jarring descending soft chime (D5 -> B4) for deletions, cancellations, or alerts.
 */
export const playSoftNotice = (): void => {
  if (!isSoundEnabled()) return;

  playTone({
    startFreq: 587.33, // D5
    durationSec: 0.12,
    peakGain: 0.055,
    delaySec: 0,
    type: 'sine',
  });
  playTone({
    startFreq: 493.88, // B4
    durationSec: 0.18,
    peakGain: 0.055,
    delaySec: 0.065,
    type: 'sine',
  });
};
