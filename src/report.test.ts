import { describe, expect, it } from 'vitest';
import type { RawForecast } from './api';
import { writePreviewReport, writeReport, rainLine, chooseMood } from './report';
import {
  buildModel,
  formatDayLabel,
  formatHour,
  hoursForDate,
  pickDefaultHourForDate,
  placeNow,
  toUnit,
} from './weather';

const place = { name: 'Testville', latitude: 1, longitude: 2 };
const build = (raw: RawForecast) => buildModel(raw, place)!;
const t = (c: number) => `${Math.round(c)}°`;

/** Build a 48-hour forecast starting at midnight, with overrides per hour of day 0 (today). */
function forecast(opts: {
  nowHour: number;
  pop?: Record<number, number>;
  precip?: Record<number, number>;
  codes?: Record<number, number>;
  code?: number;
  isDay?: boolean;
  temp?: number;
  feels?: number;
  wind?: number;
}): RawForecast {
  const time: string[] = [];
  for (let d = 1; d <= 2; d++)
    for (let h = 0; h < 24; h++) time.push(`2026-12-0${d}T${String(h).padStart(2, '0')}:00`);
  const temp = opts.temp ?? 15;
  return {
    timezone: 'UTC',
    utc_offset_seconds: 0,
    current: {
      time: `2026-12-01T${String(opts.nowHour).padStart(2, '0')}:15`,
      temperature_2m: temp,
      apparent_temperature: opts.feels ?? temp,
      weather_code: opts.code ?? 2,
      is_day: opts.isDay === false ? 0 : 1,
      wind_speed_10m: opts.wind ?? 10,
      precipitation: 0,
    },
    hourly: {
      time,
      temperature_2m: time.map(() => temp),
      precipitation_probability: time.map((_, i) => opts.pop?.[i] ?? 0),
      precipitation: time.map((_, i) => opts.precip?.[i] ?? 0),
      weather_code: time.map((_, i) => opts.codes?.[i] ?? 2),
      is_day: time.map((_, i) => (i % 24 >= 7 && i % 24 < 18 ? 1 : 0)),
    },
    daily: {
      time: ['2026-12-01', '2026-12-02'],
      temperature_2m_max: [temp + 4, temp + 3],
      temperature_2m_min: [temp - 4, temp - 5],
    },
  };
}

const range = (from: number, to: number, v: number) =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, v]));

describe('buildModel', () => {
  it('starts the hourly list at the current hour and keeps 24 hours', () => {
    const m = build(forecast({ nowHour: 9 }));
    expect(m.hours[0].time).toBe('2026-12-01T09:00');
    expect(m.hours).toHaveLength(24);
    expect(m.today.maxC).toBe(19);
  });
});

describe('rainLine', () => {
  it('says nothing about rain when the hourly data is dry', () => {
    const m = build(forecast({ nowHour: 9, pop: range(0, 47, 10) }));
    expect(rainLine(m, 0)).toBeNull();
    const r = writeReport(m, t);
    expect(r.lines.join(' ')).not.toMatch(/\d (AM|PM)/);
  });

  it('uses the commute template for afternoon rain seen from the morning', () => {
    const m = build(forecast({ nowHour: 8, pop: range(16, 19, 80) }));
    expect(rainLine(m, 0)).toBe('Dry for lunch. Bring an umbrella for the trip home — rain from about 4 PM.');
  });

  it('quotes the first likely-wet hour', () => {
    const m = build(forecast({ nowHour: 13, pop: { 20: 70, 21: 75 } }));
    expect(rainLine(m, 0)).toMatch(/8 PM/);
    expect(rainLine(m, 0)).toMatch(/clear by 10 PM/);
  });

  it('ignores rain beyond the 12-hour look-ahead', () => {
    const m = build(forecast({ nowHour: 6, pop: { 20: 90 } }));
    expect(rainLine(m, 0)).toBeNull();
  });

  it('reports when current rain should stop', () => {
    const m = build(forecast({ nowHour: 10, code: 63, pop: range(10, 12, 90) }));
    expect(rainLine(m, 0)).toMatch(/1 PM/);
  });

  it('notices rain that never lets up', () => {
    const m = build(forecast({ nowHour: 10, code: 63, pop: range(0, 47, 90) }));
    expect(rainLine(m, 0)).toMatch(/Hood up|Not a day/);
  });

  it('counts modelled precipitation even when the chance is missing', () => {
    const raw = forecast({ nowHour: 9, precip: { 14: 1.2 } });
    raw.hourly.precipitation_probability = raw.hourly.time.map(() => null);
    expect(rainLine(build(raw), 0)).toMatch(/2 PM/);
  });

  it('mentions a slight chance at the peak hour only', () => {
    const m = build(forecast({ nowHour: 9, pop: { 12: 25, 15: 40 } }));
    expect(rainLine(m, 0)).toBe("Small chance of a shower around 3 PM. I wouldn't cancel anything.");
  });

  it('calls snow snow', () => {
    const m = build(forecast({ nowHour: 14, pop: range(18, 20, 80), codes: range(18, 20, 73), temp: -2 }));
    expect(rainLine(m, 1)).toMatch(/snow/i);
  });
});

