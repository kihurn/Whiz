// The only sign-in gate: sign-ups cannot be turned off at Neon. An unset list denies everyone.
export function isAllowedEmail(email: string, list: string | undefined): boolean {
  const wanted = email.trim().toLowerCase();
  return wanted !== '' && (list ?? '').split(',').some((e) => e.trim().toLowerCase() === wanted);
}

export function validTimeZone(value: unknown): string | null {
  // Offsets such as +08:00 pass Intl, but Postgres reads them with the sign flipped.
  if (typeof value !== 'string' || !/^[A-Za-z]/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}
