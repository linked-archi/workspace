import { nextTick, ref, shallowRef } from 'vue';

/**
 * Moves the keyboard focus into a form that a button opens, and back to the button when the form closes (Req 15.1).
 * Administration shows its forms above the lists, so the button of a row can be far below the form it opens.
 */
export function useFormFocus() {
  /** Template ref of what is open: the form, or the panel with a link or a key that is shown once. */
  const opened = ref<HTMLElement>();
  /** Template ref of a button that is always there. It takes the focus when the opener is gone or disabled. */
  const fallback = ref<HTMLButtonElement>();
  const opener = shallowRef<HTMLButtonElement>();

  /**
   * Focuses the first field of what is open. A question without a field takes the focus itself, if it has a `tabindex`,
   * so that a screen reader reads it. Given a click, remembers its button as the one to go back to.
   */
  async function enter(event?: Event): Promise<void> {
    if (event) opener.value = event.currentTarget as HTMLButtonElement;
    await nextTick();
    (opened.value?.querySelector<HTMLElement>('input, select') ?? opened.value)?.focus();
  }

  /** Focuses the button that opened the form, after the form is gone from the page. */
  async function leave(): Promise<void> {
    await nextTick();
    (opener.value?.isConnected && !opener.value.disabled ? opener.value : fallback.value)?.focus();
  }

  return { opened, fallback, enter, leave };
}
