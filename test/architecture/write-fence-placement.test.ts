/**
 * WRITE-FENCE-1 (docs/design-notes/WRITE-FENCE-1.md): where the one
 * exact-generation fence sits, and who may skip it. The PostgreSQL proof is
 * test/postgres/write-fence.test.ts; this pins the source shape it relies on,
 * so a refactor that moves the fence or widens the exemption fails here first.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const PROVIDER = 'packages/postgres-provider/src';

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(directory, entry.name))
      : entry.name.endsWith('.ts')
        ? [join(directory, entry.name)]
        : [],
  );
}

function body(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.ok(to > from, `missing ${end} after ${start}`);
  return source.slice(from, to);
}

function inOrder(text: string, markers: readonly string[], label: string) {
  let at = -1;
  for (const marker of markers) {
    const next = text.indexOf(marker, at + 1);
    assert.ok(next > at, `${label}: "${marker}" is out of order or missing`);
    at = next;
  }
}

test('the trust service fences a receipt miss before any allocation, owner or template lock, and authorizes a hit without a fence', () => {
  const method = body(
    read(`${PROVIDER}/trust/postgres-trust-service.ts`),
    'async executeIdempotentAcceptedMutation<TMutationResult>(',
    'async recordNonAcceptedInvocation(',
  );
  inOrder(
    method,
    [
      'await lockIdempotencyBinding(',
      'findIdempotencyReceipt',
      'if (existing) {',
      'await authorizeBeforeReplay?.(client);',
      'return Object.freeze({',
      'await holdBusinessWriteFence(client',
      'throw new BusinessWriteFenceError(',
      'await lockAfterFence?.(client);',
      'await authorizeBeforeReplay?.(client);',
      'await mutate(client)',
    ],
    'executeIdempotentAcceptedMutation',
  );
  assert.equal(method.match(/holdBusinessWriteFence/gu)?.length, 1);
});

test('the binding carries the admitting pointer and fence as required fields', () => {
  const binding = body(
    read('packages/platform-runtime/src/trust/contracts.ts'),
    'export interface IdempotentMutationBinding {',
    '\n}',
  );
  assert.match(binding, /readonly pointerId: string;/u);
  assert.match(binding, /readonly fence: number;/u);
  assert.doesNotMatch(binding, /pointerId\?|fence\?/u);
});

test('inventory posting fences after its receipt miss and before its posting rows', () => {
  const post = body(
    read(`${PROVIDER}/inventory-posting-service.ts`),
    'async #post(',
    '\n  }\n',
  );
  inOrder(
    post,
    [
      'await acquireStockIdentityLocks(',
      'await acquirePostingRequestKeyLock(',
      'const receipt = await findReceipt(',
      'if (receipt) {',
      'await assertActiveRelease(',
      'await holdBusinessWriteFence(client',
      'pointerId: admission.pointerId',
      'fence: admission.fence',
      'WRITE_FENCE_REFUSAL_CODE',
      'await assumeModuleRole(client);',
    ],
    'inventory posting',
  );
});

test('only release verification reaches the verifier-only constructors', () => {
  const callers = sourceFiles('packages')
    .concat(sourceFiles('apps'))
    .filter((file) => /\.forReleaseVerification\(/u.test(read(file)))
    .sort();
  assert.deepEqual(callers, [
    `${PROVIDER}/module-runtime-interpreter.ts`,
    `${PROVIDER}/release-verification-service.ts`,
  ]);
  const interpreter = read(`${PROVIDER}/module-runtime-interpreter.ts`);
  // Ordinary construction builds the fenced trust service; only the static
  // factory swaps in the verifier's, and no option names a document mode.
  assert.equal(
    interpreter.match(/PostgresTrustService\.forReleaseVerification\(/gu)
      ?.length,
    1,
  );
  assert.match(
    interpreter,
    /this\.#trust = new PostgresTrustService\(pool\);/u,
  );
  assert.doesNotMatch(interpreter, /readonly documentNumbers\?:/u);
});

test('no business writer takes the pointer FOR SHARE except through the definer', () => {
  const allowed = new Set([
    // The activation kernel's own locks (swap FOR UPDATE, verification).
    `${PROVIDER}/release-activation-service.ts`,
  ]);
  for (const file of sourceFiles(PROVIDER)) {
    if (allowed.has(file)) continue;
    const source = read(file);
    for (const match of source.matchAll(
      /FROM platform\.active_release_pointers[^`'"]*?FOR (SHARE|KEY SHARE|UPDATE|NO KEY UPDATE)/gu,
    ))
      assert.fail(`${file}: raw pointer lock "${match[0].slice(0, 80)}"`);
  }
});

test('the swap begins at READ COMMITTED, bounds its lock waits, and locks authority epoch before pointer', () => {
  const kernel = read(`${PROVIDER}/release-activation-service.ts`);
  assert.match(
    kernel,
    /const SWAP_ISOLATION_LEVEL: TransactionIsolationLevel = 'READ COMMITTED';/u,
  );
  const swap = body(
    kernel,
    'async #executeSwapTransaction(',
    'async #inspectForReconciliation(',
  );
  inOrder(
    swap,
    [
      'atIsolation(SWAP_ISOLATION_LEVEL',
      "set_config('lock_timeout'",
      'await assertSwapIsolation(client);',
      'await lockAuthorityEpoch(',
      'await lockPointerForReconciliation(',
      'await loadCurrentApproverEligibility(',
      'await assertNoLiveRowsUnderSwap(',
    ],
    'swap',
  );
  assert.equal(swap.match(/lockPointerForReconciliation\(/gu)?.length, 1);
  assert.equal(swap.match(/lockAuthorityEpoch\(/gu)?.length, 1);
});
