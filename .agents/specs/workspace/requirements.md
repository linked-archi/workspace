# Requirements: linked-archi-workspace

## Introduction

The workspace is an enterprise architecture workspace over Linked.Archi models: an inventory, fact sheets, reports
and diagrams, with a navigation a LeanIX user finds their way around without training. It edits the same RDF models
la-gram opens. Every screen is generated from the loaded metamodel assets, and every edit is a change set written
the way la-gram writes it, through `@linked.archi/kernel`. It is an embeddable app with no backend of its own: it
works on local files, on the Linked.Archi Platform, on a read-only SPARQL endpoint or on a host's own backend.

The workspace uses the chosen Linked.Archi metamodel, exactly as la-gram does. The target is an organisation's own
metamodel, made in the Metamodel Studio and used by both tools; ArchiMate 4.0 is the bundled default (PD-16,
PD-17). These are target requirements; current implementation status is in `tasks.md`.

These requirements say what the workspace does. It serves the platform's phase-two requirements, MOD-01–MOD-07 in
`linked-archi-platform/docs/requirements.md`; platform decisions (PD-n) are in
`linked-archi-platform/docs/decisions.md`. Numbers are stable: a requirement taken out keeps its number, marked
*withdrawn*.

## Glossary

- **Model, element, relationship, view.** As in la-gram: an `arch:Model`; its concepts; a relationship is a
  qualified resource with `arch:source`/`arch:target` and the plain triple it `rdf:reifies`; a view is an
  `arch:Diagram`, `arch:Catalog` or `arch:Matrix`.
- **Fact sheet.** The page that shows one element. The general element heading uses the core ontology's
  `arch:Element` label. Specific type labels come from the chosen metamodel.
- **Metamodel, assets.** An `arch:Metamodel` and the documents it names: ontology, taxonomy, shapes, notation,
  viewpoints, questions.
- **Layer, type, subtype.** A taxonomy group, an element class, a subclass shown as a variant of its parent.
- **Model source.** Where the workspace reads models from and sends changes to.
- **Capabilities.** What a model source can do: write, review, publish, history, comments, server-side query,
  live updates.
- **Host.** The page or application that embeds the workspace.
- **Draft.** Edits not yet saved or published. **Change set.** A draft's added and removed triples against its
  base version (PD-08). **Version.** An immutable published state of a model.
- **Finding.** A validation result: violation, warning or info, with the shape it comes from.

---

### Requirement 1: Embedding and the host contract

**User Story:** As a developer of an in-house portal, I want to embed the workspace in my page without the
Linked.Archi Platform, so that architects use it where they already work.

#### Acceptance Criteria

1. The workspace is published as a package with a Vue plugin and a custom element, `<la-workspace>`, which works in
   a page with no Vue and no build step: one script tag and the element.
2. The same source builds a standalone static site.
3. The host supplies:
   - a model source, or the configuration of one of the workspace's own;
   - a same-origin hosted platform session or an access-token provider when the source needs authentication;
   - a base path, hash routing or memory routing;
   - the metamodels to load, as bundled identifiers or IRIs;
   - the locale and the enabled features;
   - the address its assets are served from (the Oxigraph WebAssembly file, bundled metamodels).
4. The workspace emits `ready` (the model and version it opened), `navigate` (the route), `select` (an element
   IRI), `dirty` (whether a draft has unsaved changes), `change-submitted` (a change-set identifier) and `error` (a
   code and a message), each as an `la-` event on the element.
5. It has no global side effects:
   - its styles are confined to its shadow root;
   - it defines nothing on `window` besides registering its element;
   - it registers no service worker;
   - it leaves no listener behind;
   - removing the element ends its workers and frees its stores.
6. Its look is themed only through documented CSS custom properties prefixed `--law-`.
7. It runs under a Content Security Policy without `unsafe-eval` and without inline scripts. It needs
   `wasm-unsafe-eval` for WebAssembly, and its documentation says so.
8. Two instances on one page are independent.
9. A plain HTML host page, with no Vue and no build step, is part of CI and checks criteria 1 and 3–8.

### Requirement 2: Model sources

**User Story:** As an architect, I want the workspace to work with my models wherever they live, a file, the
platform or my company's triple store, so that I do not have to move them first.

