import './index.css';

import { navigateTo, showToast } from '@devvit/web/client';
import {
  StrictMode,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  CORE_SQUARE_CURRENCIES,
  EMERGENCY_NUMBERS,
  OFFICIAL_PORTALS,
  SURVIVAL_BASICS,
  WILAYAS,
  type CoreSquareCurrency,
  type CurrencyCode,
  type DashboardState,
  type WilayaSnapshot,
} from '../shared/dashboard';
import { AlgeriaMark } from './components/AlgeriaEmblem';
import {
  formatCentimes,
  formatDzd,
  formatRelativeTime,
  getAlgeriaClock,
  getNextPrayer,
} from './utils';
import { trpc } from './trpc';

type TabId = 'rates' | 'survival' | 'weather' | 'holidays' | 'mod';
type ConvertDirection = 'toDzd' | 'fromDzd';

type OverrideDraft = Record<CoreSquareCurrency, { buy: string; sell: string }>;

const EMPTY_DRAFT: OverrideDraft = {
  EUR: { buy: '', sell: '' },
  USD: { buy: '', sell: '' },
  GBP: { buy: '', sell: '' },
  CAD: { buy: '', sell: '' },
};

const buildMapsSearchUrl = (query: string, city: string): string => {
  return `https://www.google.com/maps/search/${encodeURIComponent(`${query} ${city} Algeria`)}`;
};

