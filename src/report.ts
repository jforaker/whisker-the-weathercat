import { describeCode, formatHour, isWetSky, type Hour, type WeatherModel } from './weather';

export type Mood = 'sunny' | 'cloudy' | 'rainy' | 'snowy' | 'cold' | 'night';

export interface Report {
  mood: Mood;
  /** One to three short sentences in Whisker's voice. */
  lines: string[];
}

/** How far ahead the report looks when talking about rain. */
export const LOOKAHEAD_HOURS = 12;
/** Chance of precipitation (%) at which we call an hour "wet". */
export const LIKELY_POP = 50;
/** Chance of precipitation (%) worth a passing mention. */
export const SLIGHT_POP = 30;
/** Modelled precipitation (mm/h) that counts as wet even with a low or missing chance. */
export const WET_MM = 0.3;

export function isWetHour(h: Hour): boolean {
  return (h.pop ?? 0) >= LIKELY_POP || h.precipMm >= WET_MM;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Stable choice: the same place on the same day gets the same wording. */
function pick<T>(options: T[], seed: number): T {
  return options[seed % options.length];
}

function precipWord(hours: Hour[]): 'rain' | 'snow' {
  const snowy = hours.filter((h) => describeCode(h.code).sky === 'snow').length;
  return snowy > hours.length / 2 ? 'snow' : 'rain';
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Index of the first hour from `from` that is dry and stays dry for the following hour too. */
function firstDrySpell(hours: Hour[], from: number): number {
  for (let i = from; i < hours.length; i++) {
    if (!isWetHour(hours[i]) && (i + 1 >= hours.length || !isWetHour(hours[i + 1]))) return i;
  }
  return -1;
}

/**
 * The rain sentence. Returns null when the hourly data gives no basis for
 * mentioning precipitation at all; timing is only ever quoted from hours the
 * data marks as wet (or, for the slight-chance line, the hour with the peak chance).
 */
export function rainLine(model: WeatherModel, seed: number): string | null {
  const window = model.hours.slice(0, LOOKAHEAD_HOURS);
  if (window.length === 0) return null;

  const wetHours = window.filter(isWetHour);
  const word = precipWord(wetHours.length ? wetHours : window);
  const nowSky = describeCode(model.current.code).sky;
  const wetNow = isWetHour(window[0]) || model.current.precipMm > 0 || isWetSky(nowSky);

  if (wetNow) {
    const stop = firstDrySpell(window, 1);
    if (stop > 0) {
      const at = formatHour(window[stop].hour);
      return pick(
        [
          `${cap(word)} now, easing off around ${at}.`,
          `It's ${word === 'snow' ? 'snowing' : 'raining'}, but it should quit by about ${at}.`,
        ],
        seed,
      );
    }
    return pick(
      [
        `${cap(word)} now, and it's settling in for the next ${window.length} hours. Hood up.`,
        `${cap(word)} all the way through ${formatHour(window[window.length - 1].hour)}. Not a day for long walks.`,
      ],
      seed,
    );
  }

  const first = window.findIndex(isWetHour);
  if (first >= 0) {
    const startHour = window[first].hour;
    const start = formatHour(startHour);
    const stop = firstDrySpell(window, first + 1);
    const until = stop > 0 ? ` Should clear by ${formatHour(window[stop].hour)}.` : '';
    const sameDay = model.current.hour + first < 24;

    if (sameDay && model.current.hour < 12 && startHour >= 15 && startHour <= 19 && word === 'rain') {
      return `Dry for lunch. Bring an umbrella for the trip home — rain from about ${start}.`;
    }
    if (sameDay && model.current.hour < 11 && startHour >= 11 && startHour <= 13) {
      return `${cap(word)} turns up around lunchtime, about ${start}.${until}`;
    }
    return pick(
      [
        `Dry until about ${start}, then ${word} moves in.${until}`,
        `${cap(word)} likely from around ${start}. ${word === 'snow' ? 'Boots' : 'Umbrella'} recommended.${until}`,
      ],
      seed,
    );
  }

  let peak: Hour | null = null;
  for (const h of window) if (h.pop !== null && (peak === null || h.pop > (peak.pop ?? 0))) peak = h;
  if (peak && (peak.pop ?? 0) >= SLIGHT_POP) {
    return `Small chance of a shower around ${formatHour(peak.hour)}. I wouldn't cancel anything.`;
  }
  return null;
}

export function chooseMood(model: WeatherModel): Mood {
  const sky = describeCode(model.current.code).sky;
  const wetNow = model.hours.length > 0 && isWetHour(model.hours[0]);
  if (sky === 'snow') return 'snowy';
  if (isWetSky(sky) || wetNow) return 'rainy';
  if (model.current.feelsC <= 3) return 'cold';
  if (!model.current.isDay) return 'night';
  if (sky === 'clear' || sky === 'partly') return 'sunny';
  return 'cloudy';
}

export function writeReport(model: WeatherModel, t: (celsius: number) => string): Report {
  const seed = hash(`${model.place.name}|${model.today.date}`);
  const { current, today } = model;
  const sky = describeCode(current.code).sky;
  const window = model.hours.slice(0, LOOKAHEAD_HOURS);
  const lines: string[] = [];

  const rain = rainLine(model, seed);
  lines.push(
    rain ??
      pick(
        [
          `No rain on my radar for the next ${LOOKAHEAD_HOURS} hours.`,
          `Dry for the next ${LOOKAHEAD_HOURS} hours. Leave the umbrella.`,
        ],
        seed,
      ),
  );

  const stormy = sky === 'storm' || window.some((h) => isWetHour(h) && describeCode(h.code).sky === 'storm');
  const lowAhead = window.length ? Math.min(...window.map((h) => h.tempC)) : today.minC;

  let flavour: string;
  if (stormy) flavour = "Thunder's in the mix. I'll be under the bed.";
  else if (sky === 'fog') flavour = "Foggy out there. I can't see my own tail.";
  else if (current.windKmh >= 40) flavour = 'Blustery! Hold on to your hat (and your cat).';
  else if (current.feelsC <= 0) flavour = `Feels like ${t(current.feelsC)}. Scarf on, radiator claimed.`;
  else if (current.feelsC <= 8) flavour = `Chilly — feels like ${t(current.feelsC)}. Layers, please.`;
  else if (today.maxC >= 30) flavour = `A hot one, topping out at ${t(today.maxC)}. I'll be in the shade.`;
  else if (!current.isDay && sky === 'clear')
    flavour = `Clear skies tonight, dipping to ${t(lowAhead)}. Good for stargazing, better for napping.`;
  else if (!current.isDay) flavour = `Settling down to ${t(lowAhead)} overnight.`;
  else if (sky === 'clear')
    flavour = pick([`Sunny, high of ${t(today.maxC)}. Peak sunbeam conditions.`, `Bright and ${t(today.maxC)} at best. Find a windowsill.`], seed);
  else if (sky === 'partly') flavour = `Sun and clouds taking turns, high of ${t(today.maxC)}.`;
  else if (sky === 'cloudy') flavour = `Grey skies, high of ${t(today.maxC)}. A fine day for a long nap.`;
  else flavour = `High of ${t(today.maxC)} today.`;
  lines.push(flavour);

  return { mood: chooseMood(model), lines };
}

/**
 * Whisker's report when time-traveling to a future hour or day.
 * Anchored to the previewed moment rather than "right now".
 */
export function writePreviewReport(
  model: WeatherModel,
  t: (celsius: number) => string,
  whenLabel: string,
): Report {
  const { current } = model;
  const sky = describeCode(current.code).sky;
  const window = model.hours.slice(0, LOOKAHEAD_HOURS);
  const hour0 = window[0];
  const wetNow = (hour0 ? isWetHour(hour0) : false) || current.precipMm > 0 || isWetSky(sky);
  const lines: string[] = [];

  if (wetNow) {
    const word = sky === 'snow' ? 'snow' : 'rain';
    const stop = firstDrySpell(window, 1);
    if (sky === 'storm') {
      const clearNote = stop > 0 ? ` Should calm down by ${formatHour(window[stop].hour)}.` : '';
      lines.push(`Thunder around ${whenLabel} — I'll be under the bed.${clearNote}`);
    } else if (stop > 0) {
      lines.push(`${cap(word)} around ${whenLabel}, easing off by ${formatHour(window[stop].hour)}.`);
    } else if (hour0?.pop !== null && (hour0?.pop ?? 0) >= LIKELY_POP) {
      lines.push(
        `${cap(word)} likely at ${whenLabel} (${hour0.pop}% chance). ${word === 'snow' ? 'Boots on.' : 'Hood up.'}`,
      );
    } else {
      lines.push(
        `${cap(word)} in the forecast at ${whenLabel}. ${word === 'snow' ? 'Mittens recommended.' : 'Bring an umbrella.'}`,
      );
    }
  } else {
    const soon = window.slice(1, 7);
    const nextWetIdx = soon.findIndex(isWetHour);
    if (nextWetIdx >= 0) {
      const nextWet = soon[nextWetIdx];
      const word = describeCode(nextWet.code).sky === 'snow' ? 'snow' : 'rain';
      lines.push(`Dry at ${whenLabel}, though ${word} moves in around ${formatHour(nextWet.hour)}.`);
    } else if (hour0?.pop !== null && (hour0?.pop ?? 0) >= SLIGHT_POP) {
      lines.push(`Mostly dry at ${whenLabel}, with a ${hour0.pop}% chance of a passing shower.`);
    } else if (sky === 'fog') {
      lines.push(`Foggy at ${whenLabel}. I can't see my own tail.`);
    } else if (!current.isDay && sky === 'clear') {
      lines.push(`Clear and dry at ${whenLabel}. Good for stargazing, better for napping.`);
    } else if (!current.isDay) {
      lines.push(`Dry and quiet at ${whenLabel}. Nightcap weather.`);
    } else if (sky === 'clear') {
      lines.push(`Sunny and dry at ${whenLabel}. Peak sunbeam conditions.`);
    } else if (sky === 'partly') {
      lines.push(`Dry with sun and clouds at ${whenLabel}.`);
    } else {
      lines.push(`Dry under grey skies at ${whenLabel}. Leave the umbrella.`);
    }
  }

  const feelsDiff = Math.abs(Math.round(current.feelsC) - Math.round(current.tempC)) >= 2;
  const tempNote = feelsDiff ? `${t(current.tempC)}, feeling like ${t(current.feelsC)}` : t(current.tempC);

  let detail: string;
  if (current.windKmh >= 40) detail = `${tempNote} and blustery — hold on to your hat (and your cat).`;
  else if (current.feelsC <= 0) detail = `${tempNote}. Scarf on, radiator claimed.`;
  else if (current.feelsC <= 8) detail = `Chilly at ${tempNote}. Layers, please.`;
  else if (current.tempC >= 30) detail = `A hot ${tempNote}. I'll be in the shade.`;
  else if (!current.isDay) detail = `Settling around ${tempNote} — cozy indoors.`;
  else if (wetNow) detail = `Around ${tempNote}. ${sky === 'snow' ? 'Bundle up.' : 'Keep those paws dry.'}`;
  else if (sky === 'clear' || sky === 'partly') detail = `A comfortable ${tempNote} — prime windowsill weather.`;
  else detail = `Around ${tempNote} — a fine hour for a long nap.`;
  lines.push(detail);

  return { mood: chooseMood(model), lines };
}
