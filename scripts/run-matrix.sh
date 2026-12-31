#!/usr/bin/env bash
# Serialized full-matrix runner with an independently reported performance gate.
set -uo pipefail

LABEL="${1:?usage: run-matrix.sh <lane-label> [worktree-dir]}"
WORKTREE="${2:-$PWD}"
LOCK="${NORTH_STAR_TEST_LOCK_PATH:-/tmp/north-star-matrix.lock}"
LOCK_TIMEOUT_SECONDS="${NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS:-300}"
FOREIGN_POLL_SECONDS=1
FOREIGN_PROCESSES=""
cd "$WORKTREE" || exit 2

if ! [[ "$LOCK_TIMEOUT_SECONDS" =~ ^[0-9]+$ ]]; then
  echo "Invalid NORTH_STAR_TEST_LOCK_TIMEOUT_SECONDS: $LOCK_TIMEOUT_SECONDS" >&2
  exit 2
fi

SHA="$(git rev-parse HEAD)"
LOG="/tmp/matrix-${LABEL}-${SHA:0:8}.log"

registry() {
  node scripts/test-lock-registry.mjs "$@" --lock "$LOCK" --pid $$
}

# set -uo pipefail is not set -e, so an unchecked registry write fails silently
# and leaves a recorded mode nobody can trust. This script's three record writes
# — waiting, holding, and the shared mode after the downgrade — go through this
# helper, and the release in the EXIT trap reports its own failure. The wrapper
# checks its own writes separately; nothing here speaks for it.
require_registry_write() {
  if ! registry record "$@"; then
    echo "TEST_GATE_REGISTRY_WRITE_FAILED: the matrix could not record its lease for $LOCK; refusing to run." >&2
    exit 77
  fi
}

# The claim a child inherits names this lock, this shell and its start ticks, so
# the child can ask the registry whether the claim is still true. Assigned by
# the caller rather than substituted: an exit inside $( ) leaves only the
# subshell, which would export an empty claim and carry on.
MATRIX_CLAIM=""
mint_claim() {
  if ! MATRIX_CLAIM="$(registry claim --mode "$1")"; then
    echo "TEST_GATE_REGISTRY_WRITE_FAILED: the matrix could not mint a $1 lease claim for $LOCK; refusing to run." >&2
    exit 77
  fi
  if [ -z "$MATRIX_CLAIM" ]; then
    echo "TEST_GATE_REGISTRY_WRITE_FAILED: the matrix minted an empty $1 lease claim for $LOCK; refusing to run." >&2
    exit 77
  fi
}

node scripts/guard-ephemeral-postgres.mjs pre-lock
CONTAINER_GUARD_RC="$?"
if [ "$CONTAINER_GUARD_RC" -ne 0 ]; then
  exit "$CONTAINER_GUARD_RC"
fi

touch "$LOCK"

echo "[$(date +%H:%M:%S)] $LABEL waiting for the matrix slot (sha ${SHA:0:8})..."
# flock is a kernel descriptor lock, so this shell is the only thing that can
# say who holds it. Record before waiting and clear on every exit path.
trap 'registry release || echo "TEST_GATE_REGISTRY_WRITE_FAILED: could not release the matrix record for $LOCK" >&2' EXIT
require_registry_write --mode exclusive --state waiting --label "$LABEL" \
  --command "scripts/run-matrix.sh $LABEL"
registry report
exec 9>"$LOCK"
flock --conflict-exit-code 75 --timeout "$LOCK_TIMEOUT_SECONDS" 9
LOCK_RC="$?"
if [ "$LOCK_RC" -ne 0 ]; then
  if [ "$LOCK_RC" -eq 75 ]; then
    echo "TEST_GATE_LOCK_BUSY: exclusive access to $LOCK was unavailable for ${LOCK_TIMEOUT_SECONDS}s" >&2
    registry report
  else
    echo "TEST_GATE_LOCK_ERROR: flock failed with exit code $LOCK_RC for $LOCK" >&2
  fi
  exit "$LOCK_RC"
fi
require_registry_write --mode exclusive --state holding --label "$LABEL" \
  --command "scripts/run-matrix.sh $LABEL"
# Report before sweeping, from one snapshot, and sweep only because this
# acquisition is exclusive: success here does prove no incompatible inherited
# descriptor survives.
registry report --sweep exclusive
echo "[$(date +%H:%M:%S)] $LABEL ACQUIRED the lock."

node scripts/guard-ephemeral-postgres.mjs post-lock
CONTAINER_GUARD_RC="$?"
if [ "$CONTAINER_GUARD_RC" -ne 0 ]; then
  exit "$CONTAINER_GUARD_RC"
fi

# A test process in a recorded participant's process lineage is queued behind
# this lock, not racing it. Blaming those was how a correctly waiting lane
# starved the lane that legitimately held the slot. Lineage, not process group:
# a shared group only means "launched from the same shell", so exempting on it
# hands a participant's exemption to an unrelated sibling.
foreign_matrix() {
  local coordinated snapshot
  coordinated="$(registry coordinated-pids)"
  snapshot="$(ps -eo pid=,pgid=,args=)"
  FOREIGN_PROCESSES="$(
    printf '%s\n' "$snapshot" \
      | grep -vE "^[[:space:]]*($$|$PPID)[[:space:]]" \
      | grep -E '[c]orepack pnpm (test|check:boundaries|check:schema)|[p]laywright test|[r]un-security-scans\.sh' \
      | awk -v coordinated="$coordinated" '
          BEGIN {
            total = split(coordinated, pids, "\n")
            for (position = 1; position <= total; position++) {
              if (pids[position] != "") coordinated_pid[pids[position]] = 1
            }
          }
          !($1 in coordinated_pid)
        '
  )"
  [ -n "$FOREIGN_PROCESSES" ]
}
foreign_wait_attempts=0
maximum_foreign_wait_attempts=$((
  (LOCK_TIMEOUT_SECONDS + FOREIGN_POLL_SECONDS - 1) / FOREIGN_POLL_SECONDS
))
while foreign_matrix; do
  if [ "$foreign_wait_attempts" -ge "$maximum_foreign_wait_attempts" ]; then
    echo "TEST_GATE_LOCK_BUSY: a lock-unaware test process remained active for ${LOCK_TIMEOUT_SECONDS}s" >&2
    printf '%s\n' "$FOREIGN_PROCESSES" >&2
    exit 75
  fi
  if [ "$foreign_wait_attempts" -eq 0 ]; then
    printf '%s\n' "$FOREIGN_PROCESSES"
  fi
  foreign_wait_attempts=$((foreign_wait_attempts + 1))
  echo "[$(date +%H:%M:%S)] $LABEL: lock held, but a lock-unaware test process is still running. Waiting ${FOREIGN_POLL_SECONDS}s (${foreign_wait_attempts}/${maximum_foreign_wait_attempts})..."
  sleep "$FOREIGN_POLL_SECONDS"
done
echo "[$(date +%H:%M:%S)] $LABEL starting. Log: $LOG"

if [ -n "$(git status --porcelain)" ]; then
  echo "REFUSED: worktree is dirty; a matrix must run on a clean frozen tree." | tee -a "$LOG"
  exit 3
fi
if [ "$(git rev-parse HEAD)" != "$SHA" ]; then
  echo "REFUSED: HEAD moved after queueing." | tee -a "$LOG"
  exit 4
fi

export CI=1
mint_claim exclusive
export NORTH_STAR_TEST_LOCK_HELD="$MATRIX_CLAIM"
export NORTH_STAR_TEST_LOCK_LABEL="$LABEL"
export REACHABILITY_RUN_ID="${LABEL}-${SHA:0:8}"

