# Tasks

Started on 2026-12-10.

- [x] Check the forge qualification against the E2 exit. The run of 2026-12-10 against four private test
  repositories on GitLab.com (Git and RDF4J; la-gram web `0.6.0`, la-gram-git `0.1.2`) passed. Read back
  from the forge the same day: each `published/main` ends in a merge commit with two parents over the
  Workspace and the la-gram version, the delivered TriG has the SHA-256 that `linked-archi-version.json`
  records, the manifest names the four graphs and asset pin `5bfcc619…`, and `published/*` accepts pushes
  from the service key only, with no force push.
- [x] The build on staging (hosted JAR `20c64413…`, Workspace `0.1.1-staging.20261210.3`) passes the local
  hosted two-tool run on Git and RDF4J: `make qualify-hosted-two-tool` in the platform, 2026-12-10.
- [x] Two private GitLab.com projects for staging's `shop-diagram-test`, a working and a publication
  repository. Decision confirmed on 2026-12-10; created the same day. The service key is the only writer
  of `published/*` (no force push) and reads the working repository; the qualification's editor key writes
  the working repository and reads the publication repository.
- [x] Staging bound on 2026-12-10: service key generated on the server and kept there, GitLab's host key
  pinned (`SHA256:eUXGGm1Y…`), outbox under the service's data directory, the binding in the hosted
  configuration. The service identity listed both repositories before the change; the server restarted
  and serves the same Workspace module; the earlier configuration is in the server's backup folder.
- [x] 2026-12-10, the steps that had no control. Decision confirmed on 2026-12-10: no request made by
  hand, so the product is completed first. Workspace: *New branch*, and a Git panel on Review with
  *Publish to Git* and *Submit Git changes for review* (Req 9.10, WD-70). Platform: the Git status of a
  branch, and the binding option `start-working-refs`, with which a delivery starts the working branch.
  The platform's Git qualification covers the option on a third repository pair; the local two-tool
  browser run now clicks the three controls.
- [x] Deployed to staging on 2026-12-10 (decision confirmed the same day): release
  `git-controls-0cc5037062ad-f77dba87` serves Workspace `0.1.1-staging.20261210.4` with the tested bytes
  (entry SHA-256 `38f144f17287151e978842087c60c6ea4e67f2596e7903a9813324e7f39c90f5`); the binding sets
  `start-working-refs`; the service key may push to the working repository, which a dry-run push from
  the server confirmed before the change; `published/*` still accepts the service key only. The schema
  stayed at version 6, and the Git status route answers 401 without a session. The preceding release
  stays on the server, with the earlier configuration and a registry dump in its backup folder. Before
  the run the model has the branch `main` only and neither repository holds a `work/` or `published/`
  branch.
- [ ] The run itself, signed in with both Shop accounts, in the order of the [design](design.md).
- [ ] Record the evidence here, in `specs/workspace/tasks.md` (W05) and in the platform's `docs/plan.md`.
