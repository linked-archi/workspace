# Settle the proposed platform decisions (E01)

**Goal.** Settle the seven Proposed decisions in the platform's
[decision register](../../../../linked-archi-platform/docs/decisions.md), so that K01, W01, S01 and the M0 contracts
can start: PD-04, PD-06, PD-08, PD-09, PD-11, PD-12 and PD-15. Each is accepted, changed or deferred to a named gate.

**Status (2026-11-20).** Six of the seven are settled. The owner chose Apache-2.0 everywhere and the editor role,
and accepted PD-06, PD-08, PD-09 and PD-12 as recommended. The register marks them *Accepted*, with the
refinements below folded in. **PD-15 stays Proposed**, gate R01, before W07.

| Decision | Recommendation | Outcome, 2026-11-20 |
|---|---|---|
| PD-04 Licence | Apache-2.0 for the kernel, the workspace, the renderers and the server | **Accepted**: Apache-2.0 everywhere |
| PD-06 Graph roles | Accept, with the role list and the manifest fields below | **Accepted** |
| PD-08 Change sets | Accept, with the format rules below | **Accepted** |
| PD-09 Screens from shapes | Accept; two terms go to `linked-archi-meta` in S01 | **Accepted** |
| PD-11 Authorization scope | Accept, adding an **editor** role | **Accepted**, with the editor role |
| PD-12 Git first | Accept, with the binding rules below | **Accepted** |
| PD-15 Renderers | Accept | **Still Proposed**: to settle by R01 |

---

## PD-04 Licence

**Question.** Under which licence do the kernel, the workspace, the renderers and the server go?

**Recommendation.** Apache-2.0 for all four.

- **The kernel** is copied from la-gram, which is Apache-2.0, so it keeps that licence.
- **The workspace and the renderers** are meant to be embedded in other organisations' solutions. A permissive
  licence with a patent grant is what corporate legal departments approve fastest, and AGPL is commonly on their
  deny lists.
- **The server.** AGPL-3.0 would oblige anyone offering a modified hosted service to publish their changes. It also
  keeps the server out of companies that do not accept AGPL, which includes the in-house use the workspace is for.
  Choose AGPL only if keeping hosted forks open matters more than adoption.

**When accepted:** `LICENSE`, `NOTICE` and package metadata in every new repository at creation (K01, W01). The
platform repository's UI packages change from `UNLICENSED` (R01).

## PD-06 Logical graph roles

**Recommendation.** Accept, with these refinements.

- **Roles** are a closed list in `contracts/schemas/dataset.schema.json`. A new role takes a contract version.

  | Role | Holds | Exported in a la-gram file |
  |---|---|---|
  | `model` | the `arch:Model` resource | yes, as `{ns}graph/model` |
  | `semantic` | elements, relationships, views, membership | yes, as `{ns}graph/semantic` |
  | `views` | `arch-vis` geometry | yes, as `{ns}graph/views` |
  | `source` | a snapshot as imported, for a source-owned or overlaid model | no |
  | `derived` | the output of derivation rules | no |
  | `metamodel` | a pinned metamodel document | no |

- **Each manifest entry** has `role`, `logicalIri` (when the graph has one), `context` (the physical, platform-minted
  context) and `sha256` of its canonical N-Quads.
- **A converter's output** maps its graphs onto these roles in its adapter descriptor. A graph that fits none is
  refused, never guessed.
- **The local-file source** has no physical contexts: the file's graphs are the roles, as la-gram writes them.

**Test (F02).** A la-gram model imported and exported gives identical canonical Turtle and TriG.

## PD-08 Change sets

**Recommendation.** Accept, with these format rules.

- **The document** is TriG 1.2, with graphs for `added` and `removed` triples, named in the change set's own
  namespace: `{changeSet}#added` and `{changeSet}#removed`.
- **The envelope** is JSON, in `contracts/schemas/change-set.schema.json`:
  - identifier, model and base version;
  - author and origin (`workspace`, `la-gram`, `git`, `import`, `agent`);
  - intent and a message;
  - the SHA-256 of the TriG.
