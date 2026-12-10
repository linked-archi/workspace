# Tasks

- [x] Open a submitted or published review from the current branch by its display label. Preserve the
  original target and candidate for diagram comparisons. Load the effective review policy from the
  hosted source. Workspace administrators can change it. With optional review, editors inspect the
  draft and select **Submit to branch** to publish it themselves or **Submit for review** to request
  publication by a curator. See the [W05 qualification](../../specs/workspace/tasks.md#w05-platform-source).

- [x] Resolve the platform source and verify exact RDF and bundled assets.
- [x] Connect branch switching, refresh, submit, inspect, merge preview and publish through Review.
- [x] Browser qualification on 2026-12-05 passed on disposable Git and RDF4J stores. See
  [W05 evidence](../../specs/workspace/tasks.md#w05-platform-source).
- [x] Connect the platform source to hosted OIDC sessions and CSRF, read capabilities from the server,
  and qualify a signed-in Workspace proposal, review, publication and reload on Git and RDF4J (2026-12-07).
  `tests/platform-session.test.ts` checks credential selection, fresh CSRF values and account changes.
  `scripts/verify-hosted-oidc.mjs` runs through the platform's `make qualify-workspace-oidc` target.
- [x] Open and qualify graph-scoped snapshots in read-only Workspace sessions (2026-12-08).
  The OIDC browser run passes on Git and RDF4J. See [W05 evidence](../../specs/workspace/tasks.md#w05-platform-source).
- [x] Resolve a hosted merge by choosing the target or source for each supported conflict group, then
  stage the validated result for review on Git and RDF4J (2026-12-08). The signed-in browser run
  verifies both conflict types, publication policy and stale heads. See [W05 evidence](../../specs/workspace/tasks.md#w05-platform-source).
- [x] Compare the verified target and candidate by concept and changed view before publication (2026-12-10,
  Req 9.4, WD-67). A separate curator inspects the actual la-gram geometry and field edit in the
  browser on Git and RDF4J. See [W05 evidence](../../specs/workspace/tasks.md#w05-platform-source).
- [ ] Qualify outbound Git delivery and the full two-tool reload.

## Companion platform files

- `contracts/openapi-editing.json` and `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedModelApi.kt`
  expose the current model editing capabilities.
- `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedModelRegistry.kt` and
  `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedModelWrites.kt` share the workspace role checks.
- `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedPlatformApp.kt` configures the fixed sign-in landing path.
- `hosted/src/test/kotlin/org/linkedarchi/platform/hosted/HostedWorkspaceOidcIntegrationTest.kt`,
  `hosted/src/test/kotlin/org/linkedarchi/platform/hosted/HostedTestRuntime.kt`, and
  `hosted/src/test/kotlin/org/linkedarchi/platform/hosted/SyntheticOidcIssuer.kt` exercise actual sign-in,
  publication and audit against disposable stores.
- `Makefile`, `hosted/build.gradle.kts` and `scripts/qualify-hosted-models.py` run the disposable qualification.
- `docs/hosted-foundation.md` and `docs/plan.md` record the host configuration, evidence and remaining work.

For the scoped opening increment, the companion changes extend the real browser fixture in
`hosted/src/test/kotlin/org/linkedarchi/platform/hosted/HostedWorkspaceOidcIntegrationTest.kt` and record
the behavior and evidence in `docs/hosted-foundation.md` and `docs/plan.md`.

### Hosted conflict resolution

- `app/src/main/kotlin/org/linkedarchi/platform/editing/CanonicalModelCodec.kt` and
  `app/src/main/kotlin/org/linkedarchi/platform/editing/EditingRdf.kt` pass the choices to the pinned codec.
- `app/src/main/kotlin/org/linkedarchi/platform/editing/EditingService.kt`,
  `app/src/main/kotlin/org/linkedarchi/platform/editing/EditingStore.kt` and
  `app/src/main/kotlin/org/linkedarchi/platform/editing/PublishedModelEditor.kt` stage an immutable
  review and enforce its pinned heads.
- `contracts/openapi-editing.json`,
  `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedEditingApi.kt` and
  `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedModelWrites.kt` define and audit the
  hosted resolution request.
- `model-codec/src/merge.ts` and `model-codec/src/model-codec.ts` group related conflicts and apply
  the kernel's choices while preserving compatible RDF edits.
- `hosted/src/test/kotlin/org/linkedarchi/platform/hosted/HostedWorkspaceOidcIntegrationTest.kt`
  verifies the signed-in flow, publication lineage and audit records after restart on Git and RDF4J.
- `docs/hosted-foundation.md` and `docs/plan.md` describe the API and track the Phase B evidence.
