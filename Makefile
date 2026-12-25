# Local Kubernetes on minikube, and prod on Azure with PROFILE=daw-azure. Every command names
# the cluster explicitly, so it can never act on whatever cluster kubectl happens to point at.
PROFILE := daw
KUBECTL := kubectl --context $(PROFILE)
KUBERNETES_VERSION := v1.37.0
ARGOCD_VERSION := v3.6.6

# Checks Kubernetes YAML against the API schemas: built-in kinds for our cluster version,
# Argo CD kinds from a community catalog. Image and catalog are pinned.
KUBECONFORM := docker run --rm -i -v "$(CURDIR)":/repo:ro -w /repo \
	ghcr.io/yannh/kubeconform:v0.8.0@sha256:faffaf43f95aa6425306e1ab8d6fcad72acb9049158f38e574c085ea1ec0f64e \
	-strict -summary -kubernetes-version $(KUBERNETES_VERSION:v%=%) -schema-location default \
	-schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/d2e317b7e8745be8edec578f8fab731be1a4a345/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'

ENV ?= dev
NAMESPACE := daw-$(ENV)

.PHONY: cluster-up ingress-azure secrets argocd-up argocd-ui deploy open cluster-stop validate

cluster-up:
	minikube start --profile $(PROFILE) --cpus 4 --memory 6g \
		--kubernetes-version $(KUBERNETES_VERSION)
	$(KUBECTL) apply -f deploy/cluster/traefik.yaml -f deploy/cluster/minikube/traefik-service.yaml
	$(KUBECTL) -n traefik rollout status deployment/traefik --timeout=120s

# The same Traefik on the Azure VM, with a Service that takes the host's ports 80 and 443.
ingress-azure:
	@if [ "$(PROFILE)" != daw-azure ]; then \
		echo "ingress-azure is only for the Azure cluster: add PROFILE=daw-azure"; exit 1; fi
	$(KUBECTL) apply -f deploy/cluster/traefik.yaml -f deploy/cluster/azure/traefik-service.yaml
	$(KUBECTL) -n traefik rollout status deployment/traefik --timeout=120s

# Creates the namespace and random passwords once. An existing Secret is never replaced,
# because Postgres only reads the password when its volume is first created.
secrets:
	$(KUBECTL) create namespace $(NAMESPACE) --dry-run=client -o yaml | $(KUBECTL) apply -f -
	$(KUBECTL) label namespace $(NAMESPACE) pod-security.kubernetes.io/enforce=restricted --overwrite
	@$(KUBECTL) -n $(NAMESPACE) get secret daw-secrets >/dev/null 2>&1 || \
		$(KUBECTL) -n $(NAMESPACE) create secret generic daw-secrets \
			--from-literal=postgres-password=$$(openssl rand -hex 24) \
			--from-literal=jwt-secret=$$(openssl rand -hex 32)

# Installs Argo CD, which then deploys what main says. The root app needs
# deploy/argocd to be on main already.
argocd-up:
	$(KUBECTL) create namespace argocd --dry-run=client -o yaml | $(KUBECTL) apply -f -
	$(KUBECTL) apply --server-side --force-conflicts -n argocd \
		-f https://raw.githubusercontent.com/argoproj/argo-cd/$(ARGOCD_VERSION)/manifests/install.yaml
	$(KUBECTL) apply -f deploy/argocd/argocd-cm.yaml
	$(KUBECTL) -n argocd scale --replicas=0 deployment/argocd-dex-server \
		deployment/argocd-notifications-controller deployment/argocd-applicationset-controller
	$(KUBECTL) -n argocd rollout restart deployment/argocd-repo-server statefulset/argocd-application-controller
	$(KUBECTL) -n argocd rollout status deployment/argocd-server --timeout=300s
	$(MAKE) secrets ENV=dev
	$(MAKE) secrets ENV=prod
	$(KUBECTL) apply -f deploy/argocd/root.yaml

# Keeps running; stop it with Ctrl+C. The browser warns about the self-signed certificate.
argocd-ui:
	@echo "https://localhost:8443  user: admin"
	@echo "password: $$($(KUBECTL) -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d)"
	$(KUBECTL) -n argocd port-forward service/argocd-server 8443:443

# For a cluster without Argo CD, for example to try a manifest change before merging it.
deploy: secrets
	@if $(KUBECTL) -n argocd get applications.argoproj.io daw-$(ENV) >/dev/null 2>&1; then \
		echo "Argo CD manages $(NAMESPACE) and would undo this. Change it through Git."; exit 1; fi
	$(KUBECTL) -n $(NAMESPACE) apply -f deploy/k8s/$(ENV)/postgres
	$(KUBECTL) -n $(NAMESPACE) rollout status statefulset/postgres --timeout=300s
	$(KUBECTL) -n $(NAMESPACE) delete job daw-migrate --ignore-not-found
	$(KUBECTL) -n $(NAMESPACE) apply -f deploy/k8s/$(ENV)/daw/migration-job.yaml
	$(KUBECTL) -n $(NAMESPACE) wait --for=condition=complete job/daw-migrate --timeout=300s
	$(KUBECTL) -n $(NAMESPACE) apply -f deploy/k8s/$(ENV)/daw
	$(KUBECTL) -n $(NAMESPACE) rollout status deployment/daw-backend deployment/daw-frontend --timeout=300s

# Keeps running; stop it with Ctrl+C.
open:
	@echo "dev:  http://daw-dev.localhost:8080"
	@echo "prod: http://daw.localhost:8080"
	$(KUBECTL) -n traefik port-forward service/traefik 8080:80

cluster-stop:
	minikube stop --profile $(PROFILE)

validate:
	$(KUBECONFORM) deploy/k8s deploy/cluster deploy/argocd
