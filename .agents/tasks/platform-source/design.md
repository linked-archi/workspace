# Design

The host provides its platform tenant and model, a token callback, and a manifest for the pinned
bundled asset files. The source checks the manifest digest against the version and each document's
bytes before handing it to the kernel loader. Server versions remain opaque and distinct from
local snapshots.

The source diffs the kernel's partitioned TriG and sends separate added and removed RDF payloads.
The branch and review controls use the existing file toolbar and Review screen. The host can hand
off a review by its ID. Published versions are reloaded from the server with the same pin checks.