export const App = () => {
  const [state, setState] = useState<DashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('rates');

  // Converter state
  const [amountInput, setAmountInput] = useState('100');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('EUR');
  const [direction, setDirection] = useState<ConvertDirection>('toDzd');

  // Wilaya selector (shared between Weather, Survival Maps, and optional Prayer Times)
  const [selectedWilaya, setSelectedWilaya] = useState('16');
  const [wilayaSnapshot, setWilayaSnapshot] = useState<WilayaSnapshot | null>(
    null
  );
  const [loadingWilaya, setLoadingWilaya] = useState(false);

  // Optional prayer times toggle (hidden by default)
  const [showPrayers, setShowPrayers] = useState(false);

  // Mod override draft state
  const [modNote, setModNote] = useState('');
  const [draft, setDraft] = useState<OverrideDraft>(EMPTY_DRAFT);

  const hydrateFromState = (data: DashboardState) => {
    setState(data);
    setWilayaSnapshot(data.defaultWilaya);
    setModNote(data.overrides.note);
    setDraft({
      EUR: {
        buy: data.overrides.rates.EUR?.buy?.toString() ?? '',
        sell: data.overrides.rates.EUR?.sell?.toString() ?? '',
      },
      USD: {
        buy: data.overrides.rates.USD?.buy?.toString() ?? '',
        sell: data.overrides.rates.USD?.sell?.toString() ?? '',
      },
      GBP: {
        buy: data.overrides.rates.GBP?.buy?.toString() ?? '',
        sell: data.overrides.rates.GBP?.sell?.toString() ?? '',
      },
      CAD: {
        buy: data.overrides.rates.CAD?.buy?.toString() ?? '',
        sell: data.overrides.rates.CAD?.sell?.toString() ?? '',
      },
    });
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await trpc.dashboard.getState.query({
          wilayaCode: '16',
        });
        if (active) {
          hydrateFromState(result);
        }
      } catch {
        if (active) {
          showToast('Failed to load hub');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const rates = useMemo(() => state?.rates.rates ?? [], [state?.rates.rates]);

  const activeRate = useMemo(
    () => rates.find((r) => r.code === selectedCurrency) ?? rates[0] ?? null,
    [rates, selectedCurrency]
  );

  const parsedAmount = useMemo(() => {
    const n = Number.parseFloat(amountInput);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountInput]);

  const activeWilayaObj = useMemo(
    () => WILAYAS.find((w) => w.code === selectedWilaya) ?? WILAYAS[0]!,
    [selectedWilaya]
  );

  const convertDzdAndCentimes = (
    unitRate: number | null
  ): { main: string; sub: string } => {
    if (!unitRate || unitRate <= 0 || parsedAmount <= 0) {
      return { main: '-', sub: '' };
    }
    if (direction === 'toDzd') {
      const dzd = parsedAmount * unitRate;
      return {
        main: `${Math.round(dzd).toLocaleString('en-US')} DZD`,
        sub: formatCentimes(dzd),
      };
    }
    return {
      main: `${(parsedAmount / unitRate).toFixed(2)} ${selectedCurrency}`,
      sub: formatCentimes(parsedAmount),
    };
  };

  const handleWilayaChange = async (code: string) => {
    setSelectedWilaya(code);
    setLoadingWilaya(true);
    try {
      const snapshot = await trpc.dashboard.getWilaya.query({
        wilayaCode: code,
      });
      setWilayaSnapshot(snapshot);
    } catch {
      showToast('Could not fetch wilaya data');
    } finally {
      setLoadingWilaya(false);
    }
  };

  const handleRefresh = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = state?.isModerator
        ? await trpc.mod.syncRatesNow.mutate()
        : await trpc.dashboard.refreshRatesIfStale.mutate();
      hydrateFromState(updated);
      showToast('Hub refreshed');
    } catch {
      showToast('Refresh failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOverrides = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);

    const parsePair = (code: CoreSquareCurrency) => {
      const b = Number.parseFloat(draft[code].buy);
      const s = Number.parseFloat(draft[code].sell);
      if (Number.isFinite(b) && b > 0 && Number.isFinite(s) && s > 0) {
        return { buy: b, sell: s };
      }
      return undefined;
    };

    try {
      const updated = await trpc.mod.saveOverrides.mutate({
        note: modNote,
        rates: {
          EUR: parsePair('EUR'),
          USD: parsePair('USD'),
          GBP: parsePair('GBP'),
          CAD: parsePair('CAD'),
        },
      });
      hydrateFromState(updated);
      showToast('Square quotes saved');
    } catch {
      showToast('Could not save overrides');
    } finally {
      setBusy(false);
    }
  };

  const handleClearOverrides = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await trpc.mod.clearOverrides.mutate();
      hydrateFromState(updated);
      showToast('Overrides cleared');
    } catch {
      showToast('Could not clear overrides');
    } finally {
      setBusy(false);
    }
  };

  const nextPrayer = getNextPrayer(wilayaSnapshot?.prayers ?? null);

  return (
    <div className="flex min-h-screen flex-col border-t-2 border-[#006233] bg-white text-[#111315] dark:bg-[#0E1113] dark:text-[#EDEFF1]">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#0E1113]">
        <div className="mx-auto max-w-3xl px-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex items-center gap-2.5">
              <AlgeriaMark size={24} />
              <div>
                <h1 className="text-base font-bold tracking-tight">
                  r/Algeria_213 Practical Hub
                </h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {getAlgeriaClock()} · DZD & Centimes · Survival Guide ·
                  Weather
                  {state?.rates.lastSyncAt
                    ? ` · Synced ${formatRelativeTime(state.rates.lastSyncAt)}`
                    : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void handleRefresh()}
              className="cursor-pointer rounded border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              {busy ? 'Syncing...' : 'Refresh'}
            </button>
          </div>

          <nav className="flex items-center gap-5 overflow-x-auto">
            {(
              [
                { id: 'rates', label: 'DZD & Centimes' },
                { id: 'survival', label: 'Survival & Links' },
                { id: 'weather', label: 'Weather' },
                { id: 'holidays', label: 'Holidays & More' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 cursor-pointer border-b-2 pb-2 text-xs font-semibold transition-colors ${
                  activeTab === tab.id
                    ? 'border-[#006233] text-[#006233] dark:border-[#3DB877] dark:text-[#3DB877]'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {state?.isModerator ? (
              <button
                type="button"
                onClick={() => setActiveTab('mod')}
                className={`shrink-0 cursor-pointer border-b-2 pb-2 text-xs font-semibold transition-colors ${
                  activeTab === 'mod'
                    ? 'border-[#D21034] text-[#D21034] dark:border-[#F46B83] dark:text-[#F46B83]'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                Mod
              </button>
            ) : null}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-4">
        {loading ? (
          <div className="space-y-3 py-4">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-9 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
              />
            ))}
          </div>
        ) : activeTab === 'rates' ? (
          <div className="space-y-5">
            {state?.rates.modNote ? (
              <div className="border-l-2 border-[#006233] bg-neutral-50 px-3 py-2 text-xs text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                <span className="font-semibold">Market note:</span>{' '}
                {state.rates.modNote}
              </div>
            ) : null}

            <section className="rounded border border-neutral-200 p-3.5 dark:border-neutral-800">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                  DZD & Centimes Converter
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setDirection((d) => (d === 'toDzd' ? 'fromDzd' : 'toDzd'))
                  }
                  className="cursor-pointer text-xs font-medium text-[#006233] hover:underline dark:text-[#3DB877]"
                >
                  {direction === 'toDzd'
                    ? `${selectedCurrency} to DZD (switch)`
                    : `DZD to ${selectedCurrency} (switch)`}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-32 rounded border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-sm font-semibold tabular-nums focus:border-[#006233] focus:outline-none dark:border-neutral-700 dark:bg-neutral-900"
                />
                <select
                  value={selectedCurrency}
                  onChange={(e) =>
                    setSelectedCurrency(
                      rates.find((r) => r.code === e.target.value)?.code ??
                        'EUR'
                    )
                  }
                  className="rounded border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-sm font-semibold focus:border-[#006233] focus:outline-none dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {(rates.length > 0
                    ? rates
                    : [{ code: 'EUR', name: 'Euro' }]
                  ).map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} ({r.name})
                    </option>
                  ))}
                </select>
              </div>

              {activeRate ? (
                <div className="mt-3 grid grid-cols-3 divide-x divide-neutral-200 border-t border-neutral-200 pt-3 tabular-nums dark:divide-neutral-800 dark:border-neutral-800">
                  {(
                    [
                      ['Official', activeRate.official, false],
                      ['Square Buy', activeRate.squareBuy, true],
                      ['Square Sell', activeRate.squareSell, false],
                    ] as const
                  ).map(([label, rateVal, highlight], idx) => {
                    const converted = convertDzdAndCentimes(rateVal);
                    return (
                      <div
                        key={label}
                        className={
                          idx === 0 ? 'pr-3' : idx === 1 ? 'px-3' : 'pl-3'
                        }
                      >
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {label}
                        </div>
                        <div
                          className={`mt-0.5 text-sm font-bold ${
                            highlight
                              ? 'text-[#006233] dark:text-[#3DB877]'
                              : ''
                          }`}
                        >
                          {converted.main}
                        </div>
                        {converted.sub ? (
                          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                            {converted.sub}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </section>

            <section>
              {rates.length === 0 ? (
                <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Official rates are awaiting open.er-api.com approval. Mods can
                  enter Square quotes in the Mod tab right away.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                        <th className="py-2 font-medium">Currency</th>
                        <th className="py-2 text-right font-medium">
                          Official
                        </th>
                        <th className="py-2 text-right font-medium">
                          Square Buy
                        </th>
                        <th className="py-2 text-right font-medium">
                          Square Sell
                        </th>
                        <th className="py-2 text-right font-medium">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 tabular-nums dark:divide-neutral-800">
                      {rates.map((rate) => (
                        <tr key={rate.code}>
                          <td className="py-2">
                            <span className="font-semibold">{rate.code}</span>{' '}
                            <span className="text-neutral-500 dark:text-neutral-400">
                              {rate.name}
                            </span>
                          </td>
                          <td className="py-2 text-right text-neutral-600 dark:text-neutral-300">
                            {formatDzd(rate.official)}
                          </td>
                          <td className="py-2 text-right font-semibold text-[#006233] dark:text-[#3DB877]">
                            {formatDzd(rate.squareBuy)}
                          </td>
                          <td className="py-2 text-right font-semibold">
                            {formatDzd(rate.squareSell)}
                          </td>
                          <td className="py-2 text-right text-[11px] text-neutral-500 dark:text-neutral-400">
                            {rate.squareSource}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                1,000 DZD = 100 elf (100,000 centimes) · 10,000 DZD = 1 melyoun.
              </p>
            </section>
          </div>
        ) : activeTab === 'survival' ? (
          <div className="space-y-5">
            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Emergency & Essential Numbers
              </h2>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {EMERGENCY_NUMBERS.map((item) => (
                  <div
                    key={item.service}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold">{item.service}</div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {item.note}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-[#D21034] dark:text-[#F46B83]">
                      {item.number}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded border border-neutral-200 p-3.5 dark:border-neutral-800">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                  Nearby Map Finder (Police, Gendarmerie, Hospitals)
                </h2>
                <select
                  value={selectedWilaya}
                  onChange={(e) => void handleWilayaChange(e.target.value)}
                  className="rounded border border-neutral-300 bg-neutral-50 px-2 py-1 text-xs font-semibold focus:border-[#006233] focus:outline-none dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {WILAYAS.map((w) => (
                    <option key={w.code} value={w.code}>
                      {w.code} - {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                {(
                  [
                    ['Police Stations', 'Commissariat Police Surete'],
                    ['Gendarmerie', 'Gendarmerie Nationale'],
                    ['Hospitals / ER', 'Hopital Urgences'],
                    ['Post Offices', 'Algerie Poste'],
                  ] as const
                ).map(([label, query]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      navigateTo(
                        buildMapsSearchUrl(query, activeWilayaObj.aladhanCity)
                      )
                    }
                    className="cursor-pointer rounded border border-neutral-300 px-2.5 py-2 text-left font-semibold hover:border-[#006233] hover:text-[#006233] dark:border-neutral-700 dark:hover:border-[#3DB877] dark:hover:text-[#3DB877]"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Pay Bills, Transport & Official Portals
              </h2>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {OFFICIAL_PORTALS.map((portal) => (
                  <button
                    key={portal.url}
                    type="button"
                    onClick={() => navigateTo(portal.url)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900"
                  >
                    <div>
                      <div className="font-semibold text-[#006233] dark:text-[#3DB877]">
                        {portal.name}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {portal.note}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] uppercase text-neutral-400">
                      {portal.category}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                Quick Survival Notes (Visitors & Newcomers)
              </h2>
              <div className="divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {SURVIVAL_BASICS.map((tip) => (
                  <div key={tip.label} className="px-3 py-2 text-xs">
                    <span className="font-semibold">{tip.label}: </span>
                    <span className="text-neutral-600 dark:text-neutral-300">
                      {tip.value}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : activeTab === 'weather' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold">
                <span>Wilaya:</span>
                <select
                  value={selectedWilaya}
                  disabled={loadingWilaya}
                  onChange={(e) => void handleWilayaChange(e.target.value)}
                  className="rounded border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 text-xs font-semibold focus:border-[#006233] focus:outline-none dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {WILAYAS.map((w) => (
                    <option key={w.code} value={w.code}>
                      {w.code} - {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {loadingWilaya ? (
              <div className="h-32 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
            ) : (
              <div className="space-y-4">
                <section className="rounded border border-neutral-200 p-3.5 dark:border-neutral-800">
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                    Current Weather ({wilayaSnapshot?.wilaya.name})
                  </h2>
                  {wilayaSnapshot?.weather ? (
                    <div className="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
                      <div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Temperature
                        </div>
                        <div className="text-base font-bold">
                          {wilayaSnapshot.weather.temperatureC}°C
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {wilayaSnapshot.weather.condition}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Today Min / Max
                        </div>
                        <div className="text-sm font-semibold">
                          {wilayaSnapshot.weather.minC ?? '-'}° /{' '}
                          {wilayaSnapshot.weather.maxC ?? '-'}°C
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Humidity
                        </div>
                        <div className="text-sm font-semibold">
                          {wilayaSnapshot.weather.humidityPct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Wind
                        </div>
                        <div className="text-sm font-semibold">
                          {wilayaSnapshot.weather.windKmh} km/h
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Weather data unavailable right now.
                    </p>
                  )}
                </section>

                {wilayaSnapshot?.weather?.forecast.length ? (
                  <section className="rounded border border-neutral-200 p-3.5 dark:border-neutral-800">
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                      3-Day Outlook
                    </h2>
                    <div className="divide-y divide-neutral-200 text-xs tabular-nums dark:divide-neutral-800">
                      {wilayaSnapshot.weather.forecast.map((day) => (
                        <div
                          key={day.dateIso}
                          className="flex items-center justify-between py-2"
                        >
                          <span className="font-semibold">{day.dateIso}</span>
                          <span className="text-neutral-500 dark:text-neutral-400">
                            {day.condition}
                          </span>
                          <span className="font-semibold">
                            {day.minC}° / {day.maxC}°C
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            )}
          </div>
        ) : activeTab === 'holidays' ? (
          <div className="space-y-5">
            <section>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                    <th className="py-2 font-medium">Public Holiday</th>
                    <th className="py-2 font-medium">Date</th>
                    <th className="py-2 text-right font-medium">In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 tabular-nums dark:divide-neutral-800">
                  {(state?.holidays ?? []).map((h) => (
                    <tr key={h.dateIso}>
                      <td className="py-2.5 font-semibold">{h.label}</td>
                      <td className="py-2.5 text-neutral-600 dark:text-neutral-300">
                        {h.dateIso}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-[#006233] dark:text-[#3DB877]">
                        {h.daysRemaining === 0
                          ? 'Today'
                          : `${h.daysRemaining}d`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                Lunar holidays (Eid al-Fitr, Eid al-Adha, 1st Muharram, Ashura,
                Mawlid) follow official sighting announcements.
              </p>
            </section>

            <section className="border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowPrayers((prev) => !prev)}
                  className="cursor-pointer rounded border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  {showPrayers
                    ? 'Hide Prayer Times'
                    : 'Show Prayer Times (Optional)'}
                </button>
                {showPrayers && wilayaSnapshot?.prayers?.hijriDate ? (
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {wilayaSnapshot.wilaya.name} ·{' '}
                    {wilayaSnapshot.prayers.hijriDate}
                  </span>
                ) : null}
              </div>

              {showPrayers ? (
                <div className="mt-3">
                  {wilayaSnapshot?.prayers ? (
                    <div className="grid grid-cols-3 gap-2 tabular-nums sm:grid-cols-6">
                      {(
                        [
                          ['Fajr', wilayaSnapshot.prayers.fajr],
                          ['Sunrise', wilayaSnapshot.prayers.sunrise],
                          ['Dhuhr', wilayaSnapshot.prayers.dhuhr],
                          ['Asr', wilayaSnapshot.prayers.asr],
                          ['Maghrib', wilayaSnapshot.prayers.maghrib],
                          ['Isha', wilayaSnapshot.prayers.isha],
                        ] as const
                      ).map(([label, time]) => {
                        const isNext = nextPrayer?.name === label;
                        return (
                          <div
                            key={label}
                            className={`rounded border px-2.5 py-2 ${
                              isNext
                                ? 'border-[#006233] dark:border-[#3DB877]'
                                : 'border-neutral-200 dark:border-neutral-800'
                            }`}
                          >
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {label}
                            </div>
                            <div className="mt-0.5 text-sm font-bold">
                              {time}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Prayer times unavailable right now.
                    </p>
                  )}
                </div>
              ) : null}
            </section>
          </div>
        ) : activeTab === 'mod' && state?.isModerator ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">Square Port-Said Quotes</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Tip: Setting just EUR Square auto-estimates USD, GBP, and CAD
                  once official FX rates are loaded.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRefresh()}
                className="cursor-pointer rounded border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                Sync Rates Now
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveOverrides(e)}
              className="space-y-3"
            >
              <label className="block">
                <span className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  Market note (shown above converter when non-empty)
                </span>
                <input
                  type="text"
                  maxLength={160}
                  value={modNote}
                  onChange={(e) => setModNote(e.target.value)}
                  placeholder="Example: Square Algiers EUR trading around 277/279 today"
                  className="mt-1 w-full rounded border border-neutral-300 bg-neutral-50 px-3 py-1.5 text-xs focus:border-[#006233] focus:outline-none dark:border-neutral-700 dark:bg-neutral-900"
                />
              </label>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {CORE_SQUARE_CURRENCIES.map((code) => (
                  <div
                    key={code}
                    className="rounded border border-neutral-200 p-3 dark:border-neutral-800"
                  >
                    <div className="mb-2 text-xs font-bold">{code} Square</div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-neutral-500">
                          Buy (DZD)
                        </span>
                        <input
                          type="number"
                          step="0.1"
                          value={draft[code].buy}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [code]: { ...prev[code], buy: e.target.value },
                            }))
                          }
                          placeholder="Auto"
                          className="mt-0.5 w-full rounded border border-neutral-300 bg-neutral-50 px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-neutral-500">
                          Sell (DZD)
                        </span>
                        <input
                          type="number"
                          step="0.1"
                          value={draft[code].sell}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [code]: { ...prev[code], sell: e.target.value },
                            }))
                          }
                          placeholder="Auto"
                          className="mt-0.5 w-full rounded border border-neutral-300 bg-neutral-50 px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="cursor-pointer rounded bg-[#006233] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#004D28] disabled:opacity-50"
                >
                  Save Quotes
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClearOverrides()}
                  className="cursor-pointer rounded border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Clear All
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </main>

      <footer className="border-t border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <span>OpenER-API · Open-Meteo · Aladhan (optional)</span>
          <button
            type="button"
            onClick={() => navigateTo('https://www.reddit.com/r/Algeria_213')}
            className="cursor-pointer font-medium hover:text-[#111315] dark:hover:text-white"
          >
            r/Algeria_213
          </button>
        </div>
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
