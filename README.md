# DAW

A browser DAW, built as a DevOps portfolio project. So far it has user accounts and
a studio for making drum beats, which cannot save them yet.

Live at https://daw.georgidimow.com.

## Run locally

Needs Docker.

```sh
docker compose up --build
```

Open http://localhost:5173 and create an account. API docs are at http://localhost:8000/docs.

Changes in `backend/app` and `frontend/src` reload as you save. After changing dependencies,
config files or migrations, run the command again. `docker compose down` stops everything;
add `-v` to delete the database too.

## Run on minikube

Needs minikube and kubectl.

```sh
make cluster-up   # creates the "daw" cluster and installs Traefik
make argocd-up    # installs Argo CD, which deploys dev from main
make open         # then browse to http://daw-dev.localhost:8080
make cluster-stop
```

## GitOps with Argo CD

The cluster follows the `main` branch. `deploy/argocd/root.yaml` creates the apps in
`deploy/argocd/apps/`:

| App | Namespace | Sync |
| --- | --- | --- |
| `postgres-dev`, `daw-dev` | `daw-dev` | automatic, within about a minute of a merge |
| `postgres-prod`, `daw-prod` | `daw-prod` | manual |

To change what runs, change `deploy/` through a pull request. Manual edits to dev are undone.

`make argocd-ui` prints the admin password and opens the UI at https://localhost:8443.
To deploy prod, sync `postgres-prod` and then `daw-prod` there.

Without Argo CD, `make deploy` (add `ENV=prod` for prod) applies the manifests from your
working copy instead: Postgres first, then the migration job, then the app.

The manifests are plain Kubernetes YAML, with no templating:

- `deploy/k8s/dev/` and `deploy/k8s/prod/` each hold a full copy, in `postgres/` and `daw/`
  (backend, frontend, ingress and the migration job). They differ only in the image tag, the
  replica count and the ingress (host name, entrypoint and TLS), so an edit to one usually
  belongs in both. Prod is served only over HTTPS at `daw.georgidimow.com`, so on minikube it
  runs but cannot be opened in the browser.
- `deploy/cluster/traefik.yaml` is the ingress controller, installed by `make cluster-up`. Its
  Service differs per cluster, so it is in `deploy/cluster/minikube/` and `deploy/cluster/azure/`.
- `deploy/argocd/` holds the Argo CD apps and its settings. Argo CD itself is installed from
  its pinned upstream manifest (`ARGOCD_VERSION` in the `Makefile`).

Passwords are generated into the `daw-secrets` Secret when an environment is first set up and
are not in Git. Postgres only reads its password when the database volume is created, so if
you delete the Secret, delete that volume too.

## Releases

Each merge to `main` reruns CI and then publishes both images, tagged with the commit hash:
`ghcr.io/georgidimow/daw-backend` and `ghcr.io/georgidimow/daw-frontend`.

The release then opens a pull request that changes the image lines in `deploy/k8s/dev/daw/` to
that hash. `main` is protected and the release has no way around it, so the pull request goes
through the same checks as any change and merges itself when `CI result` passes. Argo CD then
rolls it out to dev. Pull `main` before starting a new branch, to get that commit. Merges that
only change `deploy/` make no release, because Argo CD applies them directly. Prod is still
promoted by changing its tag in a pull request, which is the same edit on
`deploy/k8s/prod/daw/`:

```sh
sed -i -E 's#(/daw-(backend|frontend)):[0-9a-f]{40}#\1:<commit hash>#' deploy/k8s/prod/daw/*.yaml
```

Set up once: the release's pull request is opened by a GitHub App, because pull requests made
with the workflow's own token start no CI, so their required checks would never run. Create an
App with read and write access to Contents and Pull requests, and install it on this
repository only. Create an environment named `release` in the repository settings, with
deployment branches limited to `main`, so only runs on `main` can read what is in it. Store the
App's client ID there as the variable `RELEASE_APP_CLIENT_ID` and a generated private key as
the secret `RELEASE_APP_PRIVATE_KEY`. Turn on "Allow auto-merge" in the repository settings,
and keep the App off every bypass list.

## Deployment checks

CI validates everything in `deploy/` against the Kubernetes and Argo CD schemas. To run the
same check (needs Docker):

```sh
make validate
```

## Frontend checks

No local Node needed:

```sh
docker compose run --rm --build --no-deps frontend sh -c "npm run lint && npm run format:check && npm test && npm run build"
```

See [docs/architecture.md](docs/architecture.md) for how the DAW is designed and
[docs/features/](docs/features/README.md) for how each feature is planned and built. See
[docs/ci.md](docs/ci.md) for how a change is checked and released,
[docs/production.md](docs/production.md) and [docs/runbook.md](docs/runbook.md) for production, and
[backend/README.md](backend/README.md) for the API and its tests.
