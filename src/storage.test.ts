import { beforeEach, describe, expect, it } from 'vitest';
import type { RawForecast } from './api';
import { cacheForecast, loadCachedForecast, loadSaved, placeKey, save } from './storage';

const mem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});

const bristol = { name: 'Bristol', latitude: 51.4545, longitude: -2.5879 };
const raw = { hourly: { time: ['2026-12-01T00:00'] } } as unknown as RawForecast;

describe('storage', () => {
  beforeEach(() => mem.clear());

  it('treats nearby coordinates as the same place', () => {
    expect(placeKey(bristol)).toBe(placeKey({ latitude: 51.4511, longitude: -2.5851 }));
  });

  it('returns the cached forecast for the same place only, while fresh', () => {
    cacheForecast(bristol, raw, 1000);
    expect(loadCachedForecast(bristol, 2000)?.raw).toEqual(raw);
    expect(loadCachedForecast({ ...bristol, latitude: 40 }, 2000)).toBeNull();
    expect(loadCachedForecast(bristol, 1000 + 25 * 3600 * 1000)).toBeNull();
  });

  it('merges saved settings and drops malformed places', () => {
    save({ unit: 'F' });
    save({ places: [bristol, { name: 'bad' } as never] });
    expect(loadSaved()).toMatchObject({ unit: 'F', places: [bristol] });
  });

  it('survives corrupt or unavailable storage', () => {
    mem.set('whisker:v1', '{not json');
    expect(loadSaved()).toEqual({});
  });
});
