import { computed, type ComputedRef } from 'vue';
import { useSessionStore } from '../stores/session';
import { useWorkspace } from './context';

/**
 * Returns the language tag whose way of writing dates and numbers the screens use (Req 15.3, WD-96). `undefined` is
 * the browser's own way.
 *
 * With a source that keeps the account's settings, the tag is the one that the account chose, and the browser's own
 * way when it chose none. With any other source it is the host's `locale`. The language of the words is the host's
 * `locale` in both cases.
 */
export function useFormats(): ComputedRef<string | undefined> {
  const { config } = useWorkspace();
  const session = useSessionStore();
  return computed(() => session.account ? session.account.settings.formats : config.locale);
}

/**
 * Returns a function that writes a whole number, such as a count of elements, as `useFormats` says: 12,500 or 12.500 or
 * 12 500. The function keeps one formatter for all the counts of a screen, because a list of types can have hundreds.
 */
export function useCount(): (value: number) => string {
  const formats = useFormats();
  const format = computed(() => {
    try {
      return new Intl.NumberFormat(formats.value, { maximumFractionDigits: 0 });
    } catch {
      // A host can give a `locale` that is not a language tag, and a count must still be written.
      return new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
    }
  });
  return value => format.value.format(value);
}
