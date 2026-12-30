"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITE-FENCE-1 (docs/design-notes/WRITE-FENCE-1.md): where the one
 * exact-generation fence sits, and who may skip it. The PostgreSQL proof is
 * test/postgres/write-fence.test.ts; this pins the source shape it relies on,
 * so a refactor that moves the fence or widens the exemption fails here first.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const read = (path) => (0, node_fs_1.readFileSync)(path, 'utf8');
const PROVIDER = 'packages/postgres-provider/src';
function sourceFiles(directory) {
    return (0, node_fs_1.readdirSync)(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
        ? sourceFiles((0, node_path_1.join)(directory, entry.name))
        : entry.name.endsWith('.ts')
            ? [(0, node_path_1.join)(directory, entry.name)]
            : []);
}
/** Source without comments: a doc comment that names a factory is no call. */
const code = (path) => read(path)
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '');
function body(source, start, end) {
    const from = source.indexOf(start);
    strict_1.default.ok(from >= 0, `missing ${start}`);
    const to = source.indexOf(end, from + start.length);
    strict_1.default.ok(to > from, `missing ${end} after ${start}`);
    return source.slice(from, to);
}
function inOrder(text, markers, label) {
    let at = -1;
    for (const marker of markers) {
        const next = text.indexOf(marker, at + 1);
        strict_1.default.ok(next > at, `${label}: "${marker}" is out of order or missing`);
        at = next;
    }
}
(0, node_test_1.default)('the trust service fences a receipt miss before any allocation, owner or template lock, and authorizes a hit without a fence', () => {
    const method = body(read(`${PROVIDER}/trust/postgres-trust-service.ts`), 'async executeIdempotentAcceptedMutation<TMutationResult>(', 'async recordNonAcceptedInvocation(');
    inOrder(method, [
        // Fix round F2: the stock serializer before the request key and fence.
        'await serializeBeforeRequestKey?.(client);',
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
    ], 'executeIdempotentAcceptedMutation');
    strict_1.default.equal(method.match(/holdBusinessWriteFence/gu)?.length, 1);
});
(0, node_test_1.default)('the binding carries the admitting pointer and fence as required fields', () => {
    const binding = body(read('packages/platform-runtime/src/trust/contracts.ts'), 'export interface IdempotentMutationBinding {', '\n}');
    strict_1.default.match(binding, /readonly pointerId: string;/u);
    strict_1.default.match(binding, /readonly fence: number;/u);
    strict_1.default.doesNotMatch(binding, /pointerId\?|fence\?/u);
});
(0, node_test_1.default)('inventory posting fences after its receipt miss and before its posting rows', () => {
    const post = body(read(`${PROVIDER}/inventory-posting-service.ts`), 'async #post(', '\n  }\n');
    inOrder(post, [
        'await setTrustedIdentity(',
        'await acquireStockIdentityLocks(',
        'await acquirePostingRequestKeyLock(',
        'const receipt = await findReceipt(',
        'if (!receipt) {',
        'await assertActiveRelease(',
        'await holdBusinessWriteFence(client',
        'pointerId: admission.pointerId',
        'fence: admission.fence',
        'WRITE_FENCE_REFUSAL_CODE',
        'if (receipt) {',
        'await assumeModuleRole(client);',
    ], 'inventory posting');
});
(0, node_test_1.default)('the approval service fences its writing transactions before any pinned read, record lock or approval row', () => {
    const service = code(`${PROVIDER}/move-approval-service.ts`);
    // X30 merge ruling 1.6: one fence, inside the one transaction owner.
    strict_1.default.equal(service.match(/holdBusinessWriteFence\(/gu)?.length, 1);
    strict_1.default.equal(service.match(/withTrustedRequestTransaction\(/gu)?.length, 1);
    const begin = body(service, 'async #begin<T>(', '\n  }\n');
    inOrder(begin, [
        'withTrustedRequestTransaction(',
        'write &&',
        'await holdBusinessWriteFence(client',
        'pointerId: view.pointer.pointerId',
        'releaseId: view.release.releaseId',
        'fence: view.pointer.fence',
        "'MODULE_MOVE_APPROVAL_RELEASE_CHANGED'",
        'loadPinnedStorageTarget(',
        'run(client, storage, calendar)',
    ], 'approval transaction');
    // Every writer (request, propose, decide) passes the flag; reads do not.
    const flags = [
        ...service.matchAll(/this\.#begin\(\s*view,\s*context,\s*(true|false),/gu),
    ].map((match) => match[1]);
    // ONE-DOOR-1: the second is the read of an approved action's linked step.
    // APPROVE-BY-AMOUNT-1: the third reads how many approvals an amount asks for.
    // APPROVED-AMOUNT-1: and one reads whether an approved amount is another now.
    // SOURCES-MORE-1: the first reads what waits for a person, for the sentence of a list.
    // BILL-CONTROL-1: and one reads which lines are above their limit.
    strict_1.default.deepEqual(flags, [
        'false',
        'false',
        'false',
        'false',
        'false',
        'false',
        'true',
        'true',
        'true',
        'false',
    ]);
    for (const [method, flag] of [
        ['async request(', 'true'],
        ['async proposeChange(', 'true'],
        ['async decide(', 'true'],
        ['async review(', 'false'],
        ['async worklist(', 'false'],
        ['async stepsNeeded(', 'false'],
        ['async #changedSince(', 'false'],
        ['#linkedSteps(\n    view: RequestRuntimeView,', 'false'],
    ])
        strict_1.default.match(service.slice(service.indexOf(method)), new RegExp(`this\\.#begin\\(\\s*view,\\s*context,\\s*${flag},`, 'u'), `${method} opens its transaction with write=${flag}`);
});
(0, node_test_1.default)('hosted card SQL writers fence a receipt miss using the admitting request generation', () => {
    const sql = read('db/migrations/0117_hosted_card_collection.sql').replace(/--[^\n]*/gu, '');
    const fence = 'platform.hold_business_write_fence(admitted_pointer,admitted_release,admitted_fence)';
    for (const [name, serialize, replay, firstWrite] of [
        [
            'card_prepare',
            "pg_advisory_xact_lock(hashtextextended('card-request/",
            'IF FOUND THEN',
            "UPDATE platform.card_collections SET status='expired'",
        ],
        [
            'card_recover',
            '(t,e,c,ev.installation,ev.occurrence_ref) FOR UPDATE;',
            'IF col.recovery_inbox=id AND col.actor=actor',
            'UPDATE platform.card_collections SET recovery_xact=pg_current_xact_id()',
        ],
    ]) {
        const writer = body(sql, `CREATE FUNCTION platform.${name}(`, 'END $$;');
        inOrder(writer, [
            'admitted_pointer uuid,',
            'admitted_release uuid,',
            'admitted_fence bigint)',
            'card_authorized(',
            serialize,
            replay,
            'card_readable(',
            'RETURN col.occurrence; END IF;',
            fence,
            "RAISE EXCEPTION 'MODULE_WRITE_RELEASE_MOVED'",
            'col.release_id:=admitted_release; col.fence:=admitted_fence;',
            firstWrite,
        ], name);
        strict_1.default.equal(writer.match(/hold_business_write_fence/gu)?.length, 1);
        strict_1.default.doesNotMatch(writer, /platform\.active_release_pointers/u);
    }
    const gateway = read(`${PROVIDER}/hosted-card-gateway.ts`);
    inOrder(gateway, [
        'trustedContextForRequestRuntimeView(view)',
        'view.pointer.pointerId,',
        'view.release.releaseId,',
        'view.pointer.fence,',
    ], 'hosted card gateway');
});
(0, node_test_1.default)('only release verification and test/ reach the verifier-only constructors', () => {
    // Fix round S1: every `forReleaseVerification` factory outside the trust
    // service is built on the trust service's own, exactly once, and the only
    // production caller of any of them is the release verification service
    // (test/ arranges verification harnesses through them too).
    const VERIFICATION = `${PROVIDER}/release-verification-service.ts`;
    const INTERPRETER = `${PROVIDER}/module-runtime-interpreter.ts`;
    const SAVED_FILTER = `${PROVIDER}/saved-filter-executor.ts`;
    const TRUST = `${PROVIDER}/trust/postgres-trust-service.ts`;
    const production = sourceFiles('packages').concat(sourceFiles('apps'));
    const factories = production
        .filter((file) => /static forReleaseVerification\(/u.test(read(file)))
        .sort();
    strict_1.default.deepEqual(factories, [INTERPRETER, SAVED_FILTER, TRUST].sort());
    const callers = [];
    for (const file of production) {
        const calls = [
            ...code(file).matchAll(/([A-Za-z_$][\w$]*)\s*\.\s*forReleaseVerification\b/gu),
        ].map((match) => match[1]);
        if (!calls.length)
            continue;
        callers.push(file);
        if (file === VERIFICATION)
            continue;
        strict_1.default.ok(factories.includes(file), `${file} reaches a verifier-only constructor outside release verification`);
        strict_1.default.deepEqual(calls, ['PostgresTrustService'], `${file}: a verifier factory builds only on the trust service's, once`);
    }
    strict_1.default.deepEqual(callers.sort(), [INTERPRETER, VERIFICATION, SAVED_FILTER].sort());
    // Ordinary construction builds the fenced trust service; only the static
    // factory swaps in the verifier's, and no option names a document mode.
    for (const file of [INTERPRETER, SAVED_FILTER])
        strict_1.default.match(read(file), /this\.#trust = new PostgresTrustService\(pool\);/u, `${file}: the ordinary constructor is not fenced`);
    strict_1.default.doesNotMatch(read(INTERPRETER), /readonly documentNumbers\?:/u);
});
(0, node_test_1.default)('no business writer takes the pointer FOR SHARE except through the definer', () => {
    const allowed = new Set([
        // The activation kernel's own locks (swap FOR UPDATE, verification).
        `${PROVIDER}/release-activation-service.ts`,
    ]);
    for (const file of sourceFiles(PROVIDER)) {
        if (allowed.has(file))
            continue;
        const source = read(file);
        for (const match of source.matchAll(/FROM platform\.active_release_pointers[^`'"]*?FOR (SHARE|KEY SHARE|UPDATE|NO KEY UPDATE)/gu))
            strict_1.default.fail(`${file}: raw pointer lock "${match[0].slice(0, 80)}"`);
    }
});
(0, node_test_1.default)('the swap begins at READ COMMITTED, bounds its lock waits, and locks authority epoch before pointer', () => {
    const kernel = read(`${PROVIDER}/release-activation-service.ts`);
    strict_1.default.match(kernel, /const SWAP_ISOLATION_LEVEL: TransactionIsolationLevel = 'READ COMMITTED';/u);
    const swap = body(kernel, 'async #executeSwapTransaction(', 'async #inspectForReconciliation(');
    inOrder(swap, [
        'atIsolation(SWAP_ISOLATION_LEVEL',
        'await setSwapLockTimeout(client);',
        'await assertSwapIsolation(client);',
        // Fix round F1: identity/account before authority epoch and pointer.
        'await lockApproverAccount(',
        'await lockAuthorityEpoch(',
        'await lockPointerForReconciliation(',
        'await loadCurrentApproverEligibility(',
        'await assertNoLiveRowsUnderSwap(',
    ], 'swap');
    strict_1.default.equal(swap.match(/lockPointerForReconciliation\(/gu)?.length, 1);
    strict_1.default.equal(swap.match(/lockAuthorityEpoch\(/gu)?.length, 1);
    strict_1.default.match(body(kernel, 'async function setSwapLockTimeout(', '\n}\n'), /set_config\('lock_timeout', \$1, true\)", \[\s*SWAP_LOCK_TIMEOUT,/u);
    // N4: the reconciliation inspection and the age record bound their waits
    // before their first lock, like the swap.
    inOrder(body(kernel, 'async #inspectForReconciliation(', 'async #insertTerminalOutcome('), [
        'await setSwapLockTimeout(client);',
        'await loadAttemptRecord(',
        'await lockPointerForReconciliation(',
    ], 'reconciliation inspection');
    inOrder(body(kernel, 'async #recordDurableReconciliationAge(', 'async #finishWithDurableAlarm('), [
        'await setSwapLockTimeout(client);',
        'platform.lock_release_activation_attempt(',
    ], 'reconciliation age');
});
