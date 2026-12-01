import type { Place, RawForecast } from './api';

export type Sky = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

/** WMO weather interpretation codes, as used by Open-Meteo. */
export function describeCode(code: number): { label: string; sky: Sky } {
  if (code === 0) return { label: 'Clear', sky: 'clear' };
  if (code === 1) return { label: 'Mostly clear', sky: 'clear' };
  if (code === 2) return { label: 'Partly cloudy', sky: 'partly' };
  if (code === 3) return { label: 'Overcast', sky: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Foggy', sky: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', sky: 'drizzle' };
  if (code === 61 || code === 80) return { label: 'Light rain', sky: 'rain' };
  if (code === 63 || code === 81) return { label: 'Rain', sky: 'rain' };
  if (code === 65 || code === 82) return { label: 'Heavy rain', sky: 'rain' };
  if (code === 66 || code === 67) return { label: 'Freezing rain', sky: 'rain' };
  if (code === 71 || code === 85) return { label: 'Light snow', sky: 'snow' };
  if (code === 73) return { label: 'Snow', sky: 'snow' };
  if (code === 75 || code === 86) return { label: 'Heavy snow', sky: 'snow' };
  if (code === 77) return { label: 'Snow grains', sky: 'snow' };
  if (code >= 95) return { label: 'Thunderstorm', sky: 'storm' };
  return { label: 'Unsettled', sky: 'cloudy' };
}

export function isWetSky(sky: Sky): boolean {
  return sky === 'drizzle' || sky === 'rain' || sky === 'snow' || sky === 'storm';
}

export interface Hour {
  /** Local ISO time from the API, e.g. "2026-12-01T14:00". */
  time: string;
  /** Local hour of day, 0–23. */
  hour: number;
  tempC: number;
  /** Chance of precipitation in %, or null when the model doesn't provide it. */
  pop: number | null;
  precipMm: number;
  code: number;
  isDay: boolean;
}

export interface WeatherModel {
  place: Place;
  current: {
    time: string;
    hour: number;
    tempC: number;
    feelsC: number;
    code: number;
    isDay: boolean;
    windKmh: number;
    precipMm: number;
  };
  today: { date: string; maxC: number; minC: number };
  /** The next 24 hours, starting with the current hour. */
  hours: Hour[];
}

export function hourOf(localIso: string): number {
  return Number(localIso.slice(11, 13));
}

/**
 * Normalise Open-Meteo's parallel arrays into something the UI and the
 * report writer can reason about. All times stay as local wall-clock strings
 * so we never have to juggle the browser's time zone against the place's.
 */
export function buildModel(raw: RawForecast, place: Place): WeatherModel {
  const c = raw.current;
  const currentHourKey = c.time.slice(0, 13); // "YYYY-MM-DDTHH"
  let start = raw.hourly.time.findIndex((t) => t.slice(0, 13) >= currentHourKey);
  if (start < 0) start = 0;

  const hours: Hour[] = [];
  for (let i = start; i < raw.hourly.time.length && hours.length < 24; i++) {
    hours.push({
      time: raw.hourly.time[i],
      hour: hourOf(raw.hourly.time[i]),
      tempC: raw.hourly.temperature_2m[i],
      pop: raw.hourly.precipitation_probability?.[i] ?? null,
      precipMm: raw.hourly.precipitation?.[i] ?? 0,
      code: raw.hourly.weather_code[i],
      isDay: raw.hourly.is_day[i] === 1,
    });
  }

  const date = c.time.slice(0, 10);
  let dayIdx = raw.daily.time.indexOf(date);
  if (dayIdx < 0) dayIdx = 0;

  return {
    place,
    current: {
      time: c.time,
      hour: hourOf(c.time),
      tempC: c.temperature_2m,
      feelsC: c.apparent_temperature,
      code: c.weather_code,
      isDay: c.is_day === 1,
      windKmh: c.wind_speed_10m,
      precipMm: c.precipitation ?? 0,
    },
    today: {
      date,
      maxC: raw.daily.temperature_2m_max[dayIdx],
      minC: raw.daily.temperature_2m_min[dayIdx],
    },
    hours,
  };
}

export type Unit = 'C' | 'F';

export function toUnit(celsius: number, unit: Unit): number {
  return Math.round(unit === 'C' ? celsius : (celsius * 9) / 5 + 32);
}

export function formatTemp(celsius: number, unit: Unit): string {
  return `${toUnit(celsius, unit)}°`;
}

/** 0 → "12 AM", 13 → "1 PM". */
export function formatHour(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${hour < 12 ? 'AM' : 'PM'}`;
}
