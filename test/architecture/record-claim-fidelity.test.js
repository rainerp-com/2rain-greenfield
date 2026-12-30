"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const record_claim_fidelity_js_1 = require("./record-claim-fidelity.js");
const record_claim_fidelity_controls_js_1 = require("./record-claim-fidelity-controls.js");
const build_mode_mjs_1 = require("../../scripts/build-mode.mjs");
const root = (0, record_claim_fidelity_js_1.repositoryRoot)();
(0, node_test_1.default)('the record layer is clean at this tree', (context) => {
    const report = (0, record_claim_fidelity_js_1.verifyRecordClaims)((0, record_claim_fidelity_js_1.collectRepositoryInput)(root));
    context.diagnostic((0, record_claim_fidelity_js_1.formatReport)(report));
    // BUILD-MODE-1, switch `recordChecksReportOnly`: reported, not failed.
    if ((0, build_mode_mjs_1.buildModeSwitch)('recordChecksReportOnly', { root }))
        return;
    strict_1.default.deepEqual(report.findings.map(({ code, subject }) => `${code} ${subject}`), []);
});
(0, node_test_1.default)('at least one packet record declares claims, and they are observed', (context) => {
    const report = (0, record_claim_fidelity_js_1.verifyRecordClaims)((0, record_claim_fidelity_js_1.collectRepositoryInput)(root));
    strict_1.default.ok(report.declaredPackets.includes('record-claim-fidelity'), 'this packet must declare its own claims, or the gate ships unexercised');
    // The positive direction. Without it every Family A control could be
    // satisfied by a checker that finds a fault in everything.
    strict_1.default.ok(report.pathsObserved > 0);
    strict_1.default.ok(report.symbolsObserved > 0);
    strict_1.default.ok(report.ledgerRows > 100);
    context.diagnostic(`${report.declaredPackets.length} declaring record(s); ${report.pathsObserved} path(s) and ${report.symbolsObserved} symbol(s) observed`);
});
(0, node_test_1.default)('the synthetic world this gate is controlled against is itself green', () => {
    const world = (0, record_claim_fidelity_controls_js_1.buildSyntheticWorld)(root);
    strict_1.default.deepEqual((0, record_claim_fidelity_js_1.verifyRecordClaims)((0, record_claim_fidelity_controls_js_1.greenInput)(world)).findings, []);
});
(0, node_test_1.default)('every diagnostic carries exactly one control, and each control dies alone', (context) => {
    const controlled = record_claim_fidelity_controls_js_1.RECORD_CLAIM_CONTROLS.map(({ code }) => code);
    strict_1.default.deepEqual([...controlled].sort(), [...record_claim_fidelity_js_1.RECORD_CLAIM_CODES].sort(), 'each diagnostic must be controlled exactly once — a code with two controls loses attribution, and a code with none is never observed failing');
    const results = (0, record_claim_fidelity_controls_js_1.runRecordClaimControls)(root);
    for (const result of results) {
        context.diagnostic(`${result.code}: observed ${result.observed.join(', ')}`);
        strict_1.default.deepEqual(result.observed, [result.code], `${result.title} — the control must red on its own assertion and on nothing else`);
        strict_1.default.ok(result.passed, result.title);
    }
    strict_1.default.equal(results.length, record_claim_fidelity_js_1.RECORD_CLAIM_CODES.length);
});
(0, node_test_1.default)('the controls leave no trace in the working tree', () => {
    // The subject repaired before it is measured is a vacuity vector, so the
    // verifier must share no code path with anything that writes a tree. The
    // controls build dangling commits in the object database; if one ever
    // checked something out, this reds.
    const status = () => (0, node_child_process_1.execFileSync)('git', ['status', '--porcelain'], {
        cwd: root,
        encoding: 'utf8',
    });
    const before = status();
    (0, record_claim_fidelity_controls_js_1.runRecordClaimControls)(root);
    strict_1.default.equal(status(), before);
});
(0, node_test_1.default)('claim fidelity is decided by the frozen tree, never by the working tree', (context) => {
    const world = (0, record_claim_fidelity_controls_js_1.buildSyntheticWorld)(root);
    const control = record_claim_fidelity_controls_js_1.RECORD_CLAIM_CONTROLS.find(({ code }) => code === 'RECORD_CLAIM_PATH_UNCHANGED');
    strict_1.default.ok(control);
    // The claimed path really exists and really differs in the working tree; only
    // the frozen commits say it is unchanged. This is the ux-picker r3 shape.
    const finding = (0, record_claim_fidelity_js_1.verifyRecordClaims)(control.run(world)[0]).findings[0];
    strict_1.default.equal(finding?.code, 'RECORD_CLAIM_PATH_UNCHANGED');
    strict_1.default.match(finding?.subject ?? '', /record-claim-fidelity\.ts$/u);
    context.diagnostic(finding?.message ?? '');
});
(0, node_test_1.default)('a declared name comes from the AST, so a mention is not a declaration', () => {
    const mentioned = (0, record_claim_fidelity_js_1.declaredNames)('probe.ts', [
        '// mentioned is discussed here.',
        "const other = 'mentioned';",
        'export {};',
    ].join('\n'));
    strict_1.default.equal(mentioned.has('mentioned'), false);
    strict_1.default.equal(mentioned.has('other'), true);
    const declared = (0, record_claim_fidelity_js_1.declaredNames)('probe.ts', [
        'export function fn(): void {}',
        'export class Cls {}',
        'export interface Iface { a: string }',
        'export type Alias = string;',
        'export enum Enum { A }',
        'const { destructured } = { destructured: 1 };',
        'const inner = 1;',
        'export { inner as renamed };',
    ].join('\n'));
    for (const name of [
        'fn',
        'Cls',
        'Iface',
        'Alias',
        'Enum',
        'destructured',
        'renamed',
    ]) {
        strict_1.default.ok(declared.has(name), `${name} must resolve as a declaration`);
    }
    // A name declared only inside a function body is not a module-level symbol,
    // and the block may not claim one.
    strict_1.default.equal((0, record_claim_fidelity_js_1.declaredNames)('probe.ts', 'function outer() { const hidden = 1; return hidden; }').has('hidden'), false);
});
(0, node_test_1.default)('the operator-facing gate and this suite run the same checker', () => {
    // scripts/check-records.sh is what the orchestrator runs at a checkpoint. If
    // it drifted from the suite, one of them would stop being evidence.
    const output = (0, node_child_process_1.execFileSync)('bash', ['scripts/check-records.sh', '--self-test'], {
        cwd: root,
        encoding: 'utf8',
    });
    strict_1.default.match(output, new RegExp(`check-records self-test: OK \\(${record_claim_fidelity_js_1.RECORD_CLAIM_CODES.length} controls`, 'u'));
    for (const code of record_claim_fidelity_js_1.RECORD_CLAIM_CODES) {
        strict_1.default.ok(output.includes(code), `${code} must appear in the self-test report`);
    }
});
(0, node_test_1.default)('a GFM table with inconsistent outer pipes is still read correctly', () => {
    // The ADMISSION TWIN for the separator fix. GFM makes a delimiter row's outer
    // pipes optional. The failure that causes is not a false green but a false RED
    // — the packet table goes unrecognised and its rows stop being read at all —
    // so the control is a positive one.
    const world = (0, record_claim_fidelity_controls_js_1.buildSyntheticWorld)(root);
    const report = (0, record_claim_fidelity_js_1.verifyRecordClaims)({
        ...(0, record_claim_fidelity_controls_js_1.greenInput)(world),
        ledger: {
            path: 'docs/execution/ledger.md',
            text: '| ID | Packet | Stage | Tier | Status | SHA | Evidence |\n|---|---|---|---|---|---|---\n| loose-row | x | — | X | planned | — | — |\n',
        },
    });
    strict_1.default.deepEqual(report.findings, []);
    strict_1.default.equal(report.ledgerRows, 1);
});
(0, node_test_1.default)('the checker never writes to the repository', () => {
    // The real adapter, not an injected predicate: `collectRepositoryInput` is
    // what production runs, and this exercises it end to end.
    const before = (0, node_child_process_1.execFileSync)('git', ['status', '--porcelain'], {
        cwd: root,
        encoding: 'utf8',
    });
    (0, record_claim_fidelity_js_1.verifyRecordClaims)((0, record_claim_fidelity_js_1.collectRepositoryInput)(root));
    strict_1.default.equal((0, node_child_process_1.execFileSync)('git', ['status', '--porcelain'], {
        cwd: root,
        encoding: 'utf8',
    }), before);
});
(0, node_test_1.default)('the repository adapter discovers a record in a subdirectory', () => {
    // Drives the REAL `collectRepositoryInput`, not an injected input. A flat scan
    // let a record moved into a subdirectory vanish while other records remained,
    // which kept RECORD_CLAIM_NO_RECORDS green on a tree that had lost it.
    const scratch = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'record-claim-adapter-'));
    (0, node_fs_1.mkdirSync)((0, node_path_1.join)(scratch, 'docs/execution/packets/nested'), {
        recursive: true,
    });
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(scratch, 'docs/execution/ledger.md'), '| ID | Packet | Stage | Tier | Status | SHA | Evidence |\n|---|---|---|---|---|---|---|\n| p | x | — | — | planned | — | — |\n');
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(scratch, 'docs/execution/packets/flat.md'), '# flat\n');
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(scratch, 'docs/execution/packets/nested/deep.md'), '# deep\n');
    const discovered = (0, record_claim_fidelity_js_1.collectRepositoryInput)(scratch).records.map(({ path }) => path);
    strict_1.default.deepEqual(discovered.sort(), [
        'docs/execution/packets/flat.md',
        'docs/execution/packets/nested/deep.md',
    ]);
});
