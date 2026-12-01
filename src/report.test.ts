import { describe, expect, it } from 'vitest';
import type { RawForecast } from './api';
import { writeReport, rainLine, chooseMood } from './report';
import { buildModel, formatHour, toUnit } from './weather';

const place = { name: 'Testville', latitude: 1, longitude: 2 };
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
    const m = buildModel(forecast({ nowHour: 9 }), place);
    expect(m.hours[0].time).toBe('2026-12-01T09:00');
    expect(m.hours).toHaveLength(24);
    expect(m.today.maxC).toBe(19);
  });
});

describe('rainLine', () => {
  it('says nothing about rain when the hourly data is dry', () => {
    const m = buildModel(forecast({ nowHour: 9, pop: range(0, 47, 10) }), place);
    expect(rainLine(m, 0)).toBeNull();
    const r = writeReport(m, t);
    expect(r.lines.join(' ')).not.toMatch(/\d (AM|PM)/);
  });

  it('uses the commute template for afternoon rain seen from the morning', () => {
    const m = buildModel(forecast({ nowHour: 8, pop: range(16, 19, 80) }), place);
    expect(rainLine(m, 0)).toBe('Dry for lunch. Bring an umbrella for the trip home — rain from about 4 PM.');
  });

  it('quotes the first likely-wet hour', () => {
    const m = buildModel(forecast({ nowHour: 13, pop: { 20: 70, 21: 75 } }), place);
    expect(rainLine(m, 0)).toMatch(/8 PM/);
    expect(rainLine(m, 0)).toMatch(/clear by 10 PM/);
  });

  it('ignores rain beyond the 12-hour look-ahead', () => {
    const m = buildModel(forecast({ nowHour: 6, pop: { 20: 90 } }), place);
    expect(rainLine(m, 0)).toBeNull();
  });

  it('reports when current rain should stop', () => {
    const m = buildModel(forecast({ nowHour: 10, code: 63, pop: range(10, 12, 90) }), place);
    expect(rainLine(m, 0)).toMatch(/1 PM/);
  });

  it('notices rain that never lets up', () => {
    const m = buildModel(forecast({ nowHour: 10, code: 63, pop: range(0, 47, 90) }), place);
    expect(rainLine(m, 0)).toMatch(/Hood up|Not a day/);
  });

  it('counts modelled precipitation even when the chance is missing', () => {
    const raw = forecast({ nowHour: 9, precip: { 14: 1.2 } });
    raw.hourly.precipitation_probability = raw.hourly.time.map(() => null);
    expect(rainLine(buildModel(raw, place), 0)).toMatch(/2 PM/);
  });

  it('mentions a slight chance at the peak hour only', () => {
    const m = buildModel(forecast({ nowHour: 9, pop: { 12: 25, 15: 40 } }), place);
    expect(rainLine(m, 0)).toBe("Small chance of a shower around 3 PM. I wouldn't cancel anything.");
  });

  it('calls snow snow', () => {
    const m = buildModel(forecast({ nowHour: 14, pop: range(18, 20, 80), codes: range(18, 20, 73), temp: -2 }), place);
    expect(rainLine(m, 1)).toMatch(/snow/i);
  });
});

describe('mood and flavour', () => {
  it('sleeps at night when dry and mild', () => {
    const m = buildModel(forecast({ nowHour: 22, isDay: false, code: 0 }), place);
    expect(chooseMood(m)).toBe('night');
    expect(writeReport(m, t).lines[1]).toMatch(/stargazing/);
  });

  it('bundles up in the cold', () => {
    const m = buildModel(forecast({ nowHour: 9, temp: -3, code: 1 }), place);
    expect(chooseMood(m)).toBe('cold');
    expect(writeReport(m, t).lines[1]).toMatch(/Scarf/);
  });

  it('wears a raincoat when it is raining now', () => {
    expect(chooseMood(buildModel(forecast({ nowHour: 9, code: 61 }), place))).toBe('rainy');
  });

  it('puts on sunglasses for clear days', () => {
    expect(chooseMood(buildModel(forecast({ nowHour: 12, code: 0, temp: 24 }), place))).toBe('sunny');
  });

  it('formats temperatures with the chosen unit', () => {
    const m = buildModel(forecast({ nowHour: 12, code: 0, temp: 34 }), place);
    const f = (c: number) => `${toUnit(c, 'F')}°`;
    expect(writeReport(m, f).lines[1]).toContain('100°');
  });

  it('is stable for the same place and day', () => {
    const m = buildModel(forecast({ nowHour: 9, pop: { 14: 80 } }), place);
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