#### Acceptance Criteria

1. All reading and writing goes through the model-source interface:
   - list models;
   - open a version;
   - name its metamodels;
   - read elements, paged and filtered;
   - read one element;
   - submit a change set;
   - watch for changes.

   A source declares its capabilities.
2. **Local file.** It opens a model in la-gram's six RDF formats, edits it in the browser and saves it in the
   original format in la-gram's canonical form where the format represents every term. Unsupported RDF 1.2 terms
   cause explicit refusal or a user-selected export with a loss report, never silent omission. Turtle/TriG are
   the primary lossless interchange formats. Full-model snapshots preserve data absent from inventory rows.
3. **Platform.** It reads versions and submits change sets to the Linked.Archi Platform API, and is tested against
   the platform's OpenAPI. A host selects the model and starting branch. The workspace verifies the selected
   version's RDF and metamodel asset digests, and users can switch branches and refresh clean sessions.
   A version pinned to an extension of the metamodel that the platform stores opens with that extension:
   the workspace reads the extension's documents for that version through the signed-in session, checks
   them against the version's pin and refuses a set that differs. Nothing else is fetched for it.
   For hosted sign-in, the platform's current model capabilities determine the available actions.
   A graph-scoped snapshot with visible model metadata opens for read-only inspection using its pinned
   metamodel and authorized RDF. Editing, validation, draft recovery and whole-model export require a
   complete snapshot. If the model graph itself is outside the grant, the Workspace explains the access
   requirement. A refresh that reports loss of access clears the previously displayed snapshot.
4. **SPARQL.** It is read-only, against an endpoint and a graph scope the host gives.
5. A host may give its own source. The interface is versioned and documented, and comes with a conformance test kit.
6. An action a source's capabilities do not offer is not shown, or is shown disabled with the reason.

### Requirement 3: Metamodels and terminology

**User Story:** As an architect, I want the workspace to speak the language of my metamodel, so that LeanIX users
see their familiar types and categories with the names their metamodel provides.

#### Acceptance Criteria

1. Metamodels are loaded through the kernel, by bundled identifier or IRI, from the host's asset address. These are
   the same metamodels la-gram loads.
2. Types, subtypes, layers, colours and glyphs come from the ontology, taxonomy and notation. No type, field or
   relationship is defined in code.
3. All metamodels supply their concept and category labels through the ontology and taxonomy. Prefer the
   requested language among the authored RDF labels. General element headings use the existing `arch:Element`
   class label. Application translations cover navigation and commands.
4. A model that uses several metamodels shows each type under its own layer. A crossmapping between types lets one
   filter select the mapped types together.
5. A metamodel that fails to load is named, with its IRI and the error. The model still opens, and the types of the
   unloaded metamodel are listed under *Other*.
6. New/demo models default to the same ArchiMate 4.0 bundle as la-gram. An opened model's declarations take
   precedence. ArchiMate 3.2 retains its namespace and types; no automatic conversion occurs.
7. The default demo and primary acceptance fixtures use real ArchiMate RDF with relationships and views. Assets
   and fixture revisions/digests are pinned for both tools. LeanIX remains a compatibility case.
8. Lifecycle, subscriptions, tags, status, portfolio fields and related facets/reports appear when the chosen
   metamodel, or an extension of it, declares them. No screen requires the classes or properties of one language.
9. A metamodel or extension generated by the Metamodel Studio and served by IRI loads as any other. A model of it
   opens, edits and saves the same way in the workspace and in la-gram (PD-16).
10. The screens' layout does not depend on the metamodel. A region the metamodel gives nothing for shows its empty
    state, and the rest of the screen is unchanged (WD-15).

### Requirement 4: Navigation and search

**User Story:** As a LeanIX user, I want the navigation I know, so that I am productive on the first day.

#### Acceptance Criteria

1. The top bar shows Home, Inventory, Reports and Diagrams, plus Administration for those allowed.
2. *Jump to…* (Ctrl/⌘+K, or the search field in the top bar):
   - finds elements by any label in any language, alternative labels and identifier: the one its source gave an
     element, its `dcterms:identifier`, and its `skos:notation`, which is its identifier in a model converted
     before the converters wrote the first;
   - shows each result's glyph, type and name;
   - opens the fact sheet with Enter.
