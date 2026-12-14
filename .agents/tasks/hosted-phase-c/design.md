# Design

## Qualifying what already works

A hosted session opens the complete version into the same editor session a local file gets, and every
screen asks only whether the session can write. Creating a view, the staged la-gram editor and the
spreadsheet import therefore change the hosted draft as they change a local one, and **Submit for review**
sends the draft's added and removed quads as one change set. The platform accepts quads in the model's four
declared graphs, which is where a new view and an imported value go.

So this part is evidence, in the browser runs that already sign in through OIDC on Git and RDF4J:

- `scripts/view-creation-checks.mjs`, `scripts/spreadsheet-import-checks.mjs` and
  `scripts/report-version-checks.mjs` in the workspace hold the steps on the workspace's own screens, as
  `scripts/review-diagram-checks.mjs` does for the diagram move. The platform's runs load them from the
  workspace checkout, so the steps are written once. The workspace's own platform suite
  (`npm run test:platform`) takes the same steps, so a change to a screen that breaks them shows there first.
- The packaged delivery run (`scripts/verify-hosted-workspace-delivery.mjs` in the platform) adds both to
  the review it already submits: the curator sees the import's values and the new view among the changes,
  publishes, and the published TriG is the reviewed candidate byte for byte. A viewer who refreshes sees
  the imported names and opens the new diagram with the placements the editor had.
- Reports, in the same two runs: a session that still has the seed open answers two model questions from the
  seed after the head has moved, and keeps one as a private definition. After its refresh the same
  definition answers from the published version. The questions are chosen so that the answer has to change:
  the seed shows Hosting and Shop server in no view, and the new diagram shows both.
- The two-tool run (`scripts/verify-hosted-two-tool.mjs`) has the workspace create a diagram beside its
  rename. After the merge and the delivery to Git, the released la-gram pulls the publication: its RDF
  already has to equal the published quads, and it now also opens the new view and draws each shape where
  the workspace's preview draws it.

A step that fails is a finding of its own, recorded in the [tasks](tasks.md) and fixed where it belongs.

## Shared report definitions

Decision confirmed on 2026-12-11: the platform keeps shared definitions per model now, and does not wait
for the catalog (plan milestone 4), to whose contract report definitions are held later.

A definition is a small record: a name, the digest of the loaded asset set, and either a question with its
parameters and display choice or a supplemental report's settings (`src/stores/saved-reports.ts`). The
private list keeps it in the browser, per source and model; on the hosted page that list lasts until the
page closes, because a hosted session names no source to key a browser store by. The shared list is the
platform's.

**Platform.** One table of definitions per model, and three routes beside the model's other routes
(`…/models/{modelId}/report-definitions`): list, add, remove. The platform checks a record's size and shape
(a name of 1 to 120 characters, the asset digest, a JSON object with a `kind`, at most 16 KiB, at most 200
definitions for a model, one name once whatever its case) and otherwise does not interpret it.

- Read: an account that reads the whole model. A graph-scoped account has no reports in the workspace
  either.
- Add: an editor, a curator or an administrator. Remove: the author while still one of those, and any
  definition for a curator or an administrator.
- The list has a revision. A change names the revision it was prepared against in `If-Match` and gets the
  list as it is afterwards; a stale revision is refused, as for members.
- The model's editing access says whether the account can add and whether it manages other accounts'
  definitions (`reportDefinitions`), and is absent for an account that cannot read the list. The workspace
  offers the shared list only then.
- A definition is not changed in place. Changing one is removing it and sharing the settings again, as
  for a private definition.
- Each change is audited with the model, the definition and its name. No results are stored: a run is
  reproducible from the definition, the version and the asset pin, which the exported image carries.

The rule is by workspace role, not by write access to the model: sharing a definition changes no graph.
An analyst reads the list and cannot add to it, as the rule above says. To decide if analysts ask for it:
let an analyst share.

**Workspace** (Req 12.15, WD-72). Reports shows **Shared reports** under the private list: the model's
shared definitions with **Open shared report** and, where the account may, **Remove shared report**, which
asks a second step (**Remove for all members**). A selected private definition gets **Share report**, which
adds it to the shared list under its name. A shared definition restores its controls under the same rule as
a private one: the loaded asset digest matches and its question, selections and properties still apply. It
runs on the version and draft that are open, so a member who opens an earlier version runs it against that
pinned version. A record whose kind or settings this workspace does not read is listed and cannot be
opened. The list says whether the account itself shared a definition, and when; it does not name another
author, since the member list is for administrators.

