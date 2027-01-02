# Embedding the workspace

How a host page or application puts the workspace in: the element, its configuration, attributes and events, routing,
theming and the Content Security Policy it needs.

The host can choose the local RDF source, a configured platform model, or a custom `ModelSource`.

## In a page with no build step

Serve the package's `dist/` folder and load one module:

```html
<la-workspace id="ea" routing="hash"></la-workspace>
<script type="module">
  import '/assets/la-workspace/la-workspace.js';
  const workspace = document.getElementById('ea');
  workspace.config = {
    source: myModelSource,                 // a ModelSource, see below
    getToken: () => myAuth.accessToken(),  // called before each request that needs one
  };
  workspace.addEventListener('la-navigate', event => console.log(event.detail.path));
</script>
```

Loading `la-workspace.js` registers the element. It brings its own Vue: the page needs neither Vue nor a bundler.
Inline scripts are shown here only for brevity. Under a strict CSP, put the script in a file, as
`host-test/host.js` does.

`third-party-licences.txt` in the folder lists the npm packages in the build with their licences. Keep it with the
files you serve, because most of the licences ask that their text goes with every copy.

## In a Vue application

```ts
import { createApp } from 'vue';
import LaWorkspacePlugin from '@linked.archi/workspace/vue';
createApp(App).use(LaWorkspacePlugin).mount('#app');
```

```vue
<LaWorkspace :config="config" routing="history" base="/ea/" @navigate="onNavigate" />
```

`<LaWorkspace>` wraps the element: the same isolation, the same props as the attributes plus `config`, and the
events without their `la-` prefix (`ready`, `navigate`, `select`, `dirty`, `change-submitted`, `error`).

## Configuration

The element's `config` property (`WorkspaceConfig`):

