# Whisker the Weathercat

A mobile-first weather web app where an original cat mascot, Whisker, delivers a short, playful forecast alongside the real numbers.

**▶ Try it: https://jforaker.github.io/whisker-the-weathercat/**

Pushes to `main` deploy automatically through `.github/workflows/deploy.yml`. Before the first deploy, set **Settings → Pages → Source** to **GitHub Actions**. While the repository is private, GitHub Pages needs a paid GitHub plan.

- **Forecast:** current temperature, today's high and low, "feels like", and a 24-hour strip with rain chance, from [Open-Meteo](https://open-meteo.com/). It's free and needs no API key.
- **Search or locate:** search cities as you type, or tap **Use my location**. The app never asks for location on page load.
- **Whisker's report:** template-based, with no AI API. Rain timing is quoted only from hours the hourly data marks as likely wet (≥50% chance or ≥0.3 mm), looking 12 hours ahead. For example: *"Dry for lunch. Bring an umbrella for the trip home — rain from about 4 PM."*
- **Moods:** sunny (sunglasses), cloudy, rainy (yellow raincoat), cold or snowy (scarf), and night (nightcap). The page palette follows the mood.
- **Remembers you:** °C/°F choice and last place are kept in `localStorage`. The default unit comes from your locale.
- **Installable:** add it to your home screen and it opens full screen like an app. In Chrome, Edge or Android, use the **Install** button. On iPhone, Whisker shows how to install from the Share menu.
- **Works offline:** a service worker (`public/sw.js`) caches the app itself. The last forecast is saved locally and rolls forward to the current hour, with a note saying when it was fetched.
- **Saved places:** star a place to keep it as a one-tap chip, up to 8. **Use my location** names where you are (for example "Bristol · England") using BigDataCloud's free reverse geocoder. Your coordinates are sent to that service only when you tap the button.
- **Handles failure:** loading, location denied or unavailable,  failed or incomplete requests (with retry), and searches with no results.

## Run it

```bash
corepack enable   # once per Node installation
yarn install
yarn helper       # formatted command guide
yarn dev          # http://localhost:5173
yarn test         # run the unit tests
yarn build        # type-check + production build in dist/
yarn deploy:surge # build and deploy dist/ to whisker-the-weathercat-preview.surge.sh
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
| `src/storage.ts` | Settings, saved places and the offline forecast cache |
| `src/pwa.ts`, `public/sw.js`, `public/manifest.webmanifest` | Install prompt and offline support |
| `scripts/icon.svg`, `scripts/render-icons.cjs` | App icon source; renders `public/icons/*.png` with Playwright |

## Next up

- 7-day outlook, sunrise and sunset, UV and wind.
- Opt-in morning briefing at a time the user picks (needs a service worker plus push, or a small backend).
- More report templates.

Weather data by Open-Meteo.com, licensed CC BY 4.0.
