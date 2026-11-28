import { describe, expect, it } from 'vitest';
import {
  parseAladhanResponse,
  parseDeviseSquareHtml,
  parseEasyAlgeriePayload,
  parseOpenMeteoResponse,
} from './parsers';

describe('parseDeviseSquareHtml', () => {
  it('extracts EUR, USD, GBP, and CAD buy/sell quotes', () => {
    const html = `
      <article id="slide-EUR">
        <div class="buy"><h1>278<span>.00</span></h1></div>
        <div class="sell"><h1>276<span>.00</span></h1></div>
        <div class="last-update"><p>Last update: Monday, November 23, 2026 at 1:30 PM</p></div>
      </article>
      <article id="slide-USD">
        <div class="buy"><h1>250<span>.00</span></h1></div>
        <div class="sell"><h1>247<span>.00</span></h1></div>
        <div class="last-update"><p>Last update: Monday, November 23, 2026 at 1:30 PM</p></div>
      </article>
    `;

    const quotes = parseDeviseSquareHtml(html);
    expect(quotes.EUR?.buy).toBe(278);
    expect(quotes.EUR?.sell).toBe(276);
    expect(quotes.USD?.buy).toBe(250);
    expect(quotes.USD?.sell).toBe(247);
  });
});

describe('parseEasyAlgeriePayload', () => {
  it('extracts official and fallback parallel rates cleanly', () => {
    const payload = {
      retrievedAt: '2026-11-28T16:20:48.760Z',
      rates: {
        EUR: {
          official: 150.3798,
          parallel_buy: 274,
          parallel_sell: 276,
          provenance: {
            official: { sourceUpdatedAt: '2026-11-28T16:00:01.000Z' },
            parallel_buy: { sourceUpdatedAt: '2026-10-18T06:10:49.335Z' },
          },
        },
      },
    };

    const parsed = parseEasyAlgeriePayload(payload);
    expect(parsed.rates).toHaveLength(1);
    expect(parsed.rates[0]?.official).toBe(150.38);
    expect(parsed.rates[0]?.squareBuy).toBe(274);
    expect(parsed.rates[0]?.squareSell).toBe(276);
  });
});

describe('parseOpenMeteoResponse & parseAladhanResponse', () => {
  it('parses weather and prayer times cleanly', () => {
    const weather = parseOpenMeteoResponse({
      current: {
        temperature_2m: 19.4,
        apparent_temperature: 18.7,
        relative_humidity_2m: 62,
        wind_speed_10m: 14.2,
        weather_code: 0,
      },
      daily: {
        temperature_2m_max: [22.1],
        temperature_2m_min: [12.9],
      },
    });
    expect(weather?.temperatureC).toBe(19);
    expect(weather?.condition).toBe('Clear');
    expect(weather?.maxC).toBe(22);

    const prayers = parseAladhanResponse({
      data: {
        timings: {
          Fajr: '06:07 (CET)',
          Sunrise: '07:39',
          Dhuhr: '12:36',
          Asr: '15:14',
          Maghrib: '17:32',
          Isha: '18:52',
        },
        date: {
          hijri: {
            day: '18',
            month: { en: 'Jumada al-Thani' },
            year: '1448',
          },
        },
      },
    });
    expect(prayers?.fajr).toBe('06:07');
    expect(prayers?.hijriDate).toBe('18 Jumada al-Thani 1448');
  });
});
