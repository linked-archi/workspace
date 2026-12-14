# Tasks

Started on 2026-12-10 by an agent that stopped after drafting `src/sources/workspace-members.ts` and the
member requests in the platform source. Continued and finished the same day.

- [x] Platform: member list, add, replace and remove with revision, last-administrator rule, lock order
  and audit. `hosted/src/test/kotlin/org/linkedarchi/platform/hosted/HostedMembersIntegrationTest.kt`
  runs it on PostgreSQL with signed-in sessions.
- [x] Platform: `manageMembers` in `editing-access`, the requests and schemas in
  `contracts/openapi-editing.json`, the guide in `docs/hosted-foundation.md`, the plan.
- [x] Workspace: source, store and the Members and access section, with messages and styles.
  `tests/workspace-members.test.ts`, `tests/platform-session.test.ts`, `tests/session-lifecycle.test.ts`.
- [x] Workspace: README, embedding guide, Req 14.4, WD-69, the W05 checklist.
- [x] Signed-in browser run on Git and RDF4J: an administrator revokes and restores a member's access to
  a model in the section. `scripts/verify-hosted-workspace-delivery.mjs` in the platform.
- [x] Staging: deploy the qualified build and make both Shop accounts administrators of the Shop
  workspace. Decision confirmed on 2026-12-10; done the same day. Release
  `members-c1d899494976-20c64413` serves Workspace `0.1.1-staging.20261210.3`; the public module has
  the tested bytes (entry SHA-256 `fca851d8d2ec7a65987155edeeea42d4f301d50b18194e16e02c40a8fba5e928`),
  the server started on schema version 6 with no migration, and the member list answers 401 without a
  session. In `staging`/`diagram-qualification` the two memberships went from editor and curator to
  administrator, each keeping all four graph grants on `shop-diagram-test`. The preceding release
  `shop-e8080ca22cf0` stays on the server; the earlier configuration, a registry dump and the
  memberships before and after are in the server's backup folder for this release.
- [ ] To check by hand on staging, signed in with each Shop account: Administration shows Members and
  access with both accounts as administrators; a change made in it applies on the other account's
  next request.
- [x] 2026-12-10, one access choice per model in place of the table of graphs: not set, no access, read,
  read and change. The platform still stores a grant per graph; the form writes all four together and
  keeps a partial grant an operator made. Unit tests and the packaged OIDC browser run on both stores
  pass with preview archive `0.1.1-staging.20261210.4`. Deployed to staging on 2026-12-10.
- [ ] Recorded 2026-12-10, not started, to decide: access by view, by element type or by element owner.
  PD-11 rules out a decision per element, so this needs a platform decision first.
- [x] The member-managing role is the administrator, as built. Decision confirmed on 2026-12-10. More
  roles are a later piece of work and not part of this task.
- [x] 2026-12-10, name an account by e-mail address through an invitation; show a member's address and
  last sign-in (TEN-04). Options in the [design](design.md#adding-a-member-by-e-mail-address-to-decide-2026-12-10).
  Decision confirmed on 2026-12-10: option A, an invitation link, and the platform keeps each member's
  verified address and last sign-in. Built the same day: migration V7, the invitation routes and pages,
  the `email` scope, and the panel's invitation form, link and pending list (WD-71). Verified by
  `make qualify-hosted-foundation` (9 hosted tests, among them `HostedMembersIntegrationTest` with the
  invitation cases), the contract check, the hosted editing qualification, the Workspace unit and host
  checks, the source OIDC run and the packaged OIDC browser run on Git and RDF4J with the invitation
  round, preview archive `0.1.1-staging.20261210.6`. The test issuer publishes no UserInfo endpoint, which
  the platform asks for the claims once the `email` scope is granted, so the first sign-in on staging
  checks that step. The refusal pages first told an invitee with another or an unverified
  address to open the link again, which leads back to the refusal in the same browser; they now send the
  invitee to a new private window (test added).
- [x] Staging: deploy the invitations release. Decision confirmed on 2026-12-10; done the same day as
  release `invitations-2ab9e502a39c-63319858`: hosted JAR SHA-256
  `63319858fca298866d136ba4f594c77b9eb25b905962f198ab688c51063b90fb`, Workspace
  `0.1.1-staging.20261210.6`. Migration V7 applied (schema version 7) after a registry dump; the public
  module has the tested bytes (entry SHA-256
  `801b29e1dc4bf5f4af2e02baf3c882ff48370732b3f3b01e73790ddf5b6c8ddb`); sign-in asks for `openid email`;
  an unknown invitation link answers 404 with the page's policy, `no-store` and `no-referrer`; the member
  list answers 401 without a session. The preceding release `promotion-010033d8f16d-f77dba87` stays on
  the server; the earlier configuration and the registry dump are in the server's backup folder for
  this release.
- [ ] To check by hand on staging: sign in (the first sign-in also checks the provider's UserInfo step);
  then invite an address, open the link in a private window, sign in with that address and accept. The
  list then shows the member's address and sign-in. Members already in the list show their address from
  their next sign-in.
- [x] 2026-12-10, an account that becomes administrator while its workspace is open gets the section
  when its access is next read (opening Review, refreshing reviews or the version), without reloading.
  The member API names the workspace from the latest access read. Unit tests, and the packaged OIDC
  browser run: the editor is promoted while its Workspace is open, sees Administration and the member
  list after opening Review, and loses both when the role is restored. Passed on Git and RDF4J with
  preview archive `0.1.1-staging.20261210.5` on the hosted JAR staging runs. Deployed to staging on
  2026-12-10 as release `promotion-010033d8f16d-f77dba87`, Workspace archive only.

## Companion platform files

- `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/WorkspaceMembers.kt` and `HostedMembersApi.kt`.
- `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedInvitationPages.kt`: the invitee's pages and
  the sign-in handler; `hosted/src/main/resources/invitations/invitation.css`;
  `hosted/src/main/resources/db/migration/V7__workspace_invitations.sql`.
- `hosted/src/main/kotlin/org/linkedarchi/platform/hosted/HostedModelApi.kt`: `manageMembers`.
- `hosted/src/test/kotlin/org/linkedarchi/platform/hosted/HostedMembersIntegrationTest.kt` and the
  `manageMembers` assertions in `HostedEditingIntegrationTest.kt`.
- `contracts/openapi-editing.json`, `docs/hosted-foundation.md`, `docs/plan.md`.
- `scripts/verify-hosted-workspace-delivery.mjs`: the browser steps.
