export const scheduleWeekdays = {
  monday: 'Senin',
  tuesday: 'Selasa',
  wednesday: 'Rabu',
  thursday: 'Kamis',
  friday: 'Jumat',
  saturday: 'Sabtu',
  sunday: 'Minggu',
} as const;

export type ScheduleWeekday = keyof typeof scheduleWeekdays;

export function toApiWeekday(day: string) {
  return (Object.keys(scheduleWeekdays) as ScheduleWeekday[])
    .find((key) => scheduleWeekdays[key] === day);
}
