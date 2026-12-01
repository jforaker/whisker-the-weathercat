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
  };
}

export class RequestError extends Error {}

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new RequestError('Could not reach the weather service. Check your connection.');
  }
  if (!res.ok) {
    throw new RequestError(`The weather service answered with an error (${res.status}).`);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new RequestError('The weather service sent back something unreadable.');
  }
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ name: query, count: '6', language: 'en', format: 'json' });
  const data = await getJson<{ results?: Place[] }>(`${GEO_URL}?${params}`, signal);
  return (data.results ?? []).map(({ name, latitude, longitude, admin1, country }) => ({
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
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    forecast_days: '2',
  });
  const data = await getJson<RawForecast>(`${FORECAST_URL}?${params}`, signal);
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
