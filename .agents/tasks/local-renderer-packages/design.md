# Design

Extend the existing renderer pack command. Compile the three graph entries using their declared
package dependencies. Keep the graph core and Cytoscape engine independent of Vue. Export the
graph view's compiled scoped CSS and load it through the browser entry. Retain the plain ESM entry
for environments without a CSS loader.

Qualify the archives with the Portal and static explorer in an isolated copy of the platform.
Install the private packages as file dependencies and run the existing UI and portable graph
workflows. The workspace consumes its existing report archives during this qualification.
