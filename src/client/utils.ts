import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { PrayerTimes } from '../shared/dashboard';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const formatRelativeTime = (iso: string | null): string => {
  if (!iso) return 'Not synced';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
};

export const formatDzd = (value: number | null): string => {
  if (value === null || value <= 0) return '-';
  return value >= 100
    ? value.toFixed(1).replace(/\.0$/, '')
    : value.toFixed(2);
};

export const formatCentimes = (dzd: number): string => {
  if (!Number.isFinite(dzd) || dzd <= 0) return '-';
  const centimes = dzd * 100;
  if (centimes >= 1_000_000) {
    const millions = centimes / 1_000_000;
    return `${millions.toFixed(2).replace(/\.?0+$/, '')} melyoun`;
  }
  if (centimes >= 1_000) {
    const thousands = centimes / 1_000;
    return `${thousands.toFixed(1).replace(/\.0$/, '')} elf`;
  }
  return `${Math.round(centimes)} centimes`;
};

export const getAlgeriaClock = (now: Date = new Date()): string => {
  const dz = new Date(now.getTime() + 60 * 60 * 1000);
  const hh = String(dz.getUTCHours()).padStart(2, '0');
  const mm = String(dz.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} CET`;
};

export const getNextPrayer = (
  prayers: PrayerTimes | null,
  now: Date = new Date()
): { name: string; time: string } | null => {
  if (!prayers) return null;
  const dz = new Date(now.getTime() + 60 * 60 * 1000);
  const nowMinutes = dz.getUTCHours() * 60 + dz.getUTCMinutes();

  const list = [
    { name: 'Fajr', time: prayers.fajr },
    { name: 'Sunrise', time: prayers.sunrise },
    { name: 'Dhuhr', time: prayers.dhuhr },
    { name: 'Asr', time: prayers.asr },
    { name: 'Maghrib', time: prayers.maghrib },
    { name: 'Isha', time: prayers.isha },
  ];

  for (const item of list) {
    const parts = item.time.split(':');
    const hh = Number(parts[0]);
    const mm = Number(parts[1]);
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
      if (hh * 60 + mm > nowMinutes) {
        return item;
      }
    }
  }

  return list[0] ?? null;
};
