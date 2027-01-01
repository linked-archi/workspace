/**
 * The ways of writing dates and numbers that Settings offers besides the browser's own (Req 4.7). Each is a language
 * tag with a region, because the region decides the order of day and month and the signs in a number. The account
 * can have another tag, set through the platform's API, and Settings then lists that one too.
 */
export const FORMAT_CHOICES: readonly string[] = [
  'en-GB', 'en-US', 'en-CA', 'de-DE', 'de-CH', 'fr-FR', 'es-ES', 'it-IT', 'nl-NL', 'pl-PL', 'pt-BR', 'sv-SE', 'ja-JP',
];

/**
 * Returns a date with its time and a number as `tag` writes them, such as "31/12/2026, 14:05 · 12,345.6". `undefined`
 * is the browser's own way.
 */
export function formatsExample(tag: string | undefined, now: Date): string {
  return `${now.toLocaleString(tag, { dateStyle: 'short', timeStyle: 'short' })} · ${(12345.6).toLocaleString(tag)}`;
}

/**
 * Returns the language and the region of `tag` in words of the language `locale`, such as "English (United Kingdom)".
 * Returns the tag itself when the browser has no such words, or when `locale` is not a language tag.
 */
export function formatsName(tag: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language', languageDisplay: 'standard' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}
