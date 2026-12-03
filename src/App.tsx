import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchForecast,
  reverseGeocode,
  type Place,
  type RawForecast,
} from './api';
import { Cat, type CatPose } from './Cat';
import { useInstall } from './pwa';
import { isWetHour, writePreviewReport, writeReport } from './report';
import { placeLabel, SearchBar } from './SearchBar';
import { SkyIcon } from './SkyIcon';
import {
  cacheForecast,
  defaultUnit,
  loadCachedForecast,
  loadSaved,
  MAX_SAVED,
  placeKey,
  save,
} from './storage';
import {
  buildModel,
  describeCode,
  formatDayLabel,
  formatHour,
  formatTemp,
  hoursForDate,
  pickDefaultHourForDate,
  placeNow,
  type Day,
  type Hour,
  type Unit,
  type WeatherModel,
} from './weather';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string };

interface LastForecast {
  key: string;
  raw: RawForecast;
  fetchedAt: number;
}

const STALE_MS = 15 * 60 * 1000;
const GEO_TIMEOUT_MS = 12_000;
const GEO_MAX_AGE_MS = 10 * 60 * 1000;
const KMH_PER_MPH = 1.609344;
const SCROLL_EDGE_PX = 4;
const HOURLY_SCROLL_GAP_PX = 10;
const MIN_POP_BAR_PCT = 4;
const MIN_RANGE_BAR_PCT = 10;

const saved = loadSaved();

function isoDateOf(isoTimestamp: string): string {
  return isoTimestamp.slice(0, 10);
}

function formatFetchedAt(ms: number): string {
  const date = new Date(ms);
  const time = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const isToday = date.toDateString() === new Date().toDateString();
  if (isToday) return time;

  const dayName = date.toLocaleDateString([], { weekday: 'long' });
  return `${dayName} ${time}`;
}

function formatPreviewWhen(
  sameDay: boolean,
  hourText: string,
  dayShort: string,
  dayLong: string,
): string {
  if (sameDay) return hourText;
  if (dayShort === 'Tomorrow') return `${hourText} tomorrow`;
  return `${hourText} ${dayLong}`;
}

