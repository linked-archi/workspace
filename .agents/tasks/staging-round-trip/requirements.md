# Requirements

From the E2 exit in the platform's plan, for the deployed installation:

- A Workspace fact-sheet edit on `main` and a la-gram diagram edit on a second branch, both from the same
  base version, merge into one version through review.
- The la-gram edit is made with la-gram's own GitLab connection, by a person with their own token, on the
  model's working ref. It enters the platform as a review with origin `la-gram`, attributed to the signed-in
  account that submits it.
- Only the platform's service identity writes the publication refs.
- After the merge is published and delivered, la-gram pulls the published ref and Workspace refreshes: both
  show the renamed element and the moved node, the RDF loaded in la-gram equals the platform's version, and
  the four graphs and the asset pin are unchanged.
- The steps are taken with the deployed sign-in, not the test issuer.
- Every step is taken on the tools' own screens: no request made by hand and no Git client beside la-gram.
