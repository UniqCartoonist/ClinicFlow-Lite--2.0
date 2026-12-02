import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Map as GoogleMap, AdvancedMarker, Pin, useMap } from '@vis.gl/react-google-maps';
import {
  Search,
  MapPin,
  Phone,
  CheckCircle2,
  Building2,
  X,
  ExternalLink,
  AlertTriangle,
  Clock,
  Check,
  Lock,
  Crosshair,
} from 'lucide-react';
import { useClinic } from '../../context/ClinicContext';
import { translateTerm } from '../../i18n/translations';
import type { ClinicFacility, ClinicLookupItem, GooglePlaceProfile } from '../../types/clinic';

const GOOGLE_MAPS_JS_KEY = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const normalizeSearchText = (input: string): string =>
  input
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

const createSessionToken = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cf-gmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

interface AutocompletePrediction {
  placeId: string;
  mainText?: string;
  primaryText?: string;
  secondaryText?: string;
  description: string;
}

export interface ClinicAddressFinderProps {
  mode: 'select-registered' | 'new-clinic';
  selectedClinicId?: string;
  selectedPlace?: GooglePlaceProfile | null;
  onSelectRegisteredClinic?: (clinic: ClinicFacility) => void;
  onSelectNewClinicPlace?: (place: GooglePlaceProfile | null) => void;
  onRequestNewClinicSignup?: (place: GooglePlaceProfile) => void;
  query?: string;
  onQueryChange?: (q: string) => void;
  showQuickRegisteredList?: boolean;
  accentColor?: 'primary' | 'blue' | 'slate';
  placeholder?: string;
  inputId?: string;
  autoFocus?: boolean;
}

const MapCameraController: React.FC<{ lat: number; lng: number; recenterTick: number }> = ({
  lat,
  lng,
  recenterTick,
}) => {
  const map = useMap();
  const prevRef = useRef<{ lat: number; lng: number; recenterTick: number } | null>(null);

  useEffect(() => {
    if (!map) return;
    const prev = prevRef.current;
    if (prev && prev.lat === lat && prev.lng === lng && prev.recenterTick === recenterTick) {
      return;
    }
    const isInitialMount = !prev;
    prevRef.current = { lat, lng, recenterTick };
    if (isInitialMount && recenterTick === 0) {
      return;
    }
    map.panTo({ lat, lng });
    map.setZoom(15);
  }, [map, lat, lng, recenterTick]);

  return null;
};

