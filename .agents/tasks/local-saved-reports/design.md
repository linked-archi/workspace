# Design

Use the Saved section in Reports to keep a private list scoped by source kind, source ID and
model IRI. Both saved view lists use the same IndexedDB transaction code and page-memory fallback.
Inventory retains its existing database, key and record format. Reports have a separate database.

Definitions store question IRIs and effective parameter IRIs, a table toggle, a severity, or
two property paths. Record the loaded asset digest. On open, check the current digest and the
availability of the question, bindings or fields. The store reads the current RDF version and draft
when rendering or running the report. Keep the saved list separate from result rows and RDF exports.
