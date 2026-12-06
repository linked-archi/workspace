import { LocalModelSource } from './local-source';
import { PlatformModelSource } from './platform-source';
import type { ResolvedConfig } from '../config';
import { WorkspaceError } from '../errors';
import type { SourceConfig } from '../config';
import { isModelSource, MODEL_SOURCE_INTERFACE_VERSION, type ModelSource } from './model-source';

/** The source a configuration names. */
export function resolveSource(source: SourceConfig | undefined, config?: ResolvedConfig): ModelSource {
  if (source === undefined) {
    throw new WorkspaceError('source-unavailable', 'No model source is configured: give the element a source in its config.');
  }
  if (isModelSource(source)) {
    if (source.interfaceVersion !== MODEL_SOURCE_INTERFACE_VERSION) {
      throw new WorkspaceError('source-unavailable',
        `The source implements model-source interface ${String(source.interfaceVersion)}; this workspace needs ${MODEL_SOURCE_INTERFACE_VERSION}.`);
    }
    return source;
  }
  if (source.kind === 'local') return new LocalModelSource({ ...source, assetBase: config?.assetBase, locale: config?.locale });
  if (source.kind === 'platform') return new PlatformModelSource(source, config?.getToken ?? (async () => null), config?.locale);
  throw new WorkspaceError('source-unavailable', 'The SPARQL source is planned for a later ticket.');
}
