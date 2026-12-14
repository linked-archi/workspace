# Staging round trip (Phase B exit)

Close the hosted E2/B exit on the deployed staging installation: a Workspace edit and a la-gram edit of the
same model, made on independent branches by signed-in people, merge through review into one version, and
both tools reopen the same RDF and diagram. The platform's `docs/plan.md` ("Next editing-track work",
step 3) and `docs/branch-interoperability.md` hold the cross-repository side.

What is already qualified, so not repeated here: the local two-tool run on Git and RDF4J, and the same run
against private test repositories on GitLab.com with separate editor and service keys (2026-12-10).

Decision confirmed on 2026-12-10: proceed with this after members and access. The forge is GitLab.com.
la-gram connects to it natively, through its Git storage and an access token.

- [Requirements](requirements.md)
- [Design](design.md)
- [Tasks](tasks.md)
