export const attendanceFilters = ['all', 'pending_approval', 'revision', 'valid', 'invalid', 'need_report'] as const;

export type AttendanceFilter = typeof attendanceFilters[number];
