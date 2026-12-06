# Working on linked-archi-workspace

Read [`.agents/conventions.md`](.agents/conventions.md) first. It covers what the workspace is, its architecture
principles and code conventions, and the checklist for finishing a change: tests, the README, the
specifications in `.agents/specs/workspace/` (requirements, design, plan, and the change log in `tasks.md`), and the
host test page.

| Path | Holds |
|---|---|
| `.agents/conventions.md` | principles, conventions, workflow, the checklist for finishing a change |
| `.agents/specs/` | the specifications ([index](.agents/README.md)) |
| `.agents/tasks/<name>/` | a piece of work someone else may continue: README, requirements, design, checklist |

Kiro reads the same files through `.kiro/`, whose `specs` and `steering/project-conventions.md` are links to them.
Claude Code reads `CLAUDE.md`, which imports `.agents/conventions.md`.
