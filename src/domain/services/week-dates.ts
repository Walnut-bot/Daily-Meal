export interface WeekDayInfo {
  isoDate: string;
  dayShortLabel: string;
  dayNumberLabel: string;
  monthShortLabel: string;
  isToday: boolean;
}

const DAY_SHORT_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;
const MONTH_SHORT_LABELS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

export function formatLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMondayOfWeek(referenceDate: Date, weekOffset = 0): Date {
  const base = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const jsDay = base.getDay(); // 0 (Dimanche) -> 6 (Samedi)
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  base.setDate(base.getDate() + diffToMonday + weekOffset * 7);
  return base;
}

export function getWeekDays(referenceDate: Date, weekOffset = 0): WeekDayInfo[] {
  const monday = getMondayOfWeek(referenceDate, weekOffset);
  const todayIso = formatLocalIsoDate(referenceDate);

  return Array.from({ length: 7 }, (_, index) => {
    const current = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
    const isoDate = formatLocalIsoDate(current);

    return {
      isoDate,
      dayShortLabel: DAY_SHORT_LABELS[index] ?? 'Lun',
      dayNumberLabel: String(current.getDate()).padStart(2, '0'),
      monthShortLabel: MONTH_SHORT_LABELS[current.getMonth()] ?? '',
      isToday: isoDate === todayIso,
    };
  });
}

export function formatWeekRangeLabel(days: readonly WeekDayInfo[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return '';

  if (first.monthShortLabel === last.monthShortLabel) {
    return `${first.dayNumberLabel} – ${last.dayNumberLabel} ${last.monthShortLabel}`;
  }
  return `${first.dayNumberLabel} ${first.monthShortLabel} – ${last.dayNumberLabel} ${last.monthShortLabel}`;
}
