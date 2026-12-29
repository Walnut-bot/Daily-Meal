import { describe, expect, it } from 'vitest';

import {
  formatLocalIsoDate,
  formatWeekRangeLabel,
  getMondayOfWeek,
  getWeekDays,
} from '@/domain/services/week-dates';

describe('week-dates calendar helper', () => {
  it('computes Monday accurately even when reference day is Sunday', () => {
    // Dimanche 3 janvier 2027 -> Lundi 28 décembre 2026
    const sunday = new Date(2027, 0, 3, 15, 30);
    const monday = getMondayOfWeek(sunday, 0);
    expect(formatLocalIsoDate(monday)).toBe('2026-12-28');
  });

  it('returns 7 days from Monday to Sunday and marks today accurately', () => {
    const wednesday = new Date(2026, 11, 30, 10, 0); // Mercredi 30 déc. 2026
    const days = getWeekDays(wednesday, 0);

    expect(days).toHaveLength(7);
    expect(days[0]?.isoDate).toBe('2026-12-28');
    expect(days[0]?.dayShortLabel).toBe('Lun');
    expect(days[2]?.isToday).toBe(true);
    expect(days[6]?.isoDate).toBe('2027-01-03');
    expect(days[6]?.dayShortLabel).toBe('Dim');
  });

  it('shifts weeks properly with positive and negative offsets and formats cross-month labels', () => {
    const monday = new Date(2026, 11, 28);
    const currentWeek = getWeekDays(monday, 0);
    expect(formatWeekRangeLabel(currentWeek)).toBe('28 déc. – 03 janv.');

    const nextWeek = getWeekDays(monday, 1);
    expect(nextWeek[0]?.isoDate).toBe('2027-01-04');
    expect(nextWeek[6]?.isoDate).toBe('2027-01-10');
    expect(formatWeekRangeLabel(nextWeek)).toBe('04 – 10 janv.');
  });
});
