export function normalizeReportProvider(value: string): string | null {
  const provider = value.trim();
  if (!provider || provider.length > 512) return null;
  if (/^[a-z0-9][a-z0-9._-]*$/i.test(provider)) return provider.toLowerCase();

  if (!/^https:\/\//i.test(provider) || /[?#\s\\]/.test(provider)) return null;
  const url = URL.canParse(provider) ? new URL(provider) : null;
  if (!url || url.username || url.password) return null;
  return url.href.replace(/\/+$/, '');
}