export default function App() {
  const [unit, setUnit] = useState<Unit>(saved.unit ?? defaultUnit());
  const [place, setPlace] = useState<Place | null>(saved.place ?? null);
  const [places, setPlaces] = useState<Place[]>(saved.places ?? []);
  const [model, setModel] = useState<WeatherModel | null>(null);
  const [rawForecast, setRawForecast] = useState<RawForecast | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(
    saved.place ? { kind: 'loading' } : { kind: 'idle' },
  );
  const [staleSince, setStaleSince] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const last = useRef<LastForecast | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const geoSupported =
    typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const { canInstall, install, showIosHint, dismissIosHint } = useInstall();

  const load = useCallback(async (p: Place) => {
    const key = placeKey(p);
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setSelectedTime(null);
    setSelectedDay(null);

    // Show the saved forecast straight away (rolled forward to now), then refresh it.
    if (last.current?.key !== key) {
      const cached = loadCachedForecast(p);
      last.current = cached;
      if (cached) {
        setRawForecast(cached.raw);
        setModel(buildModel(cached.raw, p, placeNow(cached.raw)));
      } else {
        setRawForecast(null);
        setModel(null);
      }
    }
    setStaleSince(null);
    setStatus({ kind: 'loading' });

    try {
      const raw = await fetchForecast(p.latitude, p.longitude, ctrl.signal);
      const fetchedAt = Date.now();
      last.current = { key, raw, fetchedAt };
      cacheForecast(p, raw, fetchedAt);
      setRawForecast(raw);
      setModel(buildModel(raw, p));
      setStatus({ kind: 'ready' });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;

      const prev = last.current?.key === key ? last.current : null;
      const fallback = prev
        ? buildModel(prev.raw, p, placeNow(prev.raw))
        : null;

      if (prev && fallback) {
        setRawForecast(prev.raw);
        setModel(fallback);
        setStaleSince(prev.fetchedAt);
        setStatus({ kind: 'ready' });
        return;
      }

      setRawForecast(null);
      setModel(null);
      setStatus({
        kind: 'error',
        message: (err as Error).message || 'Something went wrong.',
      });
    }
  }, []);

  // Refetch only when the location changes, not when a place is merely renamed.
  const currentKey = place ? placeKey(place) : null;
  const placeRef = useRef(place);
  placeRef.current = place;
  useEffect(() => {
    if (placeRef.current) load(placeRef.current);
  }, [currentKey, load]);

  useEffect(() => {
    if (place) save({ place });
  }, [place]);
  useEffect(() => {
    save({ places });
  }, [places]);

  // Refresh when the app comes back into view with an old forecast, or the connection returns.
  useEffect(() => {
    const refresh = (force: boolean) => {
      const currentPlace = placeRef.current;
      if (!currentPlace) return;

      const isStale =
        !last.current || Date.now() - last.current.fetchedAt > STALE_MS;
      if (force || isStale) {
        load(currentPlace);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refresh(false);
      }
    };
    const onOnline = () => refresh(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [load]);

  const pick = useCallback((p: Place) => {
    setNotice(null);
    setPlace(p);
  }, []);

  const locate = useCallback(() => {
    if (!geoSupported) return;
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        const here: Place = {
          name: 'My location',
          latitude,
          longitude,
          fromDevice: true,
        };
        const key = placeKey(here);
        pick(here);
        reverseGeocode(latitude, longitude).then((named) => {
          if (!named) return;
          const applyName = (entry: Place): Place => {
            if (entry.fromDevice && placeKey(entry) === key) {
              return { ...entry, ...named };
            }
            return entry;
          };
          setPlace((current) => (current ? applyName(current) : current));
          setPlaces((list) => list.map(applyName));
        });
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setNotice(
            "Location access is turned off, so I can't sniff out where you are. Search for a city instead.",
          );
        } else {
          setNotice(
            "I couldn't pin down your location just now. Try again, or search for a city.",
          );
        }
      },
      {
        enableHighAccuracy: false,
        timeout: GEO_TIMEOUT_MS,
        maximumAge: GEO_MAX_AGE_MS,
      },
    );
  }, [geoSupported, pick]);

  const isSaved =
    !!place && places.some((p) => placeKey(p) === placeKey(place));
  const toggleSaved = () => {
    if (!place) return;
    const key = placeKey(place);
    setPlaces((list) => {
      const alreadySaved = list.some((p) => placeKey(p) === key);
      if (alreadySaved) {
        return list.filter((p) => placeKey(p) !== key);
      }
      return [place, ...list].slice(0, MAX_SAVED);
    });
  };

  const changeUnit = (u: Unit) => {
    setUnit(u);
    save({ unit: u });
  };

  const t = useCallback((c: number) => formatTemp(c, unit), [unit]);

  const previewModel = useMemo(() => {
    if (!selectedTime || !rawForecast || !place) return null;
    return buildModel(rawForecast, place, selectedTime);
  }, [selectedTime, rawForecast, place]);

  const isTimeTraveling = previewModel !== null;
  const activeModel = previewModel ?? model;

  const resetTimeTravel = useCallback(() => {
    setSelectedTime(null);
    setSelectedDay(null);
  }, []);

  useEffect(() => {
    if (!isTimeTraveling) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resetTimeTravel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTimeTraveling, resetTimeTravel]);

  const stripHours = useMemo(() => {
    if (!model) return [];
    if (selectedDay && rawForecast) {
      const dayHrs = hoursForDate(rawForecast, selectedDay);
      if (dayHrs.length > 0) return dayHrs;
    }
    return model.hours;
  }, [model, selectedDay, rawForecast]);

  const activeHourIdx = useMemo(() => {
    if (stripHours.length === 0 || !selectedTime) return 0;
    const idx = stripHours.findIndex((h) => h.time === selectedTime);
    return idx >= 0 ? idx : 0;
  }, [stripHours, selectedTime]);

  const previewMeta = useMemo(() => {
    if (!previewModel || !model) return null;

    const previewDate = isoDateOf(previewModel.current.time);
    const sameDay = previewDate === model.today.date;
    const hourText = formatHour(previewModel.current.hour);
    const dayShort = formatDayLabel(previewDate, model.today.date, 'short');
    const dayLong = formatDayLabel(previewDate, model.today.date, 'long');
    const whenForReport = formatPreviewWhen(
      sameDay,
      hourText,
      dayShort,
      dayLong,
    );
    const badge = sameDay ? `Today, ${hourText}` : `${dayShort}, ${hourText}`;

    return { whenForReport, badge, previewDate, sameDay, dayLong };
  }, [previewModel, model]);

  const report = useMemo(() => {
    if (!activeModel) return null;
    if (previewMeta)
      return writePreviewReport(activeModel, t, previewMeta.whenForReport);
    return writeReport(activeModel, t);
  }, [activeModel, previewMeta, t]);

  const selectHourAt = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, stripHours.length - 1));
      const hour = stripHours[clamped];
      if (!hour) return;
      if (!selectedDay && clamped === 0) {
        resetTimeTravel();
      } else {
        setSelectedTime(hour.time);
      }
    },
    [stripHours, selectedDay, resetTimeTravel],
  );

  const selectDay = useCallback(
    (day: Day, idx: number) => {
      if (idx === 0 || selectedDay === day.date) {
        resetTimeTravel();
        return;
      }
      if (!rawForecast) return;
      const landing = pickDefaultHourForDate(rawForecast, day.date, day.code);
      if (!landing) return;
      setSelectedDay(day.date);
      setSelectedTime(landing);
    },
    [rawForecast, selectedDay, resetTimeTravel],
  );

  const canSelectDay = useCallback(
    (day: Day, idx: number) => {
      if (idx === 0) return true;
      return !!rawForecast && hoursForDate(rawForecast, day.date).length > 0;
    },
    [rawForecast],
  );

  let pose: CatPose = 'waiting';
  let bubble: React.ReactNode;
  if (status.kind === 'error') {
    pose = 'cloudy';
    bubble = (
      <>
        <p>Hmm, my whiskers aren't picking anything up. {status.message}</p>
        {place && (
          <button type="button" className="retry" onClick={() => load(place)}>
            Try again
          </button>
        )}
      </>
    );
  } else if (status.kind === 'idle') {
    bubble = (
      <p>
        Hi, I'm <strong>Whisker</strong>. Tell me where you are and I'll tell
        you whether you need an umbrella.
      </p>
    );
  } else if (!activeModel) {
    bubble = <p>Sniffing the air…</p>;
  } else if (report) {
    pose = report.mood;
    bubble = report.lines.map((l) => <p key={l}>{l}</p>);
  }

  const showForecast =
    model !== null &&
    activeModel !== null &&
    place !== null &&
    status.kind !== 'error';
  const mood = showForecast ? (report?.mood ?? 'cloudy') : 'waiting';
  const updating = status.kind === 'loading' && model !== null;

  // Match the phone's status bar to Whisker's mood.
  useEffect(() => {
    if (!appRef.current) return;
    const bg = getComputedStyle(appRef.current).getPropertyValue('--bg').trim();
    if (!bg) return;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', bg);
  }, [mood]);

  let selectedDayTitle = 'Hour by hour';
  if (selectedDay && model) {
    const dayHeading = formatDayLabel(selectedDay, model.today.date, 'long');
    selectedDayTitle = `${dayHeading} · hour by hour`;
  }

  const stageEyebrowLabel = previewMeta
    ? `Time-travel · ${previewMeta.badge}`
    : 'Whisker\u2019s report';

  const stalePrefix = navigator.onLine
    ? "Couldn't refresh the forecast."
    : "You're offline.";

  const hasDevicePlace =
    places.some((p) => p.fromDevice) || Boolean(place?.fromDevice);

  return (
    <div
      className="app"
      data-mood={mood}
      data-preview={isTimeTraveling ? 'true' : undefined}
      ref={appRef}
    >
      <div className={showForecast ? 'shell has-forecast' : 'shell'}>
        <header className="top">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <CatMarkIcon size={18} />
            </span>
            <span className="brand-name">Whisker</span>
            <span className="brand-sub">the weathercat</span>
          </div>
          <div className="units" role="group" aria-label="Temperature unit">
            {(['C', 'F'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => changeUnit(u)}
              >
                °{u}
              </button>
            ))}
          </div>
        </header>

        <SearchBar
          onPick={pick}
          onLocate={locate}
          locating={locating}
          geoSupported={geoSupported}
        />

        {places.length > 0 && (
          <nav className="saved" aria-label="Saved places">
            {places.map((p) => {
              const active = !!place && placeKey(p) === placeKey(place);
              return (
                <button
                  key={placeKey(p)}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => pick(p)}
                >
                  {p.fromDevice && <PinIcon />}
                  {p.name}
                </button>
              );
            })}
          </nav>
        )}

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {staleSince !== null && (
          <p className="notice" role="status">
            {stalePrefix} Showing the forecast from{' '}
            {formatFetchedAt(staleSince)}.
            {navigator.onLine && place && (
              <button
                type="button"
                className="link-btn"
                onClick={() => load(place)}
              >
                Try again
              </button>
            )}
          </p>
        )}

        {showForecast && (
          <PlaceHero
            place={place}
            saved={isSaved}
            onToggleSaved={toggleSaved}
          />
        )}

        <main
          className={updating ? 'is-updating' : ''}
          aria-busy={status.kind === 'loading'}
        >
          <section
            className={isTimeTraveling ? 'stage is-preview' : 'stage'}
            aria-live="polite"
          >
            <div className="stage-copy">
              {showForecast && (
                <div className="stage-head">
                  <span className="stage-eyebrow">
                    {isTimeTraveling ? (
                      <TimeTravelIcon size={13} />
                    ) : (
                      <CatMarkIcon size={13} />
                    )}
                    <span>{stageEyebrowLabel}</span>
                  </span>
                  {isTimeTraveling && (
                    <button
                      type="button"
                      className="back-now stage-back"
                      onClick={resetTimeTravel}
                    >
                      <ReturnIcon />
                      <span>Back to now</span>
                    </button>
                  )}
                </div>
              )}
              <div className="bubble">{bubble}</div>
            </div>
            <Cat pose={pose} />
          </section>

          {showForecast && (
            <Now
              model={activeModel}
              place={place}
              unit={unit}
              refreshing={updating}
              onRefresh={() => load(place)}
              previewLabel={previewMeta?.badge ?? null}
              onResetPreview={resetTimeTravel}
            />
          )}

          {showForecast && (
            <Hourly
              hours={stripHours}
              todayDate={model.today.date}
              title={selectedDayTitle}
              isRolling={!selectedDay}
              activeIndex={activeHourIdx}
              isTimeTraveling={isTimeTraveling}
              unit={unit}
              onSelectIndex={selectHourAt}
              onReset={resetTimeTravel}
            />
          )}
          {showForecast && model.outlook.length > 0 && (
            <DailyOutlook
              days={model.outlook}
              unit={unit}
              selectedDate={selectedDay}
              canSelect={canSelectDay}
              onSelectDay={selectDay}
            />
          )}
          {!model && status.kind === 'loading' && (
            <div className="skeleton" aria-hidden="true" />
          )}
        </main>

        {canInstall && (
          <section className="install">
            <p>
              Keep Whisker on your home screen. It opens instantly and works
              offline.
            </p>
            <button type="button" className="retry" onClick={install}>
              Install
            </button>
          </section>
        )}
        {showIosHint && (
          <section className="install">
            <p>
              To install Whisker, tap <ShareIcon /> <strong>Share</strong>, then{' '}
              <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              className="close"
              aria-label="Dismiss"
              onClick={dismissIosHint}
            >
              ×
            </button>
          </section>
        )}

        <footer className="foot">
          <span className="foot-brand">
            <CatMarkIcon size={14} />
            Made for humans. Supervised by Whisker.
          </span>
          <span className="foot-credit">
            Forecast data by{' '}
            <a href="https://open-meteo.com/">Open-Meteo.com</a> (CC BY 4.0).
            {hasDevicePlace && (
              <>
                {' '}
                Location names by{' '}
                <a href="https://www.bigdatacloud.com/">BigDataCloud</a>.
              </>
            )}
          </span>
        </footer>
      </div>
    </div>
  );
}

function CatMarkIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M5 10.5L6.2 4.2l4.4 3.2c.9-.2 1.9-.2 2.8 0l4.4-3.2L19 10.5c.8 1.2 1.2 2.5 1.2 3.9 0 3.7-3.6 6.4-8.2 6.4s-8.2-2.7-8.2-6.4c0-1.4.4-2.7 1.2-3.9Z" />
      <circle cx={9.3} cy={13.4} r={1.1} fill="var(--paper)" />
      <circle cx={14.7} cy={13.4} r={1.1} fill="var(--paper)" />
      <path d="M11 15.6h2l-1 1.1Z" fill="var(--paper)" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx={12} cy={12} r={9} />
      <path d="M12 7v5l3.2 2" />
    </svg>
  );
}

function TimeTravelIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function ReturnIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={13}
      height={13}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 14L4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x={3} y={5} width={18} height={16} rx={3} />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
      <path
        d="M12 22s7-6.6 7-12a7 7 0 0 0-14 0c0 5.4 7 12 7 12z"
        fill="currentColor"
      />
      <circle cx={12} cy={10} r={2.6} fill="var(--paper)" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={16}
      height={16}
      aria-hidden="true"
      className="inline-icon"
    >
      <path
        d="M12 3v12M7.5 7.5L12 3l4.5 4.5"
        stroke="currentColor"
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M8 11H6v10h12V11h-2"
        stroke="currentColor"
        strokeWidth={2}
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlaceHero({
  place,
  saved,
  onToggleSaved,
}: {
  place: Place;
  saved: boolean;
  onToggleSaved: () => void;
}) {
  const hasPlaceName = !place.fromDevice || place.name !== 'My location';
  const subtitle = hasPlaceName
    ? placeLabel(place)
    : `${place.latitude.toFixed(2)}°, ${place.longitude.toFixed(2)}°`;
  const eyebrow = place.fromDevice ? 'Current location' : 'Your forecast';
  const starAriaLabel = saved
    ? `Remove ${place.name} from saved places`
    : `Save ${place.name}`;
  const starTitle = saved ? 'Saved' : 'Save this place';

  return (
    <div className="place-hero">
      <span className="place-eyebrow">
        <PinIcon />
        <span>{eyebrow}</span>
      </span>
      <div className="place-title-row">
        <h1>{place.name}</h1>
        <button
          type="button"
          className="star"
          aria-pressed={saved}
          aria-label={starAriaLabel}
          title={starTitle}
          onClick={onToggleSaved}
        >
          <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
            <path
              d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"
              fill={saved ? 'var(--accent)' : 'none'}
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      {subtitle && <p className="place-sub">{subtitle}</p>}
    </div>
  );
}

