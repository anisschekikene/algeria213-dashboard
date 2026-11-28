import { describe, expect, it } from 'vitest';
import { getUpcomingHolidays } from './holidays';

describe('getUpcomingHolidays', () => {
  it('orders upcoming Algerian civil holidays chronologically', () => {
    const holidays = getUpcomingHolidays(new Date('2026-11-28T12:00:00Z'));
    expect(holidays[0]?.label).toBe('New Year Day');
    expect(holidays[0]?.dateIso).toBe('2027-01-01');
    expect(holidays[1]?.label).toBe('Yennayer (Amazigh New Year)');
    expect(holidays[1]?.dateIso).toBe('2027-01-12');
    expect(holidays.every((h) => h.daysRemaining > 0)).toBe(true);
  });
});
