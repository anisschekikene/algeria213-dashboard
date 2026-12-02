import { context, reddit, redis } from '@devvit/web/server';
import {
  FEATURED_REGION_CODES,
  WILAYAS,
  type CoreSquareCurrency,
  type CurrencyRate,
  type DashboardModOverrides,
  type DashboardState,
  type RatesPayload,
  type RegionWeatherSummary,
  type WilayaLocation,
  type WilayaSnapshot,
} from '../../shared/dashboard';
import { getUpcomingHolidays } from './holidays';
import {
  parseAladhanResponse,
  parseOpenErApiPayload,
  parseOpenMeteoResponse,
} from './parsers';

const KEYS = {
  rates: 'algeria213dash:rates',
  overrides: 'algeria213dash:overrides',
  regionalWeather: 'algeria213dash:regionalWeather',
  wilayaPrefix: 'algeria213dash:wilaya:',
};

const RATES_STALE_MS = 30 * 60 * 1000;
const WILAYA_CACHE_MS = 15 * 60 * 1000;

const DEFAULT_OVERRIDES: DashboardModOverrides = {
  note: '',
  updatedBy: null,
  updatedAt: null,
  rates: {},
};

const withTimeout = async <T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const getModOverrides = async (): Promise<DashboardModOverrides> => {
  const raw = await redis.get(KEYS.overrides);
  if (!raw) return structuredClone(DEFAULT_OVERRIDES);
  try {
    const parsed = JSON.parse(raw) as Partial<DashboardModOverrides>;
    return {
      note: typeof parsed.note === 'string' ? parsed.note : '',
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      rates: parsed.rates && typeof parsed.rates === 'object' ? parsed.rates : {},
    };
  } catch {
    return structuredClone(DEFAULT_OVERRIDES);
  }
};

export const saveModOverrides = async (
  overrides: DashboardModOverrides
): Promise<DashboardModOverrides> => {
  await redis.set(KEYS.overrides, JSON.stringify(overrides));
  return overrides;
};

const CORE_NAMES: Record<CoreSquareCurrency, string> = {
  EUR: 'Euro',
  USD: 'US Dollar',
  GBP: 'British Pound',
  CAD: 'Canadian Dollar',
};

export const applyOverridesToRates = (
  payload: RatesPayload,
  overrides: DashboardModOverrides
): RatesPayload => {
  const existingByCode = new Map<string, CurrencyRate>();
  for (const rate of payload.rates) {
    existingByCode.set(rate.code, rate);
  }

  const officialEur = existingByCode.get('EUR')?.official ?? 0;
  const eurOverride = overrides.rates.EUR;

  const updatedRates: CurrencyRate[] = payload.rates.map((rate) => {
    const code = rate.code;
    if (code === 'EUR' || code === 'USD' || code === 'GBP' || code === 'CAD') {
      const override = overrides.rates[code];
      if (override && override.buy > 0 && override.sell > 0) {
        return {
          ...rate,
          squareBuy: override.buy,
          squareSell: override.sell,
          squareSource: 'Square (Mod)',
          updatedAt: overrides.updatedAt ?? rate.updatedAt,
          isManualOverride: true,
        };
      }
      // Auto-derive indicative USD/GBP/CAD Square estimates when mod sets EUR Square
      if (
        code !== 'EUR' &&
        eurOverride &&
        eurOverride.buy > 0 &&
        eurOverride.sell > 0 &&
        officialEur > 0 &&
        rate.official > 0
      ) {
        const ratio = rate.official / officialEur;
        return {
          ...rate,
          squareBuy: Math.round(eurOverride.buy * ratio),
          squareSell: Math.round(eurOverride.sell * ratio),
          squareSource: 'Est. from EUR',
          updatedAt: overrides.updatedAt ?? rate.updatedAt,
          isManualOverride: true,
        };
      }
    }
    return rate;
  });

  // Ensure mod Square overrides still appear even if official FX API has not synced yet
  for (const code of ['EUR', 'USD', 'GBP', 'CAD'] as const) {
    const override = overrides.rates[code];
    if (
      !existingByCode.has(code) &&
      override &&
      override.buy > 0 &&
      override.sell > 0
    ) {
      updatedRates.push({
        code,
        name: CORE_NAMES[code],
        official: 0,
        squareBuy: override.buy,
        squareSell: override.sell,
        squareSource: 'Square (Mod)',
        updatedAt: overrides.updatedAt ?? new Date().toISOString(),
        isManualOverride: true,
      });
    }
  }

  return {
    ...payload,
    rates: updatedRates,
    squareUpdatedAt: overrides.updatedAt ?? payload.squareUpdatedAt,
    modNote: overrides.note,
  };
};

