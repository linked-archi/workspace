import { en, type MessageKey } from './en';

export type { MessageKey };
export type Translate = (key: MessageKey, params?: Readonly<Record<string, string | number>>) => string;

/** One catalogue per language. English is the fallback for a language or a key not translated (WD-10). */
const CATALOGUES: Readonly<Record<string, Readonly<Record<MessageKey, string>>>> = { en };

export function createTranslator(locale: string): Translate {
  const language = locale.toLowerCase().split('-')[0] ?? 'en';
  const messages = CATALOGUES[language] ?? en;
  return (key, params) => {
    const text = messages[key] ?? en[key];
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder);
  };
}