PRE="${3:-}"
if [ -n "$PRE" ]; then
  echo "[$(date +%H:%M:%S)] $LABEL pre-command: $PRE" | tee -a "$LOG"
  bash -c "$PRE" 2>&1 | tee -a "$LOG"
  if [ "${PIPESTATUS[0]}" -ne 0 ]; then
    echo "PRE_COMMAND_FAILED — matrix not started." | tee -a "$LOG"
    exit 5
  fi
fi

{
  set -x
  corepack pnpm install --frozen-lockfile --reporter=append-only &&
  node --import tsx test/helpers/begin-reachability-run.ts &&
  corepack pnpm test:performance
} 2>&1 | tee -a "$LOG"
PERFORMANCE_RC="${PIPESTATUS[0]}"
if [ "$PERFORMANCE_RC" -ne 0 ]; then
  echo "PERFORMANCE_GATE_FAILED rc=$PERFORMANCE_RC sha=$SHA" | tee -a "$LOG"
  echo "FULL_MATRIX_FAILED rc=$PERFORMANCE_RC sha=$SHA" | tee -a "$LOG"
  echo "[$(date +%H:%M:%S)] $LABEL released the slot." | tee -a "$LOG"
  exit "$PERFORMANCE_RC"
fi
echo "PERFORMANCE_GATE_PASS_SHA=$SHA" | tee -a "$LOG"