3. With history or hash routing, every screen has an address under the host's base path that can be bookmarked and
   shared, and Back and Forward work. With memory routing, the default (WD-9), the workspace leaves the host's
   address alone. Only one workspace on a page routes through the address bar.
4. The top bar names the open model and version, and the number of changes in the draft.

### Requirement 5: Home

**User Story:** As an architect, I want to see what concerns me when I open the workspace.

#### Acceptance Criteria

1. Home lists the fact sheets I am subscribed to, when the source knows who I am.
2. It shows what changed recently, my drafts, and the reviews waiting for me, when the source supports review.
3. It summarises the model by layer and type and shows the number of validation findings.
   Each figure links to the inventory, filtered to it.

### Requirement 6: Inventory

**User Story:** As an architect, I want to find, filter and edit many fact sheets at once, so that I can maintain
the landscape.

#### Acceptance Criteria

1. The facet panel is generated from the metamodel and the model:
   - type (layer › type › subtype, with distinct element counts that include descendants);
   - current lifecycle stage, when declared by an applicable shape and present in the model;
   - named tags by their declared RDF groups, when exposed by an applicable shape;
   - workflow status of element records, when an applicable shape exposes `adms:status` or a loaded subproperty
     and the elements have named status values (WD-34);
   - SHACL findings by severity, with counts of distinct matching elements;
   - relations: a relation of type T to an element, or to any element of a type;
   - source: an explicit RDF origin or the graph a value came from, when the model source provides graph identities.

   Facets combine with AND between them and OR within one.
2. The grid lists matching elements:
   - its columns are name, type, lifecycle when declared, and other properties chosen from the shown types' shapes;
   - columns sort, resize, reorder and freeze.
3. A text filter matches names, labels and identifiers (Req 4.2). The grid's *Identity* column shows an element's
   `dcterms:identifier`, else its `skos:notation`, else its IRI.
4. Where the source can write, a cell can be edited in place. Its editor comes from the property's shape, and the
   edit goes into the draft.
5. With several editable rows selected, a compatible property can be set across the selection. A shared
   keyword field with named choices supports appending a tag while preserving existing values and their
   provenance (WD-35). A shared single-valued boolean archive field supports marking the records as archived
   while keeping them and their relationships and placements available (WD-36). Preview leaves the draft
   untouched. Apply records the changes and their provenance as one undoable draft edit.
6. The result exports to CSV and Excel in the grid's current row and column order. Workbook cells are text.
   A local spreadsheet uses Identity or IRI to match existing editable elements. Field labels or property IRIs
   address scalar literal properties from the loaded SHACL shapes. Blank cells retain values. The user reviews
   the proposed values and new validation findings before applying one undoable draft change set (Req 9).
7. Facets, columns and sort save as a named view:
   - private in the browser, or shared when the source supports it;
   - optionally as an `arch:Catalog` view in the model, which la-gram opens as a catalog.
8. The grid is virtualised, and a source with server-side query pages on the server. A 10 000-element local
   model opens, filters and scrolls within the targets in `design.md`. Local opening includes preparing the
   query store.
9. For each facet, the result equals a reference SPARQL query's (test).
10. Facet groups can collapse. The active-filter row lets the user remove a filter or clear all filters.
    For a local model, the user can search the selected types' authored fields by RDF label or IRI.
    Each condition matches presence, an exact RDF value, a text fragment or absence on applicable
    elements. Property conditions combine with AND and are included in private saved views.
11. A searchable picker beside Inventory search opens types, relationship targets and applicable fields.
    The user can edit an applied filter from its chip. The grid stays in place when opening a picker or
    settings panel. Show the filtered and total result counts, and open the rail from a button at narrow
    widths. The view control shows the active saved view and indicates modified settings.

### Requirement 7: Fact-sheet page

**User Story:** As a fact-sheet owner, I want one page that shows and edits everything about an element.

#### Acceptance Criteria

