# Design

An authored SELECT with `arch:resultKey "interfaceFlows"` supplies named `?source`, `?flow` and
`?target` bindings, with optional `?kind` for a relationship type label. The shared section renderer
shows readable directed rows with workspace fact-sheet links. Question eligibility, result invalidation
and CSV use the existing Reports path.

The ArchiMate query definitions live in linked-archi-meta. Each version selects qualified flows with an
application interface endpoint. The local browser check serves the exact authored question documents
to both applications using their existing asset loaders. Kernel packaging follows the shared asset update.