const fetchOpenErApi = async () => {
  const response = await withTimeout(
    fetch('https://open.er-api.com/v6/latest/USD', {
      headers: {
        'User-Agent':
          'Algeria213Dashboard/1.0 (+https://www.reddit.com/r/Algeria_213)',
        Accept: 'application/json',
      },
    }),
    12000,
    'OpenER-API'
  );
  if (!response.ok) {
    throw new Error(`OpenER-API HTTP ${response.status}`);
  }
  const json: unknown = await response.json();
  return parseOpenErApiPayload(json);
};

export const syncRates = async (): Promise<RatesPayload> => {
  const nowIso = new Date().toISOString();
  const [erResult, overrides] = await Promise.allSettled([
    fetchOpenErApi(),
    getModOverrides(),
  ]);

  const activeOverrides =
    overrides.status === 'fulfilled'
      ? overrides.value
      : structuredClone(DEFAULT_OVERRIDES);

  const er =
    erResult.status === 'fulfilled'
      ? erResult.value
      : { rates: [], officialUpdatedAt: null };

  if (erResult.status === 'rejected') {
    console.error(`OpenER-API sync failed: ${String(erResult.reason)}`);
  }

  const basePayload: RatesPayload = {
    rates: er.rates,
    officialUpdatedAt: er.officialUpdatedAt,
    squareUpdatedAt: activeOverrides.updatedAt,
    lastSyncAt: er.rates.length > 0 ? nowIso : null,
    modNote: activeOverrides.note,
  };

  if (er.rates.length > 0) {
    await redis.set(KEYS.rates, JSON.stringify(basePayload));
  }

  return applyOverridesToRates(basePayload, activeOverrides);
};

export const getCachedRates = async (
  allowSync: boolean = true
): Promise<RatesPayload> => {
  const [raw, overrides] = await Promise.all([
    redis.get(KEYS.rates),
    getModOverrides(),
  ]);

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as RatesPayload;
      const lastMs = parsed.lastSyncAt ? Date.parse(parsed.lastSyncAt) : 0;
      const isFresh =
        parsed.rates.length > 0 &&
        !Number.isNaN(lastMs) &&
        Date.now() - lastMs < RATES_STALE_MS;
      if (isFresh || !allowSync) {
        return applyOverridesToRates(parsed, overrides);
      }
    } catch {
      // Fall through to sync
    }
  }

  if (allowSync) {
    return await syncRates();
  }

  return applyOverridesToRates(
    {
      rates: [],
      officialUpdatedAt: null,
      squareUpdatedAt: null,
      lastSyncAt: null,
      modNote: overrides.note,
    },
    overrides
  );
};

const findWilaya = (code: string): WilayaLocation => {
  return WILAYAS.find((w) => w.code === code) ?? WILAYAS[0]!;
};

