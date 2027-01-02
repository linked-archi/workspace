# linked-archi-workspace

An enterprise architecture workspace for [Linked.Archi](https://meta.linked.archi/) models. It has an inventory,
element pages, reports and diagrams over the same RDF data that [la-gram](https://github.com/linked-archi/la-gram)
edits, and uses the metamodel that the model declares.

The intended product:

- **Familiar to LeanIX users.** Home, Inventory, Reports, Diagrams and Administration; a search that jumps straight
  to a fact sheet; a fact-sheet page with its sections, relations, subscriptions, comments, to-dos and resources.
- **Driven by the metamodel.** Types, fields, sections, permitted relationships, lifecycle, colours and glyphs
  come from the loaded Linked.Archi assets. Concept and category names use the ontology's and taxonomy's
  language-tagged labels. This applies to any chosen metamodel. ArchiMate 4.0 is the bundled default, matching
  la-gram. Opened models retain their declared metamodels.
- **RDF-first.** The model lives in an RDF store. Every edit is a change set of added and removed triples, written
  the way la-gram writes them, through the shared [`@linked.archi/kernel`](https://github.com/linked-archi/kernel).
- **Embeddable.** A custom element, `<la-workspace>`, puts it in an in-house page with no Vue and no build step. The
  same source builds a standalone site. It has no backend of its own. It can open local RDF files or connect to a
  configured Linked.Archi platform model. A host can show its own name and mark in the top bar, and add screens
  of its own to it, filled with the host's markup in the host's styles
  ([embedding](docs/embedding.md#a-screen-of-the-hosts-own)). A host that signs people in can add **Sign out**
  to the top bar ([embedding](docs/embedding.md#signing-out)). On a host with more than one model, the model's name
  in the top bar can open a list of the models ([embedding](docs/embedding.md#the-list-of-models)).

## Status

**Platform editing supports hosted sign-in (W05).** Select a branch, submit a draft to Review, and
choose its title in **Review → Review to inspect**. Editors see their submissions and curators can also see other editors’ proposals on the selected branch.
Each proposal names its origin and its author: **You** for your own, another member by name, and a program by
its name. A member without a name is shown as **Member** with the last four characters of the account's id.
Home lists the branch's proposals waiting for review, your own with their state, the latest published
and your draft, each opening in Review. Home also lists
the fact sheets you subscribe to, where a subscriber in the model has the address you signed in with.
The mark with your initials in the top bar opens your name, your address and **Settings**. There you set the name
that the other members see, the model that opens first, and how dates and numbers are written. The platform keeps
these settings, so they are the same in every browser ([embedding](docs/embedding.md#the-account-and-its-settings)).
The browser keeps your draft until you sign out, so it is offered again after the page is loaded again, also on
a newer version of the branch ([embedding](docs/embedding.md#hosted-sign-in)).
Where the host gives the models' addresses, the model's name in the top bar opens a list of the models you can
read, by workspace, and choosing one opens it.
A fact sheet's **History** lists the branch's versions that changed the element or its relationships, newest
first: when each was published, who proposed it and from where, and which fields and relationships it changed.
A version whose changes the platform did not record, such as one published before it recorded them, is not
listed, and History says so.
Review shows changed fields with old and new values,
relationship endpoints, and named changes to diagram shapes and connections. Select **Compare diagram**
on a changed view to see the reviewed versions side by side at the same scale. **Compare view** lists
each version’s members for catalogs and matrices. The **RDF statements** disclosure gives the underlying
changes. Local drafts use the same presentation. A curator can publish the reviewed RDF, and another
session can refresh to its version. The hosted source uses the platform's same-origin session and permissions. The host
serves the version's pinned assets. A version pinned to an extension of the metamodel that the platform stores
opens with that extension: the workspace reads its documents for that version from the platform, checks them
against the version's pin, and shows the extension's types and fields like any others. A version pinned to the
bundled metamodels of an earlier kernel release opens on the host's own where the host says it reads them so. Graph-scoped versions
with visible model metadata open for read-only inspection. **Administration** is for the workspace that the open
model belongs to, and its title names that workspace. Under **Administration → Review policy**, a workspace administrator can require a second
reviewer, allow curators to publish their own reviewed changes, or make review optional. With optional
review, inspect your draft and choose **Submit to branch** to publish your validated changes yourself.
Choose **Submit for review** to leave them pending for a curator. Review can also stage a hosted merge
resolution from server-provided branch choices. Under **Administration → Models**, a workspace administrator sees
the workspace's models and adds one, where the platform offers it: from a file, or an empty model in a language
of the installation or of a published metamodel set. The file is read in the browser first, and the form shows its
name, its language and what it contains before anything is sent. The administrator also turns editing on for a model that
an operator imported, and removes a model, which hides it from everybody. **Rename** on Home gives the open model another
name, as a change in the draft. Under **Administration → Members and access**, a workspace
administrator sees each member's role, access to each model, verified e-mail address and last sign-in. The
administrator invites an address or adds an account, changes a role or the access to a model (none, read, or
read and change) or to all of its models at once, and removes a member. An invitation's link is shown once, to copy and send; pending
invitations can be revoked. A change applies to the member's next request. Under **Administration →
Service principals**, the administrator gives a program its own key to the platform's API for the
workspace: a service principal has a name, a role (viewer, analyst or editor) and access to each model,
none until granted. A program with an editor's key proposes changes for review and never publishes them.
A key lasts 30, 90 or 365 days and is shown once, to copy; the list shows each key's last four characters,
its expiry and its last use. Two keys can be in force at once, to move a program to a new key, and a key
or a whole service principal can be revoked. Under **Administration →
Metamodel sets**, the administrator sees the metamodel sets the workspace published on the platform and
publishes a generated one: the Turtle files of one metamodel in one version, shown with the address each
document is answered at before they are sent. Anyone who has a document's address can read it there, which
the administrator confirms first. Files for an address that holds a set are its next revision, which keeps
what the latest one defines. **New extension** opens the Metamodel Studio in the page, to make an extension of
a language of the installation that the open model declares; **Edit next revision**, beside the latest
revision of a set, opens that set there from the documents the platform keeps. The Studio sends nothing: the
documents it hands over are shown and published as chosen files are. What is made there is kept while another
screen is open, until its documents are published, it is discarded or the page is closed. Beside the latest
revision of a set, **Adopt** opens a draft of the open model
on it. Submitted under Review changes and published, the change puts the model on the set, and every later
version of the branch is read and checked with it. A model on a set moves to another revision of it with
**Use this revision**: the draft changes nothing but the revision, and Review says what the move changes in
the forms. **Check with this platform's kernel** loads each set, one at a time, as the platform does to read a
version pinned to it, and says of each whether it loads with the kernel the platform runs now, and why not: a
newer kernel may not load a set an earlier one loaded. **New branch** starts a branch at the open version. For a model the platform has bound to Git,
Review shows the branch's published and working branches in Git, with **Publish to Git** and **Submit Git
changes for review** for a change made in a modeller. In **Reports**, the members who can open the whole
model find its **Shared reports**: an editor shares a saved definition with **Share report**, and its author
or a curator removes it. Each says who shared it, by name. In **Inventory**, the platform keeps the **Searches**
for the model. Every member who can open the whole model keeps searches of their own. An analyst, an editor, a
curator or an administrator shares one with the other members, and a curator or an administrator also changes,
stops sharing or removes a search that another member shared.
[Platform source setup](docs/embedding.md#platform-source)

Build the Workspace, then run `make qualify-workspace-oidc WORKSPACE_CHECKOUT=../linked-archi-workspace`
in the sibling platform checkout to exercise hosted sign-in, review and publication on Git and RDF4J.
The bearer-host check remains available via `npm run test:platform` after building the platform JAR
and providing the la-gram-git CLI with its assets. Both qualifications use Java 25 and Docker.

**Local RDF editing and bidirectional la-gram handoff work.** The standalone demo opens the canonical
ArchiMate 4.0 shop model. Inventory, element fields, permitted relationships, validation, changes, undo/redo,
recovery, model questions and view membership use the installed kernel. Saves retain the complete RDF model,
including unshown data and geometry. The element page uses SHACL sections, field order and RDF labels. It previews
relationship conflicts before a type change. Review shows changes by element, recorded edit origins and current
SHACL findings from the kernel's browser validation worker. Browser tests exchange RDF after property,
relationship, type and deletion edits.

The fact-sheet header shows the loaded type notation and the RDF definition in the workspace's language.
It offers a language choice when the element has multiple authored name languages, including an untagged
name when present. The header shows subtype context and populated lifecycle, status and tag fields from
the loaded shapes. Tag group labels distinguish tags with the same name.
The **Lifecycle** region shows the element's ordered stages, recorded start or end dates and current stage
when the chosen metamodel supplies them. Dates update when you edit the authored phase forms.
**Subscriptions** shows the people, subscription types and roles declared by the loaded shapes. The host can
opt into read-only contact display. Saving preserves existing contact assertions in the shared RDF.
Its context rail lists recorded RDF sources, containing views and the element IRI. **Views** opens a specific
diagram, catalog or matrix, **Validation** links current findings to matching fields, and **RDF** shows the
element's Turtle. **History** lists what each version changed in the element, where the source keeps versions,
as a hosted platform does. **Comments**, **To-dos**, **Resources**, and **History** with any other source, say
that the source does not provide them. Switching details keeps unapplied field input. **Relationships** groups related elements by
type and direction. Choose a relationship first to find an eligible target or create one in the same edit.
Edit shaped relationship attributes and move hierarchy relationships to an eligible parent. **Graph** explores
the draft's one-to-five-hop neighbourhood, with a navigable table. Validation and Review refresh their findings
for the current draft.

Local saves establish a new recovery base for subsequent edits. Named sources have separate recovery scopes.
The toolbar defaults to the opened RDF format. JSON-LD export requires a model without triple terms.
SHACL fields offer authored choices, class-filtered references, typed literals and nested forms for owned
resources. Shared nested values and RDF triple terms can be inspected as RDF.

The Inventory Type facet groups classes using the loaded taxonomy. Selecting a class includes elements of its
subclasses, even when the taxonomy places a subtype in another group. Each count is a distinct element count.
Use **Add filter…** beside search to find a type, relationship or SHACL field. Search relationship targets
by their labels or IRIs. Select a filter chip to revise it, or use its remove button. **Clear all filters**
restores the full result set. The rail keeps frequently used facets and opens from **Filters** on narrow screens.
A search that you keep restores the field conditions, and the **Searches** button shows **Modified** when the
filters or the columns have changed since.
The virtual grid supports keyboard navigation. The Columns chooser adds fields from the current result types'
SHACL shapes and supports sorting, width, order and one frozen column. In **Spreadsheet**, **Export CSV**
and **Export Excel** use the filtered rows, sort and visible columns. Identity exports use the full IRI.
Type groups, field labels and cell values
come from the loaded RDF. Double-click a property cell or press F2 on a supported
cell to edit the draft with its SHACL controls. Choose **Select rows**, select two or more results and open
**Bulk edit…** to set a property with compatible SHACL controls across the selection. A language-tagged value
preserves the other translations. When the selected rows share a keyword field with named choices, **Add tag**
appends an RDF tag while preserving existing values. **Archive** sets the record's archive flag when the
metamodel exposes a compatible single-valued boolean `oslc:archived` field or a declared subproperty. Preview
the before and after values, then apply the whole batch as one undoable draft edit. The archived records,
relationships and diagram placements remain available. [OSLC archived resources](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/core-vocab.html#archived)

For a local spreadsheet edit, keep the **Identity** column in the export, or name it **IRI**, and choose
**Spreadsheet → Import…** in Inventory. Import a single-worksheet XLSX file, or a UTF-8 CSV file with commas,
semicolons or tabs between the cells. In Excel, choose **CSV UTF-8** when you save. Use the
loaded metamodel's field labels or property IRIs as headings. Enter scalar literal values and replace
Excel formulas with their values. Blank cells keep existing values. The **Type** column is a reference.
Preview the before and after values and the SHACL findings, then apply the whole file as one undoable draft
edit. Use **Save RDF** when the draft is ready to open in la-gram.

In Inventory, select rows and choose **Create view…**, or run a model question and choose **Render as new
view**. Give the view a name and choose Diagram, Catalog or Matrix. The viewpoint picker uses the loaded
metamodel. The new view is one undoable edit and opens under Diagrams. Save the RDF to open the same view,
members and diagram geometry in la-gram.

To view a diagram made in la-gram, open its saved RDF file in the workspace, go to **Diagrams** and choose the
view. The read-only canvas shows the saved layout and the loaded metamodel's notation. Use **Fit**, **1:1**
and the zoom buttons, or focus the drawing and use `+`, `−`, `0`, `1` and the arrow keys. Drag to pan.
The **View contents** table opens related fact sheets.

On a writable draft, choose **Edit in la-gram** to open the selected diagram, catalog or matrix in la-gram
inside the workspace. The session includes unsaved RDF edits and the exact loaded metamodel documents.
Use la-gram's editing tools and history, then choose **Apply & close** to add one undoable workspace edit.
**Cancel** discards the session. Use **Save RDF** to write the workspace draft to a file. If the workspace
draft changed while you were editing, use **File → Download session RDF…** to keep the staged work.

In **Reports**, run a model question and follow a result's element or view IRI to its fact sheet or saved view.
**Download CSV** exports the result table when the host allows exports.
**Download SVG** and **Download PNG** export the displayed map, table, or plot with the model
and version shown on the image. The downloads use the current result and its filters.
Use **Saved reports** to name and reopen a definition for the model. It restores the question,
parameters and display choice, or the supplemental report's filter or axes. Choose **Run report**
after opening a saved question. The current draft supplies the result. A definition opens when its
question, fields and selections are still in the open model, and says so when the metamodel has changed
since it was saved. With a model the platform hosts, **Share report** adds a saved definition to the model's
**Shared reports**, where the other members who can open the model open it under the same rule.

To try the capability map, open [the Acme capabilities RDF file](tests/fixtures/capability-report.ttl).
Choose the loaded question **What realizes each capability?** and select **Run report**. The map groups
capabilities using their recorded hierarchy and links both capabilities and supporting elements to fact sheets.
Choose **Show as a table** for the same answer. Reports read the current draft, including changes made since
the last save.

To try the application dependency matrix, open the Acme dependencies RDF file and run
**Which applications depend on which?** in **Reports**. Providers are rows and consumers are columns.
Cells list the direct and service-mediated dependencies, with links to the services' fact sheets. Use
**Show as a table** or **Download CSV** to inspect the same answer. [Acme dependencies RDF](tests/fixtures/dependency-matrix.ttl)

In a profile that includes **Which flows involve application interfaces?**, run it in **Reports**.
The directed rows show each named relationship between the source and target. Local endpoints open their
fact sheets. **Show as a table** and **Download CSV** expose the authored bindings. Both bundled
ArchiMate 4.0 and 3.2 profiles supply the question. [Acme interface flows RDF](tests/fixtures/interface-flow.ttl)

Open **Reports → Data quality** to see SHACL findings for the current draft. Filter by severity,
follow an element to its fact-sheet **Validation** tab, or download the same rows as CSV when the host
enables export. Run validation again when the draft changes. The report applies the host's contact privacy setting.

**Reports → Lifecycle roadmap** appears when the loaded metamodel supplies applicable dated phase
fields. It plots the same phase records as the fact sheet on a shared calendar scale. Select an element
to inspect its phases. **Show as a table** and **Download CSV** include the recorded date values and
the element and phase IRIs.

**Reports → Portfolio** appears when the loaded profile supplies two numeric fields on a common
element type. Select the horizontal and vertical properties. The plot uses elements with one finite
recorded value for each property. The linked table shows the RDF values and element IRIs, and
**Download CSV** exports those rows with the usual spreadsheet escaping.

The Relation facet filters by outgoing relationship to an element or an instance of a type.
The Lifecycle stage facet appears when the loaded shapes declare the current stage and the model supplies values.
The **Tags** facet appears when applicable shapes declare a keyword property and model elements link to named
tags. The workspace reads group and tag labels from RDF and shows elements matching any selected tag.
The **Status** facet appears when an applicable shape exposes `adms:status` or a declared subproperty and model
elements link to named workflow statuses. It shows the status of the element record with labels from RDF.
An organisation can use the ADMS property in a Studio-authored field. [ADMS status](https://www.w3.org/TR/vocab-adms/#adms-status)
The **Source** facet appears when model RDF identifies origins for elements or their current values. It shows the
source names recorded in RDF and counts each matching element once per source.
After validation, use **Elements with findings** to show elements with any finding or narrow the inventory by
SHACL severity. Use **Searches** to keep the filters under a name, including tag, status, source and severity
choices, along with the columns and the sort. **Save as…** keeps a new search, **Save** changes the open one,
and **Close search** shows every element again. For a local file, the searches stay in the browser and nobody
else sees them. On a hosted platform, the platform keeps them for the model: a search is yours alone until you
**Share** it with everybody who reads the model. There you also mark favourites, which **Jump to** lists,
choose the search that Inventory opens with, and use **Copy address** to send a search to somebody. When two
people change one search, the second **Save** is refused and says so. Inventory names the filters that nothing
in the model matches, for example a type that the model no longer has.
The form behind **Save as…** also has **Save as catalog**, which adds an RDF catalog of the current matching
elements to the draft. la-gram can open it from the saved model.
The browser benchmark exercises scrolling and filtering on 10,000 elements, including elements outside
diagrams. Open time includes preparing the local kernel's query store.
Use Tab to enter the inventory grid and the arrow keys to move within it. In selection mode, press Up Arrow
from the first row's checkbox to reach **Select all results**, then press Space to toggle selection.
The top bar's Jump to searches labels in any language, alternate labels and identifiers. The dialog exposes
the result count or no-match message while focus stays in the search field. Escape returns focus to the opener.
**Administration** shows the model's declared metamodels, their versions, load status and asset digests.
If required assets are missing, the model opens for inspection and the workspace offers the original RDF file.

The local browser suite covers an extension authored in Studio alongside the pinned ArchiMate 4.0 base.
E1/A still requires scroll qualification and verification on the shared kernel release.
Staged la-gram editing and reports use the local RDF draft. Shared API/Git persistence and live collaboration
remain open.

The decisions behind the repository are in `docs/decisions.md` in the `linked-archi-platform` checkout.

| Decision | Says |
|---|---|
| PD-02 | the workspace's scope |
| PD-03 | the clean-room rule |
| PD-13 | the workspace is a separate, embeddable app |
| PD-14 | the shared kernel |
| PD-16 | one metamodel authoring engine, from the Metamodel Studio |
| PD-17 | Chosen metamodel, fixed screens, ArchiMate 4.0 bundled default; two-tool gates |
| PD-19 | la-gram's preview and editing packages come from la-gram's releases, under its version |
| PD-21 | Administration edits extensions in the Metamodel Studio's own page |
| PD-22 | the workspace may take a later kernel than la-gram's packages name, through an npm override, and makes no npm release until la-gram releases them on it |

| To read | Where |
|---|---|
| How a host embeds it | [`docs/embedding.md`](docs/embedding.md) |
| How to work on it | [`AGENTS.md`](AGENTS.md) |

## Develop

Use Node 22.12+ on the 22.x line, or Node 24+.

```sh
npm ci               # install the locked dependencies
npm run dev          # the standalone site on http://127.0.0.1:5176/, with the local ArchiMate 4.0 RDF demo
npm run typecheck
npm test             # unit tests (Vitest, jsdom)
npm run build        # element bundle, Vue plugin, type declarations, standalone site
npm run test:interop # after both builds: workspace → la-gram → workspace RDF handoff
npm run test:host    # after a build: the plain HTML host page in Chromium, under a strict CSP
node scripts/benchmark-local.mjs # after a build: 10,000-element browser benchmark
```

`npm run serve:host` serves the host test page at http://127.0.0.1:5186/host-test/, to look at by hand. How to embed
the workspace in a page or a Vue application: [docs/embedding.md](docs/embedding.md).

[GitHub CI](.github/workflows/ci.yml) runs the locked install, builds, unit tests and Chromium host checks
on pull requests and pushes to `main`. The `workspace-builds` artifact holds `dist/` and `dist-site/` for one week.
Release tags run the same checks, stage a checksummed npm archive for maintainer approval and draft the release on
GitHub. [`CHANGELOG.md`](CHANGELOG.md) says what changed.
See [Releasing Workspace](RELEASING.md) for the setup, approval and registry checks.

For `npm run test:interop`, set `LA_GRAM_DIST` to the extracted web build of the la-gram release whose
canvas and session the workspace pins. Set `LA_STUDIO_ENGINE` to `node_modules/@linked.archi/metamodel-studio`,
the installed package of the Metamodel Studio release the workspace pins (0.3.4 on this baseline). If it is not
set, the check uses the `metamodel-studio` checkout beside this one, at whatever commit that checkout is on. To
include browser authoring, build a Studio checkout at that release's tag (`v0.3.4`) and set `LA_STUDIO_DIR` to
it. The check serves the checkout's `dist/site` through its `scripts/page.js`, compares the page's export with
the engine's output, and loads the exported assets into both tools. The engine has to be the same release as
the page. From 0.3.4, `@linked.archi/metamodel-engine` has the studio's version, so that package at the same
version works too. Its earlier versions do not match by number: 0.1.0 writes the documents as Metamodel Studio
0.3.1 does, so its shapes document differs from the one a 0.3.4 page exports.

## Licence

linked-archi-workspace is licensed under the [Apache License, Version 2.0](LICENSE) (platform decision PD-04);
see [NOTICE](NOTICE).

Each build holds `third-party-licences.txt`, which lists the npm packages in it with their licences. If a new
dependency ships no licence text, the build stops. Put the text into `third-party/`, and name the file in
`scripts/third-party-licences.ts`.