1. The header shows:
   - the glyph and colour of its type;
   - its name, with a language switch when its RDF name has variants;
   - its type and its closest concrete parent types when it is a subtype;
   - its populated lifecycle stage, status and named tags from applicable SHACL fields, with RDF field,
     value and tag group labels;
   - its definition.

   Language selection is a presentation preference for the current element's header. It applies to the
   title, type context, definition and optional header labels, with the normal RDF language fallbacks.

   *Change type* keeps its identity, properties and placements. The relationships the new type does not permit are
   named before the change and kept after it.
2. Its tabs are the general element tab, labelled from the core ontology, *Subscriptions*, *Comments*, *To-dos*, *Resources* and
   *History*, then *Views*, *Graph*, *Validation* and *RDF*.
   The available detail links can be bookmarked. Switching details keeps unapplied property input on the general
   element tab.
3. The first tab's sections and fields come from the shapes:
   - sections are their `sh:PropertyGroup`s in `sh:order`, and fields follow `sh:order`, with localised `sh:name`;
   - editors come from `sh:datatype`, `sh:in`, `sh:class`, `sh:node` and `sh:maxCount`;
   - nested resources (lifecycle phases, subscriptions, tags) are edited as forms of their own;
   - every resource made is minted by the kernel, with no blank nodes.
4. The lifecycle region shows the loaded progression, the element's recorded phase dates and its asserted
   current stage. It reads lifecycle assignments and dated phase records through applicable shapes.
   Ordered stage membership comes from RDF. A dated phase supplies a named stage and an authored
   `xsd:date` start or end field. The timeline updates after edits in the nested property forms and Undo.
   The region explains when lifecycle fields or recorded stages are absent.
5. *Subscriptions* shows authored subscribers, subscription types and roles when the applicable shapes
   declare subscription records. The rail shows an empty state or opens the subscription detail.
   Contact display requires the host's opt-in. Contact details are read-only, and ordinary edits and
   file saves preserve existing contact RDF.
6. *Comments*, *To-dos* and *Resources* display the source's records when available. When the source lacks
   a capability, its tab explains that the source does not provide that detail.
7. *History* lists changes by element, from the source's versions, each with its author, origin (workspace,
   la-gram, import, agent) and date. Sources without history display the same kind of unavailable state.
8. The other tabs:
   - *Views* lists diagrams that place the element and views that include it as an RDF member. It opens the
     selected view when the host enables Diagrams;
   - *Graph* draws what it is related to, 1–5 hops out;
   - *Validation* lists its findings with their shapes;
   - *RDF* shows its triples as Turtle.
9. Derived values are read-only and say how they were derived.
10. The RDF-driven content in the header, sections and tabs follows Req 3.8. The activity tabs show availability
    from the source as in Req 7.6–7.7. A bare ArchiMate model has labels, documentation, properties, relations,
    views and RDF.
11. The context rail shows the element IRI, its containing views and the named RDF sources of the element and
    its currently asserted values. The header can copy the IRI.

### Requirement 8: Relations

**User Story:** As an architect, I want to relate fact sheets only in ways the metamodel allows.

#### Acceptance Criteria

1. Relations are grouped by relationship type, outgoing then incoming. Each names the element at the other end with
   its glyph and type.
2. *Add relation*:
   - offers only the relationship types the shapes permit from the element's type, in the metamodel's order of
     proposal;
   - once a type is chosen, offers only elements of permitted target types;
   - can make the target there and then.
3. A relationship is written as la-gram writes it: the qualified resource with its ends, the plain triple,
   `rdf:reifies` and its membership.
4. A relation's attributes are edited per their shapes, on the qualified resource.
5. Hierarchy relationships declared by the metamodel are shown as a tree and can be re-parented. ArchiMate
   composition/aggregation follow their own permitted endpoints and direction; no LeanIX hierarchy predicate
   is assumed.
6. Removing a relation removes exactly the triples la-gram removes.

### Requirement 9: Drafts, change sets and review

**User Story:** As a curator, I want to see and check changes before they become the model, whoever or whatever
made them.

#### Acceptance Criteria

1. Every edit goes into the current draft. Nothing is written to the source until the draft is saved (local file)
   or submitted (platform).
