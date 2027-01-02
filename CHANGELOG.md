# Changelog

What changes for those who put the Workspace into a page of their own or use it. Each version on
[npm](https://www.npmjs.com/package/@linked.archi/workspace) has an entry here, which is also the text of its
[release on GitHub](https://github.com/linked-archi/workspace/releases). The
[Linked.Archi Platform](https://github.com/linked-archi/platform) serves newer builds than npm has, and its own
changelog says which build each of its releases holds.

## Unreleased

### Added

- **Models of a workspace, in Administration.** On the platform, an administrator sees the workspace's models and adds
  one from a file or as an empty model. The administrator also turns editing on for a model that was imported on the
  server, and removes a model.
- **Another name for a model.** **Rename** on Home changes the name of the open model, in the draft like any other edit.
- **A list of models behind the model's name** in the top bar, if your page gives the function `modelAddress`.
- **Your name and mark in the top bar** (`branding`), **screens of your own** (`screens`) and a **Sign out** button that
  calls your function (`signOut`). The theme property `--law-accent-strong` colours the primary buttons.
- **Reviews and subscriptions on Home.** On the platform, Home lists the reviews that wait, your own proposals and what
  was published last. It also lists the fact sheets that you subscribe to. Review says who proposed a change.
- **History in a fact sheet.** On the platform, it lists the versions that changed the element or its relationships.
- **Metamodel sets, in Administration.** On the platform, an administrator publishes the metamodels of an organization,
  makes an extension in the [Metamodel Studio](https://github.com/linked-archi/metamodel-studio) inside the Workspace,
  and moves a model to another revision of its set.
- **Service principals, in Administration.** On the platform, an administrator gives programs a key, a role and access
  to models.
- **Access to all models at once.** In a workspace with more than one model, the form for a member has one choice for
  all of them.
- **Names of people.** On the platform, Review, Home, History, Shared reports and the member list name a person by
  name. A member without a name is shown as **Member** with the last four characters of the account's id.
- **Your own settings.** On the platform, the mark in the top bar opens your name, your address and **Settings**.
  There you set the name that the other members see, the model that opens first, and how dates and numbers are
  written. The platform keeps them, so they are the same in every browser.
- **Shared searches in Inventory.** On the platform, a search of Inventory is kept for the model and not in the
  browser. It is yours alone until you share it with everybody who reads the model. You mark favourites, which
  **Jump to** lists, choose the search that Inventory opens with, and copy the address of a search to send it.
  When two people change one search, the second **Save** is refused and says so.
- **Filters that find nothing.** Inventory names the filters that nothing in the model matches, for example a type
  that the model no longer has.
- **For a source of your own:** `identity.address`, the account's e-mail address beside its `name`, and `account`,
  which reads and changes the account's name and settings. Reviews, versions and shared report definitions can
  carry an `authorName`, and members a `name`. With the capability `searches` and a `searches` API on the open
  model, the source keeps the searches of Inventory.
- **CSV files with semicolons or tabs** can be imported, as Excel saves them in most of Europe.
- **The licences of the packages in the build**, in `third-party-licences.txt`.

### Changed

- **Saved views are now Searches.** In Inventory, the **Searches** button takes the place of **Saved views**. A
  search keeps the filters, the columns and the sort under a name, and the views that a browser keeps for a local
  file are listed as searches. **Save** changes the open search, **Save as…** keeps a new one or a catalog, and
  **Close search** shows every element again.
- **Dates and counts follow the account's settings.** With a hosted account that has settings, dates and times are
  written in the format that the account chose, and as the browser writes them when it chose none. They no longer
  follow `locale` there. The counts on Home and in Inventory are written in the same format, so ten thousand is
  `10,000` in English. Without such an account, both follow `locale`, as dates did before.
- **The mark in the top bar has the initials of the account's name**, where the platform sends one, and no longer
  those of its address.
- **A draft on the platform is no longer lost when the page is loaded again.** The browser keeps the changes until you
  sign out and offers them again, also after somebody else has published a newer version. Signing out deletes them, and
  the Workspace asks first.
- **The kernel is newer: 0.1.17.** It draws ArchiMate's symbols with outlines. A merge keeps the custom properties
  of an element that one side deleted and the other side changed.
- **Exported CSV files start with a byte order mark**, so that Excel shows accented letters. A program that reads these
  files has to skip the mark.
- **Saved report definitions open with other metamodel files** than those they were saved with, if their question and
  fields still exist. The Workspace says that the metamodel has changed.
- **A review lists what each validation finding says.** Until now, it showed most of them by their severity only.
- **The buttons in Members and access stay above the lists**, and Administration names its workspace.

### Fixed

- Two relationships between the same elements can share one direct statement. Deleting one of them no longer removes
  the statement that the other one needs.
- The Review screen no longer fails for a model that has a text where a label or a picture belongs.
- A theme now also reaches the primary buttons, the name above Home's title and the figures on Home.

### To do when upgrading

- On a platform that keeps searches, Inventory no longer lists the views that a browser kept for a model of that
  platform. This concerns a page that gives its platform source a `sourceId`. Keep them again as searches.
- Serve the new folder `metamodel-studio/` beside `la-workspace.js`, with the policy that
  [Embedding the workspace](https://github.com/linked-archi/workspace/blob/main/docs/embedding.md) gives. Without it,
  Administration cannot open the Metamodel Studio.
- Keep `third-party-licences.txt` with the files that you serve, because most of the licences ask that their text goes
  with every copy.

## 0.1.0 — 2026-12-09

The first version of the Linked.Archi Workspace on npm, published on 9 December 2026:
[`@linked.archi/workspace` 0.1.0](https://www.npmjs.com/package/@linked.archi/workspace/v/0.1.0).

```sh
npm install @linked.archi/workspace@0.1.0
```

The Workspace is an enterprise architecture workspace for [Linked.Archi](https://meta.linked.archi/) models in RDF. You
put it into your own page as the custom element `<la-workspace>` or as a Vue plugin. [Embedding the
workspace](https://github.com/linked-archi/workspace/blob/v0.1.0/docs/embedding.md) says how.

### What it has

- **Inventory and fact sheets** for the elements of a model, with the fields, relationships and names of the metamodel
  that the model declares. ArchiMate 4.0 is included.
- **Editing in a draft**, with validation, a list of the changes, and undo.
- **Spreadsheets**: export to CSV and Excel, and import with a preview.
- **Reports**, such as a capability map, a dependency matrix, a lifecycle roadmap and data quality.
- **Diagrams made in [la-gram](https://github.com/linked-archi/la-gram)**, to look at, and to edit in la-gram inside the
  Workspace.
- **Models from a file or from the [Linked.Archi Platform](https://github.com/linked-archi/platform)**, with branches
  and reviews.

### Good to know

- **The platform serves a newer build than this version.** To use the current Workspace, run the
  [platform](https://github.com/linked-archi/platform/releases/latest), which has it built in.
- The next version on npm follows the next release of la-gram, whose packages the Workspace uses.