The store holds the platform's list and nothing else. Reading the list reads the account's access with it.
A list that changed since it was read is read again and the change repeated once, because a definition is
never changed in place: adding one, or removing one by its identifier, means the same whatever else was
shared meanwhile. Any other refusal is said by its cause, with the list and the access read again.

Found on 2026-12-11, not started: the rule of a private definition ties a shared one to the digest of the
loaded asset set. When a model adopts another asset set (part 3), the definitions made before open only on
the versions pinned to the earlier set. To decide with part 3: whether a definition may open when the
digest differs and its question, selections and properties still apply.

## Extension of the metamodel

What exists:

- The authoring engine (`@linked.archi/metamodel-engine` 0.1.0): a project, `generate` to the documents
  of an asset set, `importTurtle` back to a project, `lint`. An extension project pins its base metamodel
  and generates only its additions (A3).
- The platform's codec opens a version with an asset bundle: the bundled set, or an extension bundle, a
  sealed directory with an index of documents (IRI, path, SHA-256). The bundle's digest covers its
  identifier, the bundled set's digest, the index and each document. The operator names the directory; the
  import of a model that declares the extension validates against it.
- A version's manifest carries the pin (`assetBundle`: identifier and SHA-256).

What is missing, in the order to build it:

1. **Open a model on a stored extension.** The hosted page serves one asset set, the bundled one, and the
   workspace's platform asset source accepts no other pin. Serve an extension bundle's index and documents
   by its digest, and have the asset source check the index against the pin and answer the kernel's
   requests for those document IRIs. With an operator-provisioned bundle this already gives the exit's
   second half in the workspace: the field of an extension appears, and edits validate against it.
2. **Publish a set from Administration.** A route that takes the engine's generated documents, loads them
   through the kernel in the codec (PD-16: the kernel is the contract), stores them as an immutable bundle
   and returns its pin. Then a model adopts a pin: a new version of the model, validated against the new
   set, reviewed like any change.
3. **The authoring screens** (W08): types and fields of an extension, then tag groups and subscription
   roles, on the engine, in Administration.

Found on 2026-12-10: the sealed bundle directory is one per installation
(`linked-archi.models.bundle-directory`), not one per tenant, and the bundled set's paths on the hosted page
need no session because that set is public.

### Decisions

Decisions confirmed on 2026-12-11:

- **The IRIs of a workspace's extension** are under the platform's own host, one namespace per tenant,
  workspace, extension and version: `https://<platform host>/meta/<tenant>/<workspace>/<extension>/<version>/`.
  The installation that stores a set then also answers at its IRIs, as PD-16 says. The path words can
  still change until the first set is published. A namespace an organisation supplies cannot be served by
  the platform; it can follow once documents reach la-gram another way.
- **Who can read the documents:** anyone, by IRI, as PD-16 is worded, with no listing. Administration says
  so before a set is published. An extension's documents hold type and field names, not model content.
- **Where the platform keeps them:** its database is the record, immutable per digest, written with the
  audit entry in one transaction and covered by the same backup. The directory the codec reads is rebuilt
  from it and checked against the digests.
- **Publishing and adopting:** an administrator publishes a set, which changes no model. Adopting it on a
  model is a change to the model, submitted and published under the workspace's review policy.

### To decide: what `<version>` in the namespace stands for

Found on 2026-12-11. The engine derives every namespace of a set from one base IRI: the manifest
(`…metamodel#`), the concepts (`…onto#`), the shapes, the taxonomy and the notation. A type or a field is
the concepts namespace and its name. Each document also carries a version IRI made from the documents'
version (`…onto/1.0.0#`), and the manifest states the language version a model conforms to. The bundled
languages are named the same way: a model's ArchiMate 4.0 terms are `…/archimate4/onto#…` whatever the
version of the documents, which their version IRI carries (`…/archimate4/onto/4.0#`).

So the two readings of `<version>` differ in what adopting a set does to a model:

