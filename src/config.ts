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

export function resolveConfig(
  config: WorkspaceConfig | undefined,
  attributes: ElementAttributes,
  pageLanguage?: string,
): ResolvedConfig {
  const given = config ?? {};
  const features = {} as Record<FeatureName, boolean>;
  for (const name of FEATURES) features[name] = given.features?.[name] ?? true;
  return {
    source: given.source,
    getToken: given.getToken ?? (async () => null),
    routing: resolveRouting(given.routing, attributes),
    metamodels: given.metamodels ?? [],
    assetBase: given.assetBase ?? new URL('./', import.meta.url).href,
    locale: nonEmpty(attributes.locale) ?? nonEmpty(given.locale) ?? nonEmpty(pageLanguage) ?? 'en',
    features,
    privacy: { showContactDetails: given.privacy?.showContactDetails ?? false },
    model: nonEmpty(attributes.model),
    version: nonEmpty(attributes.version),
  };
}
