#!/usr/bin/env bash
# Points dev at a published release. main is protected, so the new tag goes in through a pull
# request that merges itself once CI passes, not through a push.
# Usage: update-dev-tag.sh <commit hash of the release>
# GH_TOKEN must be a token whose pull requests start CI. The workflow's own token is not: its
# pull requests would never get the checks main requires.
set -euo pipefail

dir=deploy/k8s/dev/daw
file=$dir/backend.yaml
prefix=deploy/dev-

# The open pull requests this script made, as "<number> <branch>" lines.
open_tag_prs() {
  gh pr list --base main --state open --limit 100 --json number,headRefName \
    --jq ".[] | select(.headRefName | startswith(\"$prefix\")) | \"\(.number) \(.headRefName)\""
}

main() {
  local release=$1 current branch prs number head other
  branch=$prefix${release:0:7}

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

  # A pull request for a newer release that is still open wins. Older ones are replaced.
  prs=$(open_tag_prs)
  while read -r number head; do
    [ -n "$number" ] && [ "$head" != "$branch" ] || continue
    other=$(git rev-parse --verify --quiet "${head#"$prefix"}^{commit}") || continue
    if git merge-base --is-ancestor "$release" "$other"; then
      echo "Pull request #$number for the newer release $other is open, so this one is not needed."
      return 0
    fi
    gh pr close "$number" --delete-branch \
      --comment "Replaced by the pull request for release ${release:0:7}."
  done <<< "$prs"

  sed -i -E "s#(/daw-(backend|frontend)):[0-9a-f]{40}#\1:$release#" "$dir"/*.yaml
  git commit --quiet --message "Deploy release ${release:0:7} to dev" -- "$dir"
  # This branch belongs to the script, so running the job again may replace it.
  git push --quiet --force origin "HEAD:refs/heads/$branch"

  if [ -z "$(gh pr list --head "$branch" --state open --json number --jq '.[].number')" ]; then
    gh pr create --base main --head "$branch" \
      --title "Deploy release ${release:0:7} to dev" \
      --body "Points dev at release $release. Opened by the Release workflow; it merges itself once CI result passes."
  fi
  gh pr merge "$branch" --auto --merge
  echo "Pull request for release $release will merge once CI passes."
}

# One line, so bash has read everything before the checkout can change this file.
main "$@"; exit