- **Each published revision.** The base IRI changes with every publication, and with it the IRI of every
  type and field. A model that adopts a revision has each use rewritten: the type of every element of an
  extension type, every statement of an extension field, and the declaration. The review of an adoption
  then shows a change on every such element; a branch still on the earlier IRIs merges into a mix of both;
  and the rewrite is new work in the kernel, which is a change in another repository.
- **The extension's language version** (recommended), as `archimate4` carries its own. Revisions within
  it share the namespace. Adopting one is a new pin on the model's version, and the declaration the first
  time; no element changes. A revision adds, relabels and adjusts; removing or renaming a type or field
  a model may use is the author's breaking change, made as a new language version, which the publication
  check can hold a set to. The platform answers the namespace's document IRIs with the latest revision
  and each revision at its version IRI. The hosted workspace and the codec load exactly the pinned
  digest; la-gram, reading by IRI, sees the latest revision, so a model edited there before it adopts
  that revision is validated on the server against its own pin.

Not waiting for the answer: opening a model on a stored bundle (step 1), the database store, the
publication checks, serving at the IRIs, and adoption as a new pin. Waiting: whether a second revision may
be published into an existing namespace, and any rewrite of terms.

### Step 1: open a model on a stored extension

Built on 2026-12-11. The pin of a version is checked by the tool that opens it (Req 2.3), so the platform
hands over what the pin was computed from and the workspace recomputes it.

- **Platform.** Two routes beside the version's manifest and RDF, with the same authorization as those
  (an account that reads any graph of the model: a read-only projection needs the metamodel as well):
  `…/versions/{versionId}/asset-bundle` answers the sealed index of the bundle the version pins, byte
  for byte, and `…/asset-bundle/documents/{sha256}` the document the index lists with that SHA-256. A
  document is asked for by its digest and not by its path: no path from a request reaches the file
  system, and the database of step 2 keeps documents by digest. The index and the documents come from the
  bundle directory under the codec's rules (plain files inside the directory, no links, the size limits).
  The index is sent only when it is one the codec would read, and a document only while it has the
  SHA-256 the index gives it. A version on the bundled set alone has no such bundle: 404, as for a version
  the account cannot read and for a digest the index does not list. A bundle that is missing or no longer
  what its index says answers 503 and is logged. Naming the bundle through the version keeps the rule to
  "who reads the version reads its metamodel", with no second way to ask for a bundle by name. The
  platform does not recompute the pin: the digest of the bundled set is the codec's, which computes the
  pin each time it opens the bundle for a version and refuses one that is not the pin it was given.
- **Workspace.** The platform asset source computes the digest of the page's bundled set as today. Equal
  to the pin: the bundled set. Otherwise it asks the open source for the version's bundle, checks each
  index entry as the codec does (an `http(s)` document IRI, a Turtle-family path, a SHA-256; none repeated,
  none shadowing a bundled document), recomputes the bundle's digest from its identifier, the bundled
  set's digest, the index bytes and the entries, and refuses a bundle that is not the pin. It then answers
  the kernel's requests for those document IRIs with the documents, each checked against its SHA-256 and
  the size limits, and every other request from the bundled set; nothing is fetched from the network for
  an IRI neither has. The platform source names a reader for the bundle only with the platform's own
  session, since only the hosted platform has the routes. A host that supplies a bearer token keeps the
  refusal of a pin that is not the page's set.

Found by the first hosted run on 2026-12-11: the fixture's element has the extension's type beside its
ArchiMate type, and Review named it by whichever type came first, with the extension's field under its
IRI. Review now names a concept by its most specific type, as the inventory does (WD-74).

### Step 2: publish a set and adopt it

Written on 2026-12-11, before the work. What the code holds today:

- A version carries its own pin. A candidate takes the pin of the version it is based on, and a published
  version the pin of the head it replaces: nothing gives a model another pin after its import.
- The codec refuses an edit, and a merge, whose declared metamodels differ from the base's. Adopting an
  extension for the first time adds a declaration, so it is not an edit as the codec knows one.
- The codec reads a bundle from one directory: `<id>.json` and the paths its index lists, relative to that
  directory. Two sets in it must not use the same path.
