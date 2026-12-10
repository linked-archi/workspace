# Design

The host provides its platform tenant and model, an authentication mode and a manifest for the pinned
bundled asset files. The source checks the manifest digest against the version and each document's
bytes before handing it to the kernel loader. Server versions remain opaque and distinct from
local snapshots.

The source diffs the kernel's partitioned TriG and sends separate added and removed RDF payloads.
The branch and review controls use the existing file toolbar and Review screen. The built-in source lists reviews by branch and loads the selected candidate by its ID. Published versions are reloaded from the server with the same pin checks.

Session authentication uses the hosted origin's cookie and CSRF endpoint. Server capabilities and
optional host limits determine the offered actions. The source checks for a principal change and keeps
session-mode draft recovery in the page.

For `complete: false`, verify the visible graph list and RDF, require the model graph, and open a
read-only kernel projection of the asserted data. Branch switching and refresh stay available. An access
failure during refresh releases the old snapshot. Graph-scoped sessions omit draft, validation, review,
full-model export and saved preferences from the complete model.

Hosted conflict resolution uses the released kernel's merge alternatives. Workspace submits explicit
side choices for the review's group IDs and the expected heads. The server stages a new immutable review
with the resolved candidate, issues a checksum, and retains the original conflict. The Workspace opens
that candidate using the existing digest verification and publication controls.
