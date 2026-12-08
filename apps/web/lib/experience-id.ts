export const DEFAULT_EXPERIENCE_ID = 'untitled-no-7';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const RESERVED = new Set([
  'admin',
  'api',
  'shop',
  'marker',
  'e',
  'login',
  'users',
  'place',
  'handoff',
  'pending',
  'sign-in',
  'sign-up',
  'try',
  'test',
  'thanks',
]);

/** URL slug derived from a piece title. Empty when the title has no letters or numbers. */
export function slugFromTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function isValidExperienceId(id: string): boolean {
  return SLUG.test(id) && !RESERVED.has(id);
}

export function parseExperienceId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const id = raw.trim();
  return isValidExperienceId(id) ? id : null;
}

export function visitorArPath(id: string): string {
  return id === DEFAULT_EXPERIENCE_ID ? '/try' : `/e/${id}`;
}

export function visitorMarkerPath(id: string): string {
  return id === DEFAULT_EXPERIENCE_ID ? '/marker' : `/e/${id}/marker`;
}

export function visitorShopPath(id: string): string {
  return id === DEFAULT_EXPERIENCE_ID ? '/shop' : `/e/${id}/shop`;
}