- The engine gives each generated document a kind (manifest, concepts, shapes, taxonomy, notation) and a
  file name, and the identifiers the index needs: the manifest's IRI and one namespace for each other
  document.
- The platform has no setting for its public origin. The kernel dereferences an IRI with
  `Accept: text/turtle` and a conditional request, from a page of any origin.

The work, in the order to build it. The first two parts change the platform alone and no model. The
platform's side of 2a and 2b was built on 2026-12-11 and is described here as built; the platform's hosted
guide has the operator's view (`docs/hosted-foundation.md`, "Publish a metamodel set for a workspace").

**2a. Publish and store.** `POST …/workspaces/{workspaceId}/asset-bundles`, for an administrator of the
workspace, with the documents of one generated set: for each its IRI, its file name and its Turtle. The
request states that the documents will be read openly (`"public": true`), so no client publishes without
having said so; Administration says it in words before it sends that. The role is checked before the
request is read.

- The platform accepts a set only under its own address: every IRI is
  `<origin>/meta/<tenant>/<workspace>/<extension>/<version>/<document>` with an optional fragment, all with
  the same extension and version. `<origin>` is a new setting of the installation, its public origin,
  `linked-archi.web.public-origin` (to confirm: the key); without it, the codec and the codec's bundle
  directory there is no publication, and the routes say so (`publish: false`, 503).
  A namespace that already has a set is refused (409 `asset_namespace_taken`). That is the strict reading,
  right under both answers to the question above, and to be relaxed if revisions share a namespace.
- The segments, to confirm with the namespace: `<extension>` is 1 to 63 lower-case letters, digits and
  hyphens; `<version>` up to 32 and `<document>` up to 128 letters, digits, dots, underscores and hyphens.
  A document's address is its IRI without the fragment, and a set has one document for an address.
- The limits, to confirm: 64 documents, 4 MiB each, 8 MiB a set; file names end in `.ttl`, have no folder
  and differ in more than letter case.
- The kernel is the contract (PD-16): the set is written to a scratch directory as a sealed bundle and the
  codec opens it there (`{"inspect": true}`), loads every metamodel it declares with the bundled set beside
  it, and answers the pin and each metamodel's IRI, name and language version. Refused with the codec's
  reason (422 `invalid_asset_bundle`): a document that is not Turtle, a set with no manifest or more than
  16, a document that describes a metamodel under an address that is not its own, a manifest that names a
  document neither in the set nor bundled, and a document no manifest of the set names. The last is
  judged by what a manifest names, not by what the kernel reads: the kernel leaves derivation rules,
  reference models, templates and frameworks unread, and they belong to the set all the same.
- The bundle's identifier is the SHA-256 of its entries (IRI, file name and SHA-256 of each document), so
  the same set published twice is one bundle and no name is chosen: the second request answers 200 with
  the stored record. Its documents are filed under `<identifier>/` in the directory the codec reads, which
  keeps the engine's file names and keeps sets apart.
- The database is the record (migration V9): the index as the codec reads it, the pin, the namespace, the
  metamodels, who published and when, and each document's bytes by SHA-256, written with the audit entry
  `workspace.asset-bundle.publish` in one transaction and never changed. The role is read again in that
  transaction. The directory is a copy: written after the transaction, and again, from the database,
  whenever a published bundle lacks a file there before the codec or a route reads it. A file that is
  there and differs is refused by the codec and the routes as for any sealed bundle, and is not replaced:
  removing it brings the stored bytes back. To decide later if it matters: repairing such a file unasked.
- One set is checked at a time; a second request meanwhile gets 503 and can be sent again.
- `GET …/workspaces/{workspaceId}/asset-bundles` lists the workspace's sets for its members, with the
  workspace's namespace and whether the account may publish. A model's `editing-access` says the last as
  `assetBundles.publish`.
- Until 2c a model gets onto a published set only through the operator's import, which names the set's
  identifier and pin. The import tool reads the directory alone, so it needs the copy to be there.

