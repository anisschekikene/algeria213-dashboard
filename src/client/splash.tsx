import './index.css';

import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DashboardState } from '../shared/dashboard';
import { AlgeriaMark } from './components/AlgeriaEmblem';
import { formatDzd, formatRelativeTime, getNextPrayer } from './utils';
import { trpc } from './trpc';

const CORE_CODES = ['EUR', 'USD', 'GBP', 'CAD'] as const;

export const Splash = () => {
  const [data, setData] = useState<DashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await trpc.dashboard.getState.query({
          wilayaCode: '16',
        });
        if (active) {
          setData(result);
        }
      } catch {
        // Handled cleanly in UI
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

  const handleRetry = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const updated = await trpc.dashboard.refreshRatesIfStale.mutate();
      setData(updated);
    } finally {
      setSyncing(false);
    }
  };

  const rates = data?.rates.rates ?? [];
  const coreRates = CORE_CODES.map((code) =>
    rates.find((r) => r.code === code)
  ).filter((r): r is NonNullable<typeof r> => Boolean(r));

  const wilaya = data?.defaultWilaya;
  const nextPrayer = getNextPrayer(wilaya?.prayers ?? null);

  return (
    <div className="flex min-h-screen flex-col justify-between border-t-2 border-[#006233] bg-white text-[#111315] dark:bg-[#0E1113] dark:text-[#EDEFF1]">
      <div>
        <header className="border-b border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlgeriaMark size={20} />
              <h1 className="text-sm font-bold tracking-tight">
                r/Algeria_213 Daily Dashboard
              </h1>
            </div>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {data?.rates.lastSyncAt
                ? `Synced ${formatRelativeTime(data.rates.lastSyncAt)}`
                : 'DZD · Weather · Prayers'}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-2xl px-4 py-2.5">
          {loading ? (
            <div className="space-y-2 py-2">
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="h-7 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
                />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {wilaya?.weather || wilaya?.prayers ? (
                <section className="rounded border border-neutral-200 px-3 py-2.5 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">
                      {wilaya.wilaya.name}
                      {wilaya.weather
                        ? `: ${wilaya.weather.temperatureC}°C, ${wilaya.weather.condition}`
                        : ''}
                    </span>
                    {nextPrayer ? (
                      <span className="font-semibold text-[#006233] dark:text-[#3DB877]">
                        Next: {nextPrayer.name} {nextPrayer.time}
                      </span>
                    ) : null}
                  </div>
                  {wilaya.prayers ? (
                    <div className="mt-2 grid grid-cols-5 gap-1.5 border-t border-neutral-200 pt-2 text-center text-[11px] tabular-nums dark:border-neutral-800">
                      {(
                        [
                          ['Fajr', wilaya.prayers.fajr],
                          ['Dhuhr', wilaya.prayers.dhuhr],
                          ['Asr', wilaya.prayers.asr],
                          ['Maghrib', wilaya.prayers.maghrib],
                          ['Isha', wilaya.prayers.isha],
                        ] as const
                      ).map(([label, time]) => (
                        <div key={label}>
                          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                            {label}
                          </div>
                          <div className="font-semibold">{time}</div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {coreRates.length === 0 ? (
                <div className="flex items-center justify-between rounded border border-neutral-200 px-3 py-2.5 dark:border-neutral-800">
                  <div>
                    <p className="text-xs font-semibold">
                      DZD rates not synced yet
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Official rates sync once open.er-api.com is approved, or
                      set Square quotes in the Mod tab.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleRetry()}
                    className="ml-2 shrink-0 cursor-pointer rounded bg-[#006233] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#004D28] disabled:opacity-50"
                  >
                    {syncing ? 'Syncing...' : 'Sync'}
                  </button>
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                      <th className="py-1.5 font-medium">Currency</th>
                      <th className="py-1.5 text-right font-medium">
                        Official
                      </th>
                      <th className="py-1.5 text-right font-medium">
                        Square Buy / Sell
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 tabular-nums dark:divide-neutral-800">
                    {coreRates.map((rate) => (
                      <tr key={rate.code}>
                        <td className="py-1.5 font-semibold">
                          {rate.code}{' '}
                          <span className="font-normal text-neutral-500 dark:text-neutral-400">
                            {rate.name}
                          </span>
                        </td>
                        <td className="py-1.5 text-right text-neutral-600 dark:text-neutral-300">
                          {formatDzd(rate.official)} DZD
                        </td>
                        <td className="py-1.5 text-right font-semibold text-[#006233] dark:text-[#3DB877]">
                          {formatDzd(rate.squareBuy)} /{' '}
                          {formatDzd(rate.squareSell)} DZD
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </main>
      </div>

      <footer className="border-t border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <button
            type="button"
            className="cursor-pointer rounded bg-[#006233] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#004D28]"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          >
            Open Dashboard
          </button>

          <button
            type="button"
            className="cursor-pointer text-xs text-neutral-500 transition-colors hover:text-[#111315] dark:text-neutral-400 dark:hover:text-white"
            onClick={() => navigateTo('https://www.reddit.com/r/Algeria_213')}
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
    <Splash />
  </StrictMode>
);
