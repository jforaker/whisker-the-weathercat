# Whisker the Weathercat

A mobile-first weather web app where an original cat mascot, Whisker, delivers a short, playful forecast alongside the real numbers.

**▶ Try it: https://jforaker.github.io/whisker-the-weathercat/**

Pushes to `main` deploy automatically through `.github/workflows/deploy.yml`. Before the first deploy, set **Settings → Pages → Source** to **GitHub Actions**. While the repository is private, GitHub Pages needs a paid GitHub plan.

- **Forecast:** current temperature, today's high and low, "feels like", and a 24-hour strip with rain chance, from [Open-Meteo](https://open-meteo.com/). It's free and needs no API key.
- **Search or locate:** search cities as you type, or tap **Use my location**. The app never asks for location on page load.
- **Whisker's report:** template-based, with no AI API. Rain timing is quoted only from hours the hourly data marks as likely wet (≥50% chance or ≥0.3 mm), looking 12 hours ahead. For example: *"Dry for lunch. Bring an umbrella for the trip home — rain from about 4 PM."*
- **Moods:** sunny (sunglasses), cloudy, rainy (yellow raincoat), cold or snowy (scarf), and night (nightcap). The page palette follows the mood.
- **Remembers you:** °C/°F choice and last place are kept in `localStorage`. The default unit comes from your locale.
- **Handles failure:** loading, location denied or unavailable,  failed or incomplete requests (with retry), and searches with no results.

## Run it

```bash
corepack enable   # once per Node installation
yarn install
yarn helper       # formatted command guide
yarn dev          # http://localhost:5173
yarn test         # run the unit tests
yarn build        # type-check + production build in dist/
yarn preview      # serve the production build locally
```

## Where things live

| File | What it does |
| --- | --- |
| `src/api.ts` | Open-Meteo geocoding and forecast calls |
| `src/weather.ts` | WMO code labels, normalised forecast model, unit conversion |
| `src/report.ts` | Whisker's templates and mood selection (pure, unit-tested) |
| `src/Cat.tsx` | The SVG mascot and its expressions |
| `src/App.tsx`, `src/SearchBar.tsx` | UI and state |

## Next up

- Opt-in morning briefing at a time the user picks (needs a service worker plus push, or a small backend).
- More report templates, and a 7-day view.

Weather data by Open-Meteo.com, licensed CC BY 4.0.
