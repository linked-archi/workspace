# Requirements

The E3 exit of the platform plan, on a model the platform hosts, on Git and on RDF4J:

- A diagram created or edited in the workspace is published through review and opens unchanged in la-gram:
  the same RDF, and the same drawing (Req 13.2, 13.3).
- A spreadsheet import is reviewed as a change set before it is published: the import's preview in
  Inventory, then the platform's review, by another account under the four-eyes policy (Req 6.6, 9.4).
- Each report runs against a pinned version of the model (Req 12.2). A definition can be shared with the
  members of the workspace who can open the model, not only kept in one browser (Req 12.2, 12.13).
- A field added as a pinned extension of the loaded metamodel appears in both tools after a reload, with the
  base vocabulary intact (Req 14.2). Tag groups and subscription roles are edited the same way (Req 14.3).

Held from the earlier work:

- The server authorizes every request; a control the workspace hides grants nothing (TEN-03).
- A change reaches a model as a change set against a base version (PD-08).
- The platform stores and serves asset sets, the authoring engine generates them, and the kernel reads them
  (PD-16). The workspace builds no triples of its own (PD-14).
- A version names its asset bundle by identifier and SHA-256, and a tool opens the version only with the
  documents that pin names (Req 2.3).
