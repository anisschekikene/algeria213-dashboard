import type {
  CoreSquareCurrency,
  CurrencyCode,
  CurrencyRate,
  PrayerTimes,
  WeatherSnapshot,
} from '../../shared/dashboard';
import { CURRENCY_ORDER } from '../../shared/dashboard';

export type SquareQuote = {
  currency: CoreSquareCurrency;
  buy: number;
  sell: number;
  updatedAt: string;
};

const SQUARE_SLIDES: { id: string; code: CoreSquareCurrency }[] = [
  { id: 'slide-EUR', code: 'EUR' },
  { id: 'slide-USD', code: 'USD' },
  { id: 'slide-GBP', code: 'GBP' },
  { id: 'slide-CAD', code: 'CAD' },
];

const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  EUR: 'Euro',
  USD: 'US Dollar',
  GBP: 'British Pound',
  CAD: 'Canadian Dollar',
  CHF: 'Swiss Franc',
  TRY: 'Turkish Lira',
  SAR: 'Saudi Riyal',
  AED: 'UAE Dirham',
  TND: 'Tunisian Dinar',
  MAD: 'Moroccan Dirham',
};

const parseWholeOrDecimal = (
  majorText: string | undefined,
  minorText: string | undefined
): number | null => {
  if (!majorText) return null;
  const cleanMajor = majorText.replace(/[^\d]/g, '');
  const cleanMinor = (minorText ?? '00').replace(/[^\d]/g, '');
  if (!cleanMajor) return null;
  const num = Number.parseFloat(`${cleanMajor}.${cleanMinor}`);
  return Number.isFinite(num) && num > 0 ? num : null;
};

const parseDeviseSquareDate = (raw: string | undefined): string => {
  if (!raw) return new Date().toISOString();
  const cleaned = raw
    .replace(/^Last update:\s*/i, '')
    .replace(/\sat\s+/i, ' ')
    .trim();
  const ms = Date.parse(cleaned);
  return Number.isNaN(ms) ? new Date().toISOString() : new Date(ms).toISOString();
};

export const parseDeviseSquareHtml = (
  html: string
): Partial<Record<CoreSquareCurrency, SquareQuote>> => {
  const quotes: Partial<Record<CoreSquareCurrency, SquareQuote>> = {};

  for (const slide of SQUARE_SLIDES) {
    const regex = new RegExp(
      `<article[^>]*id="${slide.id}"[^>]*>([\\s\\S]*?)<\\/article>`,
      'i'
    );
    const block = regex.exec(html)?.[1];
    if (!block) continue;

    const buyMatch =
      /<div class="buy">\s*<h1>(\d+)\s*(?:<span>\.?(\d+)<\/span>)?/i.exec(
        block
      );
    const sellMatch =
      /<div class="sell">\s*<h1>(\d+)\s*(?:<span>\.?(\d+)<\/span>)?/i.exec(
        block
      );
    const dateMatch =
      /<div class="last-update">\s*<p>([^<]+)<\/p>/i.exec(block);

    const buy = parseWholeOrDecimal(buyMatch?.[1], buyMatch?.[2]);
    const sell = parseWholeOrDecimal(sellMatch?.[1], sellMatch?.[2]);
    if (buy !== null && sell !== null) {
      quotes[slide.code] = {
        currency: slide.code,
        buy,
        sell,
        updatedAt: parseDeviseSquareDate(dateMatch?.[1]),
      };
    }
  }

  return quotes;
};

type EasyAlgerieRateEntry = {
  official?: unknown;
  parallel_buy?: unknown;
  parallel_sell?: unknown;
  provenance?: {
    official?: { sourceUpdatedAt?: unknown };
    parallel_buy?: { sourceUpdatedAt?: unknown };
  };
};

type EasyAlgerieResponse = {
  retrievedAt?: unknown;
  rates?: Record<string, EasyAlgerieRateEntry>;
};

const asFinitePositive = (val: unknown): number | null => {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
};

