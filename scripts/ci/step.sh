#!/usr/bin/env bash
# Runs one build command and, when it fails, turns the interesting output lines into
# GitHub annotations.
#
# Why: CI logs here are only retrievable from a host this project's tooling cannot reach,
# so a failing run would be undiagnosable. Annotations *are* readable through the API and
# appear in the run's summary, so every failure carries its own evidence.
#
# Usage:  bash scripts/ci/step.sh <label> -- <command> [args...]
set -uo pipefail

label=${1:?usage: step.sh <label> -- <command...>}
shift
[ "${1:-}" = "--" ] && shift
[ "$#" -gt 0 ] || { echo "step.sh: no command given" >&2; exit 2; }

safe=${label//[^A-Za-z0-9_.-]/_}
log="${RUNNER_TEMP:-/tmp}/step-${safe}.log"

# Grouped output so a long build stays collapsible in the UI, then the tail is always shown.
echo "::group::${label}"
"$@" >"$log" 2>&1
status=$?
if [ "$status" -eq 0 ]; then
  tail -n 8 "$log"
  echo "::endgroup::"
  exit 0
fi

tail -n 60 "$log"
echo "::endgroup::"

echo "::error::${label} failed with exit code ${status}"
# Compiler errors, Gradle failures, npm/esbuild errors — the lines worth reading.
grep -aE '(^e: |^error|error:|ERROR|FAILURE|FAILED|What went wrong|Caused by:|^\s+> |cannot find symbol|Unresolved reference|TypeScript|error TS[0-9]+)' "$log" \
  | grep -av '^::' \
  | head -n 30 \
  | while IFS= read -r line; do
      message=$(printf '%s' "$line" | tr -d '\r' | tr -s '[:space:]' ' ' | cut -c1-700)
      printf '::error::%s: %s\n' "$label" "$message"
    done

exit "$status"
