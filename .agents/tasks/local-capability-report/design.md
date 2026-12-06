# Design

Compile the platform's existing capability-map component and view contracts into private packages.
The renderer accepts a card slot so a host can place its own fact-sheet links in the layout. Use the
same stylesheet in the Portal and within the workspace's shadow root.

The workspace identifies a SELECT question by its `arch:resultKey "capabilities"` in a loaded question
graph. It uses the question's named `?capability` and `?realizer` results and the existing authored
relationship hierarchy. Map rows retain their model IRIs and labels from the kernel. The existing
query table, export and view creation still use the same result. A draft or question change clears the
report. Keep the report selector and result in the mock's two regions.
