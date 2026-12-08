// Thin client for the free, keyless Open-Meteo APIs.

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
  /** True when the place came from the device's location rather than a search. */
  fromDevice?: boolean;
}

export interface RawForecast {
  timezone: string;
  /** The place's offset from UTC, used to work out its local "now" for a cached forecast. */
  utc_offset_seconds: number;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    is_day: number;
    wind_speed_10m: number;
    precipitation: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    apparent_temperature?: number[];
    wind_speed_10m?: number[];
    precipitation_probability: (number | null)[];
    precipitation: number[];
    weather_code: number[];
    is_day: number[];
  };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    weather_code?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
    sunrise?: (string | null)[];
    sunset?: (string | null)[];
    uv_index_max?: (number | null)[];
    wind_speed_10m_max?: (number | null)[];
  };
}

export class RequestError extends Error {}

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

async function getJson<T>(url: string, signal?: AbortSignal, cache?: RequestCache): Promise<T> {
  let res: Response | undefined;
  // Retry transient network failures (timeouts, dropped connections) a couple of times.
  for (let attempt = 0; attempt < 3 && !res; attempt++) {
    try {
      res = await fetch(url, { signal, cache });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      if (attempt === 2) {
        throw new RequestError('Could not reach the weather service. Check your connection.');
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  if (!res) throw new RequestError('Could not reach the weather service. Check your connection.');
  if (!res.ok) {
    throw new RequestError(`The weather service answered with an error (${res.status}).`);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new RequestError('The weather service sent back something unreadable.');
  }
}

const US_STATES: Record<string, string> = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california',
  co: 'colorado', ct: 'connecticut', de: 'delaware', fl: 'florida', ga: 'georgia',
  hi: 'hawaii', id: 'idaho', il: 'illinois', in: 'indiana', ia: 'iowa',
  ks: 'kansas', ky: 'kentucky', la: 'louisiana', me: 'maine', md: 'maryland',
  ma: 'massachusetts', mi: 'michigan', mn: 'minnesota', ms: 'mississippi', mo: 'missouri',
  mt: 'montana', ne: 'nebraska', nv: 'nevada', nh: 'new hampshire', nj: 'new jersey',
  nm: 'new mexico', ny: 'new york', nc: 'north carolina', nd: 'north dakota', oh: 'ohio',
  ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina',
  sd: 'south dakota', tn: 'tennessee', tx: 'texas', ut: 'utah', vt: 'vermont',
  va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming',
  dc: 'district of columbia',
};
const US_STATE_NAMES = Object.values(US_STATES).sort((a, b) => b.length - a.length);

interface GeoResult extends Place {
  country_code?: string;
  admin2?: string;
}

async function geoSearch(name: string, count: number, signal?: AbortSignal, countryCode?: string): Promise<GeoResult[]> {
  const params = new URLSearchParams({ name, count: String(count), language: 'en', format: 'json' });
  if (countryCode) params.set('countryCode', countryCode);
  const data = await getJson<{ results?: GeoResult[] }>(`${GEO_URL}?${params}`, signal);
  return data.results ?? [];
}

/** Does the free-text hint (e.g. "nv", "nevada", "united states") describe this result? */
function matchesHint(r: GeoResult, hint: string): boolean {
  const h = hint.toLowerCase();
  const fields = [r.admin1, r.admin2, r.country, r.country_code].map((f) => (f ?? '').toLowerCase());
  const state = r.country_code === 'US' ? (US_STATES[h] ?? '') : '';
  return fields.some((f) => f && (f === h || f.includes(h) || (state && f === state)));
}

/**
 * Query US state qualifiers before the geocoder limits the results. For other
 * hints, try matching the returned regions and counties locally.
 */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const tokens = query.split(/[\s,.]+/).filter(Boolean);
  if (!tokens.length) return [];

  const normalized = tokens.join(' ').toLowerCase();
  const stateHint = Object.keys(US_STATES).find((code) => normalized.endsWith(` ${code}`))
    ?? US_STATE_NAMES.find((state) => normalized.endsWith(` ${state}`));
  let qualified: GeoResult[] = [];
  if (stateHint && !US_STATE_NAMES.includes(normalized)) {
    const name = tokens.join(' ').slice(0, -(stateHint.length + 1));
    const state = US_STATES[stateHint] ?? stateHint;
    qualified = await geoSearch(`${name}, ${state}`, 6, signal, 'US');
  }
  let fallback: GeoResult[] = [];
  // Longest name first ("new york ny" -> "new york" + "ny"), then shorter prefixes.
  for (let k = tokens.length; !qualified.length && k >= Math.max(1, tokens.length - 2); k--) {
    const name = tokens.slice(0, k).join(' ');
    const hints = tokens.slice(k);
    const results = await geoSearch(name, hints.length ? 30 : 6, signal);
    if (!results.length) continue;
    if (!hints.length) {
      fallback = fallback.length ? fallback : results;
      break;
    }
    const matched = results.filter((r) => hints.every((h) => matchesHint(r, h)));
    if (matched.length) {
      fallback = matched;
      break;
    }
    if (!fallback.length) fallback = results;
  }

  return (qualified.length ? qualified : fallback).slice(0, 6).map(({ name, latitude, longitude, admin1, country }) => ({
    name,
    latitude,
    longitude,
    admin1,
    country,
  }));
}

export async function fetchForecast(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<RawForecast> {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    current: 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,precipitation',
    hourly:
      'temperature_2m,apparent_temperature,wind_speed_10m,precipitation_probability,precipitation,weather_code,is_day',
    daily: [
      'temperature_2m_max', 'temperature_2m_min', 'weather_code',
      'precipitation_probability_max', 'sunrise', 'sunset', 'uv_index_max', 'wind_speed_10m_max',
    ].join(','),
    timezone: 'auto',
    forecast_days: '7',
  });
  const data = await getJson<RawForecast>(`${FORECAST_URL}?${params}`, signal, 'no-store');
  if (!data?.current || !data.hourly?.time?.length || !data.daily?.time?.length) {
    throw new RequestError('The forecast came back incomplete. Try again in a moment.');
  }
  return data;
}

/**
 * Name the device's position ("Bristol, England"). Open-Meteo has no reverse
 * geocoder, so this uses BigDataCloud's free, keyless client-side endpoint.
 * Resolves to null on any failure: the caller keeps "My location".
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number,
  timeoutMs = 5000,
): Promise<Pick<Place, 'name' | 'admin1' | 'country'> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const params = new URLSearchParams({
      latitude: latitude.toFixed(4),
      longitude: longitude.toFixed(4),
      localityLanguage: 'en',
    });
    const data = await getJson<{
      city?: string;
      locality?: string;
      principalSubdivision?: string;
      countryName?: string;
    }>(`${REVERSE_URL}?${params}`, ctrl.signal);
    const name = (data.city || data.locality || '').trim();
    if (!name) return null;
    return { name, admin1: data.principalSubdivision || undefined, country: data.countryName || undefined };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
