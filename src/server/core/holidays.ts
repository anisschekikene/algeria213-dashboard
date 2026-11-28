import type { HolidayEntry } from '../../shared/dashboard';

type CivilHolidayDef = {
  month: number;
  day: number;
  label: string;
};

const CIVIL_HOLIDAYS: readonly CivilHolidayDef[] = [
  { month: 1, day: 1, label: 'New Year Day' },
  { month: 1, day: 12, label: 'Yennayer (Amazigh New Year)' },
  { month: 5, day: 1, label: 'Labour Day' },
  { month: 7, day: 5, label: 'Independence Day' },
  { month: 11, day: 1, label: 'Revolution Day' },
];

export const getUpcomingHolidays = (now: Date = new Date()): HolidayEntry[] => {
  // Algeria runs on CET (UTC+1) year-round
  const dzNow = new Date(now.getTime() + 60 * 60 * 1000);
  const todayUtcMs = Date.UTC(
    dzNow.getUTCFullYear(),
    dzNow.getUTCMonth(),
    dzNow.getUTCDate()
  );
  const currentYear = dzNow.getUTCFullYear();

  const entries: HolidayEntry[] = CIVIL_HOLIDAYS.map((holiday) => {
    let targetYear = currentYear;
    let targetMs = Date.UTC(targetYear, holiday.month - 1, holiday.day);
    if (targetMs < todayUtcMs) {
      targetYear += 1;
      targetMs = Date.UTC(targetYear, holiday.month - 1, holiday.day);
    }

    const daysRemaining = Math.round((targetMs - todayUtcMs) / 86_400_000);
    const dateIso = `${targetYear}-${String(holiday.month).padStart(2, '0')}-${String(holiday.day).padStart(2, '0')}`;

    return {
      dateIso,
      label: holiday.label,
      type: 'civil',
      daysRemaining,
    };
  });

  return entries.sort((a, b) => a.daysRemaining - b.daysRemaining);
};
