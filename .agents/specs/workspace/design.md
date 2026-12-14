# Design: linked-archi-workspace

## Overview

The workspace is a client: a Vue application packaged as a custom element, with no backend and no model logic of its
own. Models come from a **model source**, and everything they mean comes from `@linked.archi/kernel` and the loaded
metamodel assets. The kernel opens a model, interprets the metamodels, generates forms from the shapes, lists the
permitted relationships, applies changes, diffs, validates and serializes. The workspace adds the screens, the
draft, the review and the host contract.

This is the target design. W01's shell is implemented; RDF sources, editing and kernel integration remain
unimplemented (2026-11-24). Behaviour is in `requirements.md`; delivery order and acceptance gates are in `plan.md`.

---

## Architecture

```mermaid
graph TB
    subgraph Host["Host page (in-house portal, platform, standalone site)"]
        Cfg["config: source · token provider · routing · metamodels · locale · features · asset base"]
    end
    subgraph WS["la-workspace element, in its shadow root"]
        App["app: top bar · navigation · router"]
        subgraph Features["features"]
            Home["Home"]
            Inventory["Inventory"]
            FactSheet["Fact sheet"]
            Review["Review"]
            Reports["Reports"]
            Diagrams["Diagrams"]
            Admin["Administration"]
        end
        Forms["forms: shape-driven editors"]
        Stores["stores (per instance): open model · metamodels · draft · inventory · selection"]
    end
    Kernel["@linked.archi/kernel: metamodel loader · relationship rules · IRIs · change · diff/merge · SHACL · Turtle"]
    subgraph Sources["model sources"]
        Local["local file (Oxigraph in the browser)"]
        Platform["platform API (change sets, review, versions)"]
        Sparql["SPARQL endpoint (read-only)"]
        Custom["host's own source"]
    end
    Renderers["platform renderers (PD-15, proposed)"]
    Canvas["la-gram canvas web component (L02)"]

    Cfg --> App
    App --> Features --> Stores
    Features --> Forms --> Kernel
    Stores --> Kernel
    Stores --> Sources
    Reports --> Renderers
    Diagrams --> Canvas
```

## Model-source interface

The interface is the workspace's only dependency on where models live (Req 2). It is versioned with the package, and
a source states the version it implements. Its definition is `src/sources/model-source.ts`, version 1, a draft until
it is frozen at W05. In outline:

| Part | Holds |
|---|---|
| `ModelSource` | `interfaceVersion`; optional `sourceId` for draft recovery; `capabilities()`; `listModels()`; `open(model, version?)`; optional `importFile(text, name)` |
| `SourceCapabilities` | `write` (`none`, `save` for a file, `propose` for change sets under review); `publish`; `administer`, for Administration (Req 4.1); `metamodelSets`, where the source keeps the workspace's published metamodel sets, with whether the account may publish one (Req 14.5); `history`, `comments`, `todos`, `resources`; `serverQuery`, inventory queries run at the source; `live`, `watch()` reports others' changes; `identity`, who the user is |
| `OpenModel` | `ref`, `label`, and `base`, the version a draft is made against; `metamodels()`, IRIs the kernel loads from the host's asset base; `query(InventoryQuery)` and `facets(InventoryQuery)`; `element(iri)`, its quads with its relationships and nested resources; `submit(changeSet)`; `watch?()`; `close()` |
| `ChangeSet` | Local envelope with identifier, model, base version, origin, intent, message, TriG and SHA-256. The hosted source translates a proposal into the graph-aware API payload. |
| `SubmitResult` | `saved`, `proposed` (with the review), `published` (with the version), `conflict` (with the newer version) or `refused` (with the reason) |

The intent travels in the change set, as PD-08's envelope has it, not as a second argument to `submit`.

- **The local-file source** loads the whole model into the kernel (Oxigraph in the browser). It answers queries
  and facets from an inventory projection keyed by RDF revision and writes a file on save. Search includes
  RDF names in every available language, alternate labels, notation and the element IRI.
- **The platform source** opens a pinned, complete TriG version from the editing API and submits graph-aware
  change sets for review (WD-63). Its initial inventory projection uses the open kernel session. The server
  query capability will use the structured `InventoryQuery` through the platform gateway (WD-4).
- **The SPARQL source** translates the same inventory query to SPARQL and runs it against the graphs the host names.
- **The stub source** is for W01's shell and for tests, and is never shipped in a release build:
  - its capabilities are `write: 'none'`;
  - it answers `listModels`, `query`, `facets` and `element` with fixed data;
  - `submit` is refused.

  It holds no model logic, so nothing built on it can stand in for the kernel (`plan.md`, *Delivery order*).

The conformance kit is a set of fixture models with the answers every source must give for each `InventoryQuery`
and `submit`.

**Local editable session (W02/K02a).** Forms and inventory share the full RDF model in `OpenModel.editor`.
Exports and recovery use that RDF, the selected format and metamodel asset pins. A local save checks its base
and draft again after hashing. It publishes a new immutable content-hash base before notifying the workspace.
Recovery writes queued by later edits use the new base. The download starts after the source accepts the save.

**Session ownership.** `listModels()` returns catalogue metadata. On first mount the built-in local source
returns the normalized editor and its summary together. For later opens it keeps only the detached RDF snapshot
and summary, preserving model and view IRIs minted during import. Each successful `open()` or `importFile()`
hands the workspace a fresh session. The workspace resolves the candidate's metamodels and recovery before
attaching it. Query-only sources also supply their initial inventory page. On disconnect the workspace checkpoints
the active draft and closes the active session and any returned candidates, including sessions returned later.
Closing a session also disposes its validation worker.

**Local format qualification (W02).** The save toolbar defaults to the detected file format and uses the
kernel's canonical writer. Turtle, N-Triples and RDF/XML carry the graph union. TriG, N-Quads and JSON-LD carry
the four Linked.Archi graph roles. The pinned RDF/XML writer and parser preserve triple terms. The workspace
refuses JSON-LD for any model containing a triple term and verifies the RDF written to JSON-LD and RDF/XML before
accepting a save. The editor rejects directional language-tagged strings, blank nodes and foreign graph IRIs at
import because the current editing-store contract cannot preserve their meaning or identity.

**Remaining session work.** Test remote sources against the ownership and checkpoint contract. Remote `watch`
invalidates or offers a rebase without replacing a dirty session. The embedded canvas will use the same draft.

## Host contract

The configuration is `WorkspaceConfig` in `src/config.ts`; `docs/embedding.md` is the host's guide to it.

| Setting | As | Default |
|---|---|---|
| `source` | A `ModelSource`, local configuration (W02), or a platform model and asset configuration (W05, WD-63) | none. The workspace says so |
| `getToken` | an async function, called before each request that needs a token; its result is never stored | returns `null` |
| `routing` | `{ mode: 'history', base }`, `{ mode: 'hash', base? }` or `{ mode: 'memory', initial? }` | **memory** (WD-9) |
| `metamodels` | bundled identifiers or IRIs | the source's |
| `assetBase` | where the WebAssembly file and bundled metamodels are served | beside the bundle |
| `locale` | a language tag | the page's language, else `en` |
| `features` | `reports`, `diagrams`, `admin`, `import`, `export`, each on or off | all on |
| `privacy` | `{ showContactDetails }` | off |

**Attributes** take precedence over the same settings in `config`:

- `model` and `version` choose what to open;
- `routing` chooses `history`, `hash` or `memory`;
- `base` alone means history routing under that base;
- `locale` sets the language.

Currently any configuration/attribute change remounts the shell. W04 must preserve a recoverable draft or require
an explicit save/discard decision before a model/source switch; presentation-only changes should not reset it.

**Events** are `CustomEvent`s on the element that bubble and are `composed`, so they cross the shadow root:

| Event | Detail |
|---|---|
| `la-ready` | `model`, `version` |
| `la-navigate` | `path` |
| `la-select` | `iri` |
| `la-dirty` | `dirty`, `changes` |
| `la-change-submitted` | `changeSet` |
| `la-error` | `code` (`config-invalid`, `source-unavailable`, `source-failed`, `routing-taken`, `internal`), `message` |

**The Vue plugin**, `@linked.archi/workspace/vue`, registers `<LaWorkspace>`. It is a wrapper around the element, with
the same props as the attributes plus `config`, and the events re-emitted without their `la-` prefix (WD-1).

## Screens

The information architecture follows what LeanIX users know: top navigation, the inventory with facets, the
fact-sheet one-pager with tabs, reports by collection. Its visual design is our own (`ui/README.md`).

- **Home:** subscriptions, recent changes, my drafts and reviews; the model summary.
  The local summary counts types and groups from the loaded taxonomy and opens the corresponding inventory
  filter. When there is a current validation report, its count links to the elements with findings.
