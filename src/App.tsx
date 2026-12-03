import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchForecast, type Place } from './api';
import { Cat, type CatPose } from './Cat';
import { writeReport } from './report';
import { placeLabel, SearchBar } from './SearchBar';
import { SkyIcon } from './SkyIcon';
import { defaultUnit, loadSaved, save } from './storage';
import { buildModel, describeCode, formatHour, formatTemp, type Unit, type WeatherModel } from './weather';
import { isWetHour } from './report';

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string };

const STALE_MS = 15 * 60 * 1000;
const saved = loadSaved();

export default function App() {
  const [unit, setUnit] = useState<Unit>(saved.unit ?? defaultUnit());
  const [place, setPlace] = useState<Place | null>(saved.place ?? null);
  const [model, setModel] = useState<WeatherModel | null>(null);
  const [status, setStatus] = useState<Status>(saved.place ? { kind: 'loading' } : { kind: 'idle' });
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fetchedAt = useRef(0);
  const ctrlRef = useRef<AbortController | null>(null);
  const geoSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator;

  const load = useCallback(async (p: Place) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setStatus({ kind: 'loading' });
    try {
      const raw = await fetchForecast(p.latitude, p.longitude, ctrl.signal);
      setModel(buildModel(raw, p));
      fetchedAt.current = Date.now();
      setStatus({ kind: 'ready' });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setStatus({ kind: 'error', message: (err as Error).message || 'Something went wrong.' });
    }
  }, []);

  useEffect(() => {
    if (place) load(place);
  }, [place, load]);

  // Refresh a stale forecast when the tab comes back into view.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && place && Date.now() - fetchedAt.current > STALE_MS) load(place);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [place, load]);

  const pick = useCallback((p: Place) => {
    setNotice(null);
    setPlace(p);
    save({ place: p });
  }, []);

  const locate = useCallback(() => {
    if (!geoSupported) return;
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        pick({
          name: 'My location',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          fromDevice: true,
        });
      },
      (err) => {
        setLocating(false);
        setNotice(
          err.code === err.PERMISSION_DENIED
            ? "Location access is turned off, so I can't sniff out where you are. Search for a city instead."
            : "I couldn't pin down your location just now. Try again, or search for a city.",
        );
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 },
    );
  }, [geoSupported, pick]);

  const changeUnit = (u: Unit) => {
    setUnit(u);
    save({ unit: u });
  };

  const t = useCallback((c: number) => formatTemp(c, unit), [unit]);
  const report = useMemo(() => (model ? writeReport(model, t) : null), [model, t]);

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
        Hi, I'm <strong>Whisker</strong>. Tell me where you are and I'll tell you whether you need an umbrella.
      </p>
    );
  } else if (!model) {
    bubble = <p>Sniffing the air…</p>;
  } else if (report) {
    pose = report.mood;
    bubble = report.lines.map((l) => <p key={l}>{l}</p>);
  }

  const mood = model && status.kind !== 'error' ? (report?.mood ?? 'cloudy') : 'waiting';
  const updating = status.kind === 'loading' && model !== null;
  const forecast = status.kind === 'error' ? null : model;

  return (
    <div className="app" data-mood={mood}>
      <div className={forecast ? 'shell has-forecast' : 'shell'}>
        <header className="top">
          <div className="brand">
            <span className="brand-name">Whisker</span>
            <span className="brand-sub">the weathercat</span>
          </div>
          <div className="units" role="group" aria-label="Temperature unit">
            {(['C', 'F'] as const).map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => changeUnit(u)}>
                °{u}
              </button>
            ))}
          </div>
        </header>

        <SearchBar onPick={pick} onLocate={locate} locating={locating} geoSupported={geoSupported} />
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        <main className={updating ? 'is-updating' : ''} aria-busy={status.kind === 'loading'}>
          {forecast && <Now model={forecast} unit={unit} />}

          <section className="stage" aria-live="polite">
            <div className="bubble">{bubble}</div>
            <Cat pose={pose} />
          </section>

          {forecast && <Hourly model={forecast} unit={unit} />}
          {!model && status.kind === 'loading' && <div className="skeleton" aria-hidden="true" />}
        </main>

        <footer className="foot">
          Forecast data by <a href="https://open-meteo.com/">Open-Meteo.com</a> (CC BY 4.0).
        </footer>
      </div>
    </div>
  );
}

function Now({ model, unit }: { model: WeatherModel; unit: Unit }) {
  const { current, today, place } = model;
  const { label } = describeCode(current.code);
  const sub = place.fromDevice
    ? `${place.latitude.toFixed(2)}°, ${place.longitude.toFixed(2)}°`
    : placeLabel(place);
  return (
    <section className="now" aria-label={`Current weather in ${place.name}`}>
      <div className="now-place">
        <h1>{place.name}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="now-main">
        <span className="now-temp">{formatTemp(current.tempC, unit)}</span>
        <div className="now-detail">
          <span className="now-cond">{label}</span>
          <span>
            H {formatTemp(today.maxC, unit)} · L {formatTemp(today.minC, unit)}
          </span>
          <span>Feels like {formatTemp(current.feelsC, unit)}</span>
        </div>
      </div>
    </section>
  );
}

function Hourly({ model, unit }: { model: WeatherModel; unit: Unit }) {
  return (
    <section className="hourly" aria-label="Hourly forecast">
      <h2 id="hourly-heading">Next 24 hours</h2>
      <ol tabIndex={0} aria-labelledby="hourly-heading">
        {model.hours.map((h, i) => {
          const { sky, label } = describeCode(h.code);
          const pop = h.pop ?? 0;
          return (
            <li key={h.time} className={isWetHour(h) ? 'wet' : ''}>
              <span className="h-time">{i === 0 ? 'Now' : formatHour(h.hour)}</span>
              <SkyIcon sky={sky} isDay={h.isDay} />
              <span className="visually-hidden">{label}</span>
              <span className="h-temp">{formatTemp(h.tempC, unit)}</span>
              <span className="h-pop" title="Chance of precipitation">
                <span className="h-bar" style={{ height: `${Math.max(pop, 4)}%` }} />
                <span className="h-pct">{h.pop === null ? '–' : `${pop}%`}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
