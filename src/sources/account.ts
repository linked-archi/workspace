/** The most characters in a person's name that the platform keeps (PD-31). */
export const PERSON_NAME_LENGTH = 80;
/** The most characters in the name of an author: a person's name, or the longer name of a service principal (PD-23). */
export const AUTHOR_NAME_LENGTH = 120;

/**
 * A language tag that names a way of writing dates and numbers: a language, and optionally a script and a region, such
 * as `en-GB`. Every browser reads such a tag.
 */
export const FORMATS_TAG = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$/;

const REVISION = /^[a-f0-9]{64}$/;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/** What an account set for itself. A setting that is absent is as the installation or the browser has it. */
export interface AccountSettings {
  /** The identifier of the model that the host's page opens when its address names none. */
  readonly firstModel?: string;
  /** The language tag whose way of writing dates and numbers the workspace uses. It does not choose the language. */
  readonly formats?: string;
}

/** The signed-in account's own name and settings, as the source keeps them (Req 4.7). */
export interface Account {
  /** Changes with each change that the account makes. A change names the revision that it was prepared against. */
  readonly revision: string;
  /** The name that other members see: the chosen name, or else the identity provider's. */
  readonly name?: string;
  /** The name that the account chose. */
  readonly chosenName?: string;
  /** The name that the identity provider gave. */
  readonly providerName?: string;
  readonly settings: AccountSettings;
}

/**
 * Changes to an account's name and settings. For each field:
 * - a value sets the field;
 * - `null` takes the value away, so that the provider's name, the installation's model or the browser's formats apply;
 * - a field that is left out stays as it is.
 */
export interface AccountChange {
  readonly chosenName?: string | null;
  readonly settings?: { readonly firstModel?: string | null; readonly formats?: string | null };
}

/**
 * The signed-in account's own name and settings at a source that keeps them (Req 4.7). A change names the revision
 * that it was prepared against and returns the account as it is afterwards. The source refuses a change against an
 * earlier revision.
 */
export interface OwnAccount {
  read(): Promise<Account>;
  change(revision: string, change: AccountChange): Promise<Account>;
}

/**
 * Why the source refused a change to the account.
 * - `invalid`: a name that cannot be one, or a model that the account cannot open.
 * - `changed`: the account was changed on another page since it was read.
 * - `none`: the source keeps no settings for this account.
 */
export type AccountRefusal = 'invalid' | 'changed' | 'none';
/** How a change to the account ended. `failed`: no answer from the source, or one that says nothing of the account. */
export type AccountOutcome = 'done' | 'failed' | AccountRefusal;

/** Returns why the source refused to read or to change the account, if its answer says so. */
export function accountRefusal(error: unknown): AccountRefusal | undefined {
  const { status } = (error ?? {}) as { status?: unknown };
  if (status === 400) return 'invalid';
  if (status === 412) return 'changed';
  // The platform answers 404 to an account without a membership, and 403 to a program's key. An earlier platform has
  // no such address and answers 404 too.
  if (status === 404 || status === 403) return 'none';
}

/**
 * Checks that a value is a name to show: a text that is not blank, on one line, with at most `max` characters. The
 * platform counts characters and not UTF-16 units, so a name of 80 characters outside the basic plane is accepted.
 */
export function isShownName(value: unknown, max: number): value is string {
  // Line ends and the other control characters are refused, because a name is shown on one line.
  return typeof value === 'string' && value.trim() !== '' && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value)
    && value.length <= max * 2 && [...value].length <= max;
}

/**
 * Returns how others see a person who has no name: the last four characters of the account's id, which the platform
 * makes and which say nothing about the person. Returns `undefined` for an id of another form, such as one that a
 * host's own source gives, because such an id can hold an address.
 */
export function memberMark(actorId: string): string | undefined {
  return /^oidc-[a-f0-9]{64}$/.test(actorId) ? actorId.slice(-4) : undefined;
}

/** Checks the account as a source answers it, and copies what the workspace shows. Text in it is rendered as text. */
export function readAccount(value: unknown): Account {
  const invalid = () => new Error('The platform returned invalid account settings.');
  const { revision, name, chosenName, providerName, settings } = (value ?? {}) as Record<string, unknown>;
  const optionalName = (text: unknown) => text === undefined || isShownName(text, PERSON_NAME_LENGTH);
  if (typeof revision !== 'string' || !REVISION.test(revision) || !optionalName(name) || !optionalName(chosenName)
      || !optionalName(providerName) || typeof settings !== 'object' || settings === null || Array.isArray(settings))
    throw invalid();
  const { firstModel, formats } = settings as Record<string, unknown>;
  if ((firstModel !== undefined && (typeof firstModel !== 'string' || !MODEL_ID.test(firstModel)))
      || (formats !== undefined && (typeof formats !== 'string' || !FORMATS_TAG.test(formats)))) throw invalid();
  return Object.freeze({
    revision,
    ...(name === undefined ? {} : { name: name as string }),
    ...(chosenName === undefined ? {} : { chosenName: chosenName as string }),
    ...(providerName === undefined ? {} : { providerName: providerName as string }),
    // A setting that this version of the workspace does not know is left out.
    settings: Object.freeze({
      ...(firstModel === undefined ? {} : { firstModel: firstModel as string }),
      ...(formats === undefined ? {} : { formats: formats as string }),
    }),
  });
}