function Now({
  model,
  place,
  unit,
  refreshing,
  onRefresh,
  previewLabel,
  onResetPreview,
}: {
  model: WeatherModel;
  place: Place;
  unit: Unit;
  refreshing: boolean;
  onRefresh: () => void;
  previewLabel: string | null;
  onResetPreview: () => void;
}) {
  const { current, today, hours } = model;
  const { label, sky } = describeCode(current.code);
  const pop = hours[0]?.pop ?? null;
  const isPreview = previewLabel !== null;

  const sectionAriaLabel = isPreview
    ? `Preview weather in ${place.name} for ${previewLabel}`
    : `Current weather in ${place.name}`;

  let feelsLikeText = `Feels like ${formatTemp(current.feelsC, unit)}`;
  if (isPreview && pop !== null) {
    feelsLikeText += ` · ${pop}% rain`;
  }

  return (
    <section
      className={isPreview ? 'now is-preview' : 'now'}
      aria-label={sectionAriaLabel}
    >
      <div className="now-head">
        <span className={isPreview ? 'now-eyebrow is-preview' : 'now-eyebrow'}>
          {isPreview ? (
            <>
              <TimeTravelIcon size={13} />
              <span>Preview · {previewLabel}</span>
            </>
          ) : (
            'Right now'
          )}
        </span>
        <div className="now-actions">
          {isPreview ? (
            <button type="button" className="back-now" onClick={onResetPreview}>
              <ReturnIcon />
              <span>Back to now</span>
            </button>
          ) : (
            <button
              type="button"
              className="refresh"
              aria-label={
                refreshing ? 'Refreshing forecast' : 'Refresh forecast'
              }
              title="Refresh forecast"
              disabled={refreshing}
              onClick={onRefresh}
            >
              <svg
                viewBox="0 0 24 24"
                width={18}
                height={18}
                aria-hidden="true"
                className={refreshing ? 'spin' : undefined}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 4v5h-5m5 0a8 8 0 1 0 .1 5.5" />
              </svg>
            </button>
          )}
        </div>
      </div>
      <div className="now-main">
        <span className="now-temp">{formatTemp(current.tempC, unit)}</span>
        <span className="now-sky" aria-hidden="true">
          <SkyIcon sky={sky} isDay={current.isDay} size={40} />
        </span>
      </div>
      <div className="now-detail">
        <span className="now-cond">{label}</span>
        <span className="now-meta-line">
          <span>
            High <strong>{formatTemp(today.maxC, unit)}</strong> · Low{' '}
            <strong>{formatTemp(today.minC, unit)}</strong>
          </span>
          <span className="now-feels">{feelsLikeText}</span>
        </span>
      </div>
      <dl className="now-metrics">
        <WeatherMetric
          icon="sunrise"
          label="Sunrise"
          value={formatSunTime(today.sunrise)}
        />
        <WeatherMetric
          icon="sunset"
          label="Sunset"
          value={formatSunTime(today.sunset)}
        />
        <WeatherMetric
          icon="sun"
          label="Peak UV"
          value={today.peakUv?.toFixed(1) ?? '—'}
        />
        <WeatherMetric
          icon="wind"
          label="Wind"
          value={formatWind(current.windKmh, unit)}
        />
      </dl>
    </section>
  );
}

