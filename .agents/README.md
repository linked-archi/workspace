# .agents

What the people and the agents working on the workspace write down besides the code.

| Path | Holds |
|---|---|
| `conventions.md` | principles and code conventions for working on the workspace; Kiro's steering |
| `specs/workspace/requirements.md` | numbered requirements (Req n.m), cited by the code and the tests |
| `specs/workspace/design.md` | how it works, with numbered workspace design decisions (WD-n) |
| `specs/workspace/plan.md` | the delivery plan: where the repository fits, phases, tickets, dependencies and exits |
| `specs/workspace/tasks.md` | the checklist per ticket, known limitations and the change log, newest first |
| `specs/workspace/ui/` | the UI specification and clickable HTML mocks |
| `specs/_archive/` | specifications no longer followed, kept for their history (none yet) |
| `tasks/<name>/` | one folder per piece of work: its plan, requirements, design, checklist and report, to read and to continue from |

Platform-wide decisions (PD-n) live in `docs/decisions.md` in the `linked-archi-platform` checkout.
Workspace design decisions (WD-n) live in [the workspace design](specs/workspace/design.md).

**Kiro** reads `.kiro/specs/` and `.kiro/steering/`. There, `.kiro/specs` and
`.kiro/steering/project-conventions.md` are links to `specs/` and `conventions.md` here, so a spec written here is a
spec in Kiro too. On Windows, Git makes them links only with `core.symlinks` on. Otherwise each is a small text
file holding the path.
