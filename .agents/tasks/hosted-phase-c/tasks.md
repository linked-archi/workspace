# Tasks

Started on 2026-12-10.

## 1. Qualify what already works

- [x] Workspace: the steps for creating a diagram from Inventory rows and for a reviewed spreadsheet import,
  as shared browser checks in `scripts/`. `view-creation-checks.mjs` checks the rows Hosting and Shop
  server, creates the Diagram "Hosting on the shop server" with the realization between them, and reads
  where the preview draws both shapes. `spreadsheet-import-checks.mjs` exports the inventory as CSV, changes
  two names in the file, imports it and applies the two field changes the preview lists. Each has a check
  for Review and one for a session that opens the published version.
- [x] Platform, packaged delivery run on Git and RDF4J: the import and the new diagram go through review and
  publication with the existing rename and diagram move; a viewer sees both after a refresh.
  `make qualify-workspace-delivery` passed on 2026-12-10 with the staging pair (archive
  `0.1.1-staging.20261210.6`, SHA-256 `2ab9e502a39cdf175cb82ede27b3d3f57f28b3a0ddee9fdb5fbf64b728b8a678`;
  hosted JAR `63319858fca298866d136ba4f594c77b9eb25b905962f198ab688c51063b90fb`). The curator's Review shows
  each imported name beside the one it replaces and the new view as added. The server test then reads the
  published TriG: the three new names are in it and not in the seed, and the two replaced names are gone.
  The first run stopped on a check of mine, not on the product: Review words a text value in quotation
  marks, and the check looked for the bare text.
- [x] Platform, two-tool run on Git and RDF4J: the released la-gram opens the diagram the workspace created,
  with the same RDF and the same placements. `make qualify-hosted-two-tool` passed on 2026-12-10 with the
  same archive, la-gram web `0.6.0` and la-gram-git `0.1.2`. The workspace creates the diagram beside its
  rename; the three-way merge with la-gram's move keeps every quad of it; la-gram pulls the merge from Git
  and its RDF equals the published quads; then la-gram opens the view. A run with a deliberately wrong
  expectation failed on that comparison and printed both sides: each tool draws Hosting at
  `matrix(1 0 0 1 40 40)` and Shop server at `matrix(1 0 0 1 210 40)`. No other view of the Shop shows
  these two elements, so the shapes can only come from the new view. The server test finds the diagram's
  name in the file Git delivers, which la-gram-git's check accepts.
- [x] Reports on the version that is open, in the packaged delivery run (Req 12.2, 12.13).
  `report-version-checks.mjs`: a viewer that still has the seed open, after the head has moved, answers
  "Which applications depend on which?" with Payments providing for Web shop and "Which elements appear in
  no view?" with Hosting and Shop server, and keeps the second question as a private definition. After
  its refresh the kept definition returns no rows, since the new diagram shows both elements, and the
  provider carries its new name. The run passed again with these steps on 2026-12-10, on Git and RDF4J.
- [x] The workspace's own platform suite takes the same steps. `npm run test:platform` passed on Git and
  RDF4J on 2026-12-10 with la-gram-git `0.1.2`: import, created diagram, diagram move, review, publication,
  and reports on the seed and on the published version.
- [x] Record the evidence in `specs/workspace/tasks.md` (W06, W07), in both plan copies and in the
  platform's two guides that describe the runs (`docs/hosted-foundation.md`, `docs/branch-interoperability.md`).

Of the four lines of the E3 exit, three now hold on a hosted model: the diagram, the reviewed import and
reports on a pinned version. No product change was needed. The fourth, the extension, is part 3.

## 2. Shared report definitions