**2b. Serve by IRI.** `GET /meta/{tenant}/{workspace}/{extension}/{version}/{document}` answers the document
with that address as `text/turtle`, to anyone, with `Access-Control-Allow-Origin: *`, the document's
SHA-256 as its entity tag and `Cache-Control: no-cache`, so that a reader's copy is checked before it is
used and a request with the tag gets 304; `HEAD` the same. A request that does not accept Turtle gets 406.
Nothing lists a namespace, and nothing else under `/meta/` is open. Decision confirmed on 2026-12-11:
openly, as PD-16 is worded. The engine's version IRIs (`…/onto/1.0.0#`) are not answered yet: whether they
are follows from the question above.

Checked against the kernel's reader (`RemoteAssetSource`, 0.1.8) by reading it: it asks for the IRI
without its fragment with `Accept: text/turtle` and a conditional request, takes 404 and 410 as "not
here", and reads an answer without a known media type or file ending as Turtle. The route answers each of
these. Not covered yet: a tool loading a published set from these addresses. The test installation's
public origin is a name that does not resolve, so the server test checks the answers and their headers.
The tool that reads by IRI is la-gram, so that check belongs to 2c, in the two-tool run, with an
installation whose public origin is its own address.

**2c. Adopt on a model.** A change of the model, submitted and published under the review policy
(decision confirmed on 2026-12-11). Written on 2026-12-11, before the work, for the part that holds under
both readings of `<version>`: a model takes a set for the first time. Built the same day; what the work
changed is said where it applies.

What a first adoption is. A model on the bundled assets declares its language (`am4mm:ArchiMate4`). An
extension set adds a metamodel that builds on that language, so adopting it adds one declaration and a
pin; nothing the model holds is rewritten. The rule the platform holds an adoption to:

- the set is one the model's workspace published, named by its identifier and its pin;
- the version it changes is on the bundled assets;
- the candidate declares the metamodels the version declares and every metamodel of the set, and no
  other. As built: "at least one metamodel of the set" would let a model sit on a set it declares half
  of, with nothing to say which half later changes are checked against;
- every metamodel the candidate declares loads from the set with the bundled assets beside it, and the
  candidate passes validation against it, as any change does against its pin;
- the account that submits, and the one that publishes, has write access to the whole model: the set
  decides how every graph is read.