export const getWilayaSnapshot = async (
  wilayaCode: string = '16'
): Promise<WilayaSnapshot> => {
  const wilaya = findWilaya(wilayaCode);
  const cacheKey = `${KEYS.wilayaPrefix}${wilaya.code}`;
  const cachedRaw = await redis.get(cacheKey);
  if (cachedRaw) {
    try {
      const parsed = JSON.parse(cachedRaw) as WilayaSnapshot;
      const ms = Date.parse(parsed.fetchedAt);
      if (
        !Number.isNaN(ms) &&
        Date.now() - ms < WILAYA_CACHE_MS &&
        parsed.weather &&
        parsed.prayers
      ) {
        return parsed;
      }
    } catch {
      // Refetch
    }
  }

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${wilaya.lat}&longitude=${wilaya.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=3&timezone=Africa%2FAlgiers`;
  const prayerUrl = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(wilaya.aladhanCity)}&country=Algeria&method=19`;

  const [weatherRes, prayerRes] = await Promise.allSettled([
    withTimeout(fetch(weatherUrl), 10000, 'Open-Meteo').then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return parseOpenMeteoResponse(await r.json());
    }),
    withTimeout(fetch(prayerUrl), 10000, 'Aladhan').then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return parseAladhanResponse(await r.json());
    }),
  ]);

  if (weatherRes.status === 'rejected') {
    console.error(`Weather fetch failed: ${String(weatherRes.reason)}`);
  }
  if (prayerRes.status === 'rejected') {
    console.error(`Prayer fetch failed: ${String(prayerRes.reason)}`);
  }

  const snapshot: WilayaSnapshot = {
    wilaya,
    weather: weatherRes.status === 'fulfilled' ? weatherRes.value : null,
    prayers: prayerRes.status === 'fulfilled' ? prayerRes.value : null,
    fetchedAt: new Date().toISOString(),
  };

  if (snapshot.weather || snapshot.prayers) {
    await redis.set(cacheKey, JSON.stringify(snapshot));
  }

  return snapshot;
};

export const checkIsCurrentUserModerator = async (): Promise<{
  username: string | null;
  isModerator: boolean;
}> => {
  try {
    const username = (await reddit.getCurrentUsername()) ?? null;
    if (!username || !context.subredditName) {
      return { username, isModerator: false };
    }
    const mods = await reddit
      .getModerators({
        subredditName: context.subredditName,
        username,
        limit: 1,
      })
      .all();
    return { username, isModerator: mods.length > 0 };
  } catch {
    return { username: null, isModerator: false };
  }
};

export const getRegionalWeather = async (): Promise<RegionWeatherSummary[]> => {
  const cachedRaw = await redis.get(KEYS.regionalWeather);
  if (cachedRaw) {
    try {
      const parsed = JSON.parse(cachedRaw) as {
        fetchedAt: string;
        items: RegionWeatherSummary[];
      };
      const ms = Date.parse(parsed.fetchedAt);
      if (
        !Number.isNaN(ms) &&
        Date.now() - ms < WILAYA_CACHE_MS &&
        Array.isArray(parsed.items) &&
        parsed.items.length > 0
      ) {
        return parsed.items;
      }
    } catch {
      // Refetch
    }
  }

  const targets = FEATURED_REGION_CODES.map((code) => findWilaya(code));
  const results = await Promise.allSettled(
    targets.map(async (w) => {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,weather_code&timezone=Africa%2FAlgiers`;
      const res = await withTimeout(fetch(url), 8000, `Open-Meteo ${w.code}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseOpenMeteoResponse(await res.json());
      if (!parsed) throw new Error('Invalid weather payload');
      return {
        code: w.code,
        name: w.aladhanCity,
        temperatureC: parsed.temperatureC,
        condition: parsed.condition,
      };
    })
  );

  const items: RegionWeatherSummary[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      items.push(res.value);
    }
  }

  if (items.length > 0) {
    await redis.set(
      KEYS.regionalWeather,
      JSON.stringify({ fetchedAt: new Date().toISOString(), items })
    );
  }

  return items;
};

export const getDashboardState = async (
  wilayaCode: string = '16'
): Promise<DashboardState> => {
  const [rates, regionalWeather, defaultWilaya, overrides, auth] =
    await Promise.all([
      getCachedRates(true),
      getRegionalWeather(),
      getWilayaSnapshot(wilayaCode),
      getModOverrides(),
      checkIsCurrentUserModerator(),
    ]);

  return {
    rates,
    regionalWeather,
    defaultWilaya,
    holidays: getUpcomingHolidays(),
    overrides,
    isModerator: auth.isModerator,
    username: auth.username,
    subredditName: context.subredditName || 'Algeria_213',
  };
};
