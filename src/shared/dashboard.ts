export type CurrencyCode =
  | 'EUR'
  | 'USD'
  | 'GBP'
  | 'CAD'
  | 'CHF'
  | 'TRY'
  | 'SAR'
  | 'AED'
  | 'TND'
  | 'MAD';

export type CoreSquareCurrency = 'EUR' | 'USD' | 'GBP' | 'CAD';

export type CurrencyRate = {
  code: CurrencyCode;
  name: string;
  official: number;
  squareBuy: number | null;
  squareSell: number | null;
  squareSource: string;
  updatedAt: string;
  isManualOverride: boolean;
};

export type SquareOverrideValue = {
  buy: number;
  sell: number;
};

export type DashboardModOverrides = {
  note: string;
  updatedBy: string | null;
  updatedAt: string | null;
  rates: Partial<Record<CoreSquareCurrency, SquareOverrideValue>>;
};

export type RatesPayload = {
  rates: CurrencyRate[];
  officialUpdatedAt: string | null;
  squareUpdatedAt: string | null;
  lastSyncAt: string | null;
  modNote: string;
};

export type WilayaLocation = {
  code: string;
  name: string;
  aladhanCity: string;
  lat: number;
  lon: number;
};

export type WeatherSnapshot = {
  temperatureC: number;
  apparentC: number;
  humidityPct: number;
  windKmh: number;
  condition: string;
  minC: number | null;
  maxC: number | null;
};

export type PrayerTimes = {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  hijriDate: string;
};

export type WilayaSnapshot = {
  wilaya: WilayaLocation;
  weather: WeatherSnapshot | null;
  prayers: PrayerTimes | null;
  fetchedAt: string;
};

export type HolidayEntry = {
  dateIso: string;
  label: string;
  type: 'civil' | 'religious-estimated';
  daysRemaining: number;
};

export type DashboardState = {
  rates: RatesPayload;
  defaultWilaya: WilayaSnapshot;
  holidays: HolidayEntry[];
  overrides: DashboardModOverrides;
  isModerator: boolean;
  username: string | null;
  subredditName: string;
};

export const CURRENCY_ORDER: readonly CurrencyCode[] = [
  'EUR',
  'USD',
  'GBP',
  'CAD',
  'CHF',
  'TRY',
  'SAR',
  'AED',
  'TND',
  'MAD',
];

export const CORE_SQUARE_CURRENCIES: readonly CoreSquareCurrency[] = [
  'EUR',
  'USD',
  'GBP',
  'CAD',
];

export const WILAYAS: readonly WilayaLocation[] = [
  { code: '16', name: 'Algiers (Alger)', aladhanCity: 'Algiers', lat: 36.7538, lon: 3.0588 },
  { code: '31', name: 'Oran', aladhanCity: 'Oran', lat: 35.6971, lon: -0.6308 },
  { code: '25', name: 'Constantine', aladhanCity: 'Constantine', lat: 36.365, lon: 6.6147 },
  { code: '23', name: 'Annaba', aladhanCity: 'Annaba', lat: 36.9, lon: 7.7667 },
  { code: '09', name: 'Blida', aladhanCity: 'Blida', lat: 36.47, lon: 2.83 },
  { code: '06', name: 'Bejaia', aladhanCity: 'Bejaia', lat: 36.7509, lon: 5.0567 },
  { code: '15', name: 'Tizi Ouzou', aladhanCity: 'Tizi Ouzou', lat: 36.7169, lon: 4.0497 },
  { code: '19', name: 'Setif', aladhanCity: 'Setif', lat: 36.1911, lon: 5.4137 },
  { code: '13', name: 'Tlemcen', aladhanCity: 'Tlemcen', lat: 34.8783, lon: -1.315 },
  { code: '05', name: 'Batna', aladhanCity: 'Batna', lat: 35.5559, lon: 6.1741 },
  { code: '07', name: 'Biskra', aladhanCity: 'Biskra', lat: 34.85, lon: 5.7333 },
  { code: '10', name: 'Bouira', aladhanCity: 'Bouira', lat: 36.3749, lon: 3.902 },
  { code: '14', name: 'Tiaret', aladhanCity: 'Tiaret', lat: 35.371, lon: 1.317 },
  { code: '17', name: 'Djelfa', aladhanCity: 'Djelfa', lat: 34.6728, lon: 3.263 },
  { code: '18', name: 'Jijel', aladhanCity: 'Jijel', lat: 36.8206, lon: 5.7667 },
  { code: '21', name: 'Skikda', aladhanCity: 'Skikda', lat: 36.8762, lon: 6.9092 },
  { code: '22', name: 'Sidi Bel Abbes', aladhanCity: 'Sidi Bel Abbes', lat: 35.1899, lon: -0.6309 },
  { code: '27', name: 'Mostaganem', aladhanCity: 'Mostaganem', lat: 35.9312, lon: 0.0892 },
  { code: '30', name: 'Ouargla', aladhanCity: 'Ouargla', lat: 31.9493, lon: 5.325 },
  { code: '47', name: 'Ghardaia', aladhanCity: 'Ghardaia', lat: 32.4909, lon: 3.6735 },
  { code: '08', name: 'Bechar', aladhanCity: 'Bechar', lat: 31.6167, lon: -2.2167 },
  { code: '01', name: 'Adrar', aladhanCity: 'Adrar', lat: 27.8743, lon: -0.2939 },
  { code: '11', name: 'Tamanrasset', aladhanCity: 'Tamanrasset', lat: 22.785, lon: 5.5228 },
  { code: '37', name: 'Tindouf', aladhanCity: 'Tindouf', lat: 27.6711, lon: -8.1474 },
];