- **Inventory:** a facet rail, a virtualised grid, saved views, bulk actions, import and export.
  The current rail groups present types by the loaded taxonomy. Counts reflect text search independently of
  selected types. Type selections combine with OR and the text filter combines with AND. The rail stacks above
  the results when the embedded workspace is narrow. The grid starts with Name, Type and Identity. The toolbar's
  Columns control uses the shapes of the types in the results to offer additional fields (WD-24).
- **Fact sheet:**
  - the header;
  - the tabs (the core element label for the first one, then Subscriptions, Comments, To-dos, Resources, History,
    Views, Graph, Validation, RDF);
  - on the right, validation findings, provenance and the views it appears in.
- **Review:** changes by element, findings, conflicts, origins, and submit, publish or discard.
- **Reports, Diagrams, Administration** as in requirements 12–14.

## Forms from shapes

The element editor reads `propertyShapesForType` and `propertyShapesForNodeShapes` from the kernel. The
descriptors supply the available editors. The shared validator evaluates the complete SHACL constraints.
A choice selects the entire authored RDF term, including
datatype or language. A class picker matches any asserted type or its superclasses through the kernel hierarchy.
It displays an existing value outside the eligible model elements so the user can keep, replace or remove it.
Date, integer, decimal and URI inputs submit the entered text with its datatype (WD-19). Language-tagged text
has a language input. Boolean fields offer true and false.

Supported nested fields render an editor inside the authored section. Each add and field edit joins the
current draft as one undoable operation. Existing shared or unproven references offer RDF inspection and
unlinking. The kernel can delete a proven exclusive leaf whose RDF is covered by the descriptor. Unlinking a
branch or a part with additional RDF preserves its data. Fields with unsupported shapes or RDF triple terms
show their existing statements read-only.

1. **Collect the shapes.** These are the node shapes that target the type or its superclasses (`sh:targetClass`,
   implicit class targets), and their property shapes.
2. **Group them into sections.** A section is an `sh:PropertyGroup` in `sh:order`, labelled by its localised
   `rdfs:label`. Properties without a group go into the section *Other properties*, last.
3. **Order the fields.** A field is a property shape, in `sh:order` and then by name. Its label is `sh:name` in the
   locale, or else the property's `rdfs:label`/`skos:prefLabel`.
4. **Choose an editor:**

   | Shape | Editor |
   |---|---|
   | `sh:in` | a choice |
   | `sh:class` | a picker of model elements of that class |
   | `sh:node` | a nested form for an owned resource, with named resources minted by the kernel |
   | `sh:datatype` | Date, decimal and integer inputs with their RDF datatypes, a boolean choice, URI text with a link for web and mail URLs, and text with a language for language-tagged strings |
   | `sh:maxCount 1` | a single value; otherwise a list |

5. **Leave relationships to the relations section.** Properties drawn as relationships, that is the predicates of
   relationship types, are left out of the form. They are edited in the relations section (Req 8).
6. **Mark derived values read-only**, with how they were derived.
7. **Show SHACL findings**, including missing required values. Use the focus node and result path to identify
   the relevant field when one is available. A workspace-wide presence score is outside this contract.

S01 adds standard SHACL display annotations to the bundled ArchiMate 4.0 shapes and checks 3.2 compatibility.
Any metamodel can declare lifecycle, subscription or portfolio fields. Existing properties outside the form
stay in the model and remain inspectable through RDF.

## Draft and review

- **The draft** is an ordered list of steps, each an inverse-diffable change from the kernel, as in la-gram. Undo
  pops a step, and redo replays it.
- **Its change set** is the net difference between the base and the draft, as added and removed graphs (PD-08).
- **Local review** uses the kernel's `diffByElement` to group that difference with recorded edit origins.
  The full RDF delta remains available to inspect and download. The validation report stays visible on save
  and is cleared when the saved data or the draft changes.
- **Before changing type**, check the existing relationship pairs against the proposed type with the kernel's
  `getValidRelationships`. The preview names the affected relationships. Applying the change preserves their
  identities and connections, and the validation report can show the results of the chosen change.
- **Persistence.** Draft checkpoints use the source identity, model IRI, base and asset pins. Named local and
  custom sources use separate IndexedDB namespaces in workspace storage. The default local source can still
  recover its existing checkpoints. An unnamed custom adapter can recover within the page for the lifetime of
  the same adapter object. Use a stable, non-secret `sourceId` to enable recovery across reloads. The ID identifies
  the source independently of the actor recorded in an edit.
- **Submitting.** `submit(changeSet)` goes to the source; intent is in the envelope. It answers:
  - *saved*, for the local file;
  - *proposed*, with a review identifier;
  - *published*, with the new version;
  - *conflict*, with the newer version.
- **On conflict**, the workspace merges the draft onto the newer version with the kernel's three-way merge. It
  shows what could not merge, and resubmits only once those are resolved.

## Performance targets (Req 6.8)

| Model | Target |
|---|---|
| 10 000 elements, local source | opens in under 5 s; a facet change shows results in under 300 ms; scrolling holds 60 frames a second |
| any size, platform source | first page in under 1 s, at the server's response time |

