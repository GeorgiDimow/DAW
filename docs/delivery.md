# Delivery pipeline

How a change gets from a pull request to production. This page covers the first stage, the pull request. The later stages follow.

## 1. Pull request

Every commit merged to `main` must be releasable, so a pull request runs several checks.

```mermaid
flowchart LR
    BL[Backend lint] --> BB[Backend image: build]
    BT["Backend test (Postgres)"] --> BB
    BB --> BS[Backend image: scan]
    FL[Frontend lint] --> FB[Frontend image: build]
    FT[Frontend test] --> FB
    FB --> FS[Frontend image: scan]
    MV[Manifest validation]
```

First, linting and tests check the code, in parallel. The backend tests run against a real Postgres, the same database as prod. Only after a component's own lint and tests pass do we build its image and scan it for vulnerabilities. If lint or tests fail, the build would be wasted runner time, because the PR can't merge anyway.

Building and scanning the image on every PR follows the shift-left approach: a broken Dockerfile or a vulnerable package is found on the branch, not after the merge. The scan fails on HIGH and CRITICAL vulnerabilities that have a released fix, and on secrets baked into the image. The PR image is never published: it is kept as a workflow artifact and deleted after one day, and a PR run has read-only access to the repository, so it could not publish anything anyway.

Separately, Manifest validation checks everything in `deploy/` against the Kubernetes and Argo CD schemas. `make validate` runs the same check locally.

A pull request that only changes documentation (`docs/` or Markdown files) skips all of these jobs, because there is nothing to build, test or scan. Anything else runs everything. Branch protection requires one check, `CI result`, which passes when every job passed or was skipped and fails if any job failed. Requiring the jobs one by one would leave a documentation-only pull request waiting forever, because the image jobs create no checks when skipped.
