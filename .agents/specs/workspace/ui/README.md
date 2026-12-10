# UI specification and mocks

The six screens in [mocks.html](mocks.html) are the layout reference for the workspace (PD-17 and WD-15).
The Acme online shop fixture supplies their content through the bundled ArchiMate 4.0 metamodel. Organisation
extensions are authored in the Metamodel Studio. For any chosen metamodel the labels come from its ontology
and taxonomy, using the language tags the author supplied. Regions such as lifecycle and subscriptions show an empty
state when the chosen metamodel has no supporting fields.

Open the HTML file in a browser. The top bar switches screens. *Web shop* in Inventory opens its element page,
*Draft · 5 changes* opens Review, and the report list switches among the realization view, capability question,
application dependency matrix, interface flow, SHACL data quality findings, lifecycle roadmap, portfolio and orphans question.

| Screen | Refilled content in the original layout | Requirements |
|---|---|---|
| Home | Shop model counts, domain taxonomy and validation findings. The subscription area has an empty state. | 5 |
| Inventory | Ten elements, type facets, definitions, findings and view membership. Type and available content filters update the grid. | 4, 6 |
| Element | Header, tabs, Overview and Documentation sections, lifecycle and subscriptions empty states, incoming and outgoing relationships, permitted targets and provenance rail. The running browser suite uses the Studio extension to check populated header fields, language choices, dated lifecycle phases and privacy-aware subscriptions. | 7, 8, 10 |
| Review | Illustrative Workspace and la-gram changes against the shop. Compare diagram shows the original and proposed placements. The TriG control reveals a rename excerpt. | 9, 11 |
| Reports | ArchiMate viewpoints and deliverable names, the realization and application dependency projections, the authored capability and orphans questions, and data quality findings from the loaded shapes. Interface flow, lifecycle roadmap and portfolio reflect what the pinned profile supplies. The running browser uses a Studio extension to check dated phases and numeric axes. | 12 |
| Diagrams | Both stored views, the selected diagram's stored node bounds and relationship links, and a palette excerpt from the metamodel. | 13 |

Saved reports shows its empty state for the bundled fixture. The Data quality header shows the
image actions for the fixture's findings. The running workspace loads the private definitions
and downloads from its current results.

The model, counts, groups, colour and glyph assets, permitted relation pairs, three informational SHACL findings,
and view geometry are derived from the installed kernel. The draft, version history and publishing controls
illustrate future workflows. Acceptance uses the running applications and recorded browser results.

The existing mock metric slots display empty states. The shop fixture supplies no completeness measure.
The Relations panel and Add relation control in the mock use loaded relationship labels and permitted pairs.
The running fact sheet also qualifies hierarchy, attributes and Graph using the real RDF fixture.

Run the following from the workspace checkout after installing its locked dependencies.

    node scripts/build-mock-data.mjs
    node scripts/build-mock-data.mjs --check

The first command refreshes the mock and read-only host projections. The second checks that both
match the pinned fixture and metamodel assets. The HTML retains the screen structure and styling.
The mock data includes the fixture and asset digests for the projection used here.

The visual design uses the Linked.Archi workspace palette and IBM Plex fonts. The metamodel supplies type
colours and glyphs. The product exposes host theme variables under the 'law-' prefix. See the
[implementation plan](../plan.md) and [executed checks](../tasks.md).