describe('mood and flavour', () => {
  it('sleeps at night when dry and mild', () => {
    const m = build(forecast({ nowHour: 22, isDay: false, code: 0 }));
    expect(chooseMood(m)).toBe('night');
    expect(writeReport(m, t).lines[1]).toMatch(/stargazing/);
  });

  it('bundles up in the cold', () => {
    const m = build(forecast({ nowHour: 9, temp: -3, code: 1 }));
    expect(chooseMood(m)).toBe('cold');
    expect(writeReport(m, t).lines[1]).toMatch(/Scarf/);
  });

  it('wears a raincoat when it is raining now', () => {
    expect(chooseMood(build(forecast({ nowHour: 9, code: 61 })))).toBe('rainy');
  });

  it('puts on sunglasses for clear days', () => {
    expect(chooseMood(build(forecast({ nowHour: 12, code: 0, temp: 24 })))).toBe('sunny');
  });

  it('formats temperatures with the chosen unit', () => {
    const m = build(forecast({ nowHour: 12, code: 0, temp: 34 }));
    const f = (c: number) => `${toUnit(c, 'F')}°`;
    expect(writeReport(m, f).lines[1]).toContain('100°');
  });

  it('is stable for the same place and day', () => {
    const m = build(forecast({ nowHour: 9, pop: { 14: 80 } }));
    expect(writeReport(m, t)).toEqual(writeReport(m, t));
  });
});

describe('helpers', () => {
  it('formats hours', () => {
    expect([0, 9, 12, 15].map(formatHour)).toEqual(['12 AM', '9 AM', '12 PM', '3 PM']);
  });
  it('converts units', () => {
    expect(toUnit(0, 'F')).toBe(32);
    expect(toUnit(-40, 'F')).toBe(-40);
    expect(toUnit(21.6, 'C')).toBe(22);
  });
});

describe('replaying a cached forecast', () => {
  const raw = forecast({ nowHour: 9, temp: 10, pop: { 15: 80 } });
  raw.hourly.temperature_2m = raw.hourly.time.map((_, i) => i);

  it('uses the live reading when now matches the fetch', () => {
    const m = buildModel(raw, place, '2026-12-01T09:40')!;
    expect(m.current.tempC).toBe(10);
    expect(m.hours[0].time).toBe('2026-12-01T09:00');
  });

  it('rolls forward to the current hour using hourly data', () => {
    const m = buildModel(raw, place, '2026-12-01T13:05')!;
    expect(m.current.hour).toBe(13);
    expect(m.current.tempC).toBe(13);
    expect(m.hours[0].time).toBe('2026-12-01T13:00');
    expect(rainLine(m, 0)).toMatch(/3 PM/);
  });

  it('moves to the next day when the clock passes midnight', () => {
    const m = buildModel(raw, place, '2026-12-02T01:00')!;
    expect(m.today.date).toBe('2026-12-02');
    expect(m.today.maxC).toBe(13);
    expect(m.outlook).toEqual([expect.objectContaining({
      date: '2026-12-02',
      sunrise: null,
      peakUv: null,
    })]);
  });

  it('pairs the next day with its own sunrise and preserves zero daily values', () => {
    const next = {
      ...raw,
      daily: {
        ...raw.daily,
        sunrise: ['2026-12-01T07:10', '2026-12-02T07:11'],
        uv_index_max: [2.5, 0],
        wind_speed_10m_max: [26, 0],
        precipitation_probability_max: [45, 0],
      },
    };
    const m = buildModel(next, place, '2026-12-02T01:00')!;
    expect(m.outlook[0]).toMatchObject({
      date: '2026-12-02',
      sunrise: '2026-12-02T07:11',
      peakUv: 0,
      maxWindKmh: 0,
      pop: 0,
    });
  });

  it('gives up once the forecast no longer covers now', () => {
    expect(buildModel(raw, place, '2026-12-03T01:00')).toBeNull();
  });

  it('works out the place-local time from the UTC offset', () => {
    const r = { ...raw, utc_offset_seconds: -5 * 3600 };
    expect(placeNow(r, Date.UTC(2026, 11, 1, 14, 30))).toBe('2026-12-01T09:30');
  });

  it('preserves hourly precipitation when time-traveling to a wet hour', () => {
    const wetRaw = forecast({ nowHour: 9, precip: { 16: 2.4 }, codes: { 16: 63 } });
    const m = buildModel(wetRaw, place, '2026-12-01T16:00')!;
    expect(m.current.precipMm).toBe(2.4);
    expect(chooseMood(m)).toBe('rainy');
  });
});