export const parseEasyAlgeriePayload = (
  payload: unknown
): {
  rates: CurrencyRate[];
  officialUpdatedAt: string | null;
  squareUpdatedAt: string | null;
} => {
  if (!payload || typeof payload !== 'object') {
    return { rates: [], officialUpdatedAt: null, squareUpdatedAt: null };
  }

  const parsed = payload as EasyAlgerieResponse;
  const rawRates = parsed.rates;
  if (!rawRates || typeof rawRates !== 'object') {
    return { rates: [], officialUpdatedAt: null, squareUpdatedAt: null };
  }

  const fallbackIso =
    typeof parsed.retrievedAt === 'string'
      ? parsed.retrievedAt
      : new Date().toISOString();

  let officialUpdatedAt: string | null = null;
  let squareUpdatedAt: string | null = null;
  const rates: CurrencyRate[] = [];

  for (const code of CURRENCY_ORDER) {
    const entry = rawRates[code];
    if (!entry || typeof entry !== 'object') continue;
    const official = asFinitePositive(entry.official);
    if (official === null) continue;

    const parallelBuy = asFinitePositive(entry.parallel_buy);
    const parallelSell = asFinitePositive(entry.parallel_sell);
    const offTs =
      typeof entry.provenance?.official?.sourceUpdatedAt === 'string'
        ? entry.provenance.official.sourceUpdatedAt
        : fallbackIso;
    const parTs =
      typeof entry.provenance?.parallel_buy?.sourceUpdatedAt === 'string'
        ? entry.provenance.parallel_buy.sourceUpdatedAt
        : fallbackIso;

    if (!officialUpdatedAt) officialUpdatedAt = offTs;
    if (!squareUpdatedAt && parallelBuy !== null) squareUpdatedAt = parTs;

    rates.push({
      code,
      name: CURRENCY_NAMES[code],
      official: Number(official.toFixed(2)),
      squareBuy: parallelBuy !== null ? Number(parallelBuy.toFixed(2)) : null,
      squareSell: parallelSell !== null ? Number(parallelSell.toFixed(2)) : null,
      squareSource: parallelBuy !== null ? 'EasyAlgerie' : 'Unavailable',
      updatedAt: offTs,
      isManualOverride: false,
    });
  }

  return { rates, officialUpdatedAt, squareUpdatedAt };
};

export const parseOpenErApiPayload = (
  payload: unknown
): {
  rates: CurrencyRate[];
  officialUpdatedAt: string | null;
} => {
  if (!payload || typeof payload !== 'object') {
    return { rates: [], officialUpdatedAt: null };
  }

  const obj = payload as {
    result?: unknown;
    time_last_update_utc?: unknown;
    rates?: Record<string, unknown>;
  };

  if (obj.result !== 'success' || !obj.rates || typeof obj.rates !== 'object') {
    return { rates: [], officialUpdatedAt: null };
  }

  const dzdPerUsd = asFinitePositive(obj.rates.DZD);
  if (dzdPerUsd === null) {
    return { rates: [], officialUpdatedAt: null };
  }

  const updatedIso =
    typeof obj.time_last_update_utc === 'string' &&
    !Number.isNaN(Date.parse(obj.time_last_update_utc))
      ? new Date(Date.parse(obj.time_last_update_utc)).toISOString()
      : new Date().toISOString();

  const rates: CurrencyRate[] = [];
  for (const code of CURRENCY_ORDER) {
    const unitPerUsd = code === 'USD' ? 1 : asFinitePositive(obj.rates[code]);
    if (unitPerUsd === null) continue;
    const dzdPerUnit = dzdPerUsd / unitPerUsd;
    rates.push({
      code,
      name: CURRENCY_NAMES[code],
      official: Number(dzdPerUnit.toFixed(2)),
      squareBuy: null,
      squareSell: null,
      squareSource: 'Set in Mod tab',
      updatedAt: updatedIso,
      isManualOverride: false,
    });
  }

  return { rates, officialUpdatedAt: updatedIso };
};

