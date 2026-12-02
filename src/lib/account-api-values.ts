export const accountCategories = {
  owner: 'Pemilik',
  teacher: 'Guru',
  staff: 'Staff',
  guardian: 'Wali',
} as const;

export function toApiCategory(category: string | null | undefined) {
  return (Object.keys(accountCategories) as (keyof typeof accountCategories)[])
    .find((value) => accountCategories[value] === category) ?? 'user';
}

export function toStoredCategory(category: unknown) {
  return typeof category === 'string' && Object.hasOwn(accountCategories, category)
    ? accountCategories[category as keyof typeof accountCategories]
    : undefined;
}

export function toApiStatus(status: unknown): 'active' | 'inactive' {
  return status === 'Nonaktif' ? 'inactive' : 'active';
}

export function toStoredStatus(status: unknown): 'Aktif' | 'Nonaktif' | undefined {
  if (status === 'active') return 'Aktif';
  if (status === 'inactive') return 'Nonaktif';
}

export function accountStatusToUi(status: unknown): 'Aktif' | 'Nonaktif' {
  return toStoredStatus(status) ?? 'Aktif';
}