# The main matrix deliberately excludes test:performance. Its evidence was
# produced above under the same run id, so the final reachability aggregation
# proves both the exclusive gate and the load-tolerant matrix executed.
#
# Everything through the browser suites stays under the exclusive lease.
# check:schema, test:architecture, test:postgres, test:locale and the browser
# suites stand up ephemeral PostgreSQL containers, and two
# container-bearing runs on this machine starve each other's readiness deadline
# rather than colliding visibly.
{
  set -x
  corepack pnpm format &&
  corepack pnpm lint &&
  corepack pnpm typecheck &&
  corepack pnpm build &&
  corepack pnpm check:boundaries &&
  corepack pnpm check:expected-red &&
  corepack pnpm check:expected-red-controls &&
  corepack pnpm check:schema &&
  corepack pnpm check:demo-release &&
  corepack pnpm check:app-release &&
  corepack pnpm test:unit &&
  corepack pnpm test:compiler &&
  corepack pnpm test:integration &&
  corepack pnpm test:agent &&
  corepack pnpm test:architecture &&
  corepack pnpm test:architecture:long &&
  corepack pnpm test:contracts &&
  corepack pnpm test:postgres:1 &&
  corepack pnpm test:postgres:2 &&
  corepack pnpm test:postgres:3 &&
  corepack pnpm test:postgres:4 &&
  corepack pnpm test:postgres:5 &&
  corepack pnpm test:postgres:6 &&
  corepack pnpm test:postgres:7 &&
  corepack pnpm test:postgres:8 &&
  corepack pnpm test:postgres:9 &&
  corepack pnpm test:postgres:10 &&
  corepack pnpm test:postgres:11 &&
  corepack pnpm test:postgres:12 &&
  corepack pnpm test:postgres:13 &&
  corepack pnpm test:postgres:14 &&
  corepack pnpm test:postgres:15 &&
  corepack pnpm test:postgres:16 &&
  corepack pnpm test:postgres:17 &&
  corepack pnpm test:postgres:18 &&
  corepack pnpm test:postgres:19 &&
  corepack pnpm test:postgres:20 &&
  corepack pnpm test:postgres:21 &&
  corepack pnpm test:postgres:22 &&
  corepack pnpm test:postgres:23 &&
  corepack pnpm test:postgres:24 &&
  corepack pnpm test:postgres:25 &&
  corepack pnpm test:postgres:26 &&
  corepack pnpm test:postgres:27 &&
  corepack pnpm test:postgres:28 &&
  corepack pnpm test:postgres:29 &&
  corepack pnpm test:postgres:30 &&
  corepack pnpm test:postgres:31 &&
  corepack pnpm test:postgres:32 &&
  corepack pnpm test:postgres:33 &&
  corepack pnpm test:postgres:34 &&
  corepack pnpm test:postgres:35 &&
  corepack pnpm test:postgres:36 &&
  corepack pnpm test:postgres:37 &&
  corepack pnpm test:postgres:38 &&
  corepack pnpm test:postgres:39 &&
  corepack pnpm test:postgres:40 &&
  corepack pnpm test:postgres:41 &&
  corepack pnpm test:postgres:42 &&
  corepack pnpm test:postgres:43 &&
  corepack pnpm test:postgres:44 &&
  corepack pnpm test:postgres:45 &&
  corepack pnpm test:postgres:46 &&
  corepack pnpm test:postgres:47 &&
  corepack pnpm test:postgres:48 &&
  corepack pnpm test:postgres:49 &&
  corepack pnpm test:postgres:50 &&
  corepack pnpm test:postgres:51 &&
  corepack pnpm test:postgres:52 &&
  corepack pnpm test:postgres:53 &&
  corepack pnpm test:postgres:54 &&
  corepack pnpm test:postgres:55 &&
  corepack pnpm test:postgres:56 &&
  corepack pnpm test:postgres:57 &&
  corepack pnpm test:postgres:58 &&
  corepack pnpm test:postgres:59 &&
  corepack pnpm test:postgres:60 &&
  corepack pnpm test:postgres:61 &&
  corepack pnpm test:postgres:62 &&
  corepack pnpm test:postgres:63 &&
  corepack pnpm test:postgres:64 &&
  corepack pnpm test:postgres:65 &&
  corepack pnpm test:postgres:66 &&
  corepack pnpm test:postgres:67 &&
  corepack pnpm test:postgres:68 &&
  corepack pnpm test:postgres:69 &&
  corepack pnpm test:postgres:70 &&
  corepack pnpm test:postgres:71 &&
  corepack pnpm test:postgres:72 &&
  corepack pnpm test:postgres:73 &&
  corepack pnpm test:postgres:74 &&
  corepack pnpm test:postgres:75 &&
  corepack pnpm test:postgres:76 &&
  corepack pnpm test:postgres:77 &&
  corepack pnpm test:postgres:78 &&
  corepack pnpm test:postgres:79 &&
  corepack pnpm test:postgres:80 &&
  corepack pnpm test:postgres:81 &&
  corepack pnpm test:postgres:82 &&
  corepack pnpm test:postgres:83 &&
  corepack pnpm test:postgres:84 &&
  corepack pnpm test:postgres:85 &&
  corepack pnpm test:postgres:86 &&
  corepack pnpm test:postgres:87 &&
  corepack pnpm test:postgres:88 &&
  corepack pnpm test:postgres:89 &&
  corepack pnpm test:postgres:90 &&
  corepack pnpm test:postgres:91 &&
  corepack pnpm test:postgres:92 &&
  corepack pnpm test:postgres:93 &&
  corepack pnpm test:postgres:94 &&
  corepack pnpm test:postgres:95 &&
  corepack pnpm test:postgres:96 &&
  corepack pnpm test:postgres:97 &&
  corepack pnpm test:postgres:98 &&
  corepack pnpm test:postgres:99 &&
  corepack pnpm test:postgres:100 &&
  corepack pnpm test:postgres:101 &&
  corepack pnpm test:postgres:102 &&
  corepack pnpm test:postgres:103 &&
  corepack pnpm test:postgres:104 &&
  corepack pnpm test:postgres:105 &&
  corepack pnpm test:postgres:106 &&
  corepack pnpm test:postgres:107 &&
  corepack pnpm test:postgres:108 &&
  corepack pnpm test:postgres:109 &&
  corepack pnpm test:postgres:110 &&
  corepack pnpm test:postgres:111 &&
  corepack pnpm test:postgres:112 &&
  corepack pnpm test:postgres:113 &&
  corepack pnpm test:postgres:114 &&
  corepack pnpm test:postgres:115 &&
  corepack pnpm test:postgres:116 &&
  corepack pnpm test:postgres:117 &&
  corepack pnpm test:postgres:118 &&
  corepack pnpm test:postgres:119 &&
  corepack pnpm test:postgres:120 &&
  corepack pnpm test:postgres:121 &&
  corepack pnpm test:postgres:122 &&
  corepack pnpm test:postgres:123 &&
  corepack pnpm test:postgres:124 &&
  corepack pnpm test:postgres:125 &&
  corepack pnpm test:postgres:126 &&
  corepack pnpm test:postgres:127 &&
  corepack pnpm test:postgres:128 &&
  corepack pnpm test:postgres:129 &&
  corepack pnpm test:postgres:130 &&
  corepack pnpm test:postgres:131 &&
  corepack pnpm test:postgres:132 &&
  corepack pnpm test:postgres:133 &&
  corepack pnpm test:postgres:134 &&
  corepack pnpm test:postgres:135 &&
  corepack pnpm test:postgres:136 &&
  corepack pnpm test:postgres:137 &&
  corepack pnpm test:postgres:138 &&
  corepack pnpm test:postgres:139 &&
  corepack pnpm test:postgres:140 &&
  corepack pnpm test:postgres:141 &&
  corepack pnpm test:postgres:142 &&
  corepack pnpm test:postgres:143 &&
  corepack pnpm test:postgres:144 &&
  corepack pnpm test:postgres:145 &&
  corepack pnpm test:postgres:146 &&
  corepack pnpm test:postgres:147 &&
  corepack pnpm test:postgres:148 &&
  corepack pnpm test:postgres:149 &&
  corepack pnpm test:postgres:150 &&
  corepack pnpm test:postgres:151 &&
  corepack pnpm test:postgres:152 &&
  corepack pnpm test:postgres:153 &&
  corepack pnpm test:postgres:154 &&
  corepack pnpm test:postgres:155 &&
  corepack pnpm test:postgres:156 &&
  corepack pnpm test:postgres:157 &&
  corepack pnpm test:postgres:158 &&
  corepack pnpm test:postgres:159 &&
  corepack pnpm test:postgres:160 &&
  corepack pnpm test:postgres:161 &&
  corepack pnpm test:postgres:162 &&
  corepack pnpm test:postgres:163 &&
  corepack pnpm test:postgres:164 &&
  corepack pnpm test:postgres:165 &&
  corepack pnpm test:postgres:166 &&
  corepack pnpm test:postgres:167 &&
  corepack pnpm test:postgres:168 &&
  corepack pnpm test:postgres:169 &&
  corepack pnpm test:postgres:170 &&
  corepack pnpm test:postgres:171 &&
  corepack pnpm test:postgres:172 &&
  corepack pnpm test:postgres:173 &&
  corepack pnpm test:postgres:174 &&
  corepack pnpm test:postgres:175 &&
  corepack pnpm test:postgres:176 &&
  corepack pnpm test:postgres:177 &&
  corepack pnpm test:postgres:178 &&
  corepack pnpm test:postgres:179 &&
  corepack pnpm test:postgres:180 &&
  corepack pnpm test:postgres:181 &&
  corepack pnpm test:postgres:182 &&
  corepack pnpm test:postgres:183 &&
  corepack pnpm test:postgres:184 &&
  corepack pnpm test:postgres:185 &&
  corepack pnpm test:postgres:186 &&
  corepack pnpm test:postgres:187 &&
  corepack pnpm test:postgres:188 &&
  corepack pnpm test:postgres:189 &&
  corepack pnpm test:postgres:190 &&
  corepack pnpm test:postgres:191 &&
  corepack pnpm test:postgres:192 &&
  corepack pnpm test:postgres:193 &&
  corepack pnpm test:postgres:194 &&
  corepack pnpm test:postgres:195 &&
  corepack pnpm test:postgres:196 &&
  corepack pnpm test:postgres:197 &&
  corepack pnpm test:postgres:198 &&
  corepack pnpm test:postgres:199 &&
  corepack pnpm test:postgres:200 &&
  corepack pnpm test:postgres:201 &&
  corepack pnpm test:postgres:202 &&
  corepack pnpm test:postgres:203 &&
  corepack pnpm test:postgres:204 &&
  corepack pnpm test:postgres:205 &&
  corepack pnpm test:postgres:206 &&
  corepack pnpm test:postgres:207 &&
  corepack pnpm test:postgres:208 &&
  corepack pnpm test:postgres:209 &&
  corepack pnpm test:postgres:210 &&
  corepack pnpm test:postgres:211 &&
  corepack pnpm test:postgres:212 &&
  corepack pnpm test:postgres:213 &&
  corepack pnpm test:postgres:214 &&
  corepack pnpm test:postgres:215 &&
  corepack pnpm test:postgres:216 &&
  corepack pnpm test:postgres:217 &&
  corepack pnpm test:postgres:218 &&
  corepack pnpm test:postgres:219 &&
  corepack pnpm test:postgres:220 &&
  corepack pnpm test:postgres:221 &&
  corepack pnpm test:postgres:222 &&
  corepack pnpm test:postgres:223 &&
  corepack pnpm test:postgres:224 &&
  corepack pnpm test:postgres:225 &&
  corepack pnpm test:postgres:226 &&
  corepack pnpm test:postgres:227 &&
  corepack pnpm test:postgres:228 &&
  corepack pnpm test:postgres:229 &&
  corepack pnpm test:postgres:230 &&
  corepack pnpm test:postgres:231 &&
  corepack pnpm test:postgres:232 &&
  corepack pnpm test:postgres:233 &&
  corepack pnpm test:postgres:234 &&
  corepack pnpm test:postgres:235 &&
  corepack pnpm test:postgres:236 &&
  corepack pnpm test:postgres:237 &&
  corepack pnpm test:postgres:238 &&
  corepack pnpm test:postgres:239 &&
  corepack pnpm test:postgres:240 &&
  corepack pnpm test:postgres:241 &&
  corepack pnpm test:postgres:242 &&
  corepack pnpm test:postgres:243 &&
  corepack pnpm test:postgres:244 &&
  corepack pnpm test:postgres:245 &&
  corepack pnpm test:postgres:246 &&
  corepack pnpm test:postgres:247 &&
  corepack pnpm test:postgres:248 &&
  corepack pnpm test:postgres:249 &&
  corepack pnpm test:postgres:250 &&
  corepack pnpm test:postgres:251 &&
  corepack pnpm test:postgres:252 &&
  corepack pnpm test:postgres:253 &&
  corepack pnpm test:postgres:254 &&
  corepack pnpm test:postgres:255 &&
  corepack pnpm test:postgres:256 &&
  corepack pnpm test:postgres:257 &&
  corepack pnpm test:postgres:258 &&
  corepack pnpm test:postgres:259 &&
  corepack pnpm test:postgres:260 &&
  corepack pnpm test:postgres:261 &&
  corepack pnpm test:postgres:262 &&
  corepack pnpm test:postgres:263 &&
  corepack pnpm test:postgres:264 &&
  corepack pnpm test:postgres:265 &&
  corepack pnpm test:postgres:266 &&
  corepack pnpm test:postgres:267 &&
  corepack pnpm test:postgres:268 &&
  corepack pnpm test:postgres:269 &&
  corepack pnpm test:postgres:270 &&
  corepack pnpm test:postgres:271 &&
  corepack pnpm test:postgres:272 &&
  corepack pnpm test:postgres:273 &&
  corepack pnpm test:postgres:274 &&
  corepack pnpm test:postgres:275 &&
  corepack pnpm test:postgres:276 &&
  corepack pnpm test:postgres:277 &&
  corepack pnpm test:postgres:278 &&
  corepack pnpm test:postgres:279 &&
  corepack pnpm test:postgres:280 &&
  corepack pnpm test:postgres:281 &&
  corepack pnpm test:postgres:282 &&
  corepack pnpm test:postgres:283 &&
  corepack pnpm test:postgres:284 &&
  corepack pnpm test:postgres:285 &&
  corepack pnpm test:postgres:286 &&
  corepack pnpm test:postgres:287 &&
  corepack pnpm test:postgres:288 &&
  corepack pnpm test:postgres:289 &&
  corepack pnpm test:postgres:290 &&
  corepack pnpm test:postgres:291 &&
  corepack pnpm test:postgres:292 &&
  corepack pnpm test:postgres:293 &&
  corepack pnpm test:postgres:294 &&
  corepack pnpm test:postgres:295 &&
  corepack pnpm test:postgres:296 &&
  corepack pnpm test:postgres:297 &&
  corepack pnpm test:postgres:298 &&
  corepack pnpm test:postgres:299 &&
  corepack pnpm test:postgres:300 &&
  corepack pnpm test:postgres:301 &&
  corepack pnpm test:postgres:302 &&
  corepack pnpm test:postgres:303 &&
  corepack pnpm test:postgres:304 &&
  corepack pnpm test:postgres:305 &&
  corepack pnpm test:postgres:306 &&
  corepack pnpm test:postgres:307 &&
  corepack pnpm test:postgres:308 &&
  corepack pnpm test:postgres:309 &&
  corepack pnpm test:postgres:310 &&
  corepack pnpm test:postgres:311 &&
  corepack pnpm test:postgres:312 &&
  corepack pnpm test:postgres:313 &&
  corepack pnpm test:postgres:314 &&
  corepack pnpm test:postgres:315 &&
  corepack pnpm test:postgres:316 &&
  corepack pnpm test:postgres:317 &&
  corepack pnpm test:postgres:318 &&
  corepack pnpm test:postgres:319 &&
  corepack pnpm test:postgres:320 &&
  corepack pnpm test:postgres:321 &&
  corepack pnpm test:postgres:322 &&
  corepack pnpm test:postgres:323 &&
  corepack pnpm test:postgres:324 &&
  corepack pnpm test:postgres:325 &&
  corepack pnpm test:postgres:326 &&
  corepack pnpm test:postgres:327 &&
  corepack pnpm test:postgres:328 &&
  corepack pnpm test:postgres:329 &&
  corepack pnpm test:postgres:330 &&
  corepack pnpm test:postgres:331 &&
  corepack pnpm test:postgres:332 &&
  corepack pnpm test:postgres:333 &&
  corepack pnpm test:postgres:334 &&
  corepack pnpm test:postgres:335 &&
  corepack pnpm test:postgres:336 &&
  corepack pnpm test:postgres:337 &&
  corepack pnpm test:postgres:338 &&
  corepack pnpm test:postgres:339 &&
  corepack pnpm test:postgres:340 &&
  corepack pnpm test:postgres:341 &&
  corepack pnpm test:postgres:342 &&
  corepack pnpm test:postgres:343 &&
  corepack pnpm test:postgres:344 &&
  corepack pnpm test:postgres:345 &&
  corepack pnpm test:postgres:346 &&
  corepack pnpm test:postgres:347 &&
  corepack pnpm test:postgres:348 &&
  corepack pnpm test:postgres:349 &&
  corepack pnpm test:postgres:350 &&
  corepack pnpm test:postgres:351 &&
  corepack pnpm test:postgres:352 &&
  corepack pnpm test:postgres:353 &&
  corepack pnpm test:postgres:354 &&
  corepack pnpm test:postgres:355 &&
  corepack pnpm test:postgres:356 &&
  corepack pnpm test:postgres:357 &&
  corepack pnpm test:postgres:358 &&
  corepack pnpm test:postgres:359 &&
  corepack pnpm test:postgres:360 &&
  corepack pnpm test:postgres:361 &&
  corepack pnpm test:postgres:362 &&
  corepack pnpm test:postgres:363 &&
  corepack pnpm test:postgres:364 &&
  corepack pnpm test:postgres:365 &&
  corepack pnpm test:postgres:366 &&
  corepack pnpm test:postgres:367 &&
  corepack pnpm test:postgres:368 &&
  corepack pnpm test:postgres:369 &&
  corepack pnpm test:postgres:370 &&
  corepack pnpm test:postgres:371 &&
  corepack pnpm test:postgres:372 &&
  corepack pnpm test:postgres:373 &&
  corepack pnpm test:postgres:374 &&
  corepack pnpm test:postgres:375 &&
  corepack pnpm test:postgres:376 &&
  corepack pnpm test:postgres:377 &&
  corepack pnpm test:postgres:378 &&
  corepack pnpm test:postgres:379 &&
  corepack pnpm test:postgres:380 &&
  corepack pnpm test:postgres:381 &&
  corepack pnpm test:postgres:382 &&
  corepack pnpm test:postgres:383 &&
  corepack pnpm test:postgres:384 &&
  corepack pnpm test:postgres:385 &&
  corepack pnpm test:postgres:386 &&
  corepack pnpm test:postgres:387 &&
  corepack pnpm test:postgres:388 &&
  corepack pnpm test:postgres:389 &&
  corepack pnpm test:postgres:390 &&
  corepack pnpm test:postgres:391 &&
  corepack pnpm test:postgres:392 &&
  corepack pnpm test:postgres:393 &&
  corepack pnpm test:postgres:394 &&
  corepack pnpm test:postgres:395 &&
  corepack pnpm test:postgres:396 &&
  corepack pnpm test:postgres:397 &&
  corepack pnpm test:postgres:398 &&
  corepack pnpm test:postgres:399 &&
  corepack pnpm test:postgres:400 &&
  corepack pnpm test:postgres:401 &&
  corepack pnpm test:postgres:402 &&
  corepack pnpm test:postgres:403 &&
  corepack pnpm test:postgres:404 &&
  corepack pnpm test:postgres:405 &&
  corepack pnpm test:postgres:406 &&
  corepack pnpm test:postgres:407 &&
  corepack pnpm test:postgres:408 &&
  corepack pnpm test:postgres:409 &&
  corepack pnpm test:postgres:410 &&
  corepack pnpm test:postgres:411 &&
  corepack pnpm test:postgres:412 &&
  corepack pnpm test:postgres:413 &&
  corepack pnpm test:postgres:414 &&
  corepack pnpm test:postgres:415 &&
  corepack pnpm test:postgres:416 &&
  corepack pnpm test:postgres:417 &&
  corepack pnpm test:postgres:418 &&
  corepack pnpm test:postgres:419 &&
  corepack pnpm test:postgres:420 &&
  corepack pnpm test:postgres:421 &&
  corepack pnpm test:postgres:422 &&
  corepack pnpm test:postgres:423 &&
  corepack pnpm test:postgres:424 &&
  corepack pnpm test:postgres:425 &&
  corepack pnpm test:postgres:426 &&
  corepack pnpm test:postgres:427 &&
  corepack pnpm test:postgres:428 &&
  corepack pnpm test:postgres:429 &&
  corepack pnpm test:postgres:430 &&
  corepack pnpm test:postgres:431 &&
  corepack pnpm test:postgres:432 &&
  corepack pnpm test:postgres:433 &&
  corepack pnpm test:postgres:434 &&
  corepack pnpm test:postgres:435 &&
  corepack pnpm test:postgres:436 &&
  corepack pnpm test:postgres:437 &&
  corepack pnpm test:postgres:438 &&
  corepack pnpm test:postgres:439 &&
  corepack pnpm test:postgres:440 &&
  corepack pnpm test:postgres:441 &&
  corepack pnpm test:postgres:442 &&
  corepack pnpm test:postgres:443 &&
  corepack pnpm test:postgres:444 &&
  corepack pnpm test:postgres:445 &&
  corepack pnpm test:postgres:446 &&
  corepack pnpm test:postgres:447 &&
  corepack pnpm test:postgres:448 &&
  corepack pnpm test:postgres:449 &&
  corepack pnpm test:postgres:450 &&
  corepack pnpm test:postgres:451 &&
  corepack pnpm test:postgres:452 &&
  corepack pnpm test:postgres:453 &&
  corepack pnpm test:postgres:454 &&
  corepack pnpm test:postgres:455 &&
  corepack pnpm test:postgres:456 &&
  corepack pnpm test:postgres:457 &&
  corepack pnpm test:postgres:458 &&
  corepack pnpm test:postgres:459 &&
  corepack pnpm test:postgres:460 &&
  corepack pnpm test:postgres:461 &&
  corepack pnpm test:postgres:462 &&
  corepack pnpm test:postgres:463 &&
  corepack pnpm test:postgres:464 &&
  corepack pnpm test:postgres:465 &&
  corepack pnpm test:postgres:466 &&
  corepack pnpm test:postgres:467 &&
  corepack pnpm test:postgres:468 &&
  corepack pnpm test:postgres:469 &&
  corepack pnpm test:postgres:470 &&
  corepack pnpm test:postgres:471 &&
  corepack pnpm test:postgres:472 &&
  corepack pnpm test:postgres:473 &&
  corepack pnpm test:postgres:474 &&
  corepack pnpm test:postgres:475 &&
  corepack pnpm test:postgres:476 &&
  corepack pnpm test:postgres:477 &&
  corepack pnpm test:postgres:478 &&
  corepack pnpm test:postgres:479 &&
  corepack pnpm test:postgres:480 &&
  corepack pnpm test:postgres:481 &&
  corepack pnpm test:postgres:482 &&
  corepack pnpm test:postgres:483 &&
  corepack pnpm test:postgres:484 &&
  corepack pnpm test:postgres:485 &&
  corepack pnpm test:postgres:486 &&
  corepack pnpm test:postgres:487 &&
  corepack pnpm test:postgres:488 &&
  corepack pnpm test:postgres:489 &&
  corepack pnpm test:postgres:490 &&
  corepack pnpm test:postgres:491 &&
  corepack pnpm test:postgres:492 &&
  corepack pnpm test:postgres:493 &&
  corepack pnpm test:postgres:494 &&
  corepack pnpm test:postgres:495 &&
  corepack pnpm test:postgres:496 &&
  corepack pnpm test:postgres:497 &&
  corepack pnpm test:postgres:498 &&
  corepack pnpm test:postgres:499 &&
  corepack pnpm test:postgres:500 &&
  corepack pnpm test:postgres:501 &&
  corepack pnpm test:postgres:502 &&
  corepack pnpm test:postgres:503 &&
  corepack pnpm test:postgres:504 &&
  corepack pnpm test:postgres:505 &&
  corepack pnpm test:postgres:506 &&
  corepack pnpm test:postgres:507 &&
  corepack pnpm test:postgres:508 &&
  corepack pnpm test:postgres:509 &&
  corepack pnpm test:postgres:510 &&
  corepack pnpm test:postgres:511 &&
  corepack pnpm test:postgres:512 &&
  corepack pnpm test:postgres:513 &&
  corepack pnpm test:postgres:514 &&
  corepack pnpm test:postgres:515 &&
  corepack pnpm test:postgres:516 &&
  corepack pnpm test:postgres:517 &&
  corepack pnpm test:postgres:518 &&
  corepack pnpm test:postgres:519 &&
  corepack pnpm test:postgres:520 &&
  corepack pnpm test:postgres:521 &&
  corepack pnpm test:postgres:522 &&
  corepack pnpm test:postgres:523 &&
  corepack pnpm test:postgres:524 &&
  corepack pnpm test:postgres:525 &&
  corepack pnpm test:postgres:526 &&
  corepack pnpm test:postgres:527 &&
  corepack pnpm test:postgres:528 &&
  corepack pnpm test:postgres:529 &&
  corepack pnpm test:postgres:530 &&
  corepack pnpm test:postgres:531 &&
  corepack pnpm test:postgres:532 &&
  corepack pnpm test:postgres:533 &&
  corepack pnpm test:postgres:534 &&
  corepack pnpm test:postgres:535 &&
  corepack pnpm test:postgres:536 &&
  corepack pnpm test:postgres:537 &&
  corepack pnpm test:postgres:538 &&
  corepack pnpm test:postgres:539 &&
  corepack pnpm test:postgres:540 &&
  corepack pnpm test:postgres:541 &&
  corepack pnpm test:postgres:542 &&
  corepack pnpm test:postgres:543 &&
  corepack pnpm test:postgres:544 &&
  corepack pnpm test:postgres:545 &&
  corepack pnpm test:postgres:546 &&
  corepack pnpm test:postgres:547 &&
  corepack pnpm test:postgres:548 &&
  corepack pnpm test:postgres:549 &&
  corepack pnpm test:postgres:550 &&
  corepack pnpm test:postgres:551 &&
  corepack pnpm test:postgres:552 &&
  corepack pnpm test:postgres:553 &&
  corepack pnpm test:postgres:554 &&
  corepack pnpm test:postgres:555 &&
  corepack pnpm test:postgres:556 &&
  corepack pnpm test:postgres:557 &&
  corepack pnpm test:postgres:558 &&
  corepack pnpm test:postgres:559 &&
  corepack pnpm test:postgres:560 &&
  corepack pnpm test:postgres:561 &&
  corepack pnpm test:postgres:562 &&
  corepack pnpm test:postgres:563 &&
  corepack pnpm test:postgres:564 &&
  corepack pnpm test:postgres:565 &&
  corepack pnpm test:postgres:566 &&
  corepack pnpm test:postgres:567 &&
  corepack pnpm test:postgres:568 &&
  corepack pnpm test:postgres:569 &&
  corepack pnpm test:postgres:570 &&
  corepack pnpm test:postgres:571 &&
  corepack pnpm test:postgres:572 &&
  corepack pnpm test:postgres:573 &&
  corepack pnpm test:postgres:574 &&
  corepack pnpm test:postgres:575 &&
  corepack pnpm test:postgres:576 &&
  corepack pnpm test:postgres:577 &&
  corepack pnpm test:postgres:578 &&
  corepack pnpm test:postgres:579 &&
  corepack pnpm test:postgres:580 &&
  corepack pnpm test:postgres:581 &&
  corepack pnpm test:postgres:582 &&
  corepack pnpm test:postgres:583 &&
  corepack pnpm test:postgres:584 &&
  corepack pnpm test:postgres:585 &&
  corepack pnpm test:postgres:586 &&
  corepack pnpm test:postgres:587 &&
  corepack pnpm test:postgres:588 &&
  corepack pnpm test:postgres:589 &&
  corepack pnpm test:postgres:590 &&
  corepack pnpm test:postgres:591 &&
  corepack pnpm test:postgres:592 &&
  corepack pnpm test:postgres:593 &&
  corepack pnpm test:postgres:594 &&
  corepack pnpm test:postgres:595 &&
  corepack pnpm test:postgres:596 &&
  corepack pnpm test:postgres:597 &&
  corepack pnpm test:postgres:598 &&
  corepack pnpm test:postgres:599 &&
  corepack pnpm test:postgres:600 &&
  corepack pnpm test:postgres:601 &&
  corepack pnpm test:postgres:602 &&
  corepack pnpm test:postgres:603 &&
  corepack pnpm test:postgres:604 &&
  corepack pnpm test:postgres:605 &&
  corepack pnpm test:postgres:606 &&
  corepack pnpm test:postgres:607 &&
  corepack pnpm test:postgres:608 &&
  corepack pnpm test:postgres:609 &&
  corepack pnpm test:postgres:610 &&
  corepack pnpm test:postgres:611 &&
  corepack pnpm test:postgres:612 &&
  corepack pnpm test:postgres:613 &&
  corepack pnpm test:postgres:614 &&
  corepack pnpm test:postgres:615 &&
  corepack pnpm test:postgres:616 &&
  corepack pnpm test:postgres:617 &&
  corepack pnpm test:postgres:618 &&
  corepack pnpm test:postgres:619 &&
  corepack pnpm test:postgres:620 &&
  corepack pnpm test:postgres:621 &&
  corepack pnpm test:postgres:622 &&
  corepack pnpm test:postgres:623 &&
  corepack pnpm test:postgres:624 &&
  corepack pnpm test:postgres:625 &&
  corepack pnpm test:postgres:626 &&
  corepack pnpm test:postgres:627 &&
  corepack pnpm test:postgres:628 &&
  corepack pnpm test:postgres:629 &&
  corepack pnpm test:postgres:630 &&
  corepack pnpm test:postgres:631 &&
  corepack pnpm test:postgres:632 &&
  corepack pnpm test:postgres:633 &&
  corepack pnpm test:postgres:634 &&
  corepack pnpm test:postgres:635 &&
  corepack pnpm test:postgres:636 &&
  corepack pnpm test:postgres:637 &&
  corepack pnpm test:postgres:638 &&
  corepack pnpm test:postgres:639 &&
  corepack pnpm test:postgres:640 &&
  corepack pnpm test:postgres:641 &&
  corepack pnpm test:postgres:642 &&
  corepack pnpm test:postgres:643 &&
  corepack pnpm test:postgres:644 &&
  corepack pnpm test:postgres:645 &&
  corepack pnpm test:postgres:646 &&
  corepack pnpm test:postgres:647 &&
  corepack pnpm test:postgres:648 &&
  corepack pnpm test:postgres:649 &&
  corepack pnpm test:postgres:650 &&
  corepack pnpm test:postgres:651 &&
  corepack pnpm test:postgres:652 &&
  corepack pnpm test:postgres:653 &&
  corepack pnpm test:postgres:654 &&
  corepack pnpm test:postgres:655 &&
  corepack pnpm test:postgres:656 &&
  corepack pnpm test:postgres:657 &&
  corepack pnpm test:postgres:658 &&
  corepack pnpm test:postgres:659 &&
  corepack pnpm test:postgres:660 &&
  corepack pnpm test:postgres:661 &&
  corepack pnpm test:postgres:662 &&
  corepack pnpm test:postgres:663 &&
  corepack pnpm test:postgres:664 &&
  corepack pnpm test:postgres:665 &&
  corepack pnpm test:postgres:666 &&
  corepack pnpm test:postgres:667 &&
  corepack pnpm test:postgres:668 &&
  corepack pnpm test:postgres:669 &&
  corepack pnpm test:postgres:670 &&
  corepack pnpm test:postgres:671 &&
  corepack pnpm test:postgres:672 &&
  corepack pnpm test:postgres:673 &&
  corepack pnpm test:postgres:674 &&
  corepack pnpm test:postgres:675 &&
  corepack pnpm test:postgres:676 &&
  corepack pnpm test:postgres:677 &&
  corepack pnpm test:postgres:678 &&
  corepack pnpm test:postgres:679 &&
  corepack pnpm test:postgres:680 &&
  corepack pnpm test:postgres:681 &&
  corepack pnpm test:postgres:682 &&
  corepack pnpm test:postgres:683 &&
  corepack pnpm test:postgres:684 &&
  corepack pnpm test:postgres:685 &&
  corepack pnpm test:postgres:686 &&
  corepack pnpm test:postgres:687 &&
  corepack pnpm test:postgres:688 &&
  corepack pnpm test:postgres:689 &&
  corepack pnpm test:postgres:690 &&
  corepack pnpm test:postgres:691 &&
  corepack pnpm test:postgres:692 &&
  corepack pnpm test:postgres:693 &&
  corepack pnpm test:postgres:694 &&
  corepack pnpm test:postgres:695 &&
  corepack pnpm test:postgres:696 &&
  corepack pnpm test:postgres:697 &&
  corepack pnpm test:postgres:698 &&
  corepack pnpm test:postgres:699 &&
  corepack pnpm test:postgres:700 &&
  corepack pnpm test:postgres:701 &&
  corepack pnpm test:postgres:702 &&
  corepack pnpm test:postgres:703 &&
  corepack pnpm test:postgres:704 &&
  corepack pnpm test:postgres:705 &&
  corepack pnpm test:postgres:706 &&
  corepack pnpm test:postgres:707 &&
  corepack pnpm test:postgres:708 &&
  corepack pnpm test:postgres:709 &&
  corepack pnpm test:postgres:710 &&
  corepack pnpm test:postgres:711 &&
  corepack pnpm test:postgres:712 &&
  corepack pnpm test:postgres:713 &&
  corepack pnpm test:postgres:714 &&
  corepack pnpm test:postgres:715 &&
  corepack pnpm test:postgres:716 &&
  corepack pnpm test:postgres:717 &&
  corepack pnpm test:postgres:718 &&
  corepack pnpm test:postgres:719 &&
  corepack pnpm test:postgres:720 &&
  corepack pnpm test:postgres:721 &&
  corepack pnpm test:postgres:722 &&
  corepack pnpm test:postgres:723 &&
  corepack pnpm test:postgres:724 &&
  corepack pnpm test:postgres:725 &&
  corepack pnpm test:postgres:726 &&
  corepack pnpm test:postgres:727 &&
  corepack pnpm test:postgres:728 &&
  corepack pnpm test:postgres:729 &&
  corepack pnpm test:postgres:730 &&
  corepack pnpm test:postgres:731 &&
  corepack pnpm test:postgres:732 &&
  corepack pnpm test:postgres:733 &&
  corepack pnpm test:postgres:734 &&
  corepack pnpm test:postgres:735 &&
  corepack pnpm test:postgres:736 &&
  corepack pnpm test:postgres:737 &&
  corepack pnpm test:postgres:738 &&
  corepack pnpm test:postgres:739 &&
  corepack pnpm test:postgres:740 &&
  corepack pnpm test:postgres:741 &&
  corepack pnpm test:postgres:742 &&
  corepack pnpm test:postgres:743 &&
  corepack pnpm test:postgres:744 &&
  corepack pnpm test:postgres:745 &&
  corepack pnpm test:postgres:746 &&
  corepack pnpm test:postgres:747 &&
  corepack pnpm test:postgres:748 &&
  corepack pnpm test:postgres:749 &&
  corepack pnpm test:postgres:750 &&
  corepack pnpm test:postgres:751 &&
  corepack pnpm test:postgres:752 &&
  corepack pnpm test:postgres:753 &&
  corepack pnpm test:postgres:754 &&
  corepack pnpm test:postgres:755 &&
  corepack pnpm test:postgres:756 &&
  corepack pnpm test:postgres:757 &&
  corepack pnpm test:postgres:758 &&
  corepack pnpm test:postgres:759 &&
  corepack pnpm test:postgres:760 &&
  corepack pnpm test:postgres:761 &&
  corepack pnpm test:postgres:762 &&
  corepack pnpm test:postgres:763 &&
  corepack pnpm test:postgres:764 &&
  corepack pnpm test:postgres:765 &&
  corepack pnpm test:postgres:766 &&
  corepack pnpm test:postgres:767 &&
  corepack pnpm test:postgres:768 &&
  corepack pnpm test:postgres:769 &&
  corepack pnpm test:postgres:770 &&
  corepack pnpm test:postgres:771 &&
  corepack pnpm test:postgres:772 &&
  corepack pnpm test:postgres:773 &&
  corepack pnpm test:postgres:774 &&
  corepack pnpm test:postgres:775 &&
  corepack pnpm test:postgres:776 &&
  corepack pnpm test:postgres:777 &&
  corepack pnpm test:postgres:778 &&
  corepack pnpm test:postgres:779 &&
  corepack pnpm test:postgres:780 &&
  corepack pnpm test:postgres:781 &&
  corepack pnpm test:postgres:782 &&
  corepack pnpm test:postgres:783 &&
  corepack pnpm test:postgres:784 &&
  corepack pnpm test:postgres:785 &&
  corepack pnpm test:postgres:786 &&
  corepack pnpm test:postgres:787 &&
  corepack pnpm test:postgres:788 &&
  corepack pnpm test:postgres:789 &&
  corepack pnpm test:postgres:790 &&
  corepack pnpm test:postgres:791 &&
  corepack pnpm test:postgres:792 &&
  corepack pnpm test:postgres:793 &&
  corepack pnpm test:postgres:794 &&
  corepack pnpm test:postgres:795 &&
  corepack pnpm test:postgres:796 &&
  corepack pnpm test:postgres:797 &&
  corepack pnpm test:postgres:798 &&
  corepack pnpm test:postgres:799 &&
  corepack pnpm test:postgres:800 &&
  corepack pnpm test:postgres:801 &&
  corepack pnpm test:postgres:802 &&
  corepack pnpm test:postgres:803 &&
  corepack pnpm test:postgres:804 &&
  corepack pnpm test:postgres:805 &&
  corepack pnpm test:postgres:806 &&
  corepack pnpm test:postgres:807 &&
  corepack pnpm test:postgres:808 &&
  corepack pnpm test:postgres:809 &&
  corepack pnpm test:postgres:810 &&
  corepack pnpm test:postgres:811 &&
  corepack pnpm test:postgres:812 &&
  corepack pnpm test:postgres:813 &&
  corepack pnpm test:postgres:814 &&
  corepack pnpm test:postgres:815 &&
  corepack pnpm test:postgres:816 &&
  corepack pnpm test:postgres:817 &&
  corepack pnpm test:postgres:818 &&
  corepack pnpm test:postgres:819 &&
  corepack pnpm test:postgres:820 &&
  corepack pnpm test:postgres:821 &&
  corepack pnpm test:postgres:822 &&
  corepack pnpm test:postgres:823 &&
  corepack pnpm test:postgres:824 &&
  corepack pnpm test:postgres:825 &&
  corepack pnpm test:postgres:826 &&
  corepack pnpm test:postgres:827 &&
  corepack pnpm test:postgres:828 &&
  corepack pnpm test:postgres:829 &&
  corepack pnpm test:postgres:830 &&
  corepack pnpm test:postgres:831 &&
  corepack pnpm test:postgres:832 &&
  corepack pnpm test:postgres:833 &&
  corepack pnpm test:postgres:834 &&
  corepack pnpm test:postgres:835 &&
  corepack pnpm test:postgres:836 &&
  corepack pnpm test:postgres:837 &&
  corepack pnpm test:postgres:838 &&
  corepack pnpm test:postgres:839 &&
  corepack pnpm test:postgres:840 &&
  corepack pnpm test:postgres:841 &&
  corepack pnpm test:postgres:842 &&
  corepack pnpm test:postgres:843 &&
  corepack pnpm test:postgres:844 &&
  corepack pnpm test:postgres:845 &&
  corepack pnpm test:postgres:846 &&
  corepack pnpm test:postgres:847 &&
  corepack pnpm test:postgres:848 &&
  corepack pnpm test:postgres:849 &&
  corepack pnpm test:postgres:850 &&
  corepack pnpm test:postgres:851 &&
  corepack pnpm test:postgres:852 &&
  corepack pnpm test:postgres:853 &&
  corepack pnpm test:postgres:854 &&
  corepack pnpm test:postgres:855 &&
  corepack pnpm test:postgres:856 &&
  corepack pnpm test:postgres:857 &&
  corepack pnpm test:postgres:858 &&
  corepack pnpm test:postgres:859 &&
  corepack pnpm test:postgres:860 &&
  corepack pnpm test:postgres:861 &&
  corepack pnpm test:postgres:862 &&
  corepack pnpm test:postgres:863 &&
  corepack pnpm test:postgres:864 &&
  corepack pnpm test:postgres:865 &&
  corepack pnpm test:postgres:866 &&
  corepack pnpm test:postgres:867 &&
  corepack pnpm test:postgres:868 &&
  corepack pnpm test:postgres:869 &&
  corepack pnpm test:postgres:870 &&
  corepack pnpm test:postgres:871 &&
  corepack pnpm test:postgres:872 &&
  corepack pnpm test:postgres:873 &&
  corepack pnpm test:postgres:874 &&
  corepack pnpm test:postgres:875 &&
  corepack pnpm test:postgres:876 &&
  corepack pnpm test:postgres:877 &&
  corepack pnpm test:postgres:878 &&
  corepack pnpm test:postgres:879 &&
  corepack pnpm test:postgres:880 &&
  corepack pnpm test:postgres:881 &&
  corepack pnpm test:postgres:882 &&
  corepack pnpm test:postgres:883 &&
  corepack pnpm test:postgres:884 &&
  corepack pnpm test:postgres:885 &&
  corepack pnpm test:postgres:886 &&
  corepack pnpm test:postgres:887 &&
  corepack pnpm test:postgres:888 &&
  corepack pnpm test:postgres:889 &&
  corepack pnpm test:postgres:890 &&
  corepack pnpm test:postgres:891 &&
  corepack pnpm test:postgres:892 &&
  corepack pnpm test:postgres:893 &&
  corepack pnpm test:postgres:894 &&
  corepack pnpm test:postgres:895 &&
  corepack pnpm test:postgres:896 &&
  corepack pnpm test:postgres:897 &&
  corepack pnpm test:postgres:898 &&
  corepack pnpm test:postgres:899 &&
  corepack pnpm test:postgres:900 &&
  corepack pnpm test:postgres:901 &&
  corepack pnpm test:postgres:902 &&
  corepack pnpm test:postgres:903 &&
  corepack pnpm test:postgres:904 &&
  corepack pnpm test:postgres:905 &&
  corepack pnpm test:postgres:906 &&
  corepack pnpm test:postgres:907 &&
  corepack pnpm test:postgres:908 &&
  corepack pnpm test:postgres:909 &&
  corepack pnpm test:postgres:910 &&
  corepack pnpm test:postgres:911 &&
  corepack pnpm test:postgres:912 &&
  corepack pnpm test:postgres:913 &&
  corepack pnpm test:postgres:914 &&
  corepack pnpm test:postgres:915 &&
  corepack pnpm test:postgres:916 &&
  corepack pnpm test:postgres:917 &&
  corepack pnpm test:postgres:918 &&
  corepack pnpm test:postgres:919 &&
  corepack pnpm test:postgres:920 &&
  corepack pnpm test:postgres:921 &&
  corepack pnpm test:postgres:922 &&
  corepack pnpm test:postgres:923 &&
  corepack pnpm test:postgres:924 &&
  corepack pnpm test:postgres:925 &&
  corepack pnpm test:postgres:926 &&
  corepack pnpm test:postgres:927 &&
  corepack pnpm test:postgres:928 &&
  corepack pnpm test:postgres:929 &&
  corepack pnpm test:postgres:930 &&
  corepack pnpm test:postgres:931 &&
  corepack pnpm test:postgres:932 &&
  corepack pnpm test:postgres:933 &&
  corepack pnpm test:postgres:934 &&
  corepack pnpm test:postgres:935 &&
  corepack pnpm test:postgres:936 &&
  corepack pnpm test:postgres:937 &&
  corepack pnpm test:postgres:938 &&
  corepack pnpm test:postgres:939 &&
  corepack pnpm test:postgres:940 &&
  corepack pnpm test:postgres:941 &&
  corepack pnpm test:postgres:942 &&
  corepack pnpm test:postgres:943 &&
  corepack pnpm test:postgres:944 &&
  corepack pnpm test:postgres:945 &&
  corepack pnpm test:postgres:946 &&
  corepack pnpm test:postgres:947 &&
  corepack pnpm test:postgres:948 &&
  corepack pnpm test:postgres:949 &&
  corepack pnpm test:postgres:950 &&
  corepack pnpm test:postgres:951 &&
  corepack pnpm test:postgres:952 &&
  corepack pnpm test:postgres:953 &&
  corepack pnpm test:postgres:954 &&
  corepack pnpm test:postgres:955 &&
  corepack pnpm test:postgres:956 &&
  corepack pnpm test:postgres:957 &&
  corepack pnpm test:postgres:958 &&
  corepack pnpm test:postgres:959 &&
  corepack pnpm test:postgres:960 &&
  corepack pnpm test:postgres:961 &&
  corepack pnpm test:postgres:962 &&
  corepack pnpm test:postgres:963 &&
  corepack pnpm test:postgres:964 &&
  corepack pnpm test:postgres:965 &&
  corepack pnpm test:postgres:966 &&
  corepack pnpm test:postgres:967 &&
  corepack pnpm test:postgres:968 &&
  corepack pnpm test:postgres:969 &&
  corepack pnpm test:postgres:970 &&
  corepack pnpm test:postgres:971 &&
  corepack pnpm test:postgres:972 &&
  corepack pnpm test:postgres:973 &&
  corepack pnpm test:postgres:974 &&
  corepack pnpm test:postgres:975 &&
  corepack pnpm test:postgres:976 &&
  corepack pnpm test:postgres:977 &&
  corepack pnpm test:postgres:978 &&
  corepack pnpm test:postgres:979 &&
  corepack pnpm test:postgres:980 &&
  corepack pnpm test:postgres:981 &&
  corepack pnpm test:postgres:composed &&
  corepack pnpm test:postgres:composed-relation-install &&
  corepack pnpm test:postgres:composed-advancement &&
  corepack pnpm test:postgres:commercial &&
  corepack pnpm test:postgres:commercial-2 &&
  corepack pnpm test:postgres:sales &&
  corepack pnpm test:postgres:sales-tasks &&
  corepack pnpm test:postgres:inventory:balances &&
  corepack pnpm test:postgres:inventory:counts &&
  corepack pnpm test:postgres:inventory:posting &&
  corepack pnpm test:locale &&
  corepack pnpm test:browser &&
  corepack pnpm test:browser:operations &&
  corepack pnpm test:browser:purchasing &&
  corepack pnpm test:browser:inventory &&
  corepack pnpm test:browser:stock &&
  corepack pnpm test:browser:surfaces &&
  corepack pnpm test:browser:composed &&
  corepack pnpm test:browser:customization &&
  corepack pnpm test:browser:customization-fields &&
  corepack pnpm test:browser:customization-orders &&
  corepack pnpm test:browser:rules
} 2>&1 | tee -a "$LOG"
RC="${PIPESTATUS[0]}"
if [ "$RC" -ne 0 ]; then
  echo "FULL_MATRIX_FAILED rc=$RC sha=$SHA" | tee -a "$LOG"
  echo "[$(date +%H:%M:%S)] $LABEL released the slot." | tee -a "$LOG"
  exit "$RC"
