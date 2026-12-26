# Production runbook

Commands to operate prod on Azure. [production.md](production.md) explains why it is built this
way.

Every command for Azure names the cluster with `--context daw-azure` or `PROFILE=daw-azure`, so it
can never act on minikube by accident. The commands that use Terraform or `az` need the
environment from `~/daw-secrets/env` (`ARM_SUBSCRIPTION_ID` and `CLOUDFLARE_API_TOKEN`) and a
current `az login`.

## Access

The Kubernetes API and the Argo CD UI are not public. Open a tunnel and keep it running:

```sh
IP=$(terraform -chdir=infra output -raw public_ip)
ssh -i ~/.ssh/daw_azure -N -L 16443:127.0.0.1:6443 daw@$IP
```

In another terminal, point kubectl at the Azure kubeconfig. This applies only to that terminal, so
the minikube kubeconfig stays as it is:

```sh
export KUBECONFIG=~/.kube/daw-azure.yaml
kubectl --context daw-azure get nodes
make argocd-ui PROFILE=daw-azure     # https://localhost:8443
make open PROFILE=daw-azure          # dev at http://daw-dev.localhost:8080
```

A reboot of the VM closes the tunnel. Start it again.

If `~/.kube/daw-azure.yaml` is lost, download it again without printing it:

```sh
umask 077
ssh -i ~/.ssh/daw_azure daw@$IP sudo cat /etc/rancher/k3s/k3s.yaml > ~/.kube/daw-azure.yaml
export KUBECONFIG=~/.kube/daw-azure.yaml
kubectl config rename-context default daw-azure
kubectl config set-cluster default --server=https://127.0.0.1:16443
```

## Deploy a new release to prod

1. Pick a commit hash that dev already runs and works with. It is in `deploy/k8s/dev/daw/`.
2. In a pull request, set it for prod:
   ```sh
   sed -i -E 's#(/daw-(backend|frontend)):[0-9a-f]{40}#\1:<commit hash>#' deploy/k8s/prod/daw/*.yaml
   ```
3. After it merges, take a backup (see below), then sync `daw-prod` in the Argo CD UI. The
   migration job runs first. Sync `postgres-prod` too if its manifests changed, before `daw-prod`.
4. Check `https://daw.georgidimow.com`.

## Roll back

In a pull request, set the backend and frontend back to the previous hash:

```sh
sed -i -E 's#(/daw-(backend|frontend)):[0-9a-f]{40}#\1:<old commit hash>#' \
  deploy/k8s/prod/daw/backend.yaml deploy/k8s/prod/daw/frontend.yaml
```

Leave `migration-job.yaml` on the newer hash. An older image does not know the newer migrations, so
its job would fail with "Can't locate revision", and Argo CD would then block the whole sync. The
next deploy sets all three to the same hash again.

Merge it and sync `daw-prod`. Rolling back the code does not roll back the database: a migration
that already ran stays. If the old code cannot work with the new schema, restoring the backup taken
before the deploy is the way back. That restore is not scripted, because it replaces prod's data.
Do it by hand, deliberately.

## Back up and check a backup

```sh
make backup ENV=prod PROFILE=daw-azure
make restore-check FILE=backups/daw-prod-<date>.dump PROFILE=daw-azure
```

`backup` writes `backups/daw-prod-<date>.dump`, in pg_dump's custom format. It keeps the file only
if pg_restore can read it, so a failed run leaves nothing behind. `backups/` is not in Git: copy the
files somewhere off this machine as well.

`restore-check` restores the file into a temporary database in dev's Postgres, prints how many users
it holds and drops the temporary database again. It touches neither prod nor dev's own data.

Take a backup before every prod deploy, before changing the VM, and before removing anything.

## When the home IP changes

SSH is open only to `ssh_allowed_cidr`. When the home IP changes, SSH and the tunnel stop working,
but Terraform still does, because it talks to Azure, not to the VM.

```sh
curl -s https://ifconfig.me                 # the new IP
# set ssh_allowed_cidr = "<new IP>/32" in infra/terraform.tfvars
terraform -chdir=infra plan -out=daw.tfplan
terraform -chdir=infra apply daw.tfplan
```

The plan must change only the network security group. If it wants to replace the VM, stop.

## Pause to save money

```sh
az vm deallocate -g daw-prod -n daw-prod-vm   # the site is down until started again
az vm start -g daw-prod -n daw-prod-vm
```

Deallocating stops the VM charge. The disk, and with it the database, stays, and so does the static
IP, so DNS needs no change. Both are still billed, about $6 a month. While the VM is off,
Cloudflare shows an error page. After `az vm start`, k3s and the apps start by themselves.

## Remove everything

This deletes the VM and its disk, and with it the prod database.

1. Take a backup and check it, as above. Copy it somewhere off this machine.
2. Plan the removal and read it. It must list only the `daw-prod` resources and the DNS record:
   ```sh
   terraform -chdir=infra plan -destroy -out=destroy.tfplan
   terraform -chdir=infra apply destroy.tfplan
   ```
3. Terraform cannot remove the zone settings. SSL mode `strict` and Always Use HTTPS stay on
   `georgidimow.com` until changed in the Cloudflare dashboard.
4. Remove the Azure context: `rm ~/.kube/daw-azure.yaml`.
