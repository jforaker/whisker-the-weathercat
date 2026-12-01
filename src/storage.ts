import type { Place, RawForecast } from './api';
import type { Unit } from './weather';

const KEY = 'whisker:v1';
const FORECAST_KEY = 'whisker:forecast';
export const MAX_SAVED = 8;
/** A cached forecast older than this is too stale to show. */
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface Saved {
  place?: Place;
  unit?: Unit;
  places?: Place[];
  iosHintDismissed?: boolean;
}

export interface CachedForecast {
  key: string;
  fetchedAt: number;
  raw: RawForecast;
}

function isPlace(p: unknown): p is Place {
  const x = p as Place;
  return !!x && typeof x.name === 'string' && typeof x.latitude === 'number' && typeof x.longitude === 'number';
}

/** Two places are "the same" if they're within about a kilometre. */
export function placeKey(p: Pick<Place, 'latitude' | 'longitude'>): string {
  return `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`;
}

/** Browser storage can be missing or throw (private mode, blocked cookies); never let that break the app. */
export function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const data = JSON.parse(raw) as Saved;
    return {
      place: isPlace(data.place) ? data.place : undefined,
      unit: data.unit === 'C' || data.unit === 'F' ? data.unit : undefined,
      places: Array.isArray(data.places) ? data.places.filter(isPlace).slice(0, MAX_SAVED) : undefined,
      iosHintDismissed: data.iosHintDismissed === true,
    };
  } catch {
    return {};
  }
}

export function save(update: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSaved(), ...update }));
  } catch {
    /* ignore */
  }
}

/** Only the most recent forecast is kept, so it can be shown offline. */
export function cacheForecast(place: Place, raw: RawForecast, fetchedAt = Date.now()): void {
  try {
    const entry: CachedForecast = { key: placeKey(place), fetchedAt, raw };
    localStorage.setItem(FORECAST_KEY, JSON.stringify(entry));
  } catch {
    /* ignore */
  }
}

export function loadCachedForecast(place: Place, nowMs = Date.now()): CachedForecast | null {
  try {
    const raw = localStorage.getItem(FORECAST_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CachedForecast;
    if (entry.key !== placeKey(place) || !entry.raw?.hourly?.time) return null;
    if (nowMs - entry.fetchedAt > CACHE_MAX_AGE_MS) return null;
    return entry;
  } catch {
    return null;
  }
}

/** Fahrenheit for the few countries that use it, Celsius everywhere else. */
export function defaultUnit(): Unit {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && ['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH'].includes(region) ? 'F' : 'C';
  } catch {
    return 'C';
  }
}
