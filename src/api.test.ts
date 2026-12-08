import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchForecast, RequestError, searchPlaces } from './api';

const minden = { name: 'Minden', latitude: 38.95, longitude: -119.76, admin1: 'Nevada', admin2: 'Douglas', country: 'United States', country_code: 'US' };
const mindenLA = { name: 'Minden', latitude: 32.6, longitude: -93.28, admin1: 'Louisiana', country: 'United States', country_code: 'US' };
const mindenDE = { name: 'Minden', latitude: 52.29, longitude: 8.92, admin1: 'North Rhine-Westphalia', country: 'Germany', country_code: 'DE' };

/** Mock fetch: respond to geocoding searches by the `name` param. */
function mockGeo(byName: Record<string, unknown[]>) {
  const fetchMock = vi.fn(async (url: string) => {
    // The real geocoder is case-insensitive.
    const name = (new URL(url).searchParams.get('name') ?? '').toLowerCase();
    const results = byName[name];
    return new Response(JSON.stringify(results ? { results } : {}), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const queried = (m: ReturnType<typeof mockGeo>) =>
  m.mock.calls.map(([u]) => new URL(u as string).searchParams.get('name'));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('searchPlaces', () => {
  it.each(['santa cruz ca', 'santa cruz, ca', 'Santa Cruz California'])(
    'uses a scoped geocoder query for %j before accepting fuzzy name matches',
    async (query) => {
      const santaCruz = { ...minden, name: 'Santa Cruz', admin1: 'California' };
      const m = mockGeo({
        'santa cruz, california': [santaCruz],
        'santa cruz ca': [{ ...mindenDE, name: 'Santa Cruz Cabrália' }],
      });
      expect((await searchPlaces(query))[0]).toMatchObject({ name: 'Santa Cruz', admin1: 'California' });
      expect(queried(m).map((name) => name?.toLowerCase())).toEqual(['santa cruz, california']);
      expect(new URL(m.mock.calls[0][0]).searchParams.get('countryCode')).toBe('US');
    },
  );

  it('returns nothing for an empty query without hitting the network', async () => {
    const m = mockGeo({});
    expect(await searchPlaces('  ,. ')).toEqual([]);
    expect(m).not.toHaveBeenCalled();
  });

  it('searches a plain name with a single request', async () => {
    const m = mockGeo({ minden: [minden, mindenLA] });
    const res = await searchPlaces('minden');
    expect(res.map((r) => r.admin1)).toEqual(['Nevada', 'Louisiana']);
    expect(m).toHaveBeenCalledTimes(1);
  });

  it('strips extra fields down to the Place shape', async () => {
    mockGeo({ minden: [minden] });
    const [r] = await searchPlaces('minden');
    expect(r).toEqual({
      name: 'Minden',
      latitude: 38.95,
      longitude: -119.76,
      admin1: 'Nevada',
      country: 'United States',
    });
  });

  it.each(['minden nv', 'minden, nv', 'minden. nv', 'Minden NV', 'minden nevada'])(
    'finds Nevada for %j',
    async (q) => {
      mockGeo({ 'minden': [mindenLA, mindenDE, minden] });
      const res = await searchPlaces(q);
      expect(res).toHaveLength(1);
      expect(res[0].admin1).toBe('Nevada');
    },
  );

  it('matches on county and country hints', async () => {
    mockGeo({ minden: [minden, mindenDE] });
    expect((await searchPlaces('minden germany'))[0].country).toBe('Germany');
    expect((await searchPlaces('minden de'))[0].country).toBe('Germany');
    expect((await searchPlaces('minden douglas'))[0].admin1).toBe('Nevada');
  });

  it('only expands US state abbreviations for US results', async () => {
    // "la" is Louisiana in the US; it must not match a non-US place by abbreviation.
    mockGeo({ minden: [mindenDE, mindenLA] });
    const res = await searchPlaces('minden la');
    expect(res.map((r) => r.admin1)).toEqual(['Louisiana']);
  });

  it('handles multi-word names followed by a hint', async () => {
    const ny = { name: 'New York', latitude: 40.7, longitude: -74, admin1: 'New York', country: 'United States', country_code: 'US' };
    const m = mockGeo({ 'new york': [ny], 'new york ny': [] });
    const res = await searchPlaces('new york ny');
    expect(res[0].name).toBe('New York');
    expect(queried(m)).toEqual(['new york, new york', 'new york ny', 'new york']);
  });

  it('falls back to unfiltered name results when no hint matches', async () => {
    mockGeo({ minden: [minden, mindenLA] });
    const res = await searchPlaces('minden zz');
    expect(res.map((r) => r.admin1)).toEqual(['Nevada', 'Louisiana']);
  });

  it('returns nothing when no prefix of the query finds a place', async () => {
    mockGeo({});
    expect(await searchPlaces('qwerty nv')).toEqual([]);
  });

  it('caps results at six', async () => {
    mockGeo({ springfield: Array.from({ length: 10 }, (_, i) => ({ ...minden, name: `S${i}` })) });
    expect(await searchPlaces('springfield')).toHaveLength(6);
  });
});

describe('request retries', () => {
  it('retries transient network failures and then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [minden] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await searchPlaces('minden');
    expect(res).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up after three failed attempts with a RequestError', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchPlaces('minden')).rejects.toBeInstanceOf(RequestError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry HTTP error responses', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('nope', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchPlaces('minden')).rejects.toThrow(/500/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry aborted requests', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    const fetchMock = vi.fn().mockRejectedValue(abort);
    vi.stubGlobal('fetch', fetchMock);
    await expect(searchPlaces('minden')).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('fetchForecast', () => {
  it('bypasses the browser HTTP cache when fetching live forecasts', async () => {
    const raw = {
      timezone: 'America/Los_Angeles',
      utc_offset_seconds: -28800,
      current: {
        time: '2026-12-03T13:30',
        temperature_2m: 15,
        apparent_temperature: 13,
        weather_code: 0,
        is_day: 1,
        wind_speed_10m: 10,
        precipitation: 0,
      },
      hourly: {
        time: ['2026-12-03T13:00'],
        temperature_2m: [15],
        precipitation_probability: [0],
        precipitation: [0],
        weather_code: [0],
        is_day: [1],
      },
      daily: {
        time: ['2026-12-03'],
        temperature_2m_max: [16],
        temperature_2m_min: [8],
      },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(raw), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await fetchForecast(36.9741, -122.0308);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('api.open-meteo.com/v1/forecast'),
      expect.objectContaining({ cache: 'no-store' }),
    );
  });
});
