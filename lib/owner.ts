// Who is the owner: listed in GENERATOR_EMAILS (comma list) or equal to SEED_OWNER_EMAIL. Pure: runs under node --test.
import { isAllowedEmail } from './allow.ts';

export function isOwnerEmail(email: string, generatorEmails: string | undefined, seedOwner: string | undefined): boolean {
  const wanted = email.trim().toLowerCase();
  if (wanted === '') return false;
  return isAllowedEmail(wanted, generatorEmails) || (seedOwner ?? '').trim().toLowerCase() === wanted;
}