function formatSunTime(isoTime: string | null): string {
  if (!isoTime) return '—';
  const clockPart = isoTime.split('T')[1];
  if (!clockPart) return '—';
  const [hourStr, minuteStr] = clockPart.split(':');
  const [hour, period] = formatHour(Number(hourStr)).split(' ');
  return `${hour}:${minuteStr} ${period}`;
}

function formatWind(kmh: number | null, unit: Unit): string {
  if (kmh === null || !Number.isFinite(kmh)) return '—';
  if (unit === 'F') {
    return `${Math.round(kmh / KMH_PER_MPH)} mph`;
  }
  return `${Math.round(kmh)} km/h`;
}

type WeatherDetailIcon = 'sunrise' | 'sunset' | 'sun' | 'wind' | 'drop';

function DetailIcon({ kind }: { kind: WeatherDetailIcon }) {
  return (
    <svg
      className="detail-icon"
      viewBox="0 0 24 24"
      width={20}
      height={20}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {(kind === 'sunrise' || kind === 'sunset') && (
        <>
          <path d="M3 18h18M6 15a6 6 0 0 1 12 0" fill="var(--sun)" />
          <path
            d="M12 2v5M9.5 4.5 12 2l2.5 2.5"
            transform={kind === 'sunset' ? 'rotate(180 12 4.5)' : undefined}
          />
          <path d="M4 11l1.5 1M20 11l-1.5 1" />
        </>
      )}
      {kind === 'sun' && (
        <>
          <circle cx={12} cy={12} r={5} fill="var(--sun)" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" />
          <path d="M10 12h.1M14 12h.1M10.5 14q1.5 1.5 3 0" />
        </>
      )}
      {kind === 'wind' && (
        <path d="M3 9h12c3.5 0 3.5-5 0-5-1.3 0-2.2.7-2.5 1.7M2 13h16c3.5 0 3.5 5 0 5-1.3 0-2.2-.7-2.5-1.7M4 17h6" />
      )}
      {kind === 'drop' && (
        <>
          <path
            d="M12 3C9 7 6.5 9.8 6.5 13a5.5 5.5 0 0 0 11 0C17.5 9.8 15 7 12 3Z"
            fill="var(--wet)"
          />
          <path d="M9.5 13.5h.1m4.8 0h.1M10.5 16q1.5 1 3 0" />
        </>
      )}
    </svg>
  );
}

