import type { Place } from './api';
import type { Unit } from './weather';

const KEY = 'whisker:v1';

export interface Saved {
  place?: Place;
  unit?: Unit;
}

/** Browser storage can be missing or throw (private mode, blocked cookies); never let that break the app. */
export function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const data = JSON.parse(raw) as Saved;
    const place =
      data.place && typeof data.place.latitude === 'number' && typeof data.place.longitude === 'number'
        ? data.place
        : undefined;
    const unit = data.unit === 'C' || data.unit === 'F' ? data.unit : undefined;
    return { place, unit };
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

/** Fahrenheit for the few countries that use it, Celsius everywhere else. */
export function defaultUnit(): Unit {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && ['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH'].includes(region) ? 'F' : 'C';
  } catch {
    return 'C';
  }
}
