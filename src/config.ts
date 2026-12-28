import { WorkspaceError } from './errors';
import type { ModelSource } from './sources/model-source';

export type RoutingConfig =
  | { readonly mode: 'history'; readonly base: string }
  | { readonly mode: 'hash'; readonly base?: string }
  | { readonly mode: 'memory'; readonly initial?: string };

export type SourceConfig =
  | ModelSource
  | { readonly kind: 'local'; readonly sourceId?: string; readonly assetMode?: 'bundled-first' | 'remote-first' | 'offline'; readonly initial?: { readonly text: string; readonly name: string } }
  | PlatformSourceConfig
  | { readonly kind: 'sparql'; readonly endpoint: string; readonly graphs?: readonly string[] };

export interface PlatformSourceConfig {
  readonly kind: 'platform';
  /** Same-origin base of the editing API, typically /api/v1/. */
  readonly url: string;
  readonly tenantId: string;
  readonly modelId: string;
  readonly branch?: string;
  readonly assetBase: string;
  readonly assetManifestUrl: string;
  /**
   * SHA-256 digests of the bundled sets of earlier kernel releases that the host reads with the set at
   * `assetBase`. A version pinned to one of them opens on that set (Req 2.3, WD-77).
   */
  readonly earlierAssetDigests?: readonly string[];
  /** Bearer uses the host's token callback. Session uses the platform's same-origin sign-in. */
  readonly authentication?: 'bearer' | 'session';
  /** The host's offered action in bearer mode, or an optional restriction on the session's server grants. */
  readonly access?: 'read' | 'propose' | 'publish';
  /** Optional non-secret account-specific identity for bearer draft recovery across browser reloads. */
  readonly sourceId?: string;
}

export type FeatureName = 'reports' | 'diagrams' | 'admin' | 'import' | 'export';
const FEATURES: readonly FeatureName[] = ['reports', 'diagrams', 'admin', 'import', 'export'];

/** The name and mark the top bar shows in place of Linked.Archi's (Req 1.10, WD-85). */
export interface WorkspaceBranding {
  /** In place of "Linked.Archi", in the bar and above Home's title. */
  readonly name?: string;
  /** The lighter word after the name. Given a name and no product, the bar shows none. */
  readonly product?: string;
  /** The address of an image shown before the name, resolved against the page. */
  readonly mark?: string;
}

/** A screen of the host's own: an entry in the bar, and the slot `screen-<id>` (Req 4.5, WD-85). */
export interface WorkspaceScreen {
  /** Lower-case letters, digits and hyphens, starting with a letter: its route is `/x/<id>`. */
  readonly id: string;
  readonly label: string;
}

/** What a host gives the workspace, as the element's `config` property (Req 1.3, design: Host contract). */
export interface WorkspaceConfig {
  readonly source?: SourceConfig;
  /** Called before each request that needs a token. The workspace never stores what it returns (Req 16.2). */
  readonly getToken?: () => Promise<string | null>;
  /** Memory routing unless the host asks for the URL (WD-9). */
  readonly routing?: RoutingConfig;
  /** Bundled identifiers or IRIs. */
  readonly metamodels?: readonly string[];
  /** Where the WebAssembly file and bundled metamodels are served (WD-7). */
  readonly assetBase?: string;
  readonly locale?: string;
  readonly features?: Readonly<Partial<Record<FeatureName, boolean>>>;
  readonly privacy?: { readonly showContactDetails: boolean };
  readonly branding?: WorkspaceBranding;
  readonly screens?: readonly WorkspaceScreen[];
  /**
   * Function that signs the person out of the host. A host that signs people in supplies it.
   *
   * When this function is set, the top bar ends with a Sign out button. The button calls the function, after
   * asking for confirmation if there is unsaved work. The function must end the host's session and then send
   * the browser to another page.
   *
   * If the function throws or its promise rejects, the workspace shows that sign-out failed and enables the
   * button again. The workspace has no sign-in or sign-out of its own and calls no address for either
   * (Req 1.11, WD-86).
   */
  readonly signOut?: () => void | Promise<void>;
  /**
   * Function that returns the address of the page that opens a model. A host whose page can open different models
   * supplies it.
   *
   * When this function is set and the source lists the models that the account can open, the model's name in the
   * top bar is a button that shows this list. Each model in the list is a link to its address, so choosing one
   * loads that page (Req 4.6, WD-92).
   *
   * The function receives the source's identifiers of the model and of its workspace. The address can be relative
   * to the page. If the function throws, or if the address is not an http or https address, the model is listed
   * without a link.
   */
  readonly modelAddress?: (model: { readonly id: string; readonly workspaceId: string }) => string;
}

/** The element's attributes, which take precedence over the same settings in `config`. */
export interface ElementAttributes {
  readonly model?: string | null;
  readonly version?: string | null;
  readonly base?: string | null;
  readonly routing?: string | null;
  readonly locale?: string | null;
}

export interface ResolvedConfig {
  readonly source: SourceConfig | undefined;
  readonly getToken: () => Promise<string | null>;
  readonly routing: RoutingConfig;
  readonly metamodels: readonly string[];
  readonly assetBase: string;
  readonly locale: string;
  readonly features: Readonly<Record<FeatureName, boolean>>;
  readonly privacy: { readonly showContactDetails: boolean };
  readonly branding: WorkspaceBranding;
  readonly screens: readonly WorkspaceScreen[];
  readonly signOut?: () => void | Promise<void>;
  readonly modelAddress?: WorkspaceConfig['modelAddress'];
  readonly model?: string;
  readonly version?: string;
}

