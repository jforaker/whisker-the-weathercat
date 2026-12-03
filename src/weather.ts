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

export interface Day {
  date: string;
  maxC: number;
  minC: number;
  code: number | null;
  pop: number | null;
  sunrise: string | null;
  sunset: string | null;
  peakUv: number | null;
  maxWindKmh: number | null;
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
  today: Day;
  outlook: Day[];
  /** The next 24 hours, starting with the current hour. */
  hours: Hour[];
}

export function hourOf(localIso: string): number {
  return Number(localIso.slice(11, 13));
}

/** The place's local wall-clock time as "YYYY-MM-DDTHH:MM", from the forecast's UTC offset. */
export function placeNow(raw: RawForecast, nowMs = Date.now()): string {
  return new Date(nowMs + (raw.utc_offset_seconds ?? 0) * 1000).toISOString().slice(0, 16);
}

/**
 * Normalise Open-Meteo's parallel arrays into something the UI and the
 * report writer can reason about. All times stay as local wall-clock strings
 * so we never have to juggle the browser's time zone against the place's.
 *
 * Pass `now` (a local time from placeNow) to replay a cached forecast: when it
 * is a later hour than the forecast's own "current" reading, the current
 * conditions come from that hour of the hourly forecast instead. Returns null
 * when the forecast no longer covers `now`.
 */
export function buildModel(raw: RawForecast, place: Place, now?: string): WeatherModel | null {
  const c = raw.current;
  const live = !now || now.slice(0, 13) <= c.time.slice(0, 13);
  const nowIso = live ? c.time : now;
  const hourKey = nowIso.slice(0, 13); // "YYYY-MM-DDTHH"
  const h = raw.hourly;

  let start = h.time.findIndex((t) => t.slice(0, 13) >= hourKey);
  if (start < 0) {
    if (!live) return null;
    start = 0;
  }
  if (!live && h.time[start].slice(0, 13) !== hourKey) return null;

  const hours: Hour[] = [];
  for (let i = start; i < h.time.length && hours.length < 24; i++) {
    hours.push(readHour(h, i));
  }

  const date = nowIso.slice(0, 10);
  let dayIdx = raw.daily.time.indexOf(date);
  if (dayIdx < 0) {
    if (!live) return null;
    dayIdx = 0;
  }

  const current = live
    ? {
        time: c.time,
        hour: hourOf(c.time),
        tempC: c.temperature_2m,
        feelsC: c.apparent_temperature,
        code: c.weather_code,
        isDay: c.is_day === 1,
        windKmh: c.wind_speed_10m,
        precipMm: c.precipitation ?? 0,
      }
    : {
        time: nowIso,
        hour: hourOf(nowIso),
        tempC: h.temperature_2m[start],
        feelsC: h.apparent_temperature?.[start] ?? h.temperature_2m[start],
        code: h.weather_code[start],
        isDay: h.is_day[start] === 1,
        windKmh: h.wind_speed_10m?.[start] ?? c.wind_speed_10m,
        precipMm: h.precipitation?.[start] ?? 0,
      };

  const daily = raw.daily;
  const outlook = daily.time.slice(dayIdx, dayIdx + 7).map((day, offset): Day => {
    const i = dayIdx + offset;
    return {
      date: day,
      maxC: daily.temperature_2m_max[i],
      minC: daily.temperature_2m_min[i],
      code: daily.weather_code?.[i] ?? null,
      pop: daily.precipitation_probability_max?.[i] ?? null,
      sunrise: daily.sunrise?.[i] ?? null,
      sunset: daily.sunset?.[i] ?? null,
      peakUv: daily.uv_index_max?.[i] ?? null,
      maxWindKmh: daily.wind_speed_10m_max?.[i] ?? null,
    };
  });

  return {
    place,
    current,
    today: { ...outlook[0], date },
    outlook,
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

function readHour(h: RawForecast['hourly'], i: number): Hour {
  return {
    time: h.time[i],
    hour: hourOf(h.time[i]),
    tempC: h.temperature_2m[i],
    pop: h.precipitation_probability?.[i] ?? null,
    precipMm: h.precipitation?.[i] ?? 0,
    code: h.weather_code[i],
    isDay: h.is_day[i] === 1,
  };
}

/** All hourly entries belonging to a specific local calendar date ("YYYY-MM-DD"). */
export function hoursForDate(raw: RawForecast, date: string): Hour[] {
  const h = raw.hourly;
  const out: Hour[] = [];
  for (let i = 0; i < h.time.length; i++) {
    if (h.time[i].slice(0, 10) === date) out.push(readHour(h, i));
  }
  return out;
}

/**
 * Pick a representative landing hour when the user taps a future day in the 7-day
 * outlook. For wet days, jump straight to a wet daytime hour so Whisker's pose
 * matches the day's icon; otherwise land in early afternoon (2 PM / 12 PM).
 */
export function pickDefaultHourForDate(raw: RawForecast, date: string, dayCode: number | null): string | null {
  const hours = hoursForDate(raw, date);
  if (hours.length === 0) return null;

  if (dayCode !== null && isWetSky(describeCode(dayCode).sky)) {
    const wetDaytime = hours.find(
      (h) =>
        h.hour >= 8 &&
        h.hour <= 20 &&
        ((h.pop ?? 0) >= 50 || h.precipMm >= 0.3 || isWetSky(describeCode(h.code).sky)),
    );
    if (wetDaytime) return wetDaytime.time;

    let wettest: Hour | null = null;
    for (const h of hours) {
      if ((h.pop ?? 0) > (wettest?.pop ?? 0) || h.precipMm > (wettest?.precipMm ?? 0)) {
        wettest = h;
      }
    }
    if (wettest && ((wettest.pop ?? 0) > 0 || wettest.precipMm > 0)) return wettest.time;
  }

  return (
    hours.find((h) => h.hour === 14)?.time ??
    hours.find((h) => h.hour === 12)?.time ??
    hours[Math.floor(hours.length / 2)].time
  );
}

const shortWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const longWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' });

/** Human label for a YYYY-MM-DD date relative to the place's local today. */
export function formatDayLabel(date: string, todayDate: string, style: 'short' | 'long' = 'short'): string {
  if (date === todayDate) return 'Today';
  const targetMs = Date.parse(`${date}T00:00:00Z`);
  const todayMs = Date.parse(`${todayDate}T00:00:00Z`);
  if (Number.isFinite(targetMs) && Number.isFinite(todayMs) && Math.round((targetMs - todayMs) / 86_400_000) === 1) {
    return 'Tomorrow';
  }
  const d = new Date(`${date}T00:00:00Z`);
  return (style === 'long' ? longWeekday : shortWeekday).format(d);
}
