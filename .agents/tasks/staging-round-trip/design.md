# Design

**What the run shows.** Two people change the same model at the same time, one in Workspace and one in
la-gram through Git. The platform takes both changes through review and merges them into one version,
and both tools then open that same version. The automated runs already show this with a test sign-in
and a stand-in for la-gram's connection to the forge. The run on staging shows it once with the deployed
sign-in, real accounts and la-gram's own GitLab connection.

**Binding.** Staging's editable Shop model (`shop-diagram-test`, Git store) has a Git binding as in
"Connect a hosted Git repository" of the platform's `docs/hosted-foundation.md`: a working and a publication
repository of its own, the service's SSH key generated on the server, pinned GitLab host keys, and an outbox
under the service's data directory. The four repositories of the forge qualification are not reused: their
`published/main` already holds that run's history, which staging's model does not share.

**No request made by hand.** Decision confirmed on 2026-12-10: the run uses the tools' own screens only.
Workspace got *New branch*, and on Review a Git panel with *Publish to Git* and *Submit Git changes for
review* (Req 9.10, WD-70). The platform reports the Git state of a branch and, where the binding sets
`start-working-refs`, starts the working branch at each delivery, so nobody prepares it in a Git client.
Staging's binding sets it, and its service key may push to the working repository for that.

**Who does what.** Both Shop accounts are administrators with access to change the model. A Git
submission and a merge need a publisher other than their author, so one account submits and previews, the
other publishes.

**Sequence.** A is one account, B the other.

1. A, Workspace on `main`: *New branch*, `diagram-work`. On Review: *Publish to Git*. The panel then shows
   `work/diagram-work` at the published commit.
2. A, la-gram: *File › Git › Open from Git…*, the working repository's address, branch `work/diagram-work`,
   file `model.trig`. Move a node on a diagram. *Save to Git*.
3. A, Workspace on `diagram-work`, Review: *Refresh Git status*, then *Submit Git changes for review*.
4. B, Workspace on `diagram-work`, Review: choose the submission, *Publish*.
5. A, Workspace on `main`: rename an element, submit it; under optional review *Submit to branch* is enough.
6. A, Workspace on `main`, Review: merge source `diagram-work`, *Preview merge*. B publishes the merge.
7. Either, Workspace on `main`, Review: *Publish to Git*.
8. la-gram: open `model.trig` from `published/main` in the publication repository. Workspace: *Refresh
   version*. Compare the diagram and the renamed element in both.

**Evidence.** The delivered commit's parents and `linked-archi-version.json`, the SHA-256 of the delivered
TriG against the platform's version, the audit events of the two accounts, and what both tools show.
