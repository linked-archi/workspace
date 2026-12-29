import { selectLocalizedLiteral } from '@linked.archi/kernel/rdf-engine/localized-text.js';
import type { ModelChoice } from './model-source';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
// The longest name of a workspace and the longest name of a model that the platform sends.
const MAX_WORKSPACE_NAME = 120;
const MAX_MODEL_NAME = 200;

const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
const isName = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;

/**
 * Reads the platform's list of the workspaces that the account belongs to, and returns their identifiers and names
 * (Req 2.7). Throws when the answer is not such a list.
 */
export function readWorkspaceNames(answer: unknown): readonly { readonly id: string; readonly name: string }[] {
  const invalid = () => new Error('The platform returned an invalid list of workspaces.');
  const { workspaces } = (answer ?? {}) as { workspaces?: unknown };
  if (!Array.isArray(workspaces)) throw invalid();
  const ids = new Set<string>();
  return workspaces.map((item: unknown) => {
    const { id, name } = (item ?? {}) as Record<string, unknown>;
    if (!isId(id) || ids.has(id) || !isName(name, MAX_WORKSPACE_NAME)) throw invalid();
    ids.add(id);
    return { id, name };
  });
}

/**
 * Reads the platform's list of the models in a workspace that the account can read (Req 2.7, PD-27).
 *
 * The platform sends every name that a model gives itself, with its language. The kernel chooses the one to show for
 * `locale`, as it does for the name of the open model. A name that is not text of a usable length is skipped. A model
 * without a name gets no label, for example when its latest version was stored before the platform recorded names.
 *
 * Throws when the answer is not a list of models of this workspace.
 */
export function readWorkspaceModels(answer: unknown, workspaceId: string, locale?: string): readonly ModelChoice[] {
  const invalid = () => new Error('The platform returned an invalid list of models.');
  const { models } = (answer ?? {}) as { models?: unknown };
  if (!Array.isArray(models)) throw invalid();
  const ids = new Set<string>();
  return models.map((item: unknown): ModelChoice => {
    const { id, workspaceId: owner, names } = (item ?? {}) as Record<string, unknown>;
    if (!isId(id) || ids.has(id) || owner !== workspaceId) throw invalid();
    ids.add(id);
    const literals = (Array.isArray(names) ? names : []).flatMap((entry: unknown) => {
      const { value, language } = (entry ?? {}) as Record<string, unknown>;
      return isName(value, MAX_MODEL_NAME)
        ? [{ termType: 'Literal', value, language: typeof language === 'string' ? language : '' }] : [];
    });
    const label = selectLocalizedLiteral(literals, locale)?.value;
    return label === undefined ? { id } : { id, label };
  });
}
