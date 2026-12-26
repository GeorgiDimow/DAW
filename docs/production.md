# Production

How prod runs on the internet at https://daw.georgidimow.com, and why it is built this way. For
the commands to operate it, see the [runbook](runbook.md).

## Overview

Prod runs on one Azure VM with k3s, behind Cloudflare. Argo CD runs on the same cluster and follows
`main`, as it does on minikube. Dev runs on that cluster too, but only prod has a public route. Dev
is reached through an SSH tunnel. Minikube stays the local environment and works as before.

## Traffic path

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| CF[Cloudflare proxy]
    CF -->|"HTTPS :443, Cloudflare IPs only"| T[Traefik websecure]
    T -->|/| FE[daw-frontend]
    T -->|"/auth, /api"| BE[daw-backend]
    BE --> PG[(Postgres)]
```

The DNS record for `daw.georgidimow.com` is proxied, so it resolves to Cloudflare, not to the VM.
Cloudflare ends the visitor's HTTPS connection and opens a second one to the VM on port 443.
Traefik serves the frontend and sends `/auth` and `/api` to the backend, the same single-origin layout as on
minikube, so the browser needs no CORS.

Plain HTTP is redirected to HTTPS by Cloudflare (`always_use_https`), not by Traefik. Port 80 on the
VM is closed, so a request on it never reaches the server.

## Why k3s on a VM, not minikube

Minikube is a tool for local development. It usually runs the cluster inside a container or a
nested VM, so the host's ports 80 and 443 do not reach it without extra forwarding, and it does not
start again by itself after a reboot. k3s runs directly on the host as a systemd service, binds the
host's ports through its built-in load balancer, and starts on boot. Both run the same Kubernetes
manifests, so `deploy/k8s/` works on either without changes.

k3s ships its own Traefik, but we turn it off and install the one in `deploy/cluster/` instead.
Then both clusters run the same ingress controller, at the same pinned version and with the same
settings, so what works on minikube also works on Azure.

## TLS

The certificate on the VM is a Cloudflare Origin CA certificate, and Cloudflare's SSL mode is
`strict`, so Cloudflare checks that certificate on every connection to the VM. Visitors never see
it. They see Cloudflare's own public certificate.

We do not run cert-manager with a public CA such as Let's Encrypt. The VM accepts HTTPS only from
Cloudflare, and Cloudflare trusts its Origin CA, so a publicly trusted certificate would add only
moving parts: renewals, an ACME challenge, and an open port to answer it. An Origin CA certificate
can be valid for up to 15 years and needs nothing running in the cluster.

The certificate and its key are stored in the `daw-tls` Secret in the `daw-prod` namespace. The
Secret is created by hand once and is never stored in Git, like the database passwords in
`daw-secrets`.

## Security boundaries

The VM has a public IP, but a network security group on its subnet allows only this:

| Port | Open to | Used for |
| --- | --- | --- |
| 443 | Cloudflare's published IP ranges | Prod traffic |
| 22 | One home IP (`/32`) | SSH, and tunnels to the API, Argo CD and dev |
| 80 | Nobody | Cloudflare redirects HTTP itself |
| 6443 | Nobody | The Kubernetes API, reached through the SSH tunnel |

Because port 443 is open only to Cloudflare, nobody can bypass Cloudflare by connecting to the
VM's IP directly. The Cloudflare ranges come from Cloudflare's API when Terraform runs, so nobody
copies them by hand.

The Kubernetes API and the Argo CD UI are never public. kubectl talks to the API through an SSH
tunnel, and the kubectl context for Azure has its own name, `daw-azure`, so a command for minikube
cannot reach prod by accident.

Each environment is pinned to one Traefik entrypoint. Dev's ingress uses `web` (port 80 inside the
cluster), so even if someone added a public DNS record for it, dev would never be served on 443.
Dev is opened through a port-forward, the same way as on minikube. Prod's ingress uses
`websecure` only, so it is served over HTTPS and nowhere else. On minikube, which has no port
443, prod is therefore not reachable from the browser.

## One Traefik, two Services

The Traefik Deployment is the same on both clusters. Only its Service differs:

- On minikube, a `ClusterIP` Service, reached through a port-forward.
- On Azure, a `LoadBalancer` Service on ports 80 and 443. The k3s load balancer binds them on the
  host. Port 80 is used only by the port-forward to dev, because the firewall blocks it from
  outside.

Each Service gets its own file, under `deploy/cluster/minikube/` and `deploy/cluster/azure/`. If
there were only one file, applying the version for one cluster would overwrite the other's.

## Infrastructure as code

Terraform, in `infra/`, creates everything outside the cluster:

- In Azure: the `daw-prod` resource group, the virtual network and subnet, the network security
  group, a static public IP, and the VM (Ubuntu 24.04 LTS, signing in with an SSH key only). On
  its first boot, cloud-init installs a pinned version of k3s.
- In Cloudflare: the proxied DNS record, plus the zone settings for strict SSL and the HTTPS
  redirect.

The state is kept locally, not in a remote backend. One person works on this, and the state holds
no private keys. The SSH key, the API token and the origin certificate stay outside the
repository.

The VM ignores later changes to its cloud-init data. Otherwise, editing cloud-init would make
Terraform replace the VM, and replacing it deletes its disk, along with the prod database.
Cloud-init only sets up the machine once. Everything after that comes through Argo CD.

CI checks the Terraform code with `terraform fmt` and `terraform validate`, without cloud access
or secrets. Applying it stays manual: a person reviews the plan and approves it. Changes in
`infra/` do not start a release, because they change no image.

## Deploying to prod

The way a change reaches prod stays the same. A pull request sets the prod image hash in
`deploy/k8s/prod/daw/`, and after it merges, someone syncs `postgres-prod` and then `daw-prod` in
Argo CD. The order matters, because the migration job needs the database. The only difference is
that the Argo CD UI is now reached through the SSH tunnel.

Prod is synced by hand, while dev syncs by itself. Dev gets every release automatically. Prod
gets one only when a person decides it is ready.

## Data and limits

Postgres stores its data on the VM's disk. A reboot keeps it: k3s, Argo CD and the apps start
again by themselves, and the site answers again within about a minute. Deallocating the VM keeps it too, and stops the compute charges. But
destroying the infrastructure with Terraform deletes the disk, and the database with it. Prod is
therefore backed up with `pg_dump` to the operator's machine, and each backup can be restored into a
throwaway database in dev's Postgres to prove it works, because an untested backup is not a
backup. Backups are taken by hand, not on a schedule.

This is one VM, so it has no high availability. If the VM or its datacenter goes down, prod is down
until it comes back. That is an accepted trade-off for a portfolio project on a student
subscription, not a design meant to scale.

## Size and cost

| | |
| --- | --- |
| Region | Austria East (`austriaeast`), one of the few the student subscription allows |
| VM | `Standard_B2als_v2`: 2 vCPU, 4 GB, x86, burstable |
| Disk | 30 GB Standard SSD |
| Memory in use | about 54% with Argo CD, dev and prod running |
| Cost | about $38 a month pay-as-you-go: VM $31.54, static IP $3.65, disk $2.40 |

The VM size was chosen for memory: sizes with 1 GB cannot run Argo CD and two environments, and
the ARM sizes cannot run the images, which are built for x86. Deallocating the VM stops the VM
charge, but the IP and the disk are still billed.
