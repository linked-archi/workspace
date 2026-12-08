# Requirements

- Open and refresh a configured model and branch at an immutable version, using the RDF and metamodel
  pins in the version manifest (Req 2.3).
- Submit named-graph deltas, inspect the exact candidate, and publish or display a conflict in the
  existing Review screen (Req 9.4–9.5).
- Keep draft recovery scoped to the source, branch, version, and assets. Switch models or branches
  only when navigation can preserve the draft (Req 9.8).
- Open a model with the hosted platform's OIDC session, obtain fresh CSRF values for writes and use
  the current server's model capabilities (Req 1.3, 2.3, 16.2).
- Open only the graphs the platform grants for read-only inspection. Require the model graph to load
  its pinned metamodel and retain exact graph identity and digest checks (Req 2.3 and PD-11).
- Let an authorized editor choose the target or source for each supported merge conflict group in
  Review. Stage the validated candidate with both parent versions and the original review ID.
  Keep both heads intact until publication and require a fresh preview if either head moves (Req 9.5).
