# Members and access

Let a workspace administrator see and change who belongs to a hosted workspace, in which role, and what
each member reads and writes in its models, from **Administration → Members and access**. Before this,
memberships and graph grants were set by a platform operator in the registry, and a member who could
edit one model but not open another could not be explained from the workspace.

Decision confirmed on 2026-12-10:

- Managing members is a role of its own, apart from editing and curating.
- That role is the workspace **administrator** of the platform's role matrix (TEN-03), which holds a
  curator's rights plus members, access and workspace settings. No role was added and no schema changed.
- On the staging Shop workspace both existing accounts are administrators: they edit, curate and manage
  members.
- More roles come later, as their own piece of work; this task adds none.

The platform holds the rule in one place (`managesMembers`) and reports it to the workspace as
`manageMembers`, so a different rule later needs no workspace change. A member who can change roles can
make any account an administrator, so a lesser member-managing role is a smaller right only if it is
barred from granting administration: a point for the later roles work.

- [Requirements](requirements.md)
- [Design](design.md)
- [Tasks](tasks.md)