The local benchmark scales the pinned ArchiMate shop to 10,000 elements using RDF model membership.
This includes elements outside diagrams. The fixture retains relationships, placements and extension
properties. Run `node scripts/benchmark-local.mjs` after a production build to measure opens, inventory
filters, renderer heap and animation frame cadence through the first trusted wheel input. The
benchmark checks visible RDF rows at several positions and exercises keyboard navigation to rows
outside the rendered window. See the [benchmark evidence](tasks.md#w03-inventory-benchmark-on-the-current-fixture-2026-11-29).

## Key design decisions

- **WD-1 A hand-written custom element with a shadow root, and a Vue plugin that wraps it.**
  - **The element** is a plain `HTMLElement` subclass. It mounts one Vue application into its open shadow root,
    which gives style isolation in both directions (Req 1.5).
  - **Why not Vue's `defineCustomElement`:** it fits one component better than an application with its own router
    and stores, and it injects each component's styles separately.
  - **The Vue plugin** wraps the element instead of mounting the root component in the host's DOM. There is then one
    rendering path and one styling path, and a Vue host gets the same isolation as any page.
  - **The cost:** the element bundle brings its own Vue, a second copy in a Vue host. Revisit if a host finds the
    size matters.
  - Revised in W01, 2026-11-20. The first version had the plugin mount the same component without a shadow root.
- **WD-2 The kernel is the only model logic.** The workspace never builds triples. Interoperability with la-gram is
  then a property of shared code, not of two implementations agreeing (PD-14).
- **WD-3 Store per instance.** Pinia stores are created per element instance, not as module singletons, so two
  workspaces can share a page (Req 1.8).
- **WD-4 Structured inventory queries.** Sources receive an `InventoryQuery` (facets, text, sort, page), not SPARQL.
  Local and SPARQL sources generate the SPARQL; the platform answers through its query gateway, which keeps
  authorization on the server.
- **WD-5 Capabilities over modes.** The UI asks a source what it can do instead of knowing which source it is
  (Req 2.6).
- **WD-6 Use authored RDF labels (Req 3.3, PD-09).** Names for concepts and categories come from the ontology
  and taxonomy with their language tags. The kernel selects the preferred label. A general element heading
  uses the existing `arch:Element` label. This applies to every selected metamodel.
- **WD-7 Assets from the host's address.** The WebAssembly file and bundled metamodels load from `assetBase`, so the
  host's Content Security Policy can name one origin (Req 1.7).
- **WD-8 One stylesheet, adopted into the shadow root.** Components have no `<style>` blocks. The styles are in
  `src/styles/workspace.css`, imported as a string and adopted into each shadow root as one shared constructed
  stylesheet, or a `<style>` element inside the shadow root where constructed stylesheets are not supported.
  Nothing is added to the document's styles (Req 1.5), and no inline style attribute is needed under a strict CSP
  (Req 1.7). `tests/boundaries.test.ts` keeps it so. The host test page checks that the styles apply under
  `style-src 'self'`.
- **WD-9 Memory routing unless asked; one URL owner per page.** A guest does not take the host's address bar unless
  the host asks for history or hash routing. Two routers on one URL would each read the other's addresses as their
  own. So the first instance to ask owns the URL, and another that asks falls back to memory routing and reports
  `routing-taken` (Req 1.8).
- **WD-10 A typed message catalogue until a second language.** UI text is a typed English catalogue
  (`src/i18n/en.ts`) with a small translator: placeholders, and English as the fallback. It adds no dependency and
  nothing that compiles messages at runtime, so it is CSP safe. vue-i18n is reconsidered when a second language is
  added, after checking it under the host test page's CSP.

- **WD-11 ArchiMate 4.0 is the bundled default, not a profile the screens depend on (2026-11-24; PD-17, reworded
  the same day).**
  - **Like la-gram:** match its ArchiMate 4.0 default, keep 3.2 as declared, and respect every model's declarations.
  - **No language is required:** the screens depend on no field of any one language, LeanIX's or ArchiMate's.
  - **Migrated together** in S01/W02: the demo, fixtures and assertions. The mocks' content is refilled from the
    default; their layout is kept (WD-15).
- **WD-15 Fixed screens, content from the chosen metamodel (2026-11-24; PD-17).**
  - **Fixed:** the layout of every screen, as the UI mocks show it: navigation, Home, the Inventory's facet panel
    and grid, the fact sheet's header, tabs, sections, relations panel and rail, *Add relation*, Reports, Review and
    Diagrams.
  - **From the loaded metamodel, the same one la-gram loads:** types, layers, facets, columns, fields, sections and
    their order, editors, permitted relationships, viewpoints, questions, deliverable templates, notation and language-tagged labels.
  - **A region with nothing from the metamodel** shows its empty state or hides that content; the layout does not
    change.
  - **An organisation tailors the content** with the Metamodel Studio (PD-16), not with workspace settings. The
    workspace has no switch that renames or adds what a metamodel declares.
- **WD-12 One workspace draft, complete RDF (2026-11-24).** Sources supply the whole editable model or an explicit
  remote session contract. Preserve unshown triples; never save by reconstructing inventory rows. La-gram opens
  a copy of that draft for a staged editing session, and applies its changes as one draft edit (WD-51).
  Local editing works directly on files.
- **WD-13 Measured interoperability gates (2026-11-24).** A requires L01 and both applications on the same pinned
  kernel/assets; B adds shared versions and conflicts through API/Git; D adds live rooms. Canonical no-edit
  stability and exact allowed edit/provenance diffs are tested separately from input normalization.
- **WD-14 Preserve model provenance and qualify graph/format support (2026-11-24).** Model files use the kernel's
  four output partitions, including provenance. Original arbitrary input contexts are outside the flattened
  editor contract. F02/F03 reconcile manifest roles and tool provenance with the platform's separate audit
  records. Formats that cannot represent a term must not silently drop it.

## Open questions

| Question | Decided in |
|---|---|
| How Home learns the user's identity from a local file (a setting, or none) | W02 |

- **WD-16 Application sessions stay in the workspace (2026-11-24; PD-14).** `src/model/editor-session.ts` owns
  workspace identity, history, recovery and export policy. The kernel exposes neutral `PropertyShape` descriptors
  and RDF property/type edits; it has no workspace application facade. Both applications load assets through
  `createAssetSource` and `N3MetamodelLoader`. A caller may select the same offline/bundled-first/remote-first modes
  and supply an embedded asset base without changing any declared metamodel.

- **WD-17 Read authored form presentation through the kernel (2026-11-25, S01 and WD-15).** Group the current
  element's fields by the SHACL group IRI and order them with the shared descriptors. Read concept and
  taxonomy labels through the same reader for default and organisation assets. Show SHACL validation in its
  own region. The mock projection uses the same reader and leaves the existing metric slots empty for the demo.

- **WD-18 Validate in a kernel worker (K02a, Req 10).** The first browser validation starts a module worker
  for the opened model. It receives the loaded shapes, metamodel context and model snapshot, then receives
  RDF diffs as edits happen. The fact-sheet Validation tab and Review request current findings after edits settle.
  Each result is bound to the model revision. Generated messages use the workspace language for authored labels.
  Closing the model or replacing its shapes disposes the worker. The host and standalone builds serve the worker
  and its WebAssembly from the bundle's origin. Node tooling uses the kernel's inline validation service.

- **WD-19 Pass scalar lexical input to the RDF store (2026-11-25, Req 7.3).** Use text inputs with appropriate
  input modes for dates, numbers and URIs. HTML date inputs omit timezones, and conversion to a JavaScript
  number can round an RDF decimal or a large integer. The shared RDF store applies its own canonicalization.

- **WD-20 Keep the local model store on the main thread for W02 (2026-11-25, Req 6.8).** A single normalized
  open and a revision-keyed inventory projection meet the opening and filtering targets on the benchmark host.
  Validation continues in its worker. Reassess the store when measuring the virtual grid in W03.

- **WD-21 Virtualise a native inventory table (2026-11-25, Req 6.8, 15.1).** Use a window of fixed-height rows
  with overscan and native table spacers. The grid exposes the total row count and absolute row indices to
  assistive technology. One cell or name link is in the Tab order. Arrow keys, Home/End and Page Up/Down move
  the active cell, Control or Command with Home/End jumps to the first or last row, and Enter opens the element.
  Passive scrolling can keep one focused row mounted outside the rendered window.

- **WD-22 Scope Jump to the active workspace (2026-11-25, Req 4.2).** The top bar opens a native dialog.
  Ctrl/Command+K is handled within the focused workspace. Search reuses the inventory's RDF index for names,
  alternate labels, notation and IRIs. Results use the selected locale for the displayed name and type and
  the metamodel's resolved glyph when available. Enter opens the fact sheet and Escape restores focus.

- **WD-23 Inspect RDF when metamodel assets are incomplete (2026-11-25, Req 3.5).** On a required asset failure,
  show the IRI and loader error, skip normalization, and offer the original file while the model is read-only.
  With complete assets, unknown-type resources remain visible and offer an RDF view. The editor protects these
  resources and blocks destructive operations that would remove their RDF. Other supported edits can proceed.

- **WD-24 Choose inventory columns from SHACL (2026-11-26, Req 6.2).** Derive the chooser from direct property
  shapes of the types in the filtered results. Read the fields' authored labels and the model's RDF values in
  the workspace locale. Fetch values for rendered rows and for the active sort. The chooser controls visibility,
  width, order, sort on displayed values and a single leading frozen column. The frozen column becomes sticky
  when the viewport has space for it alongside the other cells. Choices belong to the open model's workspace
  session and stay available when a filter temporarily removes the corresponding type.

- **WD-25 Filter inventory by outgoing relationships (2026-11-26, Req 6.1, 6.9).** Index the kernel's resolved,
  asserted relationships between elements in the open model. Each clause chooses a relationship type and either
  a particular target element or a class the target is an instance of, including inherited types. The rail shows
  the model's labels. Relation clauses combine with OR, and the relation result combines with the text, source
  type and current findings filters with AND. The local source and UI share the index for the current RDF revision.

- **WD-26 Edit shaped fields in the inventory (2026-11-26, Req 6.4, 9.2, 15.1).** F2 opens the property editor
  for a supported cell. Double-click also opens it for property columns. Name links handle normal navigation.
  The popover uses the shared fact-sheet property controls and the selected cell's RDF subject and shape. Apply
  rechecks eligibility, edits the current draft and records one undoable operation. Escape and Cancel discard the
  unsubmitted values. The popover is outside the virtual table's layout and returns focus by row and property IRI.

- **WD-27 Preview a shared inventory property edit (2026-11-26, Req 6.5, 9.2, WD-15).** The inventory toolbar
  enables row selection for writable models. Select all covers the current filtered results, including rows
  outside the rendered window. Selection follows row IRIs through sorting and scrolling. Rows filtered out
  leave the selection, and opening another model clears it.
  Bulk edit offers an authored property only when its path, datatype, class, cardinality, choices and language
  constraints agree across the selection and the flat property editor supports each row. Labels come from the
  loaded metamodel. A language-tagged value replaces values with the same tag and retains other values.
  An untagged literal or IRI replaces the selected property's values. The preview shows before and after values
  for changed rows. Apply checks that the preview belongs to the current model revision and records all changes
  and their provenance in one draft operation, with one undo. WD-35 and WD-36 add the tag and archive operations
  to the same dialog.

- **WD-28 Save inventory settings and RDF catalogs (2026-11-26, Req 6.7, WD-15).** The inventory toolbar opens
  a Saved views panel for saving, applying and removing a named set of filters and column settings. It stores
  search text, selected type IRIs, outgoing relation clauses, the findings filter, and column visibility, order,
  width, freeze and sort. Apply uses the current model revision and requests a new SHACL report when a saved
  findings filter has no current report. Names are unique within the saved view scope, ignoring case.
  Browser storage scopes each view by the source kind, source ID and model IRI across model versions. An
  unnamed local source has its own local scope. Anonymous host adapters keep views in page memory by adapter
  instance. IndexedDB retains views across reloads for the durable scopes. If initial access to IndexedDB fails,
  the panel identifies the page-only fallback. Shared source recipes require a capability in W05.
  **Save as catalog** uses the shared kernel to add an `arch:Catalog` containing the current result membership
  when every matching element is editable. It writes the user's label in the workspace locale and records the
  view, membership and provenance as one undoable draft operation. Catalog creation leaves the viewpoint
  unassigned. The normal SHACL report includes its viewpoint warning.

- **WD-29 Filter inventory by SHACL severity (2026-11-26, Req 6.1, 6.7, 6.9, WD-15).** The findings facet uses
  the shared kernel's current validation report. **Elements with findings** includes all severities until the
  user selects specific severities. An element can match any selected severity and must also match the text,
  type and outgoing relationship filters. Each severity count is the number of distinct elements with a finding
  of that severity among rows that match the other filters. The facet uses findings whose named focus nodes
  are present in the inventory.
  When an RDF edit invalidates the report or another model opens, the findings filter and severity choices
  clear. The Home findings link starts with all severities. A saved view can store specific severities and
  requests a fresh report when needed. Views saved before severity choices were added include all severities.

- **WD-30 Filter inventory by type and subtype (2026-11-26, Req 6.1, 6.7, 6.9, WD-15).** Each selected class
  matches all elements that assert it or one of its descendants. The workspace uses the kernel's transitive
  closure over all asserted classes. Inheritance can span metamodel graphs and taxonomy groups. Selected
  classes combine with OR. Other facets combine with AND. An element counts once per class, including when it
  inherits the same class through multiple paths or asserts several matching types. Counts reflect the other
  active filters.
  In the existing facet rail, an authored palette entry is visible when it represents an element through an
  assertion or inheritance. Each class appears once with its localized RDF label in its palette group. A subtype
  nests under one of its closest visible parents in the same group. Other visible parents appear as context.
  Cyclic links are omitted from the display tree. Primary types outside the palette appear in Other.
  The workspace and local source queries use the same type projection. Query-only adapters use their supplied
  types. Saved views and inventory links continue to use class IRIs and include descendants on apply. Home
  lists the primary types, with counts that reflect the linked inventory results. Group counts deduplicate
  elements that match more than one of the group's types.

- **WD-31 Filter inventory by authored lifecycle stage (2026-11-26, Req 3.8, 6.1, 6.7, 6.9, WD-15).** The
  existing facet rail shows named stage values on elements whose type has an applicable SHACL property for
  `ap:atLifecycleStage` from Architecture Processes or a subproperty declared by the loaded ontology.
  Applicable shapes include inherited properties. Stage labels come from the loaded RDF. Stages combine with
  OR and with the other facets by AND. Each count is a distinct element count within the other filters.
  Local model queries share this projection. Saved views store stage IRIs and retain a selected zero-count
  stage so it can be cleared. The bundled default shows no stage choices until a loaded profile supplies the
  property and matching data.

- **WD-32 Filter inventory by explicit RDF source (2026-11-26, Req 6.1, 6.7, 6.9, WD-15).** Source choices
  come from named origin entities in the model data graph. The facet follows `prov:hadPrimarySource`,
  `prov:wasDerivedFrom`, `prov:wasQuotedFrom`, and the paths from `prov:qualifiedPrimarySource`,
  `prov:qualifiedDerivation` and `prov:qualifiedQuotation` through `prov:entity`. A link on an inventory
  element applies to that element. A link on a named reifier applies to the element when `rdf:reifies` points
  to one of its currently asserted outgoing statements. Every match requires one of these explicit links
  at the element or value level.
  Choices use RDF labels. The facet appears when choices are available and retains selected zero-count choices
  so they can be cleared. Sources combine with OR and combine with the other facets by AND. Local queries and
  the facet share this projection. Counts are distinct elements per source within the other active filters.
  Saved views store source IRIs. Graph-scoped converter and remote inventories depend on source graph identity
  through F02 and W05.

- **WD-33 Filter inventory by authored tag groups (2026-11-26, Req 3.8, 6.1, 6.7, 6.9, WD-15).** An element
  contributes named tag values through an applicable SHACL field whose predicate is `schema:keywords` or a
  transitive subproperty declared in the loaded ontology. The Schema.org HTTP and HTTPS IRIs are supported.
  Profile-specific tag paths qualify through an explicit ontology mapping. The model retains literal keywords
  as RDF values. [Schema.org keywords](https://schema.org/keywords)

  The facet reads group membership through `skos:inScheme`, inverse `skos:member`, or `schema:inDefinedTermSet`
  in either Schema.org namespace. Labels come from loaded RDF, including `schema:name`.
  A named tag without membership appears under **Ungrouped**. A tag in several groups shares one selection
  IRI across them. [SKOS concept schemes and collections](https://www.w3.org/TR/skos-reference/#collections) ·
  [Schema.org inDefinedTermSet](https://schema.org/inDefinedTermSet)

  Tag selections combine with OR across groups and with the other facets by AND. Counts are distinct elements
  per tag within the other filters. The local model source and the inventory use the same projection. Saved
  views store the selected tag IRIs. The bundled default hides the facet until an applicable declaration has
  matching named data. WD-35 uses the same property family for bulk tag addition.

- **WD-34 Filter inventory by authored record workflow status (2026-11-27, Req 3.8, 6.1, 6.7, 6.9, WD-15).**
  The existing facet rail shows named values asserted on model elements through an applicable SHACL field for
  `http://www.w3.org/ns/adms#status` or a transitive `rdfs:subPropertyOf` declared in the loaded ontology. A type
  can inherit the field. An organisation can author a field with the direct ADMS IRI in the Metamodel Studio.
  ADMS describes an asset's state in a workflow. Here the asset is the element record. The separate lifecycle
  facet shows the stage of the architecture subject. Only assertions on inventory elements qualify. Status on
  model and conversion resources continues to describe those resources. [ADMS status](https://www.w3.org/TR/vocab-adms/#adms-status)

  Status choices use localized RDF labels and match by IRI. Selections combine with OR and with the other facets
  by AND. The count for each value is the number of distinct elements within the other filters. The local source
  and inventory use the same projection. Saved views store status IRIs and retain selected zero-count values so
  they can be cleared. The bundled ArchiMate default leaves the facet hidden until the loaded assets and model
  supply applicable values.

- **WD-35 Append an authored tag to selected inventory rows (2026-11-27, Req 6.5, 9.2, WD-15).** The existing
  Bulk edit dialog offers **Add tag** when the selected editable rows share a supported SHACL keyword field
  with compatible constraints (WD-27). Eligible paths are Schema.org HTTP or HTTPS `schema:keywords` and
  ontology subproperties of either IRI (WD-33). The picker offers named RDF values allowed by `sh:in` or
  `sh:class`, including class instances in the loaded ontology and taxonomy. A tag can be offered before any
  row uses it. The field must admit named nodes. Any class constraint must be representable by the flat editor.
  The picker uses RDF labels in the preferred language and distinguishes tags by IRI.

  Preview shows existing and proposed values. Appending retains existing named and literal values and their
  asserted-value provenance, and skips rows that already have the chosen IRI. An ineligible value or a
  cardinality failure rejects the whole proposal. Apply requires the same model and revision as the preview.
  The additions and their provenance form one undoable draft edit.

- **WD-36 Mark selected inventory records as archived (2026-11-27, Req 6.5, 9.2, WD-15).** The existing
  Bulk edit dialog offers **Archive** when the selected editable rows share a supported SHACL property
  for `http://open-services.net/ns/core#archived` or a transitive subproperty declared in the loaded ontology.
  The field must declare `sh:datatype xsd:boolean` and `sh:maxCount 1`. An authored choice list must allow
  boolean true. The workspace also checks restrictions on that path from secondary asserted classes.
  Fields with cross-property or other value constraints outside the flat editor's contract are unavailable
  for this bulk operation. A Studio form can author the direct IRI, datatype and maximum count.
  [OSLC archive vocabulary](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/core-vocab.html#archived)

  Preview shows before and after values for records that will change. Apply records boolean true and the
  edit provenance in one undoable draft operation. Rows already marked true are skipped. The model and
  revision must match the preview. The status and lifecycle fields are independent of this flag. Archived
  records remain readable with their relationships, geometry and membership. The source controls access
  and retention policy.

- **WD-37 Finish the local query store during opening (2026-11-27, Req 6.8, WD-20).** Before exposing the
  local editor, finish the kernel's pending writes to Oxigraph. The open time includes that step. The shared
  store uses native insertion for a large checked batch and keeps the JavaScript model graph and its read
  order. This avoids write timers competing with the first interactive grid scroll.

- **WD-38 Keep a single grid Tab stop and a persistent search status (2026-11-27, Req 15.1, WD-21, WD-22).**
  In selection mode the header checkbox shares the grid's roving Tab stop. Up Arrow from the first row's
  checkbox moves to Select all results. Down Arrow returns to the first row, and Space toggles selection.
  Tab leaves the grid. The focused header remains the grid's entry point until another cell takes focus.
  Jump to keeps a polite, atomic live region present from the time the dialog opens. Queries update the
  displayed result count or no-match message while focus stays in the search field.
  [ARIA grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/),
  [ARIA status messages](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22).

- **WD-39 Populate the local fact sheet from the kernel session (2026-11-27, Req 7, 10.2, WD-15).**
  Keep a full-width header and detail navigation above the main column and context rail. The type badge
  uses the loaded notation, and the name, type, definition and first tab use the RDF label and language
  readers. Fields and relations occupy the main column. The rail shows RDF sources, containing views and
  the element IRI. Sources reuse the explicit RDF origin projection in WD-32.
  The selected detail is part of the element URL. Moving between details preserves in-progress property
  input. The kernel determines which views contain the element, including geometry-only and non-geometric
  membership. A view link selects its exact IRI in Diagrams, where a catalog or matrix lists its RDF members.
  The RDF tab serializes the element's own statements as Turtle. Validation uses the current report and
  presents the finding's named shape or enclosing shape, with a focus action for a matching field.

- **WD-40 Read fact-sheet header metadata from the active model and shapes (2026-11-27, Req 3.3, 7.1, WD-15).**
  The language selector lists the languages of the element's canonical naming predicate and offers an untagged
  name when present. The configured locale is the initial preference. Choosing a language changes the name,
  type labels, definition and authored field and value labels in the header. The choice lasts for the current
  element across its detail tabs. Property editors and the rest of the workspace use the configured locale.
  The primary class retains its notation and shows the closest concrete palette parents from the kernel's
  class hierarchy, including across taxonomy groups. Cyclic inheritance contributes no subtype relationship.
  The optional header fields use the same authored SHACL scope and property families as the inventory
  (WD-31, WD-33, WD-34). Chips show asserted named resources under their authored field labels. Tag group
  labels distinguish tags that share a display name. All header projections read the current draft.

- **WD-41 Populate the fact-sheet lifecycle timeline (2026-11-27, Req 3.8, 7.4, WD-15).** Keep the
  mock's lifecycle region between the authored properties and relationships. Read current stages and
  lifecycle assignments through the applicable SHACL fields for `ap:atLifecycleStage`, `ap:followsLifecycle`
  and their declared subproperties. Read `ap:hasStage` and inverse `ap:partOfLifecycle` from the loaded RDF.
  Without an assignment, a single lifecycle referenced by the recorded stages supplies the progression.
  Stages outside an assignment remain visible as their own list. Use complete `ap:stageOrder` values or
  follow `ap:nextStage` and `ap:previousStage` where the order is partial, with dates and IRIs as tie-breakers.
  The asserted current stage has a textual marker. Dates remain attached to the element's phase records.
  A Studio-authored `sh:node` field can connect named phase records with an applicable stage field and
  `xsd:date` start or end fields. The date paths are Schema.org `startDate`, `endDate` or their declared
  subproperties. Use the existing nested editors for these records. The timeline formats the recorded
  calendar day in the workspace locale and keeps the RDF lexical value available.
  [Schema.org startDate](https://schema.org/startDate), [Schema.org endDate](https://schema.org/endDate).

- **WD-42 Read local subscriptions from authored records (2026-11-27, Req 3.8, 7.5, 16.3, WD-15).**
  Keep the subscription rail card and enable the detail tab when an applicable `sh:node` field describes a
  Schema.org `SubscribeAction` or a subclass. Its child fields supply the agent, subscription type and roles
  through `schema:agent`, `dcterms:type`, `schema:roleName` or declared subproperties. Read names and taxonomy
  labels in the workspace locale. Edit supported roles in the existing nested form.
  Host `privacy.showContactDetails` defaults to false. Opt-in shows recognized Schema.org or FOAF contacts on
  the subscription or its agent, including mapped subproperties. Contact-only subscriber identities have a
  separate display fallback. Contact paths and direct mailbox or telephone identifiers are read-only in
  ordinary form edits. With contact display off, the fact-sheet and review RDF previews omit recognized
  contact statements and quoted contact statements. The file writer preserves the complete source RDF.
  [Schema.org SubscribeAction](https://schema.org/SubscribeAction), [Schema.org agent](https://schema.org/agent),
  [Schema.org roleName](https://schema.org/roleName), [DCMI Type](https://www.dublincore.org/specifications/dublin-core/dcmi-terms/#http://purl.org/dc/terms/type).

- **WD-43 Populate the fact-sheet relationships and Graph (2026-11-27, Req 7.8–7.9, 8, WD-15).** Group the
  qualified relationships by loaded type and direction. Use the related element's label, type and glyph. The
  type-first picker ranks each type by its best position among the kernel's permitted target-type pairs. The
  selected type limits the offered existing and new targets. Creating a target and its relationship records one
  draft edit. The attribute editor reads scalar SHACL fields on the qualified resource. Derived relationships
  expose their available rule and premises as read-only content.

  The hierarchy uses loaded `arch:hasPart` and `arch:partOf` property families and the single nested end in
  the relationship's resolved notation. It shows parents and expandable descendants and visits a descendant
  once. A parent change excludes descendants and already-linked parents and checks the new pair with the kernel.
  The reconnect keeps the relationship IRI and updates its view links through the kernel. The Graph tab uses
  the same kernel neighbourhood as la-gram for one to five hops. A paged table exposes every returned edge.
  The visual overview is offered up to 120 nodes and 220 edges.

- **WD-44 Export the visible inventory as CSV or Excel (2026-11-27, Req 6.6).** Export every matching row in
  the current grid sort and visible column order, using the same displayed RDF labels and values. CSV quotes
  fields and escapes leading spreadsheet expressions. Excel uses inline string cells for all displayed values.
  The workbook compressor loads on demand and works under the host's CSP. The host's export setting controls
  both buttons. [SpreadsheetML structure](https://learn.microsoft.com/en-us/office/open-xml/spreadsheet/structure-of-a-spreadsheetml-document).

- **WD-45 Keep source detail tabs in the local fact-sheet layout (Req 7.2, 7.6–7.7, WD-15).** The Comments,
  To-dos, Resources and History links are in mock order after any applicable Subscriptions tab. For
  capabilities the source lacks, show the source-unavailable message. If a source advertises a capability
  that still awaits a workspace reader, show the workspace-unavailable message. Each route focuses its heading.
  The General form keeps unapplied values across the tab links. W05 covers reading records from the source.

- **WD-46 Review local spreadsheet edits in Inventory (2026-11-28, Req 6.6, 9, 10).** Use the Import action
  in the existing Inventory toolbar when the host enables it and the source has an editable model. Read CSV
  and single-worksheet XLSX in the browser. Resolve rows by existing element IRI and columns by authored label
  or property IRI. Reject duplicate targets and ambiguous headings. The Type column carries context and blank
  cells keep their current values. Edit one scalar literal per cell, using the authored datatype and the
  displayed language when applicable. Keep alternatives in other languages and use the fact sheet for
  references, nested resources and values with ambiguous cardinality.

  Build an RDF diff for the preview and validate the full baseline and proposal in a separate kernel validation
  service. Show new findings against the loaded shapes and require corrections for new violations. The preview
  is valid for its model, base, RDF revision and asset pins. Apply the reviewed diff through the model's edit
  transaction, including normal provenance and recovery, so Undo removes the complete import. Local Save
  goes through the existing RDF source.

- **WD-47 Create local views from Inventory and Reports (2026-11-28, Req 13.3, WD-15).** The Inventory selection bar
  creates a view from the checked elements and the editable relationships between them. Reports use named model
  concepts from the executed question result. The kernel's view planner includes the ends of any named qualified
  relationship. The creation dialog reads view-kind and viewpoint labels from the loaded assets. Viewpoint choices
  use the declared `arch:viewType`. A report can suggest its authored viewpoint.

  The view draft is tied to the active model, RDF revision, base and asset pins. Use one recorded kernel edit to
  create the view, localized name and contents. Catalogs and matrices use membership. Diagrams use the kernel's
  default grid and its placement and link APIs. The workspace opens the new IRI in Diagrams and lists its contents.
  The saved RDF carries the same view into la-gram. L02 supplies the shared canvas for in-place editing.

- **WD-48 Preview a saved diagram with la-gram's renderer (2026-11-28, Req 13.1, 13.5, WD-15).** The Diagrams
  layout has the view picker, canvas and contents rail. The saved drawing is in a focusable canvas.
  Catalogs and matrices keep their contents table. A diagram with no placements shows an empty state.

  Load the packed la-gram preview when a diagram is selected. Pass the current session's RDF reads, palette,
  locale and asset base. Use the loaded metamodels' default notation sets in load order. The preview updates
  after an RDF revision and disposes its renderer after each draw. It reads the current session without
  recording a draft change. **Edit in la-gram** opens the staged editor (WD-51).

- **WD-49 Share the diagram viewport with rdf2docs (2026-11-28, Req 13.5 and 15.1).** The workspace's diagram
  toolbar and focusable preview use `@linked.archi/diagram-viewport` from npm, the script rdf2docs publishes
  in its static sites. It changes the active SVG viewBox on pointer, keyboard and toolbar actions. The panel
  follows its container size. On a view or model change, the workspace disposes the listeners, pointer capture
  and resize observer with the drawing. Each preview has its own zoom and pan.

- **WD-50 Link and export local report results (2026-11-28, Req 12.4 and 12.6).** Link an RDF named binding to
  its existing element fact sheet or to its saved view when Diagrams is enabled. Keep the bound lexical
  value as the cell text. Export the current table in its displayed column and row order using the inventory
  CSV encoder, including its spreadsheet formula escaping. The host's export setting controls the action.
  A change to the question, its parameters or the RDF session invalidates the displayed result.

- **WD-51 Stage edits in la-gram (2026-11-28, L02/W06, Req 13, WD-15).** The Diagrams screen retains the view
  picker, preview and contents. **Edit in la-gram** opens the selected view in a full-size dialog with la-gram's
  own live UI and history. Send the current RDF quads and the exact loaded metamodel documents to the local
  editor in memory. Preserve blank-node and quoted-term identities. The workspace still owns the draft and save.

  The handoff captures model identity, base, RDF revision and asset pins. **Apply & close** computes the exact
  additions and removals and records one workspace edit, including the provenance la-gram recorded. An empty
  session adds no undo entry. A stale handoff keeps the editor open so its work can be inspected or recovered.
  **Cancel** returns to the workspace draft. **Save RDF** saves that draft separately. The frame entry lives
  under the workspace asset base on the same origin, and the handoff uses a dedicated message port. The two
  builds use the same kernel snapshot. Hosted persistence follows W05, and the fixed screens follow WD-15.
  The workspace's existing configuration and unload guards protect the open session.

  The shared observable store loads a large snapshot as one batch. Its notification and recording
  paths append quads in order, so the handoff retains the whole draft without exceeding the JavaScript
  argument limit (kernel KD-25).

- **WD-52 Show the authored capability answer as a map (2026-11-28, Req 12.7, R01/W07, WD-15).** Keep the
  question selector and result pane in the Reports layout. Read the result key in the loaded question graph
  and run that SELECT through the kernel on the current draft. The workspace projects named capability and
  realizer bindings that resolve to its own fact sheets. Use kernel RDF labels in the workspace language
  and the same authored containment directions as the fact sheet. The map and table use one execution.
  On a new question, parameters or draft revision, clear the result.

  The workspace consumes the platform's compiled capability-map and view-contracts packages. The renderer's
  card slot holds workspace links. The stylesheet is adopted inside the workspace shadow root. Both packages
  come from npm at exact versions (PD-15).

- **WD-53 Show the authored application dependency answer as a matrix (2026-11-28, Req 12.8, W07, WD-15).**
  Use the same query execution, result invalidation and export path as WD-52. Read the result key from the
  loaded question graph and pivot its bindings by provider and consumer IRI. Group distinct dependency
  descriptions and intermediary IRIs per cell. Read labels from the draft in the workspace language.
  The native table uses scope-marked axes, fact-sheet links and a scrollable region. Adjacent empty cells
  share a span. The result limit appears above the matrix and the raw linked table remains available.
  When loaded questions share a label, qualify the choices with their RDF metamodel labels. Use the
  question IRI when a question declares no required metamodel or the qualified choices still collide.

- **WD-54 Report the draft's SHACL findings (2026-11-28, Req 12.9, R01/W07, WD-15).**
  Data quality uses the same Reports controls and result pane as the authored questions. Open the report
  with the current session validation, or run it through the existing worker when the draft has no result.
  The worker evaluates the exact loaded shapes. Each RDF edit clears the result and the severity selection.
  Count findings by severity, display the focus label, resource IRI and source shape, and link known elements to their
  Validation tab. The table and CSV use the same filtered, privacy-aware rows. The platform's packaged
  section renderer supplies the table and accepts the links through its cell slot. Its stylesheet enters
  the workspace shadow root with the other styles.

- **WD-55 Show authored interface flows in Reports (2026-11-29, Req 12.10, W07, WD-15).**
  Use the result key from the loaded question graph and the SELECT's source, flow and target identities.
  Keep distinct directed relationships, look up labels in the draft's preferred RDF language and fall back
  to the optional `?kind` label for an unnamed flow. Draw the directed rows using the same report-view
  package as WD-54. Its cell slot links known endpoints to their fact sheets. Keep the raw bindings for
  table display and CSV. Apply the existing report cap and clear the result when the draft changes.

  The ArchiMate question files select recorded qualified flows incident to an application interface. A local
  qualification serves those specific files to both builds while they share a kernel. The question becomes
  available in the bundled demo when those files enter the shared asset snapshot.

- **WD-56 Plot the lifecycle roadmap from authored dates (2026-11-29, Req 12.11, W07, WD-15).**
  Keep the Reports controls and result pane. Discover applicable nested phase fields with the same
  SHACL reader as WD-41 and project the fact-sheet phases across the current draft. Use the schema
  start and end property families, including authored subproperties. Plot the recorded calendar day
  without shifting it by its RDF offset. A phase with two ordered dates spans the scale. A single
  date or a same-day phase is a point, and a reversed interval shows its two recorded points.
  Ambiguous endpoints remain in the table as recorded. The chart and the raw table use the shared
  report-view renderer with local element links. The CSV matches the raw table, including the date
  lexical values and element and phase IRIs. Changes and Undo update the report from the draft.

- **WD-57 Compare two authored numeric properties in Portfolio (2026-11-29, Req 12.12, W07, WD-15).**
  Use the kernel's applicable field descriptions to find numeric SHACL properties on common element
  types. Select two different paths and allow vertical choices that share a type with the horizontal
  path. Use the selected profile's RDF labels and the current draft's recorded numbers. Each plotted
  element has exactly one finite literal of the declared datatype on each axis. Report the count of
  applicable elements without pairs.

  Keep the fixed Reports controls and result pane. Plot the selected values on two linear scales,
  with one centered tick for a constant axis. Coincident values share a mark and retain independent
  table rows. The shared report-view table links to the fact sheets and shows the recorded RDF lexical
  values and IRIs. CSV uses the same rows and the workspace's existing spreadsheet escaping.

- **WD-58 Save private report definitions (2026-11-29, Req 12.13, W07, WD-15).**
  Add the Saved reports section to the controls rail. Use the same source and model scoping,
  transactions and fallback as inventory views (WD-28). The report list uses a separate
  IndexedDB database. Inventory retains its existing database, keys and record structure.

  Store the named settings with the digest of the loaded asset set. A question definition keeps the
  question IRI, resolved parameter IRIs or optional blanks, and table choice. Supplemental definitions
  keep severity, roadmap display, or compatible portfolio axes. Verify the asset digest and availability
  of the settings before restoring the controls. An authored question runs when the user chooses
  **Run report**. The open model version and draft supply the data for each run.

- **WD-59 Export the displayed report as an image (2026-11-29, Req 12.14, W07, WD-15).**
  Add SVG and PNG to the existing result controls. Keep the result region and use the
  shared report-view renderer to compose SVG from its cards, rendered table columns,
  or native SVG geometry. The roadmap carries its time bands within exported cells. The
  portfolio carries its authored axes with the plot. SVG contains the model and asset pins as
  metadata, with the base version, draft revision and partial notices visible in both formats.
  Build the PNG from the same standalone SVG with bounded canvas dimensions.

- **WD-60 Administration reports the kernel's asset load (2026-11-29, Req 14.1, W08).**
  List one entry per declaration with its manifest version, status and discovered documents. Match the
  result to the original declaration, including an alias or a manifest that failed. Use RDF labels and
  show the content digests captured by the model session. The Studio's pinned extension and SHACL
  form use the same loader in both tools (PD-16, PD-17).

- **WD-61 Discover and clear Inventory filters (2026-11-30, Req 6.10, W03, WD-15).** Keep the facet rail and
  grid. Native disclosures collapse the groups. The active-filter row exposes each selected condition with
  a removal button and moves focus to the next chip or the search box when it is cleared.

  **Add filter…** lists applicable SHACL fields for the selected types, including subtypes. With no type
  selection, it uses the inventory's types. Exact values are searched and chosen from the draft with RDF
  term identity, including datatype and language. Text matches literal text, reference IRIs and the
  reference label in the workspace language. Absence applies to the types that offer the field.

  Local query and Inventory projections use the same property matcher. The other facet counts include
  the property conditions. Private views persist an optional properties list with their existing settings.

- **WD-62 Find and revise Inventory filters above the grid (2026-11-30, Req 6.10–6.11, W03, WD-15).**
  Use the existing facet rail for quick selections and one toolbar picker for taxonomy, relationships
  and SHACL fields. Open an applied condition from its chip. The picker searches the complete available
  list by label or identity and renders at most 50 matches. Large type groups can collapse and their
  local search keeps the paths to selected types visible. The same conditions feed the existing local
  query and saved inventory view settings.

  Open one anchored panel at a time above the fixed grid and move focus back to its opener on dismissal.
  At narrow widths the rail opens from the toolbar. Display the active private view name and compare the
  current settings with its stored settings. Group spreadsheet actions separately from saving the RDF.
  The table uses authored type glyphs and compact identity display. Spreadsheet export uses the full IRI.

- **WD-63 Open pinned versions and review hosted drafts (2026-12-05, W05, Req 2.3 and 9.4–9.8).** The host
  configures the tenant, model, starting branch and an asset file manifest. The workspace verifies the RDF
  digest and the selected bundle's RDF documents before opening a complete version with the kernel. A
  historical session is read-only. The toolbar reopens clean sessions for branch switches and refreshes.

  Compare the edited named quads with the kernel's initial projection and send only explicit user edits.
  Removals have to match the exact server base. Review holds the resulting ID and verifies the candidate
  digest before offering publication. A successful ready proposal moves the exact submitted draft to
  server review. Stale and blocked proposals leave the editable draft in place. Draft recovery records
  both the branch ID and the version and includes the version's asset pin.

- **WD-64 Use the hosted platform session for W05 (2026-12-07, Req 1.3, 2.3 and 16.2).** The host enables
  session authentication on a same-origin platform source. The source checks the signed-in principal,
  obtains a fresh CSRF header and value for each mutation, and reads the platform's model-scoped action
  flags. Host configuration can narrow those actions. The server authorizes each operation using its
  current grants. A source rejects an observed account switch and session-mode draft storage stays in
  the page. A host whose platform uses bearer credentials continues using its token callback.

- **WD-65 Inspect graph-scoped versions in read-only sessions (2026-12-08, W05, Req 2.3 and PD-11).**
  The source checks the server's visible graph manifest and the digest of its TriG. A partial version
  requires the authorized model graph and exact model identity to select the pinned metamodel. Open the
  permitted RDF in the Workspace's read-only kernel projection and retain its asserted geometry,
  memberships and provenance. The existing screens display the visible data with a scope notice. Diagram geometry
  requires the views graph. Full-model operations and saved preferences from the complete model stay
  unavailable. A clean refresh can change scopes and clears the previous view after a confirmed access failure.

- **WD-66 Stage a hosted merge resolution in Review (2026-12-08, W05, Req 9.5).** The platform provides a
  target and source alternative for each group of related conflicts. Review presents the options with
  contact details filtered according to the host's privacy setting. The editor makes an explicit choice
  in each group and submits its ID and selected side from a clean, current target session. The platform
  holds the RDF and recomputes the merge, preserving compatible changes from both branches. A new review
  links to the original conflict and keeps the same ordered parents. A change to either head requires a
  fresh preview. Publish via the existing verified-candidate workflow.

- **WD-67 Compare views at the versions under review (2026-12-10, W04/W05, Req 9.4).** The local
  draft and the hosted candidate use the kernel’s comparison by concept and its descriptions of shape
  changes. Show old and new field values under their authored labels. For a hosted review, verify the
  immutable target and candidate against their digests and keep both complete snapshots for inspection.
  Apply the existing contact policy before grouping changes or drawing a view. Keep the graph-aware
  statement delta in a disclosure. Expand a changed view to open each side read-only with its pinned
  assets. Fit diagram previews to their combined bounds so movement is visible even for a single node.
  The source still publishes the independently verified candidate.

- **WD-68 Select branch reviews and configure optional publication (2026-12-10, W05, Req 9.4, 9.9).**
  Populate the Review selector from the active branch’s authorized collection. The selected ID
  opens the immutable target and candidate using WD-67. List entries retain their publication
  status after a reload. Administration reads the workspace policy from the hosted source and
  sends the expected policy when an administrator saves a new choice. Under optional review,
  an editor can publish their own validated Workspace proposal in one action. Direct publication
  carries the expected head and candidate digest and rechecks the current policy on the server.
- **WD-69 Manage hosted members from the platform's list (2026-12-10, W05/W08, Req 14.4).** The hosted
  source reads `manageMembers` with the model's editing access, at each read of it. The open model of a
  signed-in session without a host `access` limit carries a member API, which names the workspace from
  the latest read: an account promoted while its model is open manages members after its access is next
  read, with no reopening, and one that lost the capability is refused before any request (changed
  2026-12-10; the API was first bound once, when the model opened). The session store holds the platform's list
  and nothing else: no member data is cached or stored. The list has a revision, and each change is
  sent with the revision on screen in `If-Match`. The platform answers with the list as it is after
  the change, or refuses a stale revision, and the store then reloads the list beside the refusal.
  The form states access per model: not set (the model's own default applies), none, read, or read
  and change. The platform stores a grant per graph of the model (PD-11); the form writes all four
  graphs for a level and never one alone, since a member works on a model, and its provenance graph
  is written by the tools with the change. A grant of some graphs only can exist, made by the
  platform operator: the form names it and keeps it unless another level is chosen (decision
  confirmed on 2026-12-10). The effect shown is a preview from the role, the grant and the model's
  settings.
  The platform decides each operation again when it is requested. Which role may manage members is
  the platform's rule: the workspace reads the flag and never tests a role name for it.
- **WD-70 Branch and Git controls act on what the platform reports (2026-12-10, W05, Req 9.10).** The
  platform decides who may deliver a branch to Git and who may submit from it, and says so with the
  model's editing access; the open model carries the Git controls only then, and never in a
  graph-scoped session or under a host `access` limit. Review reads the Git status of the open branch
  from the platform: the two repositories and refs, the commits they hold, whether the current
  version is delivered, and the state of the working branch (absent, at the delivery, holding
  reviewed changes, or holding a commit to submit). The status is validated before use: refs under
  `published/` and `work/` only, SSH repository addresses, full commit ids. *Publish to Git* sends
  the open version as the expected head, then reads the status again and reports success only when
  the published branch holds the commit of the receipt. *Submit Git changes for review* sends the
  working commit that is on screen, so a commit pushed after the last refresh is not submitted
  unseen; the platform refuses a commit that is no longer the tip. Both, and *New branch*, need the
  current version of the branch with no draft and no edit in progress. A repository is shown as the
  web address of its SSH address when that has the default port; the address is text, not a link.
  Whether the platform starts the working branch on delivery is the binding's setting, which the
  status reports and the panel words accordingly.
- **WD-71 Invite by e-mail address with a link shown once (2026-12-10, W05/W08, Req 14.4).** The
  administrator gives an address, a role and the access to each model, and the platform keeps a pending
  invitation. It returns the token of its link once, in the response that created it, and keeps only a
  digest; the workspace forms the link, shows it in a read-only field with *Copy link*, and drops it when
  the administrator chooses *Done*, opens another form or leaves the section. No storage, no notice and
  no store holds the link. The link is the platform's page `invitations/<token>` beside the API: the source's
  `url` ends in `/api/v1/`, and with any other `url` the source refuses to form a link rather than
  guess one. A token or invitation that does not match an invitation the platform lists with it is
  refused. The pending invitations are part of the member list: their changes move its revision, and
  each is revoked with the revision on screen like any other change. The workspace offers invitations
  only when the list has an `invitations` array, so a platform that has none shows the form to add by
  subject alone. The invitee accepts on the platform, which checks the address its identity provider
  verified; the workspace has no part in that. Members are shown by the verified address the platform
  recorded at their last sign-in, with the subject below it, and the time of that sign-in (decision
  confirmed on 2026-12-10: an invitation link rather than a lookup in the provider's directory or an
  account that signs in first).
- **WD-72 Share report definitions through the platform's list (2026-12-11, W07, Req 12.15).** Decision
  confirmed on 2026-12-11: the platform keeps the shared definitions of a model now, ahead of the catalog.
  The platform decides who reads the list (an account that reads the whole model), who adds to it and who
  removes another account's definition, and says the last two with the model's editing access
  (`reportDefinitions`). The open model of a signed-in session carries the list only when it is complete
  and the host set no `access` limit, as for members and Git; the session store offers it when the access
  names it. The store holds the platform's list and nothing else.

  A shared record is the private one (WD-58): a name, the digest of the asset set and the settings. The
  record another account or another version of the workspace wrote is read strictly
  (`src/model/report-definition.ts`): a known kind with exactly its settings, as a copy. Anything else stays
  in the list without a definition and cannot be opened, because a record with a setting this version does
  not read would otherwise open as a different report under the same name. Opening applies the rule of a
  private definition, in the same `restore`.

  A definition is added and removed, never changed in place. So a list that changed since it was read (the
  platform refuses the stale revision) is read again and the change repeated once: adding a definition, or
  removing one by its identifier, means the same whatever else was shared meanwhile. Any other refusal is
  said in the workspace's words by its cause (the name is taken, the model's limit is reached, the
  definition is gone, the account may no longer do it), and the store then reads the list and the account's
  access again. Reading the list always reads the access with it, so the controls follow a role changed
  elsewhere; Reports therefore watches whether there is access, not its value, or each read would start
  the next. Sharing adds a selected private definition under its name (**Share report**), so that there is
  one place where a definition is named. Removing asks a second step (**Remove for all members**), since
  other members lose the definition. The author of another account's definition is not named: the member
  list is for administrators (WD-69), and the list says only whether the account itself shared it.

- **WD-73 Open a version pinned to a stored extension (2026-12-11, W05/W08, Req 2.3, 3.9, PD-16).** A hosted
  page serves one asset set, the bundled one. A version whose pin is another set names a bundle the platform
  stores: the bundled set and the documents of an extension. The platform source reads that version's index
  and documents with the signed-in session (`…/versions/{id}/asset-bundle` and
  `…/asset-bundle/documents/{sha256}`). Who can open the version can read its metamodel, and no other
  address is asked.

  The workspace checks the pin itself, as it does the RDF (WD-63). The asset source
  (`src/sources/platform-assets.ts`) reads the index under the rules of the platform's model codec: at most
  256 documents, each with an `http(s)` IRI, a Turtle-family path and a SHA-256, none repeated and none in
  the place of a bundled document. It computes the pin from the bundle's identifier, the digest of the
  page's bundled set, the index as received and its entries, and refuses a bundle that is not the pin of
  the version. A document is fetched when the kernel asks for its IRI, checked against its SHA-256 and the
  size limits, and handed over under the IRI asked for. Every other request is answered from the bundled
  set, and an IRI neither has is not fetched from the network. The kernel so loads an extension as any
  other metamodel (Req 3.9), from documents the version pins: the fact sheet, the forms, validation and
  Review work from them unchanged.

  Only a source with the platform's session names a reader for the bundle. A host that supplies a bearer
  token has no such routes and keeps the refusal of a pin that is not the page's set. A refusal of the
  platform while the bundle is read stays the platform's refusal, so lost access to the model is recognised
  as before (WD-65).

- **WD-74 Review names a concept by its most specific type (2026-12-11, W05, Req 9.4).** A concept can have
  several types: the type an extension adds beside the one it specializes. The inventory and the fact sheet
  list it under the most specific. Review took the first type the compared version gives, so an element of
  an extension's type could appear under its base type, with the extension's field named by its IRI. The
  review presenter (`src/model/review-presentation.ts`) now picks the type as the inventory does, from the
  pinned assets, and names a field by that type's form first, then by the form of another type the concept
  has.

- **WD-75 Publish a generated metamodel set from Administration (2026-12-11, W08, Req 14.5, PD-16).** A
  hosted workspace keeps the documents of its extensions on the platform, which answers each at its IRI.
  The platform source offers the sets where the editing access names `assetBundles`, with the platform's
  own session and no narrowed access, as it offers members (WD-69): `SourceCapabilities.metamodelSets` says
  whether the account may publish, and the open model's `platform.metamodelSets` lists and publishes
  (`GET` and `POST …/workspaces/{workspace}/asset-bundles`). The workspace comes from the latest editing
  access, so nothing is asked before the platform has named it for the account.

  **The kernel names the documents.** A set is sent as `{iri, name, content}` per document. The member
  chooses Turtle files; `src/model/metamodel-set-files.ts` hands their texts to the kernel's index of
  uploaded files (`UploadedAssetSource.addFiles`), which names the document each file is and the metamodels
  the files declare, exactly as for a metamodel loaded from files (Req 3.9). The IRI sent is that document
  IRI, and the address shown is the IRI without its fragment, which is where the platform answers it. No
  authoring engine is needed to publish: the engine comes with the authoring screens (Req 14.2), which
  replace the file input and keep the rest. The texts are decoded as strict UTF-8 with a byte order mark
  kept, so what the platform stores has the bytes of the file. A choice over the platform's limits (64
  documents, 4 MiB each, 8 MiB together) is told from the files' sizes and not loaded.

  **What is checked where.** The workspace says before sending what it can know from the files: the names,
  the sizes, what the kernel reads, one address for the set, and the workspace's address when the platform
  gave it. Whether the documents are a complete metamodel is the platform's decision, made by its kernel
  with the bundled assets beside the set: its reason is shown as text. The workspace repeats none of the
  platform's rules for the parts of an address.

  **Publishing is public and final, and said so.** The request carries `"public": true`, which the
  platform requires. The section shows the sentence and a checkbox for the chosen files, and offers
  **Publish** only when it is ticked; choosing other files clears it. The store publishes only for an
  account the list says may publish.

  **The answer is checked.** The platform's list and each stored set are validated before they are shown
  (`src/sources/metamodel-sets.ts`): identifiers and digests, IRIs under the set's address, sets under the
  workspace's. The stored set is accepted as the one sent only when it has the same documents by IRI, each
  with the SHA-256 of the text sent. Where the platform gave its reason for refusing the documents, the
  list is as it was; after every other outcome, an answer that could not be read included, the list is read
  again, since only the list says what is stored and what the account may do now.

  The mark on the set the open version uses compares the set's identifier with the version's pin (WD-73).
  A set's address holds one set: until the meaning of the version in an address is decided, other documents
  for an address that has a set are refused by the platform, and the section says so before sending.

- **WD-76 A model takes a published set by a draft (2026-12-11, W08, Req 14.6, PD-16).** Publishing a set
  changes no model (WD-75). A model is put on a set by a change of its own, which the platform checks, a
  reviewer sees and the workspace's review policy governs like any other change. The platform says in the
  editing access whether the account may adopt (`assetBundles.adopt`, read into
  `SourceCapabilities.metamodelSets.adopt`): it gives the right to an account that drafts and writes every
  graph of the model, and decides whether the model can still take a set when the change is submitted.
  The workspace offers a set only for a version on the bundled pin. A platform that does not send the flag
  offers no adoption.

  **The draft is another open model, on the set.** The open model's `platform.adoptMetamodelSet(set)` is
  there at the head of a branch, for a complete model on the bundled pin, with the platform's own session
  and no access limit from the host, and not on a draft that adopts already. It opens the same version
  again. The set's index and documents are read where the workspace keeps them
  (`GET …/workspaces/{workspace}/asset-bundles/{set}` and `…/{set}/documents/{sha256}`), by the reader and
  the pin check of a pinned version's bundle (WD-73), so documents that are not the set the list named do
  not open. `EditableModel.declareMetamodels` then declares every metamodel of the set, with the kernel's
  statement, as the draft's first change: after the snapshot a submission is compared with, and outside
  the undo history, because undoing it would leave a draft on a set it does not declare. A set that does
  not load declares nothing, and the open model stays. The new model names the set
  (`platform.adoption`, its identifier and pin), and the change set it submits carries that as
  `assetBundle`. The platform decides: the set is one of the model's workspace, the version is on the
  bundled assets, and the change declares what the version declares and every metamodel of the set.

  **The store swaps models.** `session.adoptMetamodelSet` asks only for a set the platform listed, at a
  clean head, and attaches the returned model as it attaches any opened version. It answers `adopting`,
  `forbidden`, `gone`, or `failed` with the reason. After `forbidden` and `gone` the editing access and
  the list are read again: one of them is not what the session showed.

  **The draft ends with the version that replaces it.** The draft of an adoption cannot be discarded in
  place. The open model would still name the set and be read with it, without declaring it, and the
  platform would refuse every later change. So a discard, a submission the platform took as ready, and a
  direct publication open the branch again and swap when the new model is ready. `attach` takes a
  predicate that says whether the draft is still what was discarded or submitted; if so it drops the kept
  checkpoint, discards the previous editor and attaches. When the version does not open, or the draft was
  edited while it opened, the replacement is released and the draft stays open, and the failure is
  reported. After a submission the submitted review is shown over the version as published. After a
  direct publication the new head opens, which is on the set; a direct publication the platform refused
  opens the version as published, and the refusal is what is reported. A submission the platform holds
  back keeps the draft, to correct and submit again.

  **What the screens say.** The section in Administration has a column for the open model where adoption
  is offered or a draft adopts: **Adopt** for each set, enabled at a clean head while the list is current,
  and a mark on the set the open draft adopts. It says what adopting does, that it needs the head, and
  how the last adoption ended, for the model that was asked or the draft that was opened. Review changes
  says that the open draft adopts a set, and a review that names one (the review's `assetBundle`) says
  what publishing it does. Both name the set by its address from the workspace's list, which Review reads
  for that purpose, and say "a metamodel set of its workspace" where the list is not available. A
  reviewer's session is on the pin of the version it has open, so terms of the set in the change are
  shown by their IRIs until the change is published.

  **Recovery.** The key of a kept draft covers the version, the declared metamodels and the digests of
  the loaded documents. A draft of an adoption is therefore offered when the same set is adopted again on
  the same version, and never on the version as published.

  A first adoption has limits, listed in `tasks.md`: a model takes one set, there is no move to another
  set or back, and **Adopt** is in Administration, which opens for administrators.
