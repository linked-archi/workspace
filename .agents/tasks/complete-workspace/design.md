# Design

Use one kernel-backed editable session for inventory, forms and diagrams. Sources load whole snapshots and
save revisioned change sets. Keep original and normalized baselines explicit, and test both applications.
Resolve browser asset/worker/identity/storage seams in the kernel; never duplicate RDF mutation logic in Vue.
