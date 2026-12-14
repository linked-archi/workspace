# Requirements

- List the hosted workspace's members: account, role, and per model the member's access and what that
  allows in the workspace (Req 14.4, TEN-04).
- Add an account by its identity-provider subject, change a role or the access to a model, remove a member.
- Invite an e-mail address with a role and model access. The link is shown once to copy and send; the
  invitee accepts it after signing in with that address, verified by the identity provider. Pending
  invitations are listed with their expiry and can be revoked. Decision confirmed on 2026-12-10.
- Show each member by the verified address and the time of the last sign-in, kept by the platform for
  members only. Decision confirmed on 2026-12-10.
- Access is given per model: none, read, or read and change. The four graphs of a model are not given
  separately, and its provenance least of all: the tools write it with a change. Decision confirmed on
  2026-12-10.
- Make each change against the list on screen. A list changed elsewhere is reloaded, never overwritten.
- A change applies to the member's next request. A workspace keeps at least one administrator.
- Only a member the platform lets manage members sees the section or can call the requests. The server
  enforces it; hiding the section grants nothing (TEN-03).
- Record each change in the platform's audit trail.