2. Undo and redo step through the draft.
3. The draft is a change set (PD-08) and can be downloaded as TriG.
4. *Review* shows:
   - the changes by element;
   - the draft's findings against the pinned metamodels;
   - its conflicts with the latest version;
   - the origin of each change.

   It offers *Submit*, *Publish* (to those allowed) and *Discard*.
   A curator chooses a submission from the active branch and inspects its verified candidate before
   publishing. The list identifies pending and published changes and retains submissions from older
   clients. Editors can give a submission a title and find their own submissions after reloading.
   Local and hosted reviews name the changed concepts, fields, values, endpoints and diagram edits.
   A concept of several types is named by the type the inventory lists it under, and each of its fields by
   the name the form of one of its types gives it.
   Each changed view offers before and after versions. Diagrams open with a common frame and the model’s
   notation. Catalogs and matrices list the members on each side. An added or removed view identifies
   the side where it exists. The underlying RDF is available on request.
5. A conflict is shown and must be resolved: a newer version is never overwritten silently. For a hosted
   merge with server-provided choices, an authorized editor can select a target or source alternative for
   each conflict group from Review. The platform stages the resolved RDF against both previewed branch
   heads and the pinned metamodel. Publication follows the workspace's review policy.
6. With a local file, *Save* writes the file. The draft is kept in the browser between sessions until it is saved
   or discarded.
7. Change sets from la-gram (through Git) and from agents appear in review the same way, with their origin.
8. Changing the source, model, version or element configuration cannot silently discard a draft. Recovery is
   keyed by source identity, model, base version and asset pins; workspace checkpoint storage is isolated from
   la-gram's. After saving, further edits use the new base revision/hash.
9. Workspace administrators can set the hosted review policy in Administration. The default requires
   a different curator to publish. A workspace can also permit curators to publish their own reviewed
   changes, or make review optional for editors’ own Workspace edits. Under optional review, editors
   inspect their draft and choose **Submit to branch** to publish against the expected head after
   validation, or **Submit for review** to leave it pending for a curator. Changes to permissions,
   policy or branch head must be respected at publication.
10. With a hosted source, a member who may propose starts a branch at the open version with *New branch*,
    by giving its name, and the workspace opens it. For a model the platform has bound to Git, Review
    shows, for the open branch, what its published branch and its working branch in Git hold, with the
    repository, the branch and the model file to open in a modeller. A member the platform lets deliver
    publishes the branch's current version to Git with *Publish to Git*. A member it lets submit sends the
    commit saved on the working branch into review with *Submit Git changes for review*, where it appears
    as any other submission, with its origin. Both act on the current version of the branch with no
    draft, and on the state of the Git branches that is on screen. A model without a Git binding, a
    graph-scoped session and a host that limits the element's access show no Git controls.

### Requirement 10: Validation

**User Story:** As a curator, I want to see which constraints the model fails so I can correct the data.

#### Acceptance Criteria

1. Validation runs through the kernel with the loaded shapes. The fact-sheet Validation tab and Review refresh
   current findings as the draft changes. Inventory can filter on the current findings by severity.
2. Each finding identifies its source shape or the named shape enclosing an inline constraint. A finding on
   the fact sheet can move focus to the relevant field when it has a matching result path.
   Missing required values are reported by the metamodel's SHACL rules.
3. Findings are violations, warnings or info. With the platform source, the server's validation decides
   publication.

### Requirement 11: Interoperability with la-gram

**User Story:** As an architect, I want to open the same model in la-gram and in the workspace and lose nothing.

#### Acceptance Criteria

1. A canonical model saved by the workspace opens in la-gram with no new findings beyond those caused by the
   intended edits. Its RDF diff contains only those edits and precisely specified timestamp/provenance changes.
   Noncanonical input has an explicit normalization diff before establishing the comparison baseline.
2. A model saved by la-gram opens in the workspace. Its views, folders, appearance and every other triple the
   workspace does not show are saved back unchanged.
3. IRIs are minted by the kernel in the DD-41 layout (PD-07).
4. Turtle is written in la-gram's canonical form.
5. Both applications consume the same pinned kernel release and metamodel assets at the local interoperability
   gate; duplicated model logic has been removed from la-gram. Conformance runs in both applications' CI.
6. Browser acceptance tests exercise edit/save/reopen in both directions, relationship creation/removal,
   change-type and deletion, undo/redo, draft recovery, and no-edit stability. They compare RDF terms, identities,
   memberships, findings and graph roles, including data the workspace does not display.