- **Applying** removes, then adds. A removed triple that is not in the base is a conflict, not a no-op.
- **No blank nodes**, as in la-gram's model data. Triple terms are allowed, for `rdf:reifies`.
- **Only model graphs.** A change set touches only the `model`, `semantic` and `views` roles. `derived` and `source`
  are written by the platform alone.
- **Conflicts** are found with the kernel's three-way merge against the newest version. A conflict is reported by
  element, with la-gram's conflict kinds: a value, an end, a position or route, deleted-and-changed, placed twice.
- **Fixtures** are shared with la-gram's merge fixtures and live in the kernel's conformance suite.

## PD-09 Screens from the metamodel

**Updated 2026-11-25.** The current contract uses authored ontology and taxonomy labels and standard SHACL
display annotations. The two vocabulary proposals below were withdrawn in review. See the current
[PD-09](../../../../linked-archi-platform/docs/decisions.md#pd-09).

**Recommendation.** Accept. Two terms the screens need do not exist yet, and are proposed to `linked-archi-meta` in
S01, as design decisions there:

| Need | Proposed term | On |
|---|---|---|
| the word for an element in the UI ("Fact Sheet") | `arch:elementTerm`, a language-tagged literal | the `arch:Metamodel` |
| a completeness weight | `arch:completenessWeight`, an `xsd:decimal` | a property shape |

Sections and field order use standard SHACL (`sh:PropertyGroup`, `sh:order`, `sh:name`), which la-gram's
properties panel can follow too.

## PD-11 Authorize per workspace and graph scope

**Recommendation.** Accept, and add an **editor** role to TEN-03.

The LeanIX way of working has many people maintaining their own fact sheets, with a few curators. With curators only,
every owner would need curator rights or nobody could edit.

| Role | Reads | Queries, catalogs | Drafts and submits | Reviews and publishes |
|---|---|---|---|---|
| viewer | ✓ | | | |
| analyst | ✓ | ✓ | | |
| editor (new) | ✓ | ✓ | ✓ | |
| curator | ✓ | ✓ | ✓ | ✓ |
| administrator | ✓ | ✓ | ✓ | ✓, and administers |

TEN-03 already has the analyst role; the editor sits between analyst and curator.

- **Review policy, per workspace:**
  - *four eyes*: a curator other than the author publishes;
  - *self-publish*: a curator may publish their own change, for small teams.
- **Scopes:** a model, or a graph holding a domain or confidentiality class. Per-element access stays rejected.

**When accepted:** TEN-03 in the platform's `requirements.md` gains the editor role.

## PD-12 la-gram through Git first

**Recommendation.** Accept, with these rules for a bound model.

- **The platform is the publisher.** Each published version is committed to the bound branch as la-gram Turtle, in
  la-gram's canonical form.
- **la-gram edits arrive by push:** to the bound branch, or by a merge request into it. The platform merges them
  with `la-gram-git` and creates a change set with origin `la-gram`. That change set goes through review like any
  other.
- **A push that conflicts** with an unpublished draft is held as its own change set, never merged silently.
- **One binding per model.** Rooms (E4) come later, and hold drafts only.

## PD-15 Shared renderers

**Recommendation.** Accept as written.

- **Published:** `graph-core`, `graph-engine`, `graph-view`, `capability-map`, `report-view` and `view-contracts`,
  under `@linked-archi/` to the GitLab package registry, with the PD-04 licence.
- **Kept internal:** `view-adapters` stays with the portal.
- **Revisit** moving the renderers to the workspace repository once the workspace is their main user.

---

## Checklist

- [x] Review each Proposed decision and write a recommendation (2026-11-20)
- [x] Owner's choice on the server licence (Apache-2.0) and the editor role (added) (2026-11-20)
- [x] Register: PD-04, PD-06, PD-08, PD-09, PD-11 and PD-12 Accepted with the date, refinements folded in (2026-11-20)
- [x] Platform `requirements.md`: TEN-03 with the editor role and the review policy (2026-11-20)
- [x] Plans: gates and the licence updated in both repositories (2026-11-20)
- [x] Workspace: `LICENSE` and `NOTICE` (2026-11-20)
- [ ] PD-15: settle by R01, before W07
