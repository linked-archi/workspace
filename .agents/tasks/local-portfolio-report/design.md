# Design

Use the same applicable SHACL field reader as Inventory. An axis is a numeric RDF
property, identified by path. After selecting a horizontal property, offer vertical properties
that apply to a common type. Plot a point for each applicable element with one finite numeric
value on each axis. Keep the recorded RDF lexical values in the table and apply the workspace's
spreadsheet escaping when exporting those values to CSV.

The Reports result pane contains the plot and the existing shared report-view table.
The table links each plotted element to its fact sheet. Refresh the projection when the draft or
the selected properties change. The bundled fixture supplies the mock's empty state when it has
no common numeric fields.
