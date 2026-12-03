import { useEffect, useId, useRef, useState } from 'react';
import { searchPlaces, type Place } from './api';

interface Props {
  onPick: (place: Place) => void;
  onLocate: () => void;
  locating: boolean;
  geoSupported: boolean;
}

type Lookup =
  | { state: 'idle' }
  | { state: 'searching' }
  | { state: 'done'; results: Place[] }
  | { state: 'error'; message: string };

export function placeLabel(p: Place): string {
  return [p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country].filter(Boolean).join(', ');
}

export function SearchBar({ onPick, onLocate, locating, geoSupported }: Props) {
  const [query, setQuery] = useState('');
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setLookup({ state: 'idle' });
      return;
    }
    const ctrl = new AbortController();
    setLookup({ state: 'searching' });
    const timer = setTimeout(() => {
      searchPlaces(q, ctrl.signal)
        .then((results) => {
          setLookup({ state: 'done', results });
          setActive(results.length ? 0 : -1);
        })
        .catch((err: Error) => {
          if (err.name !== 'AbortError') setLookup({ state: 'error', message: err.message });
        });
    }, 280);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const results = lookup.state === 'done' ? lookup.results : [];

  function choose(p: Place) {
    onPick(p);
    setQuery('');
    setOpen(false);
    setLookup({ state: 'idle' });
    inputRef.current?.blur();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && results.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % results.length);
    } else if (e.key === 'ArrowUp' && results.length) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? results.length - 1 : a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const p = results[active] ?? results[0];
      if (p) choose(p);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const showPanel = open && lookup.state !== 'idle';

  return (
    <div className="search" ref={wrapRef}>
      <div className="search-row">
        <label className="search-field">
          <span className="visually-hidden">Search for a city</span>
          <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
            <circle cx={10.5} cy={10.5} r={6.5} fill="none" stroke="currentColor" strokeWidth={2.2} />
            <path d="M15.5 15.5L21 21" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            placeholder="Search a city"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showPanel && active >= 0 ? `${listId}-${active}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
        </label>
        {geoSupported && (
          <button
            type="button"
            className="locate"
            onClick={onLocate}
            disabled={locating}
            aria-label={locating ? 'Locating…' : 'Use my location'}
            title={locating ? 'Locating…' : 'Use my location'}
          >
            <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden="true" className={locating ? 'spin' : ''}>
              <circle cx={12} cy={12} r={4} fill="currentColor" />
              <circle cx={12} cy={12} r={8} fill="none" stroke="currentColor" strokeWidth={2} />
              <path d="M12 1v3M12 20v3M1 12h3M20 12h3" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            </svg>
            <span className="locate-label">{locating ? 'Locating…' : 'Use my location'}</span>
          </button>
        )}
      </div>

      {showPanel && (
        <div className="search-panel">
          {lookup.state === 'searching' && <p className="search-msg">Sniffing around…</p>}
          {lookup.state === 'error' && <p className="search-msg">{lookup.message}</p>}
          {lookup.state === 'done' && results.length === 0 && (
            <p className="search-msg">No places called “{query.trim()}”. Try another spelling?</p>
          )}
          {results.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Matching places">
              {results.map((p, i) => (
                <li
                  key={`${p.latitude},${p.longitude}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'active' : ''}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(p)}
                >
                  <strong>{p.name}</strong>
                  <span>{placeLabel(p)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
