// A round studied over midnight needs one study_log row per day. The last 8 hex digits of the
// round's uuid become the day (YYYY-MM-DD), so a reload on the same day finds the same row.
export function dayId(roundId: string, day: string): string {
  return roundId.slice(0, 28) + day.replaceAll('-', '');
}

export function sameHost(origin: string | null, host: string | null, forwardedHost?: string | null): boolean {
  if (origin === null || !URL.canParse(origin)) return false;
  const originHost = new URL(origin).host;
  const hosts = [host, ...(forwardedHost ? forwardedHost.split(',') : [])]
    .map(h => h?.trim() ?? '')
    .filter(Boolean);
  return hosts.includes(originHost);
}