export const weatherCodeToLabel = (code: number): string => {
  if (code === 0) return 'Clear';
  if (code >= 1 && code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed';
};

export const parseOpenMeteoResponse = (
  payload: unknown
): WeatherSnapshot | null => {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as {
    current?: {
      temperature_2m?: unknown;
      apparent_temperature?: unknown;
      relative_humidity_2m?: unknown;
      wind_speed_10m?: unknown;
      weather_code?: unknown;
    };
    daily?: {
      time?: unknown[];
      temperature_2m_max?: unknown[];
      temperature_2m_min?: unknown[];
      weather_code?: unknown[];
    };
  };

  const curr = obj.current;
  if (!curr || typeof curr.temperature_2m !== 'number') return null;

  const weatherCode =
    typeof curr.weather_code === 'number' ? curr.weather_code : -1;
  const maxRaw = obj.daily?.temperature_2m_max?.[0];
  const minRaw = obj.daily?.temperature_2m_min?.[0];

  const forecast: WeatherSnapshot['forecast'] = [];
  const times = Array.isArray(obj.daily?.time) ? obj.daily.time : [];
  for (let i = 0; i < Math.min(3, times.length); i++) {
    const dateIso = typeof times[i] === 'string' ? (times[i] as string) : '';
    const dMin = obj.daily?.temperature_2m_min?.[i];
    const dMax = obj.daily?.temperature_2m_max?.[i];
    const dCode = obj.daily?.weather_code?.[i];
    if (dateIso && typeof dMin === 'number' && typeof dMax === 'number') {
      forecast.push({
        dateIso,
        minC: Math.round(dMin),
        maxC: Math.round(dMax),
        condition: weatherCodeToLabel(typeof dCode === 'number' ? dCode : -1),
      });
    }
  }

  return {
    temperatureC: Math.round(curr.temperature_2m),
    apparentC:
      typeof curr.apparent_temperature === 'number'
        ? Math.round(curr.apparent_temperature)
        : Math.round(curr.temperature_2m),
    humidityPct:
      typeof curr.relative_humidity_2m === 'number'
        ? Math.round(curr.relative_humidity_2m)
        : 0,
    windKmh:
      typeof curr.wind_speed_10m === 'number'
        ? Math.round(curr.wind_speed_10m)
        : 0,
    condition: weatherCodeToLabel(weatherCode),
    maxC: typeof maxRaw === 'number' ? Math.round(maxRaw) : null,
    minC: typeof minRaw === 'number' ? Math.round(minRaw) : null,
    forecast,
  };
};

const cleanPrayerTime = (val: unknown): string => {
  if (typeof val !== 'string') return '--:--';
  return val.replace(/\s*\([^)]*\)/g, '').trim();
};

export const parseAladhanResponse = (payload: unknown): PrayerTimes | null => {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as {
    data?: {
      timings?: Record<string, unknown>;
      date?: {
        hijri?: {
          day?: unknown;
          month?: { en?: unknown };
          year?: unknown;
        };
      };
    };
  };

  const timings = obj.data?.timings;
  if (!timings || typeof timings.Fajr !== 'string') return null;

  const hijri = obj.data?.date?.hijri;
  const hijriDate =
    hijri && typeof hijri.day === 'string' && typeof hijri.year === 'string'
      ? `${hijri.day} ${typeof hijri.month?.en === 'string' ? hijri.month.en : ''} ${hijri.year}`.trim()
      : '';

  return {
    fajr: cleanPrayerTime(timings.Fajr),
    sunrise: cleanPrayerTime(timings.Sunrise),
    dhuhr: cleanPrayerTime(timings.Dhuhr),
    asr: cleanPrayerTime(timings.Asr),
    maghrib: cleanPrayerTime(timings.Maghrib),
    isha: cleanPrayerTime(timings.Isha),
    hijriDate,
  };
};