7. Existing model provenance survives; new provenance names the actual tool and actor. Model I/O preserves the
   `model`, `semantic`, `views` and `provenance` partitions. Metamodel graphs are not exported as model data.
   Arbitrary source graph identities are not promised by the current flatten/repartition model loader.
8. With the platform, a workspace edit and a la-gram Git edit address the same model/base and produce one version
   history. Non-overlapping changes merge; overlapping and delete-versus-edit conflicts block publication until
   resolved. Both applications can reload the published content and pinned assets.
9. Local file handoff, shared versioned persistence and a live shared draft are separate acceptance gates. Live
   interoperability additionally proves reconnect, convergence and authorized publication in both tools.

### Requirement 12: Reports

**User Story:** As an enterprise architect, I want the reports I know, over a model I can trust.

#### Acceptance Criteria

1. The first reports are:
   - landscape (a capability map with the elements that support it);
   - matrix;
   - lifecycle roadmap;
   - portfolio (two properties);
   - interface flow;
   - data quality.
2. Each report is a definition: a query, a renderer and settings, saved, shared and exported (SVG, PNG, CSV), and run
   against a pinned version. It is built on the platform's published renderers (PD-15).
3. The questions in the metamodels' `*-questions.ttl` are offered as reports, each with what a row means and what it
   does not prove.
4. Every item in a report links to its fact sheet.
5. Report queries and availability follow the active metamodel. The initial ArchiMate profile offers reports
   supported by its assets; lifecycle and portfolio reports require an explicit supporting profile/extension.
6. Local model-question tables link bound elements and views to their workspace destinations. When the host
   enables export, the user can download the current table as CSV with the same columns and rows.
7. A loaded SELECT question with `arch:resultKey "capabilities"` and named `?capability` and optional
   `?realizer` bindings opens as a capability map. It uses the draft's hierarchy and RDF labels and links
   the capabilities and their supporting elements to fact sheets. The same answer is available as a table.
   Empty results have a message, and reaching the result limit is reported on the map.
8. A loaded SELECT question with `arch:resultKey "applicationDependencies"` uses the named `?provider` and
   `?consumer` bindings as matrix rows and columns, respectively. Each cell shows its `?how` values and
   optional `?via` services. Axes and local services link to their fact sheets. The matrix, linked result
   table and CSV use one query result from the current draft. Viewing the matrix preserves the RDF.
9. Data quality runs the loaded SHACL shapes on the current draft. Show counts by severity, filter the
   findings and link affected local elements to their fact-sheet Validation tab. Include the resource IRI for
   identifiable findings and apply contact privacy
   in both the findings table and its CSV. An edit invalidates prior findings. Show the validation status
   when findings are pending, empty, or unavailable for the source.
10. A loaded SELECT question with `arch:resultKey "interfaceFlows"` uses named `?source`, `?flow` and
    `?target` bindings to show directed flows. Use authored RDF labels and link local endpoints to fact sheets.
    Retain distinct parallel relationship IRIs. Show empty and capped results. The directed view, raw table
    and CSV read the same current-draft answer.
11. Show Lifecycle roadmap when the loaded metamodel supplies applicable dated phase fields. Plot the
    recorded start and end calendar days on a shared scale. An isolated date is a point. Link each
    element to its fact sheet. The table and CSV retain the RDF dates and resource IRIs from the current
    draft. Show an empty state when the profile supplies the fields and the model has no dated phases.
12. Show Portfolio when the loaded profile supplies two distinct numeric SHACL fields applicable to
    a common element type. Allow selection of compatible axes using their authored labels. Plot
    elements with one finite numeric literal per axis and show when no pairs are available. Link the
    table rows to fact sheets and export the same values and element IRIs. Changes to the draft
    or the selected axes refresh the report.
13. Name, open and remove private report definitions in Reports. Save the authored question,
    effective parameters and display choice, or the supplemental report's active settings.
    Scope the list to the source and model. Restore settings only when the loaded metamodel assets
    match and the question, bound selections and properties still apply. Opening a question
    restores its controls for an explicit run on the current RDF draft.
