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
  WILAYAS,
  type CoreSquareCurrency,
  type CurrencyCode,
  type DashboardState,
  type WilayaSnapshot,
} from '../shared/dashboard';
import { AlgeriaMark } from './components/AlgeriaEmblem';
import { formatDzd, formatRelativeTime, getNextPrayer } from './utils';
import { trpc } from './trpc';

type TabId = 'rates' | 'wilaya' | 'holidays' | 'mod';
type ConvertDirection = 'toDzd' | 'fromDzd';

type OverrideDraft = Record<CoreSquareCurrency, { buy: string; sell: string }>;

const EMPTY_DRAFT: OverrideDraft = {
  EUR: { buy: '', sell: '' },
  USD: { buy: '', sell: '' },
  GBP: { buy: '', sell: '' },
  CAD: { buy: '', sell: '' },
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

  // Wilaya weather + prayer state
  const [selectedWilaya, setSelectedWilaya] = useState('16');
  const [wilayaSnapshot, setWilayaSnapshot] = useState<WilayaSnapshot | null>(
    null
  );
  const [loadingWilaya, setLoadingWilaya] = useState(false);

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
          showToast('Failed to load dashboard');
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

  const convertValue = (unitRate: number | null): string => {
    if (!unitRate || unitRate <= 0 || parsedAmount <= 0) return '-';
    if (direction === 'toDzd') {
      return `${Math.round(parsedAmount * unitRate).toLocaleString('en-US')} DZD`;
    }
    return `${(parsedAmount / unitRate).toFixed(2)} ${selectedCurrency}`;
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
      showToast('Dashboard refreshed');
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
      showToast('Overrides saved');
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
                  r/Algeria_213 Daily Dashboard
                </h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  DZD rates (Official & Square) · Weather · Prayer times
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
                { id: 'rates', label: 'Rates & Converter' },
                { id: 'wilaya', label: 'Weather & Prayers' },
                { id: 'holidays', label: 'Holidays' },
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
                <span className="font-semibold">Mod note:</span>{' '}
                {state.rates.modNote}
              </div>
            ) : null}

            <section className="rounded border border-neutral-200 p-3.5 dark:border-neutral-800">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                  DZD Converter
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
                  {rates.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} ({r.name})
                    </option>
                  ))}
                </select>
              </div>

              {activeRate ? (
                <div className="mt-3 grid grid-cols-3 divide-x divide-neutral-200 border-t border-neutral-200 pt-3 tabular-nums dark:divide-neutral-800 dark:border-neutral-800">
                  <div className="pr-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Official
                    </div>
                    <div className="mt-0.5 text-sm font-semibold">
                      {convertValue(activeRate.official)}
                    </div>
                  </div>
                  <div className="px-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Square Buy
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[#006233] dark:text-[#3DB877]">
                      {convertValue(activeRate.squareBuy)}
                    </div>
                  </div>
                  <div className="pl-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Square Sell
                    </div>
                    <div className="mt-0.5 text-sm font-bold">
                      {convertValue(activeRate.squareSell)}
                    </div>
                  </div>
                </div>
              ) : null}
            </section>

            <section>
              {rates.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  No rates available yet. Check Domain exceptions in Developer
                  Settings or hit Refresh.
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
                          <td className="py-2.5">
                            <span className="font-semibold">{rate.code}</span>{' '}
                            <span className="text-neutral-500 dark:text-neutral-400">
                              {rate.name}
                            </span>
                          </td>
                          <td className="py-2.5 text-right text-neutral-600 dark:text-neutral-300">
                            {formatDzd(rate.official)}
                          </td>
                          <td className="py-2.5 text-right font-semibold text-[#006233] dark:text-[#3DB877]">
                            {formatDzd(rate.squareBuy)}
                          </td>
                          <td className="py-2.5 text-right font-semibold">
                            {formatDzd(rate.squareSell)}
                          </td>
                          <td className="py-2.5 text-right text-[11px] text-neutral-500 dark:text-neutral-400">
                            {rate.squareSource}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                Rates are indicative (DZD per 1 unit). Parallel quotes combine
                Square Port-Said listings and cross-rates.
              </p>
            </section>
          </div>
        ) : activeTab === 'wilaya' ? (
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

              {wilayaSnapshot?.prayers?.hijriDate ? (
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {wilayaSnapshot.prayers.hijriDate}
                </span>
              ) : null}
            </div>

            {loadingWilaya ? (
              <div className="h-32 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
            ) : (
              <>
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

                <section className="rounded border border-neutral-200 p-3.5 dark:border-neutral-800">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                      Prayer Times (Ministry of Religious Affairs)
                    </h2>
                    {nextPrayer ? (
                      <span className="text-xs font-semibold text-[#006233] dark:text-[#3DB877]">
                        Next: {nextPrayer.name} {nextPrayer.time}
                      </span>
                    ) : null}
                  </div>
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
                </section>
              </>
            )}
          </div>
        ) : activeTab === 'holidays' ? (
          <div className="space-y-4">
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
                      {h.daysRemaining === 0 ? 'Today' : `${h.daysRemaining}d`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Islamic public holidays (Eid al-Fitr, Eid al-Adha, 1st Muharram,
              Ashura, Mawlid) follow official lunar sighting announcements from
              the Ministry of Religious Affairs.
            </p>
          </div>
        ) : activeTab === 'mod' && state?.isModerator ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">Square Market Overrides</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Leave fields empty to use the live fetched rate.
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
                  Save Overrides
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
          <span>
            DeviseSquare · EasyAlgerie · Open-Meteo · Aladhan (Method 19)
          </span>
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
