# Design

Repack the committed kernel and compare it with la-gram's vendored archive. Build the browser,
canvas and session packages from committed la-gram source. Use the same archive in an isolated
workspace install before updating its vendor pins.

Rebuild the private renderer and Studio engine candidates from the available source. Record
which sources are committed and qualify the actual clean consumer installs. Registry release
qualification uses the approved packages after publication. Hosted capabilities are verified
through W05 and F05 during the server phase.

The owner selected public npm. Build the public archives into a separate directory. The renderer
and Studio pack commands set public access and the npm registry in the staged manifests. Compare
the resulting archives with the qualified private candidates, then verify clean local installs
and a publication dry run on the public archives.

Use the owner's npm scope `@linked.archi` for the kernel, six renderers, Studio engine and
la-gram-git. Update the consumers together and rebuild the vendored la-gram bundles from their
qualified source revision against the renamed kernel. Qualify the CLI archive through its own
release workflow.

The workspace, the la-gram canvas and session, the shared rdf2docs viewport, and the platform's
private portal, explorer and view adapters use the same scope. The workspace's self imports and
embedding examples use its package exports under the new name. Repack the viewport from rdf2docs
with its existing script. The canvas resolves the installed kernel and the session embeds the
kernel used by its build. Verify both together on the same candidate as the standalone apps.
