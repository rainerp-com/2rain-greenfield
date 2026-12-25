#!/usr/bin/env bash
# The packages of a runner that a browser needs, only when one is missing.
#
# `playwright install-deps` asks a package mirror for everything each time, and a
# slow mirror once took 10.5 of a job's 20 minutes (run 51283477327), although the
# runner had every library already. So the browser itself is asked first: `ldd`
# names each shared library it cannot find. Only then are packages installed,
# with a time limit for each try and two tries, so that this step can never eat
# the time of its job. The last line of the log says which way was taken.
#
# Usage: libraries.sh <folder that holds the browsers>
set -uo pipefail

browsers=${1:?the folder that holds the browsers}
seconds=${CHROMIUM_LIBRARIES_SECONDS:-90}
tries=2
cli=node_modules/@playwright/test/cli.js

# Prints what is missing. Fails when nothing is, so an unread browser counts as
# missing and never as complete.
missing() {
  local program found=() answer
  while IFS= read -r program; do
    found+=("$program")
  done < <(find "$browsers" -type f -perm -u+x \
    \( -name chrome -o -name chrome-headless-shell -o -name headless_shell \) 2>/dev/null)
  # The browser and its headless shell: both are cached, both are started.
  if ((${#found[@]} < 2)); then
    echo "found ${#found[@]} of the 2 cached browser programs in $browsers"
    return 0
  fi
  for program in "${found[@]}"; do
    if ! answer=$(ldd "$program" 2>&1); then
      echo "$program: ldd could not read it"
      return 0
    fi
    grep 'not found' <<<"$answer" && return 0
  done
  return 1
}

if ! lacking=$(missing); then
  echo "Chromium libraries: all present on this runner, no package installed."
  exit 0
fi
echo "Chromium libraries: missing, so the packages are installed:"
echo "$lacking"

# As root from the start, so that the time limit also ends the package manager.
for ((try = 1; try <= tries; try++)); do
  if sudo env "PATH=$PATH" timeout --kill-after=10 "$seconds" \
    node "$cli" install-deps chromium; then
    echo "Chromium libraries: installed by try $try of $tries."
    exit 0
  fi
  echo "Chromium libraries: try $try of $tries failed or took over $seconds seconds."
  # A package manager that was stopped half way finishes what it had unpacked.
  ((try < tries)) || break
  sudo timeout --kill-after=10 60 dpkg --configure -a || true
done
echo "::error::Chromium libraries: not installed in $tries tries."
exit 1
