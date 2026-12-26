# CI

How a change is checked in a pull request, then released as images and handed to dev. [production.md](production.md) explains how a release gets to prod and how prod runs.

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
    TV[Terraform validation]
```

First, linting and tests check the code, in parallel. The backend tests run against a real Postgres, the same database as prod. Only after a component's own lint and tests pass do we build its image and scan it for vulnerabilities. If lint or tests fail, the build would be wasted runner time, because the PR can't merge anyway.

Building and scanning the image on every PR follows the shift-left approach: a broken Dockerfile or a vulnerable package is found on the branch, not after the merge. The scan fails on HIGH and CRITICAL vulnerabilities that have a released fix, and on secrets baked into the image. The PR image is never published: it is kept as a workflow artifact and deleted after one day, and a PR run has read-only access to the repository, so it could not publish anything anyway.

Separately, Manifest validation checks everything in `deploy/` against the Kubernetes and Argo CD schemas. `make validate` runs the same check locally.

Terraform validation checks the code in `infra/` with `terraform fmt` and `terraform validate`. It has no cloud access and no secrets, so it cannot change anything. Applying the code stays a manual step.

A pull request that only changes documentation (`docs/` or Markdown files) skips all of these jobs, because there is nothing to build, test or scan. Anything else runs everything. Branch protection requires one check, `CI result`, which passes when every job passed or was skipped and fails if any job failed. Requiring the jobs one by one would leave a documentation-only pull request waiting forever, because the image jobs create no checks when skipped.

## 2. Release

Every image that reaches dev must be built from a commit on `main`, and must have been tested and scanned.

```mermaid
flowchart LR
    CI[CI] --> PB[Publish backend]
    CI --> PF[Publish frontend]
    PB --> UD[Update dev]
    PF --> UD
    UD -->|PR merges| AC[Argo CD deploys dev]
```

A merge to `main` starts a release, while a pull request only runs CI. The release runs CI on the merged commit and publishes the two images it scanned. Once both exist, it opens a pull request that points dev at them. That pull request merges itself when `CI result` passes, and Argo CD then deploys the new tag.

Two PRs can each pass against `main` as it was when their checks ran and still break `main` together, so the release runs CI again on the real merged commit. If CI fails, nothing is published, and dev stays on the last good release. If it passes, the release publishes the same image file that was scanned. It does not rebuild the image, because base tags and system packages change over time, so a second build could differ from the scanned one.

Dev is updated through a pull request, not a push, because `main` is protected and this change needs the same checks as any other. The release makes the pull request with a GitHub App token, not the workflow's own `GITHUB_TOKEN`. Pull requests made with `GITHUB_TOKEN` start no workflows, so the required `CI result` check would never run and the pull request could never merge. The App cannot push to `main` or bypass the checks. Its key is stored in the `release` environment, which only runs on `main` can use, so a workflow on any other branch, including a pull request's, cannot read it.

Images are tagged with the commit hash, not `latest`. A new hash changes the manifest in Git, and that change is what makes Argo CD deploy. Each hash leads back to one exact commit, so we always know what is running. Rolling back means a pull request that restores an older hash in `deploy/`. Running an old release again does not roll dev back, because the release never moves dev to an older commit than the one it runs. A rollback only changes `deploy/`, so it does not start a release.

Merges that change only `deploy/`, `infra/` or documentation do not start a release, but one other changed file is enough. Changes in `infra/` need no new images, because they are applied by hand. Ignoring `deploy/` also prevents an endless loop. After each release, a PR changes the image tag in the dev manifests. Merging that PR is also a push to `main`, so without the ignore rule it would start another release. That release would create a new image tag, so another PR would follow, and so on. The rule stops this, because that PR changes only files in `deploy/`.

A new push cancels a PR run that is still in progress, because that run only checks an outdated commit and publishes nothing. A running release is never cancelled, because it writes to shared places. Stopping it halfway could publish the backend image without the frontend one, and a hash with only one of the two images cannot be rolled back to, because dev needs both. If several merges arrive while a release is running, only the newest one waits, because GitHub replaces the older waiting runs. Nothing is lost, because the newest commit contains the earlier ones.