export const ClinicAddressFinder: React.FC<ClinicAddressFinderProps> = ({
  mode,
  selectedClinicId,
  selectedPlace = null,
  onSelectRegisteredClinic,
  onSelectNewClinicPlace,
  onRequestNewClinicSignup,
  query: controlledQuery,
  onQueryChange,
  showQuickRegisteredList = true,
  accentColor = 'primary',
  placeholder,
  inputId = 'clinic-address-finder-input',
  autoFocus = false,
}) => {
  const { clinics, clinicConfigs, language } = useClinic();
  const tr = (en: string, fr: string) => (language === 'FR' ? fr : en);

  const [internalQuery, setInternalQuery] = useState('');
  const query = controlledQuery !== undefined ? controlledQuery : internalQuery;
  const setQuery = (next: string) => {
    if (onQueryChange) onQueryChange(next);
    else setInternalQuery(next);
  };

  const sessionTokenRef = useRef<string>(createSessionToken());
  const [predictions, setPredictions] = useState<AutocompletePrediction[]>([]);
  const [results, setResults] = useState<ClinicLookupItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [focusedPlace, setFocusedPlace] = useState<GooglePlaceProfile | null>(selectedPlace);
  const [showRegisteredBrowse, setShowRegisteredBrowse] = useState(false);
  const [recenterTick, setRecenterTick] = useState(0);

  useEffect(() => {
    setFocusedPlace(selectedPlace || null);
  }, [selectedPlace]);

  const localRegisteredMatches = useMemo<ClinicLookupItem[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const tokens = normalizeSearchText(trimmed).split(' ').filter(Boolean);
    if (tokens.length === 0) return [];
    return clinics
      .filter((c) => {
        const cfg = clinicConfigs[c.id];
        const haystack = normalizeSearchText(
          [
            c.name,
            cfg?.clinicBrandName || '',
            c.address,
            c.city,
            c.phone,
            ...(c.specialties || []),
          ].join(' ')
        );
        return tokens.every((tok) => haystack.includes(tok));
      })
      .map((clinic) => {
        const cfg = clinicConfigs[clinic.id];
        return {
          key: `cf:${clinic.id}`,
          registeredWithClinicFlow: true,
          clinic: {
            ...clinic,
            clinicLogo: cfg?.clinicLogo || clinic.clinicLogo,
            clinicBrandName: cfg?.clinicBrandName,
            bookingOpen: cfg?.bookingOpen,
          },
        };
      });
  }, [query, clinics, clinicConfigs]);

  const localRegisteredMatchesRef = useRef(localRegisteredMatches);
  localRegisteredMatchesRef.current = localRegisteredMatches;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setPredictions([]);
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      const langParam = language === 'FR' ? 'fr' : 'en';
      const token = sessionTokenRef.current;

      try {
        const [autoRes, searchRes] = await Promise.all([
          fetch(
            `/api/maps/autocomplete?q=${encodeURIComponent(trimmed)}&sessionToken=${encodeURIComponent(token)}&lang=${langParam}`
          ),
          fetch(`/api/maps/clinic-search?q=${encodeURIComponent(trimmed)}&lang=${langParam}`),
        ]);

        if (autoRes.status === 429 || searchRes.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        const autoData = autoRes.ok ? await autoRes.json().catch(() => null) : null;
        const searchData = searchRes.ok ? await searchRes.json().catch(() => null) : null;

        if (cancelled) return;
        if (autoData && Array.isArray(autoData.predictions)) {
          setPredictions(autoData.predictions);
        } else {
          setPredictions([]);
        }
        if (searchData && Array.isArray(searchData.results)) {
          setResults(searchData.results);
        } else {
          setResults(localRegisteredMatchesRef.current);
        }
      } catch {
        if (!cancelled) {
          setPredictions([]);
          setResults(localRegisteredMatchesRef.current);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, language]);

  const handleSelectPrediction = async (prediction: AutocompletePrediction) => {
    setLoading(true);
    const token = sessionTokenRef.current;
    sessionTokenRef.current = createSessionToken();
    const langParam = language === 'FR' ? 'fr' : 'en';

    try {
      const res = await fetch(
        `/api/maps/place-details?placeId=${encodeURIComponent(prediction.placeId)}&sessionToken=${encodeURIComponent(token)}&lang=${langParam}`
      );
      if (res.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { item?: ClinicLookupItem };
      const item = data.item;
      if (!item) return;

      setPredictions([]);
      setResults((prev) => {
        const rest = prev.filter((r) => r.key !== item.key);
        return [item, ...rest];
      });
      if (item.googlePlace) {
        setFocusedPlace(item.googlePlace);
      }

      if (mode === 'select-registered') {
        if (item.registeredWithClinicFlow && item.clinic && onSelectRegisteredClinic) {
          onSelectRegisteredClinic(item.clinic);
        }
      } else {
        if (!item.registeredWithClinicFlow && item.googlePlace?.hasListedPhone) {
          onSelectNewClinicPlace?.(item.googlePlace);
        } else {
          onSelectNewClinicPlace?.(null);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const mergedResults = useMemo<ClinicLookupItem[]>(() => {
    if (!query.trim()) return [];
    const seen = new Set<string>();
    const combined: ClinicLookupItem[] = [];
    for (const item of localRegisteredMatches) {
      if (!seen.has(item.key)) {
        seen.add(item.key);
        combined.push(item);
      }
    }
    for (const item of results) {
      if (!seen.has(item.key)) {
        seen.add(item.key);
        combined.push(item);
      }
    }
    return combined;
  }, [query, localRegisteredMatches, results]);

  const ringClass =
    accentColor === 'blue'
      ? 'focus:ring-blue-600'
      : accentColor === 'slate'
      ? 'focus:ring-slate-900'
      : 'focus:ring-[var(--cf-primary)]';

  const activeMapCoords = useMemo(() => {
    if (focusedPlace?.coordinates) return focusedPlace.coordinates;
    if (selectedClinicId) {
      const c = clinics.find((x) => x.id === selectedClinicId);
      if (c?.verifiedCoordinates) return c.verifiedCoordinates;
    }
    return null;
  }, [focusedPlace, selectedClinicId, clinics]);

  return (
    <div className="space-y-2.5">
      {/* Search Box */}
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          id={inputId}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (mode === 'new-clinic' && onSelectNewClinicPlace && !e.target.value.trim()) {
              onSelectNewClinicPlace(null);
              setFocusedPlace(null);
            }
          }}
          placeholder={
            placeholder ||
            (mode === 'new-clinic'
              ? tr(
                  'Search Google Maps by clinic name or street address...',
                  'Rechercher sur Google Maps par nom de clinique ou adresse...'
                )
              : tr(
                  'Type clinic name or street address (connected to Google Maps)...',
                  'Entrez le nom ou l’adresse de la clinique (connecté à Google Maps)...'
                ))
          }
          autoFocus={autoFocus}
          className={`w-full min-h-[42px] pl-9 pr-9 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 ${ringClass}`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setPredictions([]);
              setResults([]);
              if (mode === 'new-clinic') {
                setFocusedPlace(null);
                onSelectNewClinicPlace?.(null);
              }
            }}
            className="absolute right-2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label={tr('Clear search', 'Effacer la recherche')}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Autocomplete Suggestions */}
      {predictions.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-xs overflow-hidden">
          <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
            <span>{tr('Google Maps Address Suggestions', 'Suggestions d’adresses Google Maps')}</span>
            {loading && <span>{tr('Loading...', 'Chargement...')}</span>}
          </div>
          {predictions.slice(0, 5).map((pred) => (
            <button
              key={pred.placeId}
              type="button"
              onClick={() => handleSelectPrediction(pred)}
              className="w-full text-left px-3 py-2 hover:bg-slate-50 transition flex items-start gap-2 text-xs"
            >
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">
                  {pred.mainText || pred.primaryText || pred.description}
                </p>
                {pred.secondaryText && (
                  <p className="text-[11px] text-slate-500 truncate">{pred.secondaryText}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Search Results (ClinicFlow Registered vs Google Maps Unregistered) */}
      {query.trim().length >= 2 && (
        <div className="space-y-2">
          {loading && mergedResults.length === 0 && (
            <p className="text-xs text-slate-500 px-1">
              {tr('Searching ClinicFlow directory & Google Maps...', 'Recherche dans ClinicFlow et Google Maps...')}
            </p>
          )}

          {mergedResults.map((item) => {
            if (item.registeredWithClinicFlow && item.clinic) {
              const c = item.clinic;
              const isSelected = selectedClinicId === c.id;
              const cfg = clinicConfigs[c.id];
              const logoSrc = cfg?.clinicLogo || c.clinicLogo;
              const bookingEnabled = cfg ? cfg.bookingOpen : true;

              if (mode === 'new-clinic') {
                return (
                  <div
                    key={item.key}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-100/80 opacity-75 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-700">{c.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {tr('Already Registered with ClinicFlow', 'Déjà enregistrée sur ClinicFlow')}
                      </span>
                    </div>
                    <p className="text-slate-600 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      <span>{c.address} · {c.city}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {tr(
                        'This clinic already has an active ClinicFlow profile and cannot be registered as a new clinic.',
                        'Cette clinique possède déjà un profil ClinicFlow actif.'
                      )}
                    </p>
                  </div>
                );
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setFocusedPlace(item.googlePlace || null);
                    onSelectRegisteredClinic?.(c);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition flex items-start gap-3 ${
                    isSelected
                      ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'bg-white border-slate-200 hover:border-[var(--cf-primary)]'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                    {logoSrc ? (
                      <img src={logoSrc} alt={`${c.name} logo`} className="w-full h-full object-contain" />
                    ) : (
                      <Building2 className="w-4 h-4 text-[var(--cf-primary)]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-slate-900">{c.name}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        {tr('Registered with ClinicFlow', 'Enregistrée sur ClinicFlow')}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-0.5 flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[var(--cf-primary)] shrink-0 mt-0.5" />
                      <span>{c.address} · {c.city}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-1">
                      {c.phone && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="w-3 h-3" />
                          {c.phone}
                        </span>
                      )}
                      {c.hours && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {translateTerm(c.hours, language)}
                        </span>
                      )}
                      <span className={`font-semibold ${bookingEnabled ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {bookingEnabled
                          ? tr('Online Booking Open', 'Réservation ouverte')
                          : tr('Booking Paused', 'Réservation en pause')}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-0.5 font-bold text-emerald-700 ml-auto">
                          <Check className="w-3.5 h-3.5" />
                          {tr('Selected', 'Sélectionnée')}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            }

            // Unregistered Google Maps Place
            const place = item.googlePlace;
            if (!place) return null;

            if (mode === 'select-registered') {
              return (
                <div
                  key={item.key}
                  aria-disabled="true"
                  className="p-3 rounded-xl border border-slate-200 bg-slate-100/80 opacity-65 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-600">{place.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                      {tr('Not Registered with ClinicFlow', 'Non enregistrée sur ClinicFlow')}
                    </span>
                  </div>
                  <p className="text-slate-500 flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                    <span>{place.formattedAddress}</span>
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {place.hasListedPhone && place.phone
                        ? place.phone
                        : tr('No public phone listed on Google Maps', 'Aucun téléphone public sur Google Maps')}
                    </span>
                    {place.googleMapsUri && (
                      <a
                        href={place.googleMapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-600 hover:underline font-medium"
                      >
                        <span>Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  {onRequestNewClinicSignup && (
                    <div className="pt-1.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        {place.hasListedPhone
                          ? tr(
                              'Available to sign up as a new clinic with its listed phone.',
                              'Disponible pour inscription comme nouvelle clinique.'
                            )
                          : tr(
                              'Cannot sign up: missing publicly listed phone number.',
                              'Inscription impossible : numéro public manquant.'
                            )}
                      </span>
                      {place.hasListedPhone && (
                        <button
                          type="button"
                          onClick={() => onRequestNewClinicSignup(place)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shrink-0"
                        >
                          {tr('Sign Up This Clinic', 'Inscrire cette clinique')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // mode === 'new-clinic'
            const isPlaceSelected = focusedPlace?.placeId === place.placeId && place.hasListedPhone;
            if (!place.hasListedPhone || !place.phone) {
              return (
                <div
                  key={item.key}
                  aria-disabled="true"
                  className="p-3 rounded-xl border border-slate-200 bg-slate-100/80 opacity-65 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-600">{place.name}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                      <AlertTriangle className="w-3 h-3" />
                      {tr('No Listed Phone Number', 'Aucun téléphone public')}
                    </span>
                  </div>
                  <p className="text-slate-500 flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                    <span>{place.formattedAddress}</span>
                  </p>
                  <p className="text-[11px] text-rose-700 font-medium">
                    {tr(
                      'Cannot sign up: a new clinic must have a publicly listed telephone number on Google Maps.',
                      'Inscription impossible : une nouvelle clinique doit avoir un numéro de téléphone public sur Google Maps.'
                    )}
                  </p>
                </div>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setFocusedPlace(place);
                  onSelectNewClinicPlace?.(place);
                }}
                className={`w-full text-left p-3 rounded-xl border transition text-xs space-y-1.5 ${
                  isPlaceSelected
                    ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20'
                    : 'bg-white border-slate-200 hover:border-slate-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{place.name}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    <Phone className="w-3 h-3" />
                    {tr('Listed Public Phone Verified', 'Téléphone public vérifié')}
                  </span>
                </div>
                <p className="text-slate-600 flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
                  <span>{place.formattedAddress}</span>
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-800">
                    <Lock className="w-3 h-3" />
                    {place.phone}
                  </span>
                  {isPlaceSelected ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <Check className="w-3.5 h-3.5" />
                      {tr('Selected for New Clinic Signup', 'Sélectionnée pour inscription')}
                    </span>
                  ) : (
                    <span className="font-semibold text-slate-700">
                      {tr('Select Clinic Address', 'Choisir cette adresse')}
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {!loading && mergedResults.length === 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {tr(
                `No clinics found matching "${query.trim()}". Try entering the full street number and city.`,
                `Aucune clinique trouvée pour « ${query.trim()} ». Essayez avec le numéro civique et la ville.`
              )}
            </div>
          )}
        </div>
      )}

      {/* Selected New Clinic Summary Banner */}
      {mode === 'new-clinic' && focusedPlace && focusedPlace.hasListedPhone && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-950 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{focusedPlace.name}</span>
            </span>
            {focusedPlace.googleMapsUri && (
              <a
                href={focusedPlace.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
              >
                <span>Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <p className="text-emerald-900">{focusedPlace.formattedAddress}</p>
          <p className="text-emerald-800 font-mono flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0" />
            <span>
              {tr('Public Listed Clinic Phone:', 'Téléphone public de la clinique :')}{' '}
              <strong>{focusedPlace.phone}</strong>
            </span>
          </p>
        </div>
      )}

      {/* Quick Toggle to Browse Registered ClinicFlow Clinics */}
      {mode === 'select-registered' && showQuickRegisteredList && !query.trim() && clinics.length > 0 && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setShowRegisteredBrowse((v) => !v)}
            className="text-[11px] font-bold text-[var(--cf-primary)] hover:underline"
          >
            {showRegisteredBrowse
              ? tr('Hide ClinicFlow registered clinics', 'Masquer les cliniques ClinicFlow')
              : tr(
                  `Browse registered ClinicFlow clinics (${clinics.length})`,
                  `Parcourir les cliniques ClinicFlow enregistrées (${clinics.length})`
                )}
          </button>

          {showRegisteredBrowse && (
            <div className="space-y-1.5">
              {clinics.map((c) => {
                const isSelected = selectedClinicId === c.id;
                const cfg = clinicConfigs[c.id];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setFocusedPlace(null);
                      onSelectRegisteredClinic?.(c);
                      setShowRegisteredBrowse(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition text-xs flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-emerald-50/70 border-emerald-500'
                        : 'bg-white border-slate-200 hover:border-[var(--cf-primary)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{c.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {c.address} · {c.city}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : cfg?.bookingOpen === false
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {isSelected
                        ? tr('Selected', 'Sélectionnée')
                        : tr('Registered', 'Enregistrée')}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Optional Embedded Google Map Preview when JS key and coordinates exist */}
      {GOOGLE_MAPS_JS_KEY && activeMapCoords && (
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-700 truncate">
              {focusedPlace?.name ||
                clinics.find((c) => c.id === selectedClinicId)?.name ||
                tr('Clinic Location Map', 'Carte de la clinique')}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setRecenterTick((t) => t + 1)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 transition"
                title={tr('Re-center map on clinic pin', 'Recentrer la carte sur la clinique')}
              >
                <Crosshair className="w-3 h-3" />
                <span>{tr('Re-center', 'Recentrer')}</span>
              </button>
              <a
                href={
                  focusedPlace?.googleMapsUri ||
                  `https://www.google.com/maps/search/?api=1&query=${activeMapCoords.lat},${activeMapCoords.lon}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 transition"
              >
                <span>{tr('Open', 'Ouvrir')}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
          <div className="h-56 sm:h-64 w-full touch-none overscroll-contain bg-slate-100">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={{ lat: activeMapCoords.lat, lng: activeMapCoords.lon }}
              defaultZoom={15}
              gestureHandling="greedy"
              zoomControl={true}
              fullscreenControl={true}
              mapTypeControl={false}
              streetViewControl={false}
              clickableIcons={true}
            >
              <MapCameraController
                lat={activeMapCoords.lat}
                lng={activeMapCoords.lon}
                recenterTick={recenterTick}
              />
              <AdvancedMarker position={{ lat: activeMapCoords.lat, lng: activeMapCoords.lon }}>
                <Pin />
              </AdvancedMarker>
            </GoogleMap>
          </div>
          <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500">
            {tr(
              'Drag to move · Pinch or use +/− buttons to zoom · Tap Re-center to return to pin',
              'Glissez pour déplacer · Pincez ou utilisez +/− pour zoomer · Appuyez sur Recentrer pour revenir'
            )}
          </div>
        </div>
      )}
    </div>
  );
};