describe('time-travel helpers and preview reports', () => {
  it('extracts all 24 hours for a given date', () => {
    const raw = forecast({ nowHour: 9 });
    const day2 = hoursForDate(raw, '2026-12-02');
    expect(day2).toHaveLength(24);
    expect(day2[0].time).toBe('2026-12-02T00:00');
    expect(day2[23].time).toBe('2026-12-02T23:00');
    expect(hoursForDate(raw, '2026-12-09')).toEqual([]);
  });

  it('picks a representative landing hour for future days', () => {
    const dryRaw = forecast({ nowHour: 9 });
    expect(pickDefaultHourForDate(dryRaw, '2026-12-02', 0)).toBe('2026-12-02T14:00');

    // Day 2 index 24+11 = 35 is 11 AM tomorrow.
    const wetRaw = forecast({ nowHour: 9, pop: { 35: 80 }, codes: { 35: 63 } });
    expect(pickDefaultHourForDate(wetRaw, '2026-12-02', 63)).toBe('2026-12-02T11:00');
  });

  it('formats day labels relative to today', () => {
    expect(formatDayLabel('2026-12-01', '2026-12-01')).toBe('Today');
    expect(formatDayLabel('2026-12-02', '2026-12-01')).toBe('Tomorrow');
    expect(formatDayLabel('2026-12-03', '2026-12-01', 'long')).toBe('Thursday');
  });

  it('writes a wet preview report with clearing time and raincoat mood', () => {
    const raw = forecast({ nowHour: 9, pop: { 17: 80, 18: 75 }, codes: { 17: 63, 18: 61 } });
    const preview = buildModel(raw, place, '2026-12-01T17:00')!;
    const r = writePreviewReport(preview, t, '5 PM');
    expect(r.mood).toBe('rainy');
    expect(r.lines[0]).toMatch(/Rain around 5 PM, easing off by 7 PM/);
    expect(r.lines[1]).toContain('15°');
  });

  it('warns when rain is approaching shortly after a dry previewed hour', () => {
    const raw = forecast({ nowHour: 9, pop: { 16: 85 }, codes: { 14: 0, 16: 63 } });
    const preview = buildModel(raw, place, '2026-12-01T14:00')!;
    const r = writePreviewReport(preview, t, '2 PM');
    expect(r.mood).toBe('sunny');
    expect(r.lines[0]).toBe('Dry at 2 PM, though rain moves in around 4 PM.');
  });

  it('switches to nightcap mood and stargazing copy for clear nighttime hours', () => {
    const raw = forecast({ nowHour: 12, codes: { 22: 0 }, temp: 14 });
    const preview = buildModel(raw, place, '2026-12-01T22:00')!;
    const r = writePreviewReport(preview, t, '10 PM');
    expect(r.mood).toBe('night');
    expect(r.lines[0]).toMatch(/Clear and dry at 10 PM/);
  });

  it('mentions feels-like when it diverges from actual temperature', () => {
    const raw = forecast({ nowHour: 9, codes: { 15: 3 }, temp: 12 });
    raw.hourly.apparent_temperature = raw.hourly.time.map(() => 7);
    const preview = buildModel(raw, place, '2026-12-01T15:00')!;
    const r = writePreviewReport(preview, t, '3 PM');
    expect(r.lines[1]).toContain('12°, feeling like 7°');
  });
});
