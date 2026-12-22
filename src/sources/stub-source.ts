import {
  MODEL_SOURCE_INTERFACE_VERSION,
  type ElementRow,
  type InventoryQuery,
  type ModelRef,
  type ModelSource,
  type OpenModel,
  type SourceCapabilities,
} from './model-source';

import demo from './demo-inventory.json';

/** Fixed read-only projection of the kernel's shared ArchiMate fixture, for embedding tests only. */
export const STUB_MODEL: ModelRef = { iri: demo.model };
export const STUB_METAMODELS: readonly string[] = demo.metamodels;
export const STUB_ROWS: readonly ElementRow[] = demo.rows;

const READ_ONLY: SourceCapabilities = {
  write: 'none',
  publish: false,
  administer: false,
  history: false,
  comments: false,
  todos: false,
  resources: false,
  serverQuery: true,
  live: false,
};

export interface StubSourceOptions {
  /** Capabilities to claim, over read-only ones. `write` stays `none`: the stub accepts no changes. */
  readonly capabilities?: Partial<Omit<SourceCapabilities, 'write'>>;
}

function select(query: InventoryQuery): ElementRow[] {
  const text = query.text?.trim().toLowerCase();
  const types = query.types;
  let rows = STUB_ROWS.filter(r =>
    (!text || r.label.toLowerCase().includes(text) || (r.notation?.toLowerCase().includes(text) ?? false))
    && (!types || types.length === 0 || types.includes(r.type)));
  if (query.sort) {
    const { by, direction } = query.sort;
    const sign = direction === 'desc' ? -1 : 1;
    rows = [...rows].sort((a, b) => sign * a[by].localeCompare(b[by]));
  }
  return rows;
}

export function createStubSource(options: StubSourceOptions = {}): ModelSource {
  const capabilities: SourceCapabilities = { ...READ_ONLY, ...options.capabilities, write: 'none' };
  return {
    interfaceVersion: MODEL_SOURCE_INTERFACE_VERSION,
    capabilities: async () => capabilities,
    listModels: async () => [{
      ref: STUB_MODEL,
      label: demo.label,
      latest: { id: 'stub', label: 'stub' },
    }],
    open: async (model): Promise<OpenModel> => {
      if (model.iri !== STUB_MODEL.iri) throw new Error(`The stub source has no model ${model.iri}.`);
      return {
        ref: STUB_MODEL,
        label: demo.label,
        base: { id: 'stub', label: 'stub' },
        metamodels: async () => STUB_METAMODELS,
        query: async query => {
          const all = select(query);
          const offset = query.offset ?? 0;
          const limit = query.limit ?? all.length;
          return { items: all.slice(offset, offset + limit), total: all.length, offset };
        },
        facets: async query => {
          const types: Record<string, number> = {};
          for (const r of select({ ...query, types: undefined })) types[r.type] = (types[r.type] ?? 0) + 1;
          return { types };
        },
        element: async iri => ({ iri, quads: [] }),
        // The stub has one version, its first, and every element it lists is in it. So an element's History is
        // that version alone. Used only when the capabilities claim `history`.
        history: async element => ({
          versions: STUB_ROWS.some(row => row.iri === element) ? [{ id: 'stub', parents: [] }] : [], unrecorded: false,
        }),
        submit: async () => ({ status: 'refused', reason: 'The stub source accepts no changes.' }),
        close: async () => undefined,
      };
    },
  };
}
