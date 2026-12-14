# Design

**Platform.** `WorkspaceMembers` reads and changes `workspace_memberships` and
`hosted_model_graph_grants` for one workspace; `HostedMembersApi` exposes it under
`/api/v1/tenants/{tenantId}/workspaces/{workspaceId}/members` (list, add, replace, remove). The list has a
revision, a digest of its members, grants and model settings, sent in `If-Match` with each change. A change
locks the workspace's model bindings, then the workspace and the caller's membership, in the order a model
write takes them, so that a role or grant change waits for an authorized write in progress and cannot
deadlock it. `managesMembers(role)` is the single rule for who may manage; `editing-access` reports it as
`manageMembers`. No schema migration: the tables and the five roles are those of V1 and V3.

**Workspace.** WD-69 in the workspace design. `src/sources/workspace-members.ts` holds the types, the
check of the platform's list and the preview of what a role and a grant allow. The platform source adds the
member API to the open model of a signed-in session when the host sets no `access` limit; the API names
the workspace from the latest editing access, so `manageMembers` decides at each read. The session store
keeps the list and applies changes; `src/features/admin/MembersPanel.vue` is the section.

**Limits accepted for this increment.** Adding by subject gives the new member the administrator's issuer.
Enabling editing on a model, requiring grants on it and binding it to a workspace stay operator settings.

## Adding a member by e-mail address (decided 2026-12-10: A, built the same day)

What the platform has: it asks the identity provider for the `openid` scope only, so no e-mail address
reaches it; `principals` holds issuer and subject; no sign-in time is kept. An address can come from the
provider's directory or from the person's own sign-in.

- **A. Invitation link.** The administrator gives an address, a role and the model access; the platform
  keeps a pending invitation and shows a single-use link once (stored as a hash, expiring after seven
  days, revocable); the administrator sends it. The invitee opens it and signs in; the platform adds the
  account when the provider reports that address as verified, and the invitation is spent. Needs the
  `email` scope, a table, invitation routes next to the member routes, a panel of pending invitations,
  audit events. No directory, no provider credential, no mail sent by the platform.
- **B. Sign in first.** The platform keeps each account's verified address and last sign-in at sign-in;
  the administrator adds an account by an address that has signed in before. Smaller, but the person
  signs in once to a workspace they cannot use, and every account that authenticates is recorded.
- **C. Provider directory.** A lookup in the provider's user directory: provider-specific, and a
  management credential on the server.

Recommended: A, with the address and last sign-in kept at sign-in so that the list shows addresses rather
than subjects (TEN-04). Adding by subject stays, for accounts without an address. Decision confirmed on
2026-12-10: A, and the platform keeps members' verified addresses and sign-in times.

**As built, platform.** Migration V7 adds `principals.email` and `principals.last_sign_in_at`, and the
tables `workspace_invitations` (token SHA-256, address, role, inviter, expiry, acceptance, revocation) and
`workspace_invitation_grants` (the same checks as member grants, dropped with a model's binding). The
OIDC registration asks for `openid email`. A sign-in success handler records the verified address, or
none, and the time, for an account that belongs to a workspace; removing a member from its last
workspace clears both. `POST …/members/invitations` (201, the list plus `created` with the token once)
and `DELETE …/members/invitations/{id}` sit beside the member routes, with the same revision, CSRF,
administrator check and lock order. The member list gains `invitations` (pending ones) and each member's
`email` and `lastSignInAt`; the revision covers invitations but not the address or the sign-in time, so a
sign-in never refuses an administrator's change. One pending invitation per address, and none for an
address a member signs in with (409).

The link `/invitations/{token}` is open without a session: a valid token is kept, as its SHA-256, in the
session, and the browser goes to sign-in (303) or, when signed in, to `/invitations/current`. After
sign-in the handler lands there. That page and its form POST need the session and CSRF; they are rendered
by the server without script, with their own stylesheet, `default-src 'none'`, `form-action 'self'`,
`no-store` and `no-referrer`. Accepting locks the workspace's bindings, the workspace and the invitation,
checks the verified address against the invited one ignoring case, inserts the principal with its
address, the membership and the grants on models still bound to the workspace, spends the invitation
and lands in Workspace on the first model the member can open (303), or says that none is open yet. An
account with another or an unverified address is refused without the workspace's name; one that is
already a member is told so and the invitation stays pending. Audit events
`workspace.invitation.create`, `.revoke` and `.accept` name the invitation, not the address.

**As built, Workspace.** WD-71. The source forms the link from the API base (`…/api/v1/` →
`…/invitations/`), checks that the token belongs to the invitation the platform lists, and offers
invitations only when the list has an `invitations` array. The panel shows the link once with *Copy link*
(the clipboard where the host allows it, otherwise the field is selected), the pending invitations with
*Revoke*, and members by verified address and last sign-in.

**Left open.** Invitation rows, with their address, stay for the audit trail after acceptance, revocation
or expiry; how long to keep them is to decide. A refused browser keeps its session, with the account and
the claims of that sign-in, and the platform has no sign-out page; opening the link again there comes back
to the refusal. The refusal pages therefore send the invitee to a new private window to sign in (fixed
2026-12-10, before the first deployment: they first said to open the link again). To decide: a button on
those pages that ends the session and asks the provider for a new sign-in (OIDC `prompt=login`), whose
effect depends on the provider's own session and account choice.
