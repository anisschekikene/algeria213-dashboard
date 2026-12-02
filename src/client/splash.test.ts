import { afterEach, describe, expect, it, vi } from 'vitest';

let requestExpandedModeMock: ReturnType<typeof vi.fn>;
let navigateToMock: ReturnType<typeof vi.fn>;

vi.mock('@devvit/web/client', () => {
  requestExpandedModeMock = vi.fn();
  navigateToMock = vi.fn();

  return {
    navigateTo: navigateToMock,
    context: {
      username: 'test-user',
    },
    requestExpandedMode: requestExpandedModeMock,
  };
});

vi.mock('./trpc', () => ({
  trpc: {
    dashboard: {
      getState: {
        query: vi.fn().mockResolvedValue({
          rates: {
            rates: [
              {
                code: 'EUR',
                name: 'Euro',
                official: 150.38,
                squareBuy: 278,
                squareSell: 276,
                squareSource: 'Square Port-Said',
                updatedAt: new Date().toISOString(),
                isManualOverride: false,
              },
            ],
            officialUpdatedAt: new Date().toISOString(),
            squareUpdatedAt: new Date().toISOString(),
            lastSyncAt: new Date().toISOString(),
            modNote: '',
          },
          regionalWeather: [
            {
              code: '16',
              name: 'Algiers',
              temperatureC: 19,
              condition: 'Clear',
            },
          ],
          defaultWilaya: {
            wilaya: {
              code: '16',
              name: 'Algiers (Alger)',
              aladhanCity: 'Algiers',
              lat: 36.7538,
              lon: 3.0588,
            },
            weather: {
              temperatureC: 19,
              apparentC: 19,
              humidityPct: 60,
              windKmh: 12,
              condition: 'Clear',
              minC: 13,
              maxC: 22,
            },
            prayers: {
              fajr: '06:07',
              sunrise: '07:39',
              dhuhr: '12:36',
              asr: '15:14',
              maghrib: '17:32',
              isha: '18:52',
              hijriDate: '18 Jumada al-Thani 1448',
            },
            fetchedAt: new Date().toISOString(),
          },
          holidays: [],
          overrides: {
            note: '',
            updatedBy: null,
            updatedAt: null,
            rates: {},
          },
          isModerator: false,
          username: 'test-user',
          subredditName: 'Algeria_213',
        }),
      },
    },
  },
}));

afterEach(() => {
  requestExpandedModeMock?.mockReset();
  navigateToMock?.mockReset();
});

describe('Splash', () => {
  it('renders DZD rates and expands dashboard on click', async () => {
    document.body.innerHTML = '<div id="root"></div>';

    await import('./splash');
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('278 / 276 DZD');
    });

    const openButton = Array.from(document.querySelectorAll('button')).find(
      (b) => /Open Practical Hub/i.test(b.textContent ?? '')
    );
    expect(openButton).toBeTruthy();
    openButton!.click();
    expect(requestExpandedModeMock).toHaveBeenCalledTimes(1);

    const subButton = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'r/Algeria_213'
    );
    subButton!.click();
    expect(navigateToMock).toHaveBeenCalledWith(
      'https://www.reddit.com/r/Algeria_213'
    );
  });
});