function WeatherMetric({
  icon,
  label,
  value,
}: {
  icon: WeatherDetailIcon;
  label: string;
  value: string;
}) {
  return (
    <div>
      <DetailIcon kind={icon} />
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

const weekday = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

function DailyOutlook({
  days,
  unit,
  selectedDate,
  canSelect,
  onSelectDay,
}: {
  days: WeatherModel['outlook'];
  unit: Unit;
  selectedDate: string | null;
  canSelect: (day: Day, idx: number) => boolean;
  onSelectDay: (day: Day, idx: number) => void;
}) {
  const weekMin = Math.min(...days.map((d) => d.minC));
  const weekMax = Math.max(...days.map((d) => d.maxC));
  const span = Math.max(weekMax - weekMin, 1);
  const heading = days.length === 7 ? '7-day outlook' : 'Daily outlook';

  return (
    <section className="outlook" aria-labelledby="outlook-heading">
      <div className="section-head">
        <h2 id="outlook-heading">
          <CalendarIcon />
          <span>{heading}</span>
        </h2>
        <span className="section-meta">Tap a day to time-travel</span>
      </div>
      <ul>
        {days.map((day, i) => {
          const isToday = i === 0;
          const condition = day.code === null ? null : describeCode(day.code);
          const leftPct = ((day.minC - weekMin) / span) * 100;
          const widthPct = Math.max(
            ((day.maxC - day.minC) / span) * 100,
            MIN_RANGE_BAR_PCT,
          );
          const selectable = canSelect(day, i);
          const isSelected = selectedDate ? day.date === selectedDate : isToday;
          const label = isToday
            ? 'Today'
            : weekday.format(new Date(`${day.date}T00:00:00Z`));
          const popText = day.pop === null ? '—' : `${day.pop}%`;
          const buttonAriaLabel = isToday
            ? 'Today — return to live forecast'
            : `Time-travel to ${label}, high ${formatTemp(day.maxC, unit)}, low ${formatTemp(day.minC, unit)}`;

          const rowContent = (
            <>
              <time dateTime={day.date}>{label}</time>
              <span className="outlook-sky">
                {condition && (
                  <>
                    <SkyIcon sky={condition.sky} isDay size={24} />
                    <span className="outlook-cond">{condition.label}</span>
                  </>
                )}
              </span>
              <span className="outlook-temps">
                H {formatTemp(day.maxC, unit)} · L {formatTemp(day.minC, unit)}
              </span>
              <span className="outlook-stat" title="Precipitation chance">
                <DetailIcon kind="drop" />
                <span className="visually-hidden">Precipitation chance </span>
                {popText}
              </span>
              <span className="outlook-stat" title="Max wind">
                <DetailIcon kind="wind" />
                <span className="visually-hidden">Max wind </span>
                {formatWind(day.maxWindKmh, unit)}
              </span>
              <span className="outlook-range" aria-hidden="true">
                <span className="range-lo">{formatTemp(day.minC, unit)}</span>
                <span className="range-track">
                  <span
                    className="range-fill"
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  />
                </span>
                <span className="range-hi">{formatTemp(day.maxC, unit)}</span>
              </span>
            </>
          );

          return (
            <li
              key={day.date}
              className={isSelected && selectedDate ? 'is-selected' : undefined}
            >
              {selectable ? (
                <button
                  type="button"
                  className="outlook-btn"
                  aria-pressed={isSelected}
                  aria-label={buttonAriaLabel}
                  onClick={() => onSelectDay(day, i)}
                >
                  {rowContent}
                </button>
              ) : (
                <div className="outlook-row">{rowContent}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Hourly({
  hours,
  todayDate,
  title,
  isRolling,
  activeIndex,
  isTimeTraveling,
  unit,
  onSelectIndex,
  onReset,
}: {
  hours: Hour[];
  todayDate: string;
  title: string;
  isRolling: boolean;
  activeIndex: number;
  isTimeTraveling: boolean;
  unit: Unit;
  onSelectIndex: (idx: number) => void;
  onReset: () => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);
  const lastStripRef = useRef<Hour[]>(hours);

  const syncScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > SCROLL_EDGE_PX);
    setCanNext(
      el.scrollLeft + el.clientWidth < el.scrollWidth - SCROLL_EDGE_PX,
    );
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const stripChanged = lastStripRef.current !== hours;
    lastStripRef.current = hours;
    if (stripChanged && activeIndex === 0) {
      el.scrollLeft = 0;
    }
    syncScroll();
    window.addEventListener('resize', syncScroll);
    return () => window.removeEventListener('resize', syncScroll);
  }, [hours, activeIndex, syncScroll]);

  // Smoothly keep the time-traveled hour centered inside the horizontal strip without scrolling the page.
  useEffect(() => {
    const el = listRef.current;
    if (!el || (!isTimeTraveling && activeIndex === 0)) return;
    const item = el.children[activeIndex] as HTMLElement | undefined;
    if (!item) return;
    const targetLeft =
      item.offsetLeft - (el.clientWidth - item.clientWidth) / 2;
    el.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [activeIndex, isTimeTraveling, hours]);

  const scrollByPage = (dir: -1 | 1) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * (el.clientWidth + HOURLY_SCROLL_GAP_PX),
      behavior: 'smooth',
    });
  };

  return (
    <section className="hourly" aria-label="Hourly forecast">
      <div className="section-head">
        <h2 id="hourly-heading">
          <ClockIcon />
          <span>{title}</span>
        </h2>
        <div className="section-meta-group">
          {isTimeTraveling ? (
            <button type="button" className="back-now" onClick={onReset}>
              <ReturnIcon />
              <span>Back to now</span>
            </button>
          ) : (
            <span className="section-meta">Next {hours.length} hours</span>
          )}
          <div className="hourly-nav">
            <button
              type="button"
              aria-label="Earlier hours"
              disabled={!canPrev}
              onClick={() => scrollByPage(-1)}
            >
              <svg
                viewBox="0 0 24 24"
                width={16}
                height={16}
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Later hours"
              disabled={!canNext}
              onClick={() => scrollByPage(1)}
            >
              <svg
                viewBox="0 0 24 24"
                width={16}
                height={16}
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <ol
        ref={listRef}
        tabIndex={0}
        aria-labelledby="hourly-heading"
        onScroll={syncScroll}
      >
        {hours.map((h, i) => {
          const { sky, label } = describeCode(h.code);
          const pop = h.pop ?? 0;
          const isNowTile = isRolling && i === 0;
          const isSelected = isTimeTraveling ? i === activeIndex : isNowTile;
          const isMidnightRollover = isRolling && i > 0 && h.hour === 0;
          const tileLabel = isNowTile ? 'Now' : formatHour(h.hour);
          const tempText = formatTemp(h.tempC, unit);

          let dayTag: string | null = null;
          let dayTagShort: string | null = null;
          if (isMidnightRollover) {
            dayTag = formatDayLabel(isoDateOf(h.time), todayDate, 'short');
            dayTagShort = dayTag === 'Tomorrow' ? 'Tom' : dayTag;
          }

          const ariaParts = [
            dayTag ? `${tileLabel} (${dayTag})` : tileLabel,
            label,
            tempText,
          ];
          if (h.pop !== null) {
            ariaParts.push(`${pop}% chance of precipitation`);
          }

          const classNames: string[] = [];
          if (isWetHour(h)) classNames.push('wet');
          if (isNowTile) classNames.push('is-now');
          if (isSelected) classNames.push('is-selected');

          const popText = h.pop === null ? '–' : `${pop}% rain`;
          const barHeightPct = Math.max(pop, MIN_POP_BAR_PCT);

          return (
            <li
              key={h.time}
              className={
                classNames.length > 0 ? classNames.join(' ') : undefined
              }
            >
              <button
                type="button"
                className="h-btn"
                aria-pressed={isSelected}
                aria-label={ariaParts.join(', ')}
                onClick={() => onSelectIndex(i)}
              >
                {dayTagShort && <span className="h-day">{dayTagShort}</span>}
                <span className="h-time">{tileLabel}</span>
                <SkyIcon sky={sky} isDay={h.isDay} />
                <span className="h-temp">{tempText}</span>
                <span className="h-pop" title="Chance of precipitation">
                  <span className="h-bar-track">
                    <span
                      className="h-bar"
                      style={{ height: `${barHeightPct}%` }}
                    />
                  </span>
                  <span className="h-pct">{popText}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