fi

# The genuinely load-tolerant tail: no containers, no wall-clock assertions.
# Other lanes' focused suites and reviewer launches enter here.
bash scripts/downgrade-test-lock.sh "$LOCK" "$LOCK_TIMEOUT_SECONDS" 9
LOCK_RC="$?"
if [ "$LOCK_RC" -ne 0 ]; then
  echo "FULL_MATRIX_FAILED rc=$LOCK_RC sha=$SHA" | tee -a "$LOG"
  echo "[$(date +%H:%M:%S)] $LABEL released the slot." | tee -a "$LOG"
  exit "$LOCK_RC"
fi
# Record the new mode BEFORE minting the claim that advertises it: a child
# validating an inherited claim reads the record, so the record must never lag
# behind what children are told.
require_registry_write --mode shared --state holding --label "$LABEL" \
  --command "scripts/run-matrix.sh $LABEL"
mint_claim shared
export NORTH_STAR_TEST_LOCK_HELD="$MATRIX_CLAIM"
echo "[$(date +%H:%M:%S)] $LABEL downgraded to shared access for the load-tolerant tail." | tee -a "$LOG"
{
  set -x
  node --import tsx test/helpers/run-observability-producer.ts &&
  corepack pnpm check:language-coverage &&
  corepack pnpm check:reachability &&
  SECURITY_EVIDENCE_DIR=test-results/security .github/scripts/run-security-scans.sh
} 2>&1 | tee -a "$LOG"
RC="${PIPESTATUS[0]}"

if [ "$RC" -eq 0 ] && [ -n "$(git status --porcelain)" ]; then
  RC=6
  echo "REFUSED: matrix changed the frozen worktree." | tee -a "$LOG"
fi
if [ "$RC" -eq 0 ]; then
  echo "FULL_MATRIX_PASS_SHA=$SHA" | tee -a "$LOG"
else
  echo "FULL_MATRIX_FAILED rc=$RC sha=$SHA" | tee -a "$LOG"
fi
echo "[$(date +%H:%M:%S)] $LABEL released the slot." | tee -a "$LOG"
exit "$RC"