14. When the host enables export, offer SVG and PNG for a populated report map, table, or chart.
    Use the displayed result, including authored labels, filters, collapsed cards, plot geometry
    and partial-result notices. Include the base version and draft context. Export the same redacted
    findings shown in Data quality. Both files open independently of the workspace.
15. With a hosted source, the members who read a whole model share report definitions for it. Reports lists
    the model's shared definitions beside the private ones, each with whether the account shared it and
    when. A member the platform lets share adds a private definition to the list under its name; a model
    has one shared definition of a name. The account that shared a definition removes it, and a member the
    platform lets manage the list removes any, each after a second step. A shared definition opens under
    the rule for a private one (12.13) and runs on the version and draft that are open. A definition whose
    kind or settings this version of the workspace does not read is listed and not opened. The list is the
    platform's: the workspace keeps nothing of it, and reads the account's access with it, so an account
    whose role changed is offered what it may do now. A change the platform refuses is said as such, with
    the list as it is then. An account limited to part of a model, and a source that keeps no such list,
    get no shared list and make no request for one.

### Requirement 13: Diagrams

**User Story:** As an architect, I want diagrams of the same model without leaving the workspace.

#### Acceptance Criteria

1. The workspace previews saved diagrams and lists catalog and matrix contents. **Edit in la-gram** opens the selected
   view in a full-size embedded la-gram session with a copy of the current workspace draft and its metamodel assets.
   The handoff opens large drafts and retains the RDF outside the selected view.
2. A diagram edited in the workspace opens unchanged in la-gram.
3. The user can create a diagram, catalog or matrix from checked Inventory rows or the named model concepts
   in a report result. Creating the view and its contents is one draft edit. Diagrams opens it by its IRI.
4. La-gram provides its own Undo and Redo during the session. **Apply & close** applies the session's complete RDF
   changes as one workspace draft edit and returns to the preview. Workspace Undo reverses the whole edit.
   **Cancel** discards the staged session. An expired model revision or changed metamodel pins keep the session
   open with **Download session RDF…** available. **Save RDF** writes the workspace draft to a file.
5. The read-only diagram preview draws the current session's saved placements, links, figures, appearance and
   drawing order with the chosen metamodel's notation. The user can fit, pan and zoom the drawing with the
   pointer or keyboard, or show it at actual size. The contents are also available as a table. Browsing a
   preview preserves the current RDF and draft history.

### Requirement 14: Administration

**User Story:** As a workspace administrator, I want to adapt the metamodel without code.

#### Acceptance Criteria

1. It lists the declared metamodels with their versions and load status from the kernel. A missing manifest or
   an incomplete set is visible in the list.
2. With the platform, it edits workspace-specific types and fields as an extension of the loaded metamodel, with the
   metamodel authoring engine (platform decision PD-16). The platform stores and versions the assets the engine
   generates, and they appear in both tools after a reload.
3. In the same way, it edits tag groups and subscription roles as metamodel data.
4. With a hosted source, a member the platform lets manage members sees the workspace's members: each account, its
   role and, for each model of the workspace, its access to that model and what that allows in the workspace
   (opening the model, editing diagrams, submitting changes, publishing reviews). Access is given per model:
   none, read, or read and change; a member with no access set follows the model's own rule. Access to a part
   of a model, set by the platform operator, is shown and kept as it is. Each member is shown with the e-mail
   address its identity provider verified at its last sign-in, and that time, where the platform has recorded
   them. That member invites an e-mail address or adds an account by its identity-provider subject, changes a
   role or the access to a model, and removes a member. An invitation names the role and the access to each
   model the account gets; its link is shown once, to copy and send, and is not kept by the workspace. Pending
   invitations are listed with their expiry, and each can be revoked. The platform makes the invited account
   a member when it accepts the link with that address verified by its identity provider. A change is made
   against the list on screen: when the list changed in the meantime the platform refuses it, and the workspace
   shows the refusal with the current list. A member who gives up their own administration loses the section
   with that change. An account given administration, or relieved of it, by someone else while its workspace
   is open gains or loses the section when the workspace next reads its access (opening Review, refreshing
   reviews or the version), without reloading the page. Without the capability there is no member section and
   no member request.