What follows from the rule, and stays so until the question of `<version>` is answered: a model that is
on a set (a published one, or an operator's bundle) cannot move to another set. As built this is a rule
of its own, said in words (422 `invalid_change_set`, "This model is on a metamodel set already. It
cannot take another one."), not a consequence left to validation. Going back to an earlier set does not
arise for the same reason. Both are the same request with another outcome once revisions share an
address or terms are rewritten.

- **Platform, the change set.** `POST …/branches/{branchId}/change-sets` takes an optional
  `"assetBundle": {"id", "sha256"}`. The hosted layer checks that the model's workspace published that
  set with that pin (422 `invalid_change_set` otherwise). The editing service refuses the set the target
  version already pins (409 `already_integrated`), asks for write access to every graph, validates the
  candidate against the named set and records it on the review (`assetBundle` in the review's JSON). A
  change set without it is as today: the pin of the target, and no change of the declarations.
- **Platform, the codec.** A request with `"adoption": true` and a baseline replaces "the declared
  metamodels are the baseline's" by the rule above. The codec reads which metamodels the sealed bundle
  describes from its documents, as the inspection does. Its reason for refusing an adoption is passed on
  (422 `validation_failed`): the account reads the whole model, so nothing hidden is told.
- **Platform, publication.** The published version carries the review's set as its pin. Review policy,
  direct save under an optional policy, recovery and the audit are those of any change; the audit entries
  of the submission and of the publication name the set (`assetBundle` in their details).
- **Platform, merges.** A merge keeps the target's pin and declarations, and takes a base or a source
  that declares less: a branch started before an adoption merges into the branch that adopted. A source
  on a set the target has not adopted is refused with the reason (409 `merge_conflict`, "The source
  branch is on a metamodel set this branch has not adopted. Adopt the set on this branch first.").
- **Platform, reading a set before a version pins it.** `GET …/workspaces/{workspaceId}/asset-bundles/{bundleId}`
  answers the index of a set the workspace published, byte for byte, and `…/{bundleId}/documents/{sha256}`
  a document it lists, to the workspace's members, from the database. The workspace needs them to open
  the draft on the set; the documents are open by IRI in any case.
- **Platform, access.** `editing-access` says `assetBundles.adopt` for an account that may submit an
  adoption on this model: editing is on, the installation publishes sets, and the account drafts and
  writes every graph.
- **Workspace.** In **Administration → Metamodel sets** each set has **Adopt** for a model at its
  branch head with no draft, when the account may. It opens the same version again with the set's
  documents, checked against the set's pin as a version's bundle is, declares the set's metamodels the
  model lacks through the kernel, and leaves that in the draft: the forms, the inventory and validation
  now read the set, and the member can fill what the set requires before submitting. The draft says which
  set it adopts; submitting sends the set with the change; discarding the draft opens the version as it is
  published. **Review** names the set a submission adopts, by the address the list of sets gives for it.
  As built (Req 14.6, WD-76): the declaration is the draft's first change and no step of its undo
  history. The draft ends only with the version that replaces it. A discard, a ready submission and a
  direct publication open the branch again and swap when that model is ready; if it does not open, or the
  draft was edited meanwhile, the draft stays. Without this the open model kept naming a set it no longer
  declared, and the platform refused every later change from it.
- **Git.** A version delivered to a repository says nothing of its pin beyond the declaration in the
  RDF, and la-gram loads the extension by IRI. A change la-gram commits on a branch is validated against
  the pin of the head it follows, so a commit cannot adopt.

Not in this part, recorded as limitations: the reviewer's screen has the published version's metamodels
loaded, so a term of the adopted set is shown by its IRI until the adoption is published; a model takes
one set, since a pin is one bundle; **Adopt** is in Administration, which opens for administrators, while
the platform takes an adoption from any account that drafts and writes the whole model; a kept draft of
an adoption is offered for recovery only after the same set is adopted again on the same version.

The names to confirm with the rest of the contract: the member `assetBundle` of a change set and of a
review, the two routes, the flag `adopt`, and the audit detail.

**Administration in the workspace (with 2a).** Built on 2026-12-11 (Req 14.5, WD-75), as written before
the work, with what the work added marked. A section **Metamodel sets** in Administration, on a hosted
session of the platform that has the routes:

- The workspace's sets, each with the metamodels the kernel loaded from it, its address, the number of
  its documents and its date, and a mark on the set the open version is pinned to.
- For a member the platform lets publish, **Publish a set**: the member chooses the Turtle files a tool
  exported. The workspace reads them through the kernel's index of uploaded files, which names the
  document each file is and the metamodels the files declare, as it does for a metamodel loaded from
  files. No authoring engine is needed for this; the engine comes with the authoring screens of step 3,
  which replace the file input with the project editor and keep the rest.
- Before anything is sent the section shows the metamodels found, the address of the set, each file with
  the address it will be answered at, and what stands in the way: a file the kernel does not read or
  that holds a model, a file that names no document, two files for one address, files that declare no
  metamodel, an address outside the workspace's. Added by the work: the platform's limits and file-name
  rule are told from the files' names and sizes, and a choice over the limits is not loaded; documents
  that are not under one address are told; an address that already has a set is told before sending. The
  files are sent as they are, a byte order mark included.
- The section says that anyone who has an address can read the document there, and that a published set
  cannot be changed or removed on the screen. The member confirms it for the chosen files before
  **Publish** is offered (the request's `"public": true`), and another choice asks again.
- The platform decides: its reason for a refusal is shown as text. The same set again is told as already
  published. After a publication, and after every outcome but the platform's reason about the documents,
  the list is read again.

The source offers the sets where the platform's editing access names `assetBundles`, with the platform's
own session and no narrowed access, as it offers members. The workspace checks the platform's answers
before showing them, and that the stored set is the one sent: the same documents, by IRI and SHA-256.

Found by the work: the kernel names a manifest's document by the manifest's namespace
(`…/metamodel#`), where the platform's own qualification sends it under the manifest's IRI
(`…/metamodel#ServiceOperations`). Both are the same address, and the codec and the workspace's asset
source match a document by its address, so a set loads under either. The set's identifier covers the IRI
as sent, so the same files under the two spellings are two sets, and the second is refused for the
address. To decide with the platform's contract: whether the identifier should cover the address instead.

The mark on the pinned set is shown in the hosted run since 2c: the delivery run opens the version an
adoption published, and the section marks the set and offers the model no other.