- [x] Decision confirmed on 2026-12-11: the platform keeps shared definitions per model now. The members
  who can open the model read them, editors add their own, curators and administrators manage others', and
  no result is stored. See the [design](design.md#shared-report-definitions).
- [x] Platform: a list per model with a revision, the routes to read it, add to it and remove from it, the
  two rights in an account's editing access, an audit event for each change, and the editing contract.
  On 2026-12-11 the default hosted tests passed (10, none failed) with
  `HostedReportDefinitionsIntegrationTest`: each role's access, a change against an old revision, a
  repeated name, the limit, a member of another workspace, and a member who reads one graph only.
  `make verify-contracts` and `make qualify-hosted-editing` passed the same day.
- [x] Workspace (Req 12.15, WD-72): Reports lists the shared definitions under the private ones, with
  **Share report**, **Open shared report** and a two-step **Remove shared report**. Typecheck, build and
  176 unit tests passed on 2026-12-11; the test files are named in `specs/workspace/tasks.md` (W07).
- [x] Packaged delivery run on Git and RDF4J, `scripts/shared-report-checks.mjs`: an editor shares "Which
  elements appear in no view?", a viewer on the published version opens and runs it with no rows and is
  offered neither sharing nor removal, a curator removes it, and the viewer's list is empty after a
  reload. The server test then reads both changes in the audit log, by the editor and by the curator.
  `make qualify-workspace-delivery` passed on 2026-12-11 with a local preview archive of the working tree
  (`0.1.1-staging.20261211.1`, SHA-256 `f92ea8f721ceabc74d35701dad21e68d8c26e4e1a1d5cadef8dc37a7efc1bdc3`)
  and the hosted application started from the current classes, not from a packaged JAR. The first run
  checked the audit log only when the browser run reported a shared definition; the second requires the
  report, and passed.
- [x] The host page (`npm run test:host`, 30 checks) and the workspace's platform suite
  (`npm run test:platform`, Git and RDF4J, la-gram-git `0.1.2`) passed on 2026-12-11. Both assert that a
  source which keeps no shared definitions shows neither their list nor **Share report**, as the component
  test does.
- [x] Recorded in `specs/workspace/requirements.md` (12.15), `design.md` (WD-72), `tasks.md` (W07 and the
  change log), `README.md`, `docs/embedding.md`, both plan copies and the platform's hosted guide.
- [x] Deployed to staging on 2026-12-11 with part 3, as release `phase-c-1079ff5b2154-cc01fae4`
  ([Staging](#staging) below). Migration V8 is applied there, and the list's routes answer 401 without a
  session.

Two things found on the way, neither started:

- An analyst reads the whole model and runs every report, and cannot share one under the confirmed rule.
  To decide if analysts ask for it.
- A shared definition, like a private one, is tied to the digest of the asset set it was made with. After
  a model adopts another asset set, earlier definitions open only on versions pinned to the earlier set.
  To decide with part 3: whether a definition may open when the digest differs and its question and
  settings still apply.

## 3. Extension of the metamodel

- [x] Decisions confirmed on 2026-12-11: an extension's IRIs are under the platform's own host, its
  documents are read openly by IRI with Administration saying so before a set is published, the database
  is the record of the sets with the directory the codec reads rebuilt from it, and an administrator
  publishes a set while adopting it is a change to the model under the workspace's review policy. See the
  [design](design.md#extension-of-the-metamodel).
- [ ] To decide: what the version in an extension's namespace stands for. See the
  [design](design.md#to-decide-what-version-in-the-namespace-stands-for). The first step and most of the
  second do not wait for it.

### Step 1: open a model on a stored extension

- [x] Platform: the two routes under a published version that answer its sealed bundle, read under the
  codec's rules, with the contract and tests. A document is asked for by the SHA-256 the index gives it,
  not by its path. On 2026-12-11 the default hosted tests passed (14, none failed) with
  `SealedAssetBundlesTest`: the index as stored, documents by digest, and no answer for a document that
  differs, is a link, is outside the directory or is too large, nor for an index the codec would refuse.
  `make qualify-canonical-models` passed on Git and RDF4J: 401 without a session, 404 for another
  workspace's member and for a version on the bundled set, the exact bytes for a viewer and for a member
  who reads one graph only, 503 for a removed or changed document or index, and the pin recomputed from
  the answered index. `make verify-contracts` and `make qualify-hosted-editing` passed the same day.
- [x] Workspace (Req 2.3, WD-73): the asset source reads a pinned extension through the platform source,
  recomputes the pin and refuses a set that does not match it. Typecheck, build and 184 unit tests passed
  on 2026-12-11, with the 30 host checks and the platform suite on a bearer host, which reads no bundle;
  the test files are named in `specs/workspace/tasks.md` (W05).
- [x] A hosted browser run opens the Studio fixture model, shows the extension's type, group and field on
  the fact sheet and its notation in the diagram preview and the staged la-gram editor, finds the draft
  without the required field in violation, and takes another value through review and publication with
  the pin unchanged. `make qualify-workspace-delivery` with `STUDIO_ENGINE` passed on Git and RDF4J on
  2026-12-11, with a local preview archive of the working tree (`0.1.1-staging.20261211.3`, SHA-256
  `0fd356c3da5a7bddfb77dce1ed83dd44515c0ea46157928b8220f7a334820036`), the released engine `0.1.0` and
  the hosted application started from the current classes. After a restart the server test reads the
  published field, the unchanged pin, the same bundle index for both versions and both audit entries.
  The first run stopped in the curator's Review, on a defect of the workspace: the element has the
  extension's type beside its ArchiMate type, and Review named it by whichever came first, so the field
  appeared under its IRI. Fixed (Req 9.4, WD-74). The second stopped on a check of mine, which read the
  viewer's field before its refresh had finished.
- [x] Recorded in `specs/workspace/requirements.md` (2.3, 9.4), `design.md` (WD-73, WD-74), `tasks.md`
  (W05, W08 and the change log), `README.md`, `docs/embedding.md`, both plan copies and the platform's
  hosted guide.
- [x] Deployed to staging on 2026-12-11 with step 2 ([Staging](#staging) below). Staging's model is on the
  bundled assets, so no session there reads a stored bundle yet.

### Step 2: publish a set and adopt it

The parts are in the [design](design.md#step-2-publish-a-set-and-adopt-it), written on 2026-12-11.

- [x] 2a, platform (2026-12-11): the codec checks a set by loading it through the kernel and answers its
  pin; the database keeps each set and its documents by digest (migration V9); an administrator publishes
  a set under the workspace's address; the directory the codec reads is written again from the database
  when a file of it is missing. `HostedAssetBundlePublicationIntegrationTest` in `make
  qualify-canonical-models` publishes a set generated by the released engine `0.1.0` and checks who may
  publish and list, twelve malformed requests, each refusal of a set by rule and by the kernel, that a
  refusal stores nothing, the stored record and its audit event, the same set again, another set for the
  address, a model stored on the set in Git and RDF4J, a missing copy written again, a differing copy
  refused, and a start with an empty directory. The default hosted tests (15, none failed) have an
  installation without a public address, which publishes nothing. Two changes that each remove one
  behaviour make the test fail: without the restore before a bundle is answered the version's bundle
  answers 503, and without it before a codec run the Turtle export does. `make verify-contracts`, `make
  qualify-hosted-editing`, `make qualify-source-refresh`, `make qualify-publication-recovery`, `make
  qualify-hosted-git` and `make docs-build` passed the same day on that code.
- [x] 2a, workspace (2026-12-11, Req 14.5, WD-75): Administration lists the workspace's sets and publishes
  the Turtle files of a generated set, after the notice that its documents are read openly. Typecheck,
  build, 198 unit tests, the 30 host checks and the platform suite on Git and RDF4J (`npm run
  test:platform`, which has no sets: it runs the editing application) passed; the test files are named in
  `specs/workspace/tasks.md` (W08). Thirteen changes that each remove one behaviour of the section, the
  store or the source make a unit test fail.
- [x] 2a, the packaged delivery run (2026-12-11): `make qualify-workspace-delivery` with `STUDIO_ENGINE`
  passed on Git and RDF4J with a local preview archive of the working tree
  (`0.1.1-staging.20261211.6`, SHA-256
  `ea769d60611499079105c93c50a6316b69e268662a386aacb4f29f261a09a03f`), the released engine `0.1.0` and the
  hosted application started from the current classes with a public origin. The fixture generates the
  extension a second time, under the address the installation has for this workspace's sets (the
  platform's `make verify-contracts`, default hosted tests, `make qualify-canonical-models` and `make
  docs-build` passed again after that change to the fixture). An
  administrator opens **Administration → Metamodel sets**
  (`scripts/metamodel-set-checks.mjs`): the list is empty; the files without the manifest are told as
  declaring no metamodel, with nothing to send; the set without its shapes is sent and refused, with the
  platform's reason on the screen; the complete set is published after the confirmation, and the request
  holds the five files as they are under the IRIs the kernel names them by, with `"public": true`; the
  same files again answer the stored set; the files with a changed shapes document are refused for the
  address. Each document is read at its address without a session. After a restart the server test finds
  the set listed for a viewer, the documents answered to anyone, and one audit record by the
  administrator. A build that offers **Publish** without the confirmation fails the run at that check.
  The first run passed, so that failing build was the proof that the check runs. Found by looking at
  the section in a run that took pictures of its five states (empty, files with a problem, refused,
  published, address taken): its paragraphs kept the browser's margins inside the stack, which left
  uneven gaps. Fixed in the stylesheet; the archive above has the fix and passed the run again.
- [x] 2b (2026-12-11): the platform answers a set's documents at their IRIs, to anyone, as Turtle with an
  entity tag and for a page of any origin. The publication test checks the headers, the conditional
  request, the refusal of another media type, and that nothing else under `/meta/` or with another method
  is open. The kernel's remote reader asks in the way the route answers, checked by reading its code. A
  tool that loads a published set by IRI is in the two-tool run since the same day (under 2c below).
- [x] Recorded in `specs/workspace/requirements.md` (14.5), `design.md` (WD-75), `tasks.md` (W08, the
  change log and the known limitations), `README.md`, `docs/embedding.md`, both plan copies, and the
  platform's editing contract and hosted guide.
- [x] Deployed to staging on 2026-12-11 with 2c, sets off ([Staging](#staging) below): no public origin is
  set there, so the installation publishes no set and answers no `/meta/` address.
- [ ] To confirm before a set is published anywhere that matters, since a published set is not changed:
  the setting's key `linked-archi.web.public-origin`; the route's name `asset-bundles`; the required
  `"public": true`; the limits (64 documents, 4 MiB each, 8 MiB a set); the rules for the parts of an
  address; and the set's identifier, which covers each document's IRI as sent, so that the same files
  under another spelling of an IRI's fragment are another set
  ([design](design.md#step-2-publish-a-set-and-adopt-it)). With 2c: the member `assetBundle` of a change
  set and of a review, the two routes a member reads a set by, the flag `assetBundles.adopt`, the audit
  detail `assetBundle`, and the rule that an adoption declares every metamodel of the set.
- [x] 2c, a first adoption (2026-12-11; the rule and the parts are in the
  [design](design.md#step-2-publish-a-set-and-adopt-it)). It is the part that is the same under both
  readings of the version in a set's address: a model on the bundled assets takes one set its workspace
  published, as a reviewed change with a new pin.
  - [x] Platform, codec: an adoption declares the metamodels the version declares and every metamodel of
    the set, and no other, and loads all of them from the set; a merge takes a base or a source that
    declares less than the target.
  - [x] Platform, editing: a change set names the set; the review records it; the published version pins
    it and later versions keep the pin; the version it changes is on the bundled assets (the set it has
    is 409 `already_integrated`, another set 422 `invalid_change_set`); whoever submits or publishes
    writes every graph; a merge from a branch on a set the target has not adopted is 409 `merge_conflict`
    with the reason.
  - [x] Platform, hosted: the set is one the model's workspace published; the audit names it, also for a
    recovered publication; a member reads a published set's index and documents; `editing-access` says
    who may adopt; the editing contract (28 paths, `make verify-contracts` passes) and the hosted guide
    ("Put a model on a published set").
  - [x] Platform, tests in `make qualify-canonical-models` (`HostedAssetBundleAdoptionIntegrationTest`):
    an adoption on Git and on RDF4J through review to a version that pins the set, a candidate the set's
    shapes block, each refusal, the changes that follow, a branch from before the adoption merged after
    it and the merge the other way refused, the audit, a recovered publication, the two routes and who
    reads them. The suite passes on the sources as they are. Twenty-six changes that each take one rule
    out of the editing service, the hosted layer or the codec make it fail, each at the assertion for
    that rule.
  - [x] Workspace (Req 14.6, WD-76): **Adopt** in Administration → Metamodel sets, the draft on the set,
    the set sent with the submission, Review naming it, and the draft ending with the version that
    replaces it. Typecheck, 213 unit tests and the build pass. Sixty-six changes that each take one rule
    out of the store, the platform source, the two Administration sections, the Review screen or the
    editor session make a named test fail, each at an assertion. Recorded in
    `specs/workspace/requirements.md` (14.6), `design.md` (WD-76), `tasks.md` (W08, the change log, the
    limitations), `README.md`, `docs/embedding.md` and both plan copies. No UI mock shows Administration
    or a hosted review, so none changed.
  - [x] The packaged delivery run: `make qualify-workspace-delivery` with `STUDIO_ENGINE` passed on Git
    and RDF4J with a local preview archive of the working tree (`0.1.1-staging.20261211.7`, SHA-256
    `1079ff5b2154faf674e4c429be61d0e32ce5ea937fca0160325cf4183a9d1a9d`) and the released engine `0.1.0`.
    After the set is published, an administrator opens a model of each store that is on the bundled
    assets and uses **Adopt** (`scripts/metamodel-set-checks.mjs`). The browser reads the set's index and
    its five documents from the workspace's routes, and the pin computed from them is the set's; the
    branch keeps its head and has no review. Review changes names the set the draft adopts. The change
    set carries the set as `assetBundle`; the review is ready, carries it too, and its candidate declares
    the set's metamodel, which the version before it does not. The administrator's draft ends, with the
    review shown over the version as published. A curator sees what the change does and publishes it:
    the version has the set as its pin. After a refresh the administrator's Workspace has read the
    bundle of the new version, which is the set byte for byte, and the section marks the set as the open
    version's and offers the model no other. The curator's Workspace, which published the adoption, has
    opened the new version and read the set for it too. The model then uses what the set adds
    (`scripts/extension-field-checks.mjs`): Inventory offers the set's type under the set's name, the
    administrator makes an element of it, the draft has a violation at the field the set requires until
    it has a value, and the change set names no set. The curator's review shows the element as added,
    under the set's type and with the field under the set's name; the version published from it keeps
    the pin. A viewer who opens the model then reads the set for its head and sees the element's type,
    group and field as the set describes them. After a restart the server test finds the adopting
    version on the set with the declaration in its RDF, the version before it on the bundled assets, the
    head on the same pin with the element, its type and its field, one record each for the submission
    and the publication of the adoption, both naming the set, and one each for the change after it,
    naming none. The run with the element passed at its first attempt (2m 49s); what it locates on the
    screens are names only the set's documents hold.
  - [x] The other suites on that code (2026-12-11), one after the other: the platform's `make
    verify-contracts`, the default hosted tests (15, none failed), `make qualify-canonical-models`, `make
    qualify-hosted-editing`, `make qualify-source-refresh`, `make qualify-publication-recovery`, `make
    qualify-hosted-git` and `make docs-build` passed, and so did the workspace's 30 host checks (`npm run
    test:host`) on the build the archive holds.
  - [x] A second tool on the set (2026-12-11): the platform's `make qualify-hosted-two-tool` with
    `STUDIO_ENGINE` goes on after the merge, on Git and RDF4J, with the preview archive above, la-gram web
    `0.6.0`, `la-gram-git` `0.1.2` and the engine `0.1.0`. Its script loads `scripts/metamodel-set-checks.mjs`
    and `scripts/extension-field-checks.mjs` from here. The fixture is generated for the run's own tenant,
    so the set's address is under the run's workspace. An administrator publishes the set in Administration,
    once. For each store the administrator adopts it on the merged model, and the curator publishes the
    review and delivers the version: the file Git holds declares the set's metamodel, and its manifest pins
    the set. The released la-gram opens that file in a new page and asks for the five documents at their
    addresses under the public origin, each with one `GET` that accepts Turtle. The run answers each from
    the service under test and gives the page the platform's status, headers and bytes. la-gram then has
    both metamodels the model declares, names the set's type, and writes the model byte for byte as
    delivered. After the restart the adopting version is over the merged one, in the platform and in Git,
    with the records of its submission, publication and delivery.
  - [x] A field of the set in both tools, in the same run (2026-12-11): the fourth line of the Phase C exit,
    on a hosted model. The administrator's Workspace makes the element Ledger of the set's type with the
    field the set requires (Support tier: Extended). The curator's review names both as the set does, and
    the published version is delivered. An editor starts the branch's working ref at that commit. la-gram
    opens it, reads the set at its addresses, writes the delivered file byte for byte, and its Properties
    panel has the field under the set's name with Workspace's value. la-gram changes the value to Premium
    and saves to Git: one commit over the delivery. The Git editor's Workspace, moved to that branch, finds
    the commit in its Git panel and submits it. The review is ready, so the platform validated la-gram's
    file against the pinned set. The curator's review shows Support tier of the Supported application
    Ledger going from Extended to Premium, and the version published from it is la-gram's file, with its
    commit, on the same pin. A viewer's Workspace, which had the version before the adoption open, shows
    Premium under the set's names after a refresh. Git is delivered that version, and la-gram's page on the
    publication pulls it, shows Premium and writes the file as it is. After the restart the server test
    finds the two versions over the adopting one, each on the set's pin and delivered with its manifest
    over its parent's commit, the working ref at la-gram's commit with the same file, and the six audit
    records. The run passed at its first attempt (3m 35s) and again on the final files (3m 30s).
  - [x] That run depends on the platform opening the documents to other origins (2026-12-11). The browser
    driver adds an `Access-Control-Allow-Origin` header of its own to an answer it is handed without one,
    so a first run that withheld the platform's header from the page passed all the same. The run now
    fails a request whose answer does not admit the page, as a browser does. With the platform's header
    taken away, la-gram asks for the manifest once and keeps the bundled metamodel alone, and the run fails
    there ("la-gram did not load …").
  - [x] The suites on the final files (2026-12-11), one after the other: the platform's `make
    verify-contracts`, the default hosted tests, `make qualify-canonical-models`, `make
    qualify-hosted-editing`, `make qualify-source-refresh`, `make qualify-publication-recovery`, `make
    qualify-hosted-git`, `make qualify-workspace-delivery` with `STUDIO_ENGINE` (2m 45s), `make
    qualify-git-browser` and `make docs-build` passed, and so did `npm run test:platform` here, on Git and
    RDF4J. The local round trip (`make qualify-git-browser`) stopped at its first run where the curator
    selects the merge review: that review is made through the API after the curator's Review screen read
    its list. Its script now reads the list again when the review is not in it, as the hosted run does,
    and passes on both stores.
  - [ ] Not run: the forge two-tool run (`make qualify-forge-two-tool`) with `STUDIO_ENGINE`. The recipe
    takes the option. The run then also starts the working ref of `main` in the forge's working repository,
    which is emptied before a run like the other branches.
- [ ] Recorded (2026-12-11), not started; to agree with la-gram: the released `la-gram-git` `0.1.2` has the
  bundled metamodels and loads no other. For the delivered file of a model on a published set, `check`
  validates without the set and says so ("validated without <IRI>: la-gram-git does not have it"). It also
  reports the file as "not as la-gram writes it", from the line of the first prefix the set declares: a
  tool that has the set loaded (the platform's codec, la-gram's web application) writes names in the set's
  namespaces with the prefixes the set declares, and `la-gram-git` writes them in full. `fix` rewrites
  the file in that form with nothing else changed, and `check` then passes. The merge driver writes that
  form too (read in its code, not run). The platform takes the file of a Git commit as it was submitted,
  so it stores either form. The platform's server test holds this as it is now (`checkAdoptedFile` in
  `HostedGitIntegrationTest`). To decide there: how the CLI is given a set, from a folder of its documents
  (as `--shapes` gives it shapes) or from the declared addresses when asked, and what `fix` and the merge
  driver do with a file whose metamodel they do not have. Until then a repository that gates on
  `la-gram-git check` rejects the file of a model on a set.
- [ ] After 2c, waiting for what the version in a set's address stands for: a model that is on a set
  moving to another one, going back to an earlier set, and what the reviewer sees when a set changes a
  form.

### Step 3: authoring

- [ ] Authoring screens for types and fields, then tag groups and subscription roles (W08).

## Staging

- [x] Deployed on 2026-12-11 as release `phase-c-1079ff5b2154-cc01fae4`: parts 2 and 3 as they are above,
  with sets off. The release has the platform's hosted JAR (SHA-256
  `cc01fae4278846d439f0a867f763766947fb66858763f3133bdecd6652d5d5aa`), operator JAR
  (`f437fff7ed0440ffd431ac469a4f776715eab0595be06e9c0219790dbd21106d`) and model codec
  (`c46d3ef78936fc0a150e8ea6c5827551bdf70308282fc81d168e557d84c1f3cc`) from its working tree based on
  `e795f3f`, and Workspace preview `0.1.1-staging.20261211.7` (archive SHA-256
  `1079ff5b2154faf674e4c429be61d0e32ce5ea937fca0160325cf4183a9d1a9d`, working tree based on `2b7e7f7`),
  the archive of the runs under 2c. Before the deployment, on those exact files: `make
  qualify-workspace-delivery` with `STUDIO_ENGINE` passed on Git and RDF4J, with the hosted application
  started from the JAR and the codec installed as the release installs it, and so did the source OIDC run
  (`make qualify-workspace-oidc`). On the server, before anything changed, the new codec answered the
  release's Shop fixture as the running one did, with the same output. Then migrations V8 and V9 applied
  (schema version 9, with the four new tables), and the service started on the new release with no error in
  its log. The public module matched the tested bytes (version `0.1.1-staging.20261211.7`). The routes of
  shared definitions and of sets answered 401 without a session, and an address under `/meta/` answered 404.
  The invitation page and the member list answered as before, and the installed codec answered the fixture
  as on trial. Of the configuration, only the Workspace archive changed. The configuration and the registry
  were backed up first. The release before it, `invitations-2ab9e502a39c-63319858`, is kept for a rollback;
  it runs on the migrated schema, since V8 and V9 only add tables.
- [x] Sets are off there. Administration → Metamodel sets says the workspace has published none and offers
  neither publishing nor adoption. The bundle directory and the codec are configured, and the proxy passes
  `/meta/`, so turning sets on takes the setting `linked-archi.web.public-origin` and a restart. Not before
  the version in a set's address is decided and the names under step 2 are confirmed: a published set is
  not changed.
- [ ] To check by hand on staging, from the screens: sign in; in Reports, share a report from one account,
  open it from the other and remove it; Administration → Metamodel sets as above; the invitations and
  Members as before.

## Where it stopped

2026-12-11: parts 1 and 2 are done, and of part 3 the steps 1 and 2. A hosted model on a stored extension
opens and is edited (step 1). An administrator publishes a generated set from Administration, which the
platform keeps and answers by IRI (2a, 2b). A model takes a published set by a reviewed change, and both
tools then work on a field of the set through Git and review (2c). The runs named above verify each on Git
and RDF4J. Staging runs all of it since 2026-12-11, with sets off ([Staging](#staging)). Nothing is
committed: the changes are in the working trees of the workspace and the platform.

Open:

- To decide: what the version in a set's address stands for (the
  [design](design.md#to-decide-what-version-in-the-namespace-stands-for) has the two readings and a
  recommendation). Until then an address holds one set, and a model that is on a set moves to no other.
- To confirm before a set is published anywhere that matters: the names and limits listed under step 2.
- To agree with la-gram: how `la-gram-git` is given a published set (recorded under step 2).
- Step 3, the authoring screens, brings the authoring engine into the workspace: a dependency to agree
  first.
- Staging: the checks by hand listed under [Staging](#staging), and sets turned on there once the version in
  a set's address is decided and the names are confirmed.

To run the checks again: the platform's hosted guide and its branch interoperability guide give the
commands. `STUDIO_ENGINE` adds the published set to the delivery run and to the two-tool run. The released
engine is installed anywhere with `npm install @linked.archi/metamodel-engine@0.1.0`; the preview archive
is built from this checkout with `npm run build` and `npm pack --ignore-scripts` on a copy of `dist`, the
licence files, the README and a `package.json` with the preview version.