const nonEmpty = (value: string | null | undefined): string | undefined =>
  value === null || value === undefined || value.trim() === '' ? undefined : value.trim();

function resolveRouting(fromConfig: RoutingConfig | undefined, attributes: ElementAttributes): RoutingConfig {
  const mode = nonEmpty(attributes.routing);
  const base = nonEmpty(attributes.base);
  if (mode !== undefined && mode !== 'history' && mode !== 'hash' && mode !== 'memory') {
    throw new WorkspaceError('config-invalid', `routing="${mode}" is not one of history, hash or memory.`);
  }
  let routing: RoutingConfig;
  if (mode === 'history' || (mode === undefined && base !== undefined)) {
    routing = { mode: 'history', base: base ?? (fromConfig?.mode === 'history' ? fromConfig.base : '') };
  } else if (mode === 'hash') {
    routing = base === undefined ? { mode: 'hash' } : { mode: 'hash', base };
  } else if (mode === 'memory') {
    routing = { mode: 'memory' };
  } else {
    routing = fromConfig ?? { mode: 'memory' };
  }
  if (routing.mode === 'history' && !routing.base.startsWith('/')) {
    throw new WorkspaceError('config-invalid',
      'History routing needs a base path that starts with "/": give it the base attribute or routing.base.');
  }
  return routing;
}

const SCREEN_ID = /^[a-z][a-z0-9-]{0,39}$/;
const MARK_PROTOCOLS = new Set(['http:', 'https:', 'data:', 'blob:']);

const isText = (value: unknown): value is string => typeof value === 'string';

function resolveBranding(given: WorkspaceBranding | undefined): WorkspaceBranding {
  if (given === undefined) return {};
  if (given === null || typeof given !== 'object') {
    throw new WorkspaceError('config-invalid', 'branding must be { name?, product?, mark? }.');
  }
  const { name, product, mark } = given;
  if (name !== undefined && (!isText(name) || name.trim() === '')) {
    throw new WorkspaceError('config-invalid', 'branding.name must be text that is not empty.');
  }
  if (product !== undefined && !isText(product)) {
    throw new WorkspaceError('config-invalid', 'branding.product must be text.');
  }
  let markAddress: string | undefined;
  if (mark !== undefined) {
    let url: URL | undefined;
    try {
      url = isText(mark) && mark.trim() !== '' ? new URL(mark.trim(), document.baseURI) : undefined;
    } catch {
      url = undefined;
    }
    if (url === undefined || !MARK_PROTOCOLS.has(url.protocol)) {
      throw new WorkspaceError('config-invalid', 'branding.mark must be the address of an image: http(s), data: or blob:.');
    }
    markAddress = url.href;
  }
  return {
    ...(name === undefined ? {} : { name: name.trim() }),
    ...(product === undefined ? {} : { product: product.trim() }),
    ...(markAddress === undefined ? {} : { mark: markAddress }),
  };
}

function resolveScreens(given: readonly WorkspaceScreen[] | undefined): readonly WorkspaceScreen[] {
  if (given === undefined) return [];
  if (!Array.isArray(given)) throw new WorkspaceError('config-invalid', 'screens must be a list of { id, label }.');
  const seen = new Set<string>();
  return given.map(screen => {
    const id: unknown = screen?.id;
    const label: unknown = screen?.label;
    if (!isText(id) || !SCREEN_ID.test(id)) {
      throw new WorkspaceError('config-invalid',
        `The screen id ${JSON.stringify(id)} is not lower-case letters, digits and hyphens starting with a letter, at most 40.`);
    }
    if (seen.has(id)) throw new WorkspaceError('config-invalid', `The screen id "${id}" is given twice.`);
    seen.add(id);
    if (!isText(label) || label.trim() === '') {
      throw new WorkspaceError('config-invalid', `The screen "${id}" needs a label.`);
    }
    return { id, label: label.trim() };
  });
}

export function resolveConfig(
  config: WorkspaceConfig | undefined,
  attributes: ElementAttributes,
  pageLanguage?: string,
): ResolvedConfig {
  const given = config ?? {};
  const features = {} as Record<FeatureName, boolean>;
  for (const name of FEATURES) features[name] = given.features?.[name] ?? true;
  if (given.signOut !== undefined && typeof given.signOut !== 'function') {
    throw new WorkspaceError('config-invalid', 'signOut must be a function that signs the person out of the host.');
  }
  if (given.modelAddress !== undefined && typeof given.modelAddress !== 'function') {
    throw new WorkspaceError('config-invalid', 'modelAddress must be a function that returns the address of a model\'s page.');
  }
  return {
    source: given.source,
    getToken: given.getToken ?? (async () => null),
    routing: resolveRouting(given.routing, attributes),
    metamodels: given.metamodels ?? [],
    assetBase: given.assetBase ?? new URL('./', import.meta.url).href,
    locale: nonEmpty(attributes.locale) ?? nonEmpty(given.locale) ?? nonEmpty(pageLanguage) ?? 'en',
    features,
    privacy: { showContactDetails: given.privacy?.showContactDetails ?? false },
    branding: resolveBranding(given.branding),
    screens: resolveScreens(given.screens),
    ...(given.signOut === undefined ? {} : { signOut: given.signOut }),
    ...(given.modelAddress === undefined ? {} : { modelAddress: given.modelAddress }),
    model: nonEmpty(attributes.model),
    version: nonEmpty(attributes.version),
  };
}