5. With a hosted source on a platform that keeps metamodel sets, Administration lists the sets the model's
   workspace published: for each, the metamodels the platform loaded from it with their language versions,
   the address its documents are under, the number of documents and the time it was published, with a mark
   on the set the open version is pinned to. A member the platform lets publish chooses the Turtle files of
   one metamodel in one version, as an authoring tool exported them. Before anything is sent the workspace
   reads the files as the kernel reads an uploaded metamodel and shows the metamodels they declare, the
   address of the set, and each file with the address its document is answered at. It says what stands in
   the way: more files or bytes than the platform takes, a file name the platform does not take, a file that
   is empty, is not UTF-8 text, is not read as Turtle, holds a model or names no document, two files of one
   name or of one address, files that declare no metamodel, documents that are not under one address, and a
   document outside the workspace's address. A choice over the limits is told and not loaded. The workspace
   says that anyone who has a document's address can read the document there without signing in, and that a
   published set cannot be changed or removed on the screen. The member confirms this for the chosen files
   before **Publish** is offered, and another choice asks again. The files are sent as they are. The platform
   decides: a refusal is told with the platform's reason as text, the same set again is told as already
   published, and an address that holds other documents keeps them. The workspace accepts the stored set
   only when it holds the documents that were sent, by IRI and SHA-256, and reads the list again after a
   publication and after any refusal that is not about the documents. Publishing a set changes no model. An
   account the platform does not let publish sees the list and is told so. Without the capability there is
   no section and no request for the sets.
6. With a hosted source, a member the platform lets adopt puts the open model on a set its workspace
   published. The model is complete and on the bundled metamodel, at the current version of its branch, with
   no draft and no edit in progress, in a session of the platform's own sign-in that the host has not
   narrowed. Beside each listed set, **Adopt** opens a draft of that version on the set. The workspace reads
   the set's documents through the member's session, accepts them only when they are the set's pin, and
   declares every metamodel of the set in the draft as its first change, which is no step to undo. Before
   **Adopt** is used the section says what adopting does; afterwards it says what follows, and marks the set
   the open draft adopts. Nothing is sent until the draft is submitted. Review changes says, above its
   actions, that the draft adopts the set. The submitted change names the set, and the platform checks the
   model against it. A review of an adoption says that the change puts the model on the set, and that until
   it is published the terms of the set are shown by their addresses. Both name the set by its address where
   the workspace's list gives it. The model is on the set once the change is published: the new version is
   pinned to the set, the section marks the set, and no other set is offered for that model. The draft of an
   adoption ends with the version that replaces it. Discarding it opens the version as published; submitting
   it does too, with the submitted review shown over that version; a change published at once opens the new
   version. Where that version does not open, or the draft was edited in the meantime, the draft stays open.
   A draft kept for recovery is offered again when the same set is adopted on the same version. When the
   platform no longer lets the account adopt, or no longer has the set for it, the section says which, and
   the workspace reads the account's access and the list again. Any other failure keeps the open model and
   is told with its reason as text. An account the platform does not let adopt sees no **Adopt** and makes
   no request for a set's documents.

### Requirement 15: Accessibility and languages

#### Acceptance Criteria

1. WCAG 2.2 AA. Everything works from the keyboard. The grid follows the ARIA grid pattern with one Tab stop,
   including in selection mode. Jump to exposes its result count and no-match status without moving focus.
   Anything shown only as a graph or chart is also available as a table. Phase A checks keyboard navigation
   and accessibility-tree output. Native screen-reader qualification for both widgets is in the accessibility
   backlog by owner decision.
2. UI text is English first and translatable. Model labels are shown in the chosen language, with fallback.
3. Dates and numbers follow the locale.

### Requirement 16: Security and privacy

#### Acceptance Criteria

1. Model content is untrusted:
   - no markup from the model is rendered;
   - links are only `http(s)` and `mailto`;
   - pictures follow the host's policy.
2. The workspace uses the host's bearer provider or the platform's same-origin hosted session. Each hosted
   write obtains a current CSRF token. The workspace stores neither bearer nor CSRF tokens, and a hosted
   session change cannot transfer an open draft to another account.
3. Personal data, such as subscribers' e-mail addresses, is shown and written only as the host's privacy settings
   allow. Fact-sheet and review previews use the contact visibility setting. The host applies access rules
   to the source's underlying RDF.
