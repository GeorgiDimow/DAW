#!/usr/bin/env bash
# Points dev at a published release by committing its tag to main, where Argo CD reads it.
# Usage: update-dev-tag.sh <commit hash of the release>
set -euo pipefail

dir=deploy/k8s/dev/daw
file=$dir/backend.yaml

main() {
  local release=$1 current attempt
  for attempt in 1 2 3; do
    git fetch --quiet origin main
    git checkout --quiet --detach origin/main

    current=$(sed -n -E 's#^ *image: .*/daw-backend:([0-9a-f]{40})$#\1#p' "$file")
    if [ -z "$current" ]; then
      echo "No image tag found in $file." >&2
      return 1
    fi
    if [ "$current" = "$release" ]; then
      echo "Dev already runs $release."
      return 0
    fi
    # Running an old release's job again must not roll dev back.
    if git merge-base --is-ancestor "$release" "$current" 2>/dev/null; then
      echo "Dev already runs the newer release $current, so it stays."
      return 0
    fi

    sed -i -E "s#(/daw-(backend|frontend)):[0-9a-f]{40}#\1:$release#" "$dir"/*.yaml
    git commit --quiet --message "Deploy release ${release:0:7} to dev" -- "$dir"
    if git push --quiet origin HEAD:main; then
      echo "Committed release $release to dev."
      return 0
    fi
    echo "Push failed, probably because main moved. Attempt $attempt of 3."
  done
  return 1
}

# One line, so bash has read everything before the checkout can change this file.
main "$@"; exit