| Setting | Value | Default |
|---|---|---|
| `source` | A `ModelSource` object, `{ kind: 'local', sourceId? }`, or the platform configuration below. | none. The workspace says *No model source is configured*. |
| `getToken` | `() => Promise<string \| null>` | returns `null` |
| `routing` | `{ mode: 'history', base: '/ea/' }`, `{ mode: 'hash' }`, `{ mode: 'memory', initial: '/inventory' }` | **memory** |
| `metamodels` | bundled identifiers or IRIs | the source's |
| `assetBase` | URL of the folder holding the WebAssembly file, bundled metamodels, `la-gram-session/` and `metamodel-studio/` (W02, W06, W08) | the folder `la-workspace.js` is served from |
| `locale` | a language tag: the language of the workspace's words and, where the account has no settings of its own, the format of dates and numbers, see [below](#the-account-and-its-settings) | the page's `lang`, else `en` |
| `features` | `{ reports, diagrams, admin, import, export }`, each `true` or `false` | all `true` |
| `privacy` | `{ showContactDetails: boolean }` | `false` |
| `branding` | `{ name?, product?, mark? }`: the name, product name and mark the top bar shows, see [below](#name-and-mark) | Linked.Archi Workspace |
| `screens` | a list of `{ id, label }`: screens of the host's own in the top bar, see [below](#a-screen-of-the-hosts-own) | none |
| `signOut` | a function that signs the person out of the host; the top bar then ends with a **Sign out** button, see [below](#signing-out) | none, and no **Sign out** button |
| `modelAddress` | a function that returns the address of the page for a model; the model's name in the top bar then opens a list of the models, see [below](#the-list-of-models) | none, and the model's name is a text |

Set `privacy.showContactDetails` to `true` to show recognized contact values on fact sheets. The default keeps
them out of the subscription display, property forms, and fact-sheet and review RDF previews, and shows a
validation finding that would reveal one by its severity alone. Contact values are read-only. RDF saves and
downloads preserve the source dataset. Apply access rules at the model source when the host needs to restrict
access to that dataset.

`features.export` controls the Inventory buttons for CSV and Excel. Each download contains the current result
rows and visible columns, in their grid order. The same flag controls Reports downloads for CSV, SVG and PNG.
Report images use the displayed result from the current draft.

To support **Edit in la-gram**, serve `la-gram-session/` under the workspace asset base on the host page's
origin. The frame exchanges draft RDF and metamodels over a private message port. The supplied host serves
the frame document with `frame-ancestors 'self'` and lets la-gram render its inline styles. Its parent
document uses the workspace's strict CSP.

To support **New extension** and **Edit next revision** under Administration → Metamodel sets, serve
`metamodel-studio/` under the workspace asset base on the host page's origin. The folder is the Metamodel
Studio's own page, which each build copies from the `@linked.archi/metamodel-studio` package. The workspace
frames `metamodel-studio/index.html?host` in a dialog and tells it over a private message port what to open:
the address the workspace's sets are under, the language to extend and, for a revision, the set's documents.
The page sends nothing and keeps nothing in the browser: the documents it hands over are published by the
workspace, as chosen files are. It needs no inline script or style and no WebAssembly, and loads only its own
files, so the supplied host serves the frame document with this policy:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self';
object-src 'none'; base-uri 'none'; frame-ancestors 'self'
```

A page on another origin than the host page's is not framed: the dialog says that the Metamodel Studio has to
be served from the workspace's host. The frame is kept while another screen is open, so that what was made in
it is there to continue until its documents are published or it is discarded.

Setting `config` again mounts the workspace with the new configuration after the staged editor is closed, no
extension is open in the Metamodel Studio and the workspace draft is clean. A `config`
set before the script has loaded is picked up when the element is defined. If your host offers independent local
sources, give each a stable ID, for example `{ kind: 'local', sourceId: 'architecture-sandbox' }`. An unnamed
local source still offers recovery from its existing checkpoints.

The searches that Inventory keeps in the browser, and report definitions, use the source ID and model IRI to
scope private browser storage. Anonymous custom sources retain these settings for the page lifetime.

## Platform source

Serve the editing API through the host's origin. Use the tenant and opaque model ID from platform
provisioning. The workspace opens `main` by default, or starts on the branch named by `branch`.

### Hosted sign-in

For the hosted platform, link to `/oauth2/authorization/platform` from the host page. Configure the
platform's `linked-archi.web.after-sign-in` with the host page's path to land there after OIDC sign-in.
Serve the page, the platform API and the pinned assets on the same origin.

```js
workspace.config = {
  source: {
    kind: 'platform',
    authentication: 'session',
    url: '/api/v1/',
    tenantId: 'architecture',
    modelId: 'shop',
    assetBase: '/pinned-metamodel/',
    assetManifestUrl: '/pinned-metamodel/files.json',
  },
};
```

A version opens on the metamodel assets it is pinned to: the workspace computes the digest of the set
at `assetBase` and compares it with the version's pin. A host that reads versions pinned to the bundled
set of an earlier kernel release with the set it serves names those earlier sets, each by its SHA-256,
and such a version then opens on the host's set. The Linked.Archi Platform's own page gives this list.

```js
source: {
  // …
  earlierAssetDigests: ['<SHA-256 of an earlier bundled set>'],
},
```

The platform session cookie authenticates API calls. The source obtains the current CSRF header and
token for each POST and shows the actions the server offers for this model. An optional `access`
setting can narrow the available actions. The server checks its current grants and review policy at
each operation. If the signed-in account changes, reload the host page to mount a new source.

The browser keeps the draft of the signed-in account until the account signs out, so it is still there after the
page is loaded again or the session has expired:

- **What is kept.** The browser's IndexedDB has the statements that the draft adds and removes, the version that
  the draft was made on and the time of the last change. It does not have the rest of the model. The draft is
  stored under the id that the platform gives the account, without the e-mail address.
- **Recovering.** When the branch is opened again, a bar above the page says that there is a draft. **Recover
  draft** puts its changes into the model as one step, which can be undone, and **Discard draft** deletes it. If
  several pages left a draft, the bar shows them one after the other.
- **A newer version.** If a newer version of the branch has been published since then, the changes are put on that
  version. If the draft and the newer version change the same thing, the draft cannot be recovered there. It stays
  in the browser until it is discarded, and **Download change set** saves its changes as a file.
- **Other metamodels.** A draft that was adopting a metamodel set can be recovered after the set has been adopted
  again.
- **Signing out** in the workspace deletes the drafts of the account in this browser, on all models of the tenant.
  The workspace [asks first](#signing-out). A session that expires, or that ends on another page, deletes nothing.
  Another tab that is still open writes its draft again at the next edit. So on a computer that several people use,
  close the other tabs and sign out in the workspace. The drafts of an account are not offered to other accounts.

If the platform does not name the account, or the browser has no IndexedDB, the draft is lost when the page is
loaded again.

To offer **Sign out** in the top bar, give the workspace the host's sign-out function, as
[Signing out](#signing-out) describes. To let people open another model from the top bar, give it a function
that returns a model's address, as [The list of models](#the-list-of-models) describes.

### Bearer credentials

Hosts using bearer credentials can supply `getToken` and select the actions to offer.

```js
workspace.config = {
  getToken: () => myAuth.accessToken(),
  source: {
    kind: 'platform',
    url: '/api/v1/',
    tenantId: 'architecture',
    modelId: 'shop',
    branch: 'main',
    access: 'propose',
    assetBase: '/pinned-metamodel/',
    assetManifestUrl: '/pinned-metamodel/files.json',
  },
};
```

On a hosted Platform source, **Review** lists the proposals and publication history visible to the
signed-in account on its selected branch. A submission can have a title. The curator selects the
proposal to inspect its target and candidate. **Refresh reviews** reloads the branch list.
Each proposal names its origin and its author. The signed-in account's own proposals are shown as **You**,
and a program's by the name of its service principal. Another member is shown by name. A member without a name is
shown as **Member** with the last four characters of the account's id, and never by address. **Home** lists the selected branch's proposals in three groups of up
to five: *Waiting for review*, shown to an account that may publish, *Your proposals*, with their state, and
*Published recently*. It also shows the draft, and each entry opens its review in Review. The workspace
learns the account from the platform's session: `actorId` finds the account's own proposals, `name` is the
account's name and `email` is the address that the identity provider verified. The top bar shows them as
[The account and its settings](#the-account-and-its-settings) describes. With a platform that sends no `actorId`,
no proposal is shown as the account's own and the top bar shows no account.

Home also lists, under **Your subscriptions**, the fact sheets that the account subscribes to, each with its type
and the subscription's types and roles. The account is the subscriber with the verified `email`: a subscriber whose
Schema.org `email` or FOAF `mbox`, or a subproperty of either, holds that address, or a `mailto:` subscriber with
that address. Addresses are compared without `mailto:` and without regard to case. If two subscribers other than
a `mailto:` one have the address, Home lists no fact sheet and says that it cannot tell which of them is the
account. Whatever `privacy.showContactDetails` says, Home shows no subscriber's address, and it leaves out a
subscription type or role whose label contains an address. Without an `email`, or when no fact sheet's form in the
model has a field of subscription records, Home has no **Your subscriptions** section.

When the platform's editing access reports `history`, a fact sheet's **History** lists the versions of the
selected branch that changed the element or a relationship with an end at it, newest first. Each says when the
version was published and, from the review it was published from, its title, its origin and its author, named as
Review names them. It names the fields that changed as the element's form does, and a relationship by its type and
the element at its other end. A contact field is named only when `privacy.showContactDetails` is `true`.
*Published by …* says who published a version when that was not its author. The platform gives the publisher's id
without a name, so a member is shown there as **Member** with four characters. **Open review** opens the review
in Review when the account may open it and the branch lists it. **Show older changes** reads the next page. The
platform leaves out what the account may not read. A version that does not record what it changed is not listed,
and History says when it passed one. History is offered also where the host sets an `access` limit, and not with
bearer credentials.

**Administration** is for the workspace that the open model belongs to. Its title names that workspace when the
platform's editing access gives its `workspaceId` and the host sets no `access` limit.

A workspace administrator manages **Administration → Review policy**. Optional review enables
eligible editors to inspect their draft and choose **Submit to branch** to publish it themselves.
**Submit for review** leaves the candidate pending for a curator. The server validates the candidate,
rechecks permission and policy, and compares the branch head before publication.

A workspace administrator also sees **Administration → Models**: the models of the workspace, each with its
identifier and whether editing is on. A model that is added here can be edited at once; editing is off for a
model that an operator imported until somebody turns it on. A model that the administrator cannot open is
listed by its identifier. If the host gives [`modelAddress`](#the-list-of-models), each other model that the
administrator can open is a link. Where the platform's list says that the account can add a model, **Add model**
opens a form:

- **From a file.** The workspace reads the file in the browser, as it reads a local file, and shows the model's
  name, its language, the number of its elements, relationships and diagrams, and how many statements reading it
  added or removed. A model in the language of a published metamodel set is read with the set's latest revision.
  The form says why a file cannot be added: it has blank nodes, is in a language that the workspace does not have,
  uses metamodels from more than one published set, has more than 32 MiB as TriG, or cannot be read.
- **Empty model.** The administrator gives a name, a language and the web address that the addresses of the model's
  contents begin with. The form proposes `/models/` at the platform's own address, or `https://example.org/` on a
  computer that only its user can reach, such as `localhost`. The model has one empty diagram.
- **For both**, the administrator chooses the model's identifier, which is proposed from its name, and who can open
  it: every member of the workspace, as their role allows, or only the account that adds it.

Nothing is sent before **Add to workspace**. The platform then checks the model against its metamodel, and its
reason for a refusal is shown with what it found. If the answer is lost, for example because a proxy stopped
waiting, sending the same form again adds the model once. If a server in front of the platform does not let a
model of this size through (HTTP 413), the form says so. The section appears under the same conditions as
**Members and access**.

Where the platform's list says that the account can manage the models, each row has two more buttons. Both first
say what will happen, and send nothing until the administrator confirms.

- **Turn on editing** is there for a model whose editing is off. If every member can open the model, the members keep
  that access, and editors, curators and administrators can then also change it. If the model is open only to those who
  were given access, nobody's access changes. Only the platform operator can turn editing off again.
- **Remove** hides the model from everybody. The platform keeps its versions, and an operator can bring it back. The
  open model has no such button, because the page would be left without a model: open another one first. The
  platform can refuse a removal, and its reason is shown.

**A model is renamed on Home**, with **Rename** beside its name, by everybody who can change the model. This works for a
local file too. The new name is a change in the draft like any other, so on the platform other people see it after
the draft has been published. It replaces the name that is shown; the model's names in other languages stay.

A workspace administrator also manages **Administration → Members and access**: the accounts in the
workspace, their roles, and each one's access to each model: none, read, or read and change. In a workspace with
more than one model, one choice gives access to all the models that it has at that time, as the role allows. Each member is shown
by name, where the account has one, and by the e-mail address its identity provider verified at its last sign-in, with
that time, once the platform has recorded them. An account is invited by e-mail address, or added by the subject its identity provider issues.
An invitation's link is shown once, to copy and send: the platform keeps a digest of it, and the invitee
accepts it on the platform after signing in with that address. The link is formed from the source's `url`,
which ends in `/api/v1/`: the page is `invitations/<token>` beside `api/`. Pending invitations are listed
until accepted, revoked or expired. The section appears when the platform's editing access reports
`manageMembers` and the host sets no `access` limit. Each change carries the revision of the list on
screen, so a list changed by someone else is reloaded and not overwritten. The workspace reads the
account's access again when Review opens and when reviews or the version are refreshed, so an account
given administration while its page is open gets the section then, without a reload.

A workspace administrator also manages **Administration → Service principals**: the programs that call the
platform's API with a key of the workspace instead of a person's sign-in. Each has a name, a role (viewer,
analyst or editor) and its access to each model: none, read, or read and change. A service principal reads
no model it has not been granted, also one that every member reads, and an editor's key proposes changes for
review and never publishes them. A key is issued with its service principal, or later with **New key**, for
30, 90 or 365 days. It is shown once, to copy: the platform keeps its SHA-256 and its last four characters,
and the workspace keeps it in no store and drops it on **Done**, on another form or when the section is left.
The list shows each key by those characters, with its expiry and its last use. A service principal has at
most two keys in force, so a program can move to a new key before the old one is revoked, and removing it
revokes its keys. The section appears when the platform's editing access reports `manageServicePrincipals`
and the host sets no `access` limit. As for members, each change carries the revision of the list on
screen, and the account's access is read again at the same times.

A workspace administrator also sees **Administration → Metamodel sets**: the metamodel sets the workspace
published on the platform, each with its metamodels, its address, its revision at that address and the
time it was published, and a mark on the set the open version uses. Where the platform lets the account publish, the administrator
chooses the Turtle files of one metamodel in one version, as an authoring tool exported them. Before
anything is sent, the workspace shows the metamodels the files declare and the address each document is
answered at, and says what stands in the way. The documents of a published set are public: anyone who has
an address can read the document there without signing in, and the set cannot be changed or removed in
the workspace. The administrator confirms this before **Publish** is offered. The files are sent as they
are. The platform decides whether they are a metamodel, and its reason for a refusal is shown. Files for
an address that holds a set are its next revision: the workspace says so before they are sent, and the
platform takes them where they keep the set's metamodels with their language versions and every type, field,
viewpoint and concept the latest revision defines, and give each changed document a new version. Publishing
a set changes no model. The section appears when the platform's editing access reports `assetBundles` and
the host sets no `access` limit.

A model is put on a published set by a change of its own. Where the editing access reports
`assetBundles.adopt`, the section offers **Adopt** beside the latest revision of each set, for a complete
model on the bundled metamodel, at the current version of its branch with no draft open. **Adopt** opens a draft of that version
on the set: the workspace reads the set's documents through the session, checks them against the set's pin
and declares the set's metamodels in the draft. Nothing is sent until the draft is submitted under Review
changes, where the workspace says that the draft adopts the set. The platform checks the model against the
set, and the review says that the change puts the model on it. Once the change is published, the new
version is pinned to the set and the section marks it. Discarding the draft ends the adoption. A model
takes one set.

A model on a set moves to another revision of it, later or earlier, by a change of its own as well. The
section offers **Use this revision** beside the other revisions of the set the open version is on, under the
same conditions as **Adopt**. It opens a draft of that version on the revision, which changes nothing in the
model: Review changes says that the draft moves the model and what the revision changes in the forms of the
model's types, and submitting it names the revision. The review says the same to its reviewers. Once the
change is published, the new version is pinned to that revision. Discarding the draft keeps the revision
the model is on.

Where the platform lets the account check the sets, the section offers **Check with this platform's
kernel**. The platform loads each listed set, one at a time, as it does to read a version pinned to the set,
with the kernel it runs now; a newer kernel may not load a set an earlier one loaded. Beside each set the
section shows whether it loads, with the platform's reason where it does not, and says how many of the sets
checked do not load. The check changes nothing, and its answers are shown until the list is read again.

A member who may propose starts a branch at the open version with **New branch**. When the platform's
editing access reports `git` for a model bound to a Git repository, and the host sets no `access` limit,
Review shows the open branch's published and working branches in Git, the repository and the model file to
open in a modeller. **Publish to Git** delivers the branch's current version, and **Submit Git changes for
review** sends the commit saved on the working branch into review. Both need the current version of the
branch with no draft.

When the platform's editing access reports `reportDefinitions`, and the host sets no `access` limit,
**Reports** shows the model's **Shared reports**: the report definitions its members share, which every member
who reads the whole model can open. Each says who shared it, named as Review names an author. With `reportDefinitions.add` the account shares one of its saved
definitions with **Share report** and removes what it shared; with `manage` it removes any. A shared definition
opens like a saved one: with the metamodel assets it was made with, on the version that is open. The list is
the platform's; the workspace keeps nothing of it and reads the account's access with it each time. A
definition whose kind this version of the workspace does not read is listed and cannot be opened.

When the platform's editing access reports `searches`, and the host sets no `access` limit, the platform keeps
the **Searches** of Inventory for the model, and the browser keeps none. A search holds the filters, the columns
and the sort under a name. It is its author's alone until the author shares it. Every member who reads the whole
model sees a shared search, which says who shared it. The three rights in `searches` decide what the panel
offers:

- with `add`, the account keeps searches of its own, marks favourites and chooses the search that Inventory
  opens with. The top bar's **Jump to** lists the favourites. An account without `add` opens the shared searches
  and changes nothing;
- with `share`, the account shares a search of its own, and changes or removes it while it is shared;
- with `manage`, the account changes, stops sharing or removes the shared search of another member.

A search is changed in place, so its identifier stays the same. While a search is open, the address of Inventory
names it, as in `/portal/#/inventory?search=<id>` with hash routing, and `la-navigate` reports
`{ path: '/inventory?search=<id>' }`. **Copy address** copies the address, where the workspace routes through
the address bar. When the address of an open page changes to a search, the workspace reads the searches again
first. So the address opens the search as it is now, also if it was shared after the page was loaded. Whoever
opens the address of a search that was removed, or that is not shared with them, reads that the search does not
exist or is not shared with them. A link into Inventory that names a type or the findings closes the open
search.

**Save** changes the search as this person opened it. If another member changed the search in the meantime,
the platform refuses the first **Save**, and the panel says so. A second **Save** replaces the other member's
version, and **Save as…** keeps both. A search whose definition this version of the workspace does not read is
listed and cannot be opened. An account that reads only a part of the model has no searches.

Without `searches` in the editing access, with an `access` limit, and with bearer credentials, Inventory keeps
the searches in the browser, as it does for a local file: under the `sourceId`, or until the page is closed if
the source has none. Nobody else sees those searches, and they have no address.

Default access is `read`. Use `propose` for an editor or `publish` for a curator inspecting proposals in the branch review list.
The server checks bearer permissions on each operation. Set an optional, non-secret and account-specific
`sourceId` to enable draft recovery across page reloads. The version attribute opens a historical revision read-only.

### Pinned assets and review

The host publishes `files.json` as `{ "files": { "relative/path.ttl": "<sha256>" } }` and serves each file
under `<source.assetBase>/assets/`. The digest of the manifest is computed from its ASCII paths in sorted
order. Each record is the path, a tab, the lowercase hexadecimal SHA-256 of that file, and a newline.
Include the entire pinned tree. The workspace checks the manifest against the version's bundle digest and
verifies each RDF document before loading it. The top-level `assetBase` continues to locate the workspace
runtime and the embedded modeller. Inventory reads the RDF the platform authorizes for the opened version.

A version can pin a bundle of its own instead: the pinned tree together with the documents of an extension of
the metamodel, which the platform stores. With `authentication: 'session'` the workspace reads that bundle
from the platform for the version it opens, and the host serves nothing more:

- `<model>/versions/<version>/asset-bundle` answers the bundle's index,
  `{ "documents": [{ "iri": "…", "path": "….ttl", "sha256": "…" }] }`, with at most 256 documents;
- `<model>/versions/<version>/asset-bundle/documents/<sha256>` answers the document the index lists with
  that SHA-256.

The workspace computes the pin from the bundle's identifier, the digest of `files.json`, the index as received
and its entries, and opens the version only when the result is the version's `assetBundle.sha256`. Each
document is checked against its SHA-256 before the kernel loads it under its IRI; every other metamodel
document comes from the pinned tree. A source that uses a token callback reads no bundle, and a version
pinned to one does not open there.

A graph-scoped version opens read-only with the pinned metamodel when the grant includes the model graph.
Workspace verifies the digest and graph identities and identifies the visible scope in the toolbar. Diagram
geometry requires the views graph. Editing, validation, draft recovery, review and whole-model export
require a complete snapshot. The platform's TriG endpoint continues to serve the exact authorized subset.

The toolbar switches branches and refreshes the current version when the draft is clean. Review submits a
draft as a proposal and shows its ID. It can inspect a ready candidate, preview a merge from a different
branch, and let a curator publish. A stale base or unresolved conflict prevents publication.

When a hosted conflict has branch choices, open its current target branch with a clean draft. Choose
**Keep target changes** or **Use source changes** for each group in Review, then select **Stage resolution
for review**. The resulting review shows the verified candidate and follows the workspace's publication
policy. If either branch moves, refresh and preview again. For conflicts that require an edit on a branch,
make that edit and preview a new merge.

## Name and mark

`branding` puts the host's name in the top bar and above Home's title, in place of Linked.Archi's:

```js
workspace.config = {
  source: mySource,
  branding: { name: 'Acme Architecture', mark: '/assets/acme-mark.svg' },
};
```

| Setting | Shown | Without it |
|---|---|---|
| `name` | in the top bar and above Home's title; text, not empty | Linked.Archi |
| `product` | after the name, in lighter text | *Workspace*, unless a `name` is given: then none |
| `mark` | the address of an image before the name, resolved against the page; `http(s)`, `data:` or `blob:` | a square in `--law-accent` |

The mark is decorative: the name beside it says what it is. Its height is `--law-brand-mark-height` (20 px) and
it is at most 160 px wide. It loads as the host's `img-src` allows. The top bar's colours are the `--law-topbar-*`
properties under [Theming](#theming). An invalid setting stops the workspace with `config-invalid`.

## A screen of the host's own

`screens` adds entries to the top bar, after Diagrams and before Administration. Each opens a screen whose
content the host provides: markup of its own, as a child of the element with `slot="screen-<id>"`.

```html
<la-workspace id="ea" routing="hash">
  <section slot="screen-costs">
    <h1 tabindex="-1">Running costs</h1>
    …
  </section>
</la-workspace>
```

```js
document.getElementById('ea').config = {
  source: mySource,
  screens: [{ id: 'costs', label: 'Costs' }],
};
```

- **`id`** is lower-case letters, digits and hyphens, starting with a letter, at most 40 characters, once in
  the list. **`label`** is the entry's text. Anything else stops the workspace with `config-invalid`.
- **Its address** is `/x/<id>` in the workspace's routing: `/portal/#/x/costs` with hash routing. `la-navigate`
  reports it as `{ path: '/x/costs' }` in every mode, so a host that routes in memory still knows the screen is
  open.
- **The host's markup stays in the host's page.** It is shown through a slot of the workspace's shadow root
  while its screen is open and is not rendered otherwise. The host's stylesheet styles it; the workspace's
  styles do not reach it. Its scripts and listeners are the host's.
- **Focus.** After a move to the screen, focus lands on the first `h1` of the host's markup when it can take
  focus, as with `tabindex="-1"`, and otherwise on the workspace's main region.
- **Nothing given.** With no child for the slot, the screen shows its label and says the page shows nothing
  there yet.
- **In Vue**, the children of `<LaWorkspace>` go into the element, so the same `slot` attribute works:
  `<LaWorkspace :config="config"><section slot="screen-costs">…</section></LaWorkspace>`.

## Signing out

The workspace has no sign-in or sign-out of its own. A host that signs people in gives the workspace its
sign-out function as `signOut`, and the top bar then ends with a **Sign out** button.

```js
workspace.config = {
  source: mySource,
  signOut: async () => {
    await endMySession();             // the host's own call that ends its session
    location.assign('/signed-out');   // then leave this page
  },
};
```

- **What the function does.** It ends the host's session and then sends the browser to another page. The
  workspace calls no address itself and does not reload the page. After the function has completed, the button
  stays disabled, because the browser is leaving the page.
- **Unsaved work.** If the draft has changes, the editing session of a view is open or an extension is open in
  the Metamodel Studio, the button first shows *You have unsaved changes. Sign out anyway?* under the top bar.
  The workspace calls the function only after **Sign out** is chosen there. The workspace does not ask a
  second time when the browser leaves the page.
- **The draft.** Before the workspace calls the function, it waits until the draft has been saved for
  recovery. A draft that is kept in the browser is offered again the next time the same version of the model
  is opened.
- **The draft with hosted sign-in.** With [hosted sign-in](#hosted-sign-in), signing out deletes the drafts that the
  browser keeps for the account. If there are any, on this or on another model, the question says how many: *You have
  a draft that is not submitted. Signing out deletes it. Sign out anyway?* The workspace deletes them before it calls
  the function, and puts them back if the function fails.
- **Failure.** If the function throws or its promise rejects, the workspace shows *Could not sign out. Try
  again.* and enables the button again. The workspace does not show the error's own text and dispatches no
  `la-error`.
- **Going back.** A browser can restore the page from its back/forward cache after sign-out, for example when
  the person goes back. The workspace then loads the page again, so that the page does not show the model to
  a person who has signed out. The host answers that request as it answers a browser that is not signed in.
- **Without `signOut`** there is no button. A value that is not a function stops the workspace with
  `config-invalid`.

## The account and its settings

With a hosted sign-in, the top bar shows a round mark with the initials of the account's name. On a platform that
keeps settings for the account, the mark is a button. It opens a panel with the name, the address that the identity
provider verified, and a link to **Settings**. **Sign out** stays a button of its own beside the mark. The panel is
the account's own, so it shows the address whatever `privacy.showContactDetails` says.

**Settings** has a form for each setting, and each form saves its own setting:

| Setting | What it does |
|---|---|
| **Your name** | The name that the other members see beside the account's reviews, versions and shared reports. An empty field takes the name from the sign-in. A name has 1 to 80 characters on one line, with a letter or a digit and without `@`. |
| **Model that opens first** | The model that the host's page opens for the account when the address names none. The form is shown only when your page gives [`modelAddress`](#the-list-of-models) and the source lists the models. |
| **Dates and numbers** | How dates, times and counts are written: as in the browser, or as in one of the listed languages and regions. The language of the words does not change. |

- **Where the settings are kept.** The platform keeps them for the account, so they are the same in every browser.
  The workspace stores nothing of them.
- **The model that opens first** is the host's to apply. The workspace saves the choice. A page of your own that
  mounts the workspace reads it from the platform's `GET …/tenants/{tenantId}/account`, as `settings.firstModel`,
  when the page's address names no model. The Linked.Archi Platform's own page opens that model by itself.
- **Dates and numbers.** With an account that has settings, dates and times are written in the chosen format, and
  as the browser writes them when the account chose none. So are the counts on Home and in Inventory. Without
  such an account, as with a local file, they follow `locale`. The words follow `locale` in both cases.
- **Two pages at once.** A save names the settings as the page last read them. If another page changed them since
  then, nothing is saved: Settings says so and shows the settings as they are now.
- **An earlier platform**, or a source without settings, gets the mark without the button and has no Settings.
  With bearer credentials there is no mark and no Settings.

A source of your own offers the same through `account`, as [Writing a model source](#writing-a-model-source)
describes.

## The list of models

If your page can open different models, the model's name in the top bar can open a list of them. Give the
workspace `modelAddress`, a function that returns the address of the page for a model. This example is a page
that reads the model from its own address:

```js
workspace.config = {
  source: {
    kind: 'platform',
    authentication: 'session',
    modelId: new URLSearchParams(location.search).get('model') ?? 'shop',
    // and the other settings of the source
  },
  modelAddress: ({ id }) => `/ea/?model=${encodeURIComponent(id)}`,
};
```

- **What the list shows.** It shows the models that the signed-in account can read, under the names of their
  workspaces. Each entry has the model's name and, under it, the model's identifier, because two models can have
  the same name. A model whose name the platform has not recorded is shown by its identifier. The open model is
  marked *Open now*. A list of more than ten models has a search field for names and identifiers.
- **What the function does.** It receives `{ id, workspaceId }`, the source's identifiers of the model and of its
  workspace. It returns an address, which can be relative to the page. The page at that address has to open that
  model, because the workspace does not change the model of a page that is already open.
- **Choosing a model.** Each entry is a link, so the browser loads the page at its address, or opens it in a new
  tab. If there is unsaved work, the browser asks before it leaves the page.
- **In Administration.** The section **Models** links to the same addresses, also for a model that was just added.
- **Reading the list.** The workspace reads the list each time it is opened. If that fails, the list says why and
  has a **Try again** button.
- **Which sources have a list.** The platform source has one with [hosted sign-in](#hosted-sign-in), also when the
  host sets an `access` limit, and has none with bearer credentials. A
  [source of your own](#writing-a-model-source) has one when it has a `modelChoices()` function.
- **Without `modelAddress`**, or with a source that has no list, the model's name is a text. If the function throws,
  or if the address is not an http or https address, the model is listed without a link. A value that is not a
  function stops the workspace with `config-invalid`.

## Attributes

They take precedence over the same settings in `config`.

| Attribute | Value | Example |
|---|---|---|
| `model` | the IRI of the model to open | `model="https://example.org/ea/model"` |
| `version` | a version identifier of the source | `version="v7"` |
| `routing` | `history`, `hash` or `memory` | `routing="hash"` |
| `base` | the base path for history routing; alone, it means history routing | `base="/ea/"` |
| `locale` | a language tag | `locale="de"` |

## Events

All bubble and are `composed`, so a listener on the element or any ancestor receives them.

| Event | `detail` |
|---|---|
| `la-ready` | `{ model, version }`: the model the workspace opened, or nulls when the source has none |
| `la-navigate` | `{ path }`: the workspace's route |
| `la-select` | `{ iri }`: the selected element (from W03) |
| `la-dirty` | `{ dirty, changes }`: when the draft gains its first change or loses its last (from W04) |
| `la-change-submitted` | `{ changeSet, reviewId }` after the platform stages a proposal |
| `la-error` | `{ code, message }`, with `code` one of `config-invalid`, `source-unavailable`, `source-failed`, `routing-taken`, `internal` |

## Routing

| Mode | The workspace's screens | Use it when |
|---|---|---|
| **memory** (default) | not in the address bar; the host's URL is left alone | the workspace is one part of a page |
| `hash` | after `#`: `/portal/#/inventory` | the page is static, and the workspace may have the fragment |
| `history` | under a base path: `/ea/inventory` | the server sends the page for every path under the base |

Only one workspace on a page routes through the address bar. Another that asks for `hash` or `history` routes in
memory and dispatches `la-error` with `routing-taken`.

## Theming

The workspace's look is set by CSS custom properties on the element. Set them in the host's stylesheet, on the
element itself, not on an ancestor:

```css
la-workspace {
  --law-accent: #0a7c6e;
  --law-font-sans: 'Inter', system-ui, sans-serif;
}
```

| Property | Default | Used for |
|---|---|---|
| `--law-topbar-bg` | `#101f2e` | the top bar |
| `--law-topbar-text`, `--law-topbar-text-strong` | `#c9d4de`, `#ffffff` | top-bar text, and the current screen |
| `--law-topbar-line` | `#2c4258` | top-bar chips |
| `--law-accent`, `--law-accent-soft` | `#00baa3`, `#e6f7f3` | the current screen's marker, highlights |
| `--law-accent-strong` | `#126b62` | primary buttons, with white text on it; the name above Home's title and Home's counts |
| `--law-link` | `#1f7e94` | links |
| `--law-text`, `--law-text-muted` | `#1b2c3d`, `#52677b` | text |
| `--law-bg`, `--law-surface`, `--law-surface-soft` | `#f5f7fb`, `#ffffff`, `#eef1f7` | backgrounds |
| `--law-border` | `#e2e8f0` | rules and borders |
| `--law-danger`, `--law-warning` | `#d55342`, `#efc945` | violations, warnings |
| `--law-focus` | `#00baa3` | the focus outline |
| `--law-radius` | `4px` | corners |
| `--law-font-sans`, `--law-font-mono` | IBM Plex Sans / Mono, then system fonts | text, identifiers |
| `--law-font-size` | `13px` | body text |
| `--law-brand-mark-height` | `20px` | the height of the mark `branding.mark` names |

The workspace loads no fonts. IBM Plex is used when the host provides it, and system fonts otherwise. Nothing else
of the host's styles reaches inside, and none of the workspace's styles reach out.

## Content Security Policy

The workspace runs under a policy with no `unsafe-inline` and no `unsafe-eval`. This is the policy the host test page
is served with (`scripts/serve.mjs`):

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: https:;
connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
```

- **`wasm-unsafe-eval`** lets the RDF store and the validation worker compile their WebAssembly.
- **Workers** load from the workspace bundle's origin. Serve the emitted worker and WASM files with the rest
  of `dist/`. A policy with an explicit `worker-src` allows these with `worker-src 'self'`.
- **`connect-src`** must also name the platform or SPARQL endpoint a source talks to.
- **Frames.** The workspace frames two documents of its own asset base, `la-gram-session/index.html` and
  `metamodel-studio/index.html`, each served with the policy [Configuration](#configuration) gives for it. A
  policy with an explicit `frame-src` allows them with `frame-src 'self'`.
- **Styles** are one constructed stylesheet in the shadow root, so `style-src` needs nothing for them.
- **Report PNGs** render the standalone SVG through an in-memory data image. Keep `data:` in `img-src`
  when enabling these downloads.

## Writing a model source

A host with its own backend gives an object implementing `ModelSource` (`src/sources/model-source.ts`):
`capabilities()`, `listModels()` and `open()`, which returns an `OpenModel`. The capabilities decide what the
workspace offers:

- with `write: 'none'` it is read only;
- with `administer: false` there is no Administration;
- with a `workspaceName()` function on the open model's `platform`, the title of Administration names the hosted
  workspace that the model belongs to;
- with `manageMembers: true` and a `members` API on the open model's `platform`, Administration manages the
  hosted workspace's members. The capability decides: the API may be present without it, and is used only
  while `capabilities()` reports it. Invitations are offered when the member list has an `invitations`
  array;
- with `manageMembers: true` and both a `members` and a `models` API on the open model's `platform`, Administration
  lists the workspace's models (`src/sources/workspace-models.ts`), and offers **Add model** where the list's `add`
  is true. The API's `assets` answers the metamodels that a new model is read with. `add` answers the stored model
  and whether it is new. To be sent again safely, a request for a model that the workspace has already under the
  same identifier answers that model, with `created: false`. Where the list's `manage` is true, the section also
  offers **Turn on editing** and **Remove**, which call `enableEditing` and `remove` with the model's identifier. An
  error with a `status` of 400, 409 or 422 counts as a refusal, and its `message` is shown;
- with `manageServicePrincipals: true` and a `servicePrincipals` API on the open model's `platform`,
  Administration manages the hosted workspace's service principals and their keys
  (`src/sources/workspace-service-principals.ts`). As for members, the capability decides. Creating a
  service principal and issuing a key answer the list and the key, which is shown once and not kept;
- with `createBranch` on the open model's `platform`, the bar offers **New branch**, and with `git` there,
  Review offers the Git controls its `canDeliver` and `canSubmit` allow;
- with `metamodelSets` among the capabilities and a `metamodelSets` API on the open model's `platform`,
  Administration lists the metamodel sets the model's workspace published, and offers publishing where the
  list's `publish` is true. Publishing answers the stored set and whether it is new
  (`src/sources/metamodel-sets.ts`). Where the list also names the `namespace` its sets are under, and the
  open model declares a metamodel that came from the bundled assets, the section offers **New extension**, in
  the Metamodel Studio; where the API has `documents` too, which answers a stored set's documents with the
  file names they were sent under, it offers **Edit next revision** beside the latest revision of each set.
  Where the capability's `adopt` is true and the open model's `platform`
  has `adoptMetamodelSet`, the section offers **Adopt**: the function answers another open model, of the
  same version, that loads the set, declares its metamodels as its first change and names the set as its
  `platform.adoption`. Each listed set has its `revision` at its address. Where the open model is on a set
  and its `platform` has `moveToRevision`, the section offers **Use this revision** beside the other
  revisions of that set: the function answers another open model, of the same version, that loads the
  revision and changes nothing, with `platform.adoption` naming the revision and, as `from`, the set the
  version is on. A review that puts a model on a set, or on another revision of its set, names it as its
  `assetBundle`;
- with `history: true` and a `history()` function on the open model, the fact sheet's **History** lists what each
  version changed in the element. The function is given the element's IRI and answers a page of the versions that
  changed the element or a relationship with an end at it, newest first, each with its changes (`HistoryPage`).
  The page's `next` comes back as the second argument for the next, older page. The stub source answers with its
  one version;
- with `sharedReports` among the capabilities and a `sharedReports` API on the open model's `platform`, Reports
  lists the model's shared report definitions. The capability's `add` and `manage` say whether the user shares
  definitions and removes other users'. Each change carries the revision of the list it was prepared against
  and answers with the list as it is afterwards (`src/sources/shared-reports.ts`);
- with `searches` among the capabilities (`SearchAccess`) and a `searches` API on the open model's `platform`
  (`ModelSearches`, `src/sources/model-searches.ts`), Inventory keeps its searches at the source and not in the
  browser. `list()` answers the shared searches of the model and the account's own. The workspace calls it when
  the model is opened, each time that the panel is shown, before it opens a search from an address in a page
  that is already open, and after a refusal that leaves the list in doubt. It calls `list()` once more when a
  change to a search ended while a list was on its way, because that list may be from before the change. Each
  search has an `id` that is a UUID in lower case, a `revision` of 64 hexadecimal digits in lower case, a
  `name`, a `definition`, and says whether it is `shared`, the account's `own`, a `favourite` and the one that
  Inventory `opensFirst`. The source keeps the definition as it is given: JSON with a `kind`, which the
  workspace writes and reads. `add`, `change` and `remove` keep, change and remove one search, and `mark` sets
  or clears one of the account's two marks. A change and a removal carry the revision that the account saw.
  `change` answers the search as it is afterwards, or nothing when the account no longer sees the search,
  because it stopped the sharing of another account's search. An error with a `status` of 412 says that the
  search has changed since that revision, and can carry the search as it is now as `search`. A `status` of 400
  says that the source refuses the name, the description or the definition, 404 that the search is gone or is
  not shared with the account, and 403 that the account may not make the change. A `status` of 409 has the
  `code` `search_exists` for a name that is taken, or `search_limit` when the source keeps no more searches. A
  session that reads only a part of the model has no searches, whatever the source offers;
- with a `modelChoices()` function on the source, the model's name in the top bar opens a list of the models that
  the account can open, when the host also gives [`modelAddress`](#the-list-of-models). The function answers the
  workspaces with their models (`WorkspaceModels`). Each model has an `id`, a `label` when the source knows its
  name, and `current: true` when it is the one that this source opens;
- with an `identity` (`SourceIdentity`), the workspace knows the signed-in account. The top bar shows the
  initials of its `name`, or of its `address` when it has no name, and its `actorId` finds the account's own
  reviews. Home lists the fact sheets that the account subscribes to: those of the resource `iri` when the source
  gives one, and otherwise those of the subscriber with the e-mail address in `address`. A source that gives the
  address as `name` and no `address`, as sources did before `address` was added, works as before;
- with an `account` (`OwnAccount`, `src/sources/account.ts`) on the source, the mark in the top bar opens
  [the account's panel and Settings](#the-account-and-its-settings). `read()` answers the account's `name`, the
  name it chose (`chosenName`), the name from its sign-in (`providerName`), its `settings` and a `revision`.
  `change(revision, change)` saves a change that was prepared against that revision and answers the account as it
  is afterwards. In a change, a value sets the name or a setting, `null` takes it back to its default, and what is
  left out stays as it is. An error with a `status` of 400 says that the source refuses the value, 412 that the
  account has changed since the revision, and 404 or 403 that the source keeps no settings for this account;
- a review, a version in History and a shared report definition can carry an `authorName`, and a member of the
  workspace a `name`. The workspace shows another member by that name. Without one it shows **Member** and the
  last four characters of an id of the form `oidc-` and 64 hexadecimal digits. Another id, and a person's name
  with an `@` in it, are shown only when `privacy.showContactDetails` is `true`, because they may hold an address.

Return catalogue metadata from `listModels()` and a fresh session from each successful `open()` or optional
`importFile()`. The workspace calls `close()` when it replaces or disconnects the session, including sessions
that finish opening after disconnect.

The local source accepts `InventoryQuery.relations`. Each clause supplies a relationship `typeIri` and a
`target` with `kind: 'element'` or `kind: 'type'` and an `iri`. The clauses match outgoing relationships with
OR and combine with the text and type filters with AND. The relation control is available on the editable
model session where the workspace can read the source RDF.

The local source also accepts `InventoryQuery.properties`. Each condition specifies a SHACL field `path` and
`test`. Tests `any` and `none` check presence and absence. Test `is` expects an RDF value descriptor and
`contains` expects text. All conditions must hold, and a field must apply to the element's type. The property
picker is available where the local session loads the model's shapes.

Give the adapter a stable, non-secret `sourceId` unique to that source within the embedding site's origin
to retain drafts and the searches of Inventory after a reload. Draft recovery requires the same model IRI,
base and metamodel asset pins. The searches follow the model IRI across versions. Without a
`sourceId`, the draft and the searches stay in memory for the lifetime of the adapter object on
the page. An adapter that keeps the searches itself, with the `searches` capability, needs no `sourceId` for them.

An adapter for a service with sign-in can keep the draft by account instead. Give it a function `draftScope()` that
returns the address of the service, an id of the account and the address of the model, once the account is known. The
open model needs a `platform` with its branch. The draft is then kept until sign-out, as
[Hosted sign-in](#hosted-sign-in) describes.

The stub source, `createStubSource()` from `@linked.archi/workspace/testing`, is a small example. It is meant for
tests and demonstrations, not as a template for data handling. The interface is a draft until W05.
