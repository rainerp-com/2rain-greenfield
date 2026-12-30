"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const read_model_dependencies_js_1 = require("../../packages/canonical-model/src/read-model-dependencies.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// ACCOUNTING-1 slices 1a-i and 1a-ii. Structural pins on every ledger
// migration, found by name so the merge-time renumbering never strands them.
// A later ledger migration replaces functions of an earlier one, so the pins
// read all of them, in order.
const migrationNames = (0, node_fs_1.readdirSync)('db/migrations')
    .filter((name) => /^\d{4}_ledger_[a-z_]+\.sql$/u.test(name))
    .sort();
const migrations = () => {
    strict_1.default.ok(migrationNames.some((name) => name.endsWith('_ledger_journal_core.sql')), 'the ledger journal-core migration is missing');
    return migrationNames.map((name) => (0, node_fs_1.readFileSync)(`db/migrations/${name}`, 'utf8'));
};
/** The SQL with comments removed, so prose never satisfies or trips a pin. */
const code = () => migrations()
    .map((sql) => sql.replaceAll(/--[^\n]*/gu, ''))
    .join('\n');
(0, node_test_1.default)('the core role list is pinned to ADR-0093 section 3 and never renamed or reclassed', () => {
    const adr = (0, node_fs_1.readFileSync)('docs/decisions/ADR-0093-ledger-and-posting-rules.md', 'utf8');
    const classes = {
        Asset: 'asset',
        Liability: 'liability',
        Equity: 'equity',
        Income: 'income',
        Expense: 'expense',
    };
    const pinned = [];
    for (const row of adr.matchAll(/^\| (Asset|Liability|Equity|Income|Expense) \| (.+) \|$/gmu)) {
        for (const item of row[2].split(/,(?![^(]*\))/u)) {
            const role = /^\s*([a-z_]+)(\*)? \(([^;)]+)/u.exec(item);
            strict_1.default.ok(role, `unreadable ADR role entry: ${item}`);
            const side = role[3].trim();
            const normal = side.startsWith('either')
                ? 'either'
                : side.startsWith('Dr')
                    ? 'D'
                    : 'C';
            pinned.push(`${role[1]} ${classes[row[1]]} ${normal} ${role[2] ? 'control' : '-'}`);
        }
    }
    strict_1.default.equal(pinned.length, 30, 'ADR-0093 section 3 no longer lists 30 roles');
    const seeded = [
        ...code().matchAll(/\('northstar\.ledger:role\.([a-z_]+)','(asset|liability|equity|income|expense)','(D|C|either)',(NULL|'northstar\.ledger:subledger\.(?:customer|supplier)')\)/gu),
    ].map((m) => `${m[1]} ${m[2]} ${m[3]} ${m[4] === 'NULL' ? '-' : 'control'}`);
    strict_1.default.deepEqual(seeded, pinned, 'the seeded core roles differ from ADR-0093 section 3');
    const counts = Object.values(classes).map((name) => pinned.filter((entry) => entry.split(' ')[1] === name).length);
    strict_1.default.deepEqual(counts, [11, 8, 3, 3, 5]);
});
(0, node_test_1.default)('accounting dates come only from the company business-day resolver', () => {
    const sql = code();
    const resolver = /CREATE FUNCTION north_star_internal\.ledger_business_day\(company uuid, instant timestamptz\) RETURNS date[\s\S]*?END \$\$;/u.exec(sql);
    strict_1.default.ok(resolver, 'the resolver signature ledger_business_day(company, instant) changed');
    const outside = sql.replace(resolver[0], '');
    for (const [pattern, meaning] of [
        [/AT\s+TIME\s+ZONE/iu, 'a zone conversion'],
        [/::\s*date\b/iu, 'a cast to date'],
        [/\bCAST\s*\([\s\S]*?\bAS\s+date\s*\)/iu, 'a CAST to date'],
        [/\bdate\s*\(/iu, 'a call of the date function'],
        [/\bcurrent_date\b|\blocaltimestamp\b|\bnow\(\)/iu, 'a server-clock date'],
        [
            /inventory_business_period|inventory_tenant_calendars/u,
            'a calendar read',
        ],
        [/session_replication_role/u, 'a replication-role switch'],
    ])
        strict_1.default.doesNotMatch(outside, pattern, `ledger SQL outside the resolver contains ${meaning}`);
    strict_1.default.doesNotMatch(resolver[0], /AT\s+TIME\s+ZONE|::\s*date\b|\bCAST\s*\(|\bdate\s*\(/iu, 'the resolver converts by itself instead of the business-period arithmetic');
    strict_1.default.match(resolver[0], /inventory_business_period\(t, instant\)/u);
    // The writer in force is the last one defined.
    const writer = [
        ...sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION north_star_internal\.ledger_write_entry\([\s\S]*?END \$\$;/gu),
    ].at(-1);
    strict_1.default.ok(writer, 'the entry writer is missing');
    strict_1.default.match(writer[0], /date_basis \? 'instant' THEN\s+entry_day := north_star_internal\.ledger_business_day\(company,/u, 'the writer dates an instant without the resolver');
});
function releasedArtifacts() {
    const release = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    const head = release.applications?.at(-1) ?? release.application;
    strict_1.default.ok(head);
    return head.artifacts;
}
// Slice 1a-ii: the person's form for books start is a Task on the company's
// record page, and only a Task that binds `arguments` admits them into the
// operation's compiled contract (the gateway refuses any other key).
(0, node_test_1.default)('the released books-start Task binds the operation arguments its contract admits', () => {
    const chunks = releasedArtifacts().map((artifact) => [
        artifact.domainTag,
        JSON.parse(Buffer.from(artifact.canonicalBytesBase64, 'base64').toString()),
    ]);
    const operation = 'northstar.app:operation.bookkeeping_books_start_set';
    const declared = chunks
        .filter(([tag]) => tag.endsWith('projection-family.operation-catalog'))
        .flatMap(([, chunk]) => (chunk.operations ?? []))
        .find((candidate) => candidate.operationId === operation);
    strict_1.default.ok(declared, 'books start is not in the released operation catalog');
    strict_1.default.equal(declared.confirmation, 'humanRequired');
    strict_1.default.deepEqual(declared.inputContract.closedArgumentKeys, [
        'arguments',
        'expectedRevision',
        'recordId',
    ]);
    const page = chunks
        .filter(([tag]) => tag.endsWith('projection-family.surface-manifest'))
        .flatMap(([, chunk]) => (chunk.surfaces ?? []))
        .find((surface) => surface.surfaceId === 'northstar.app:surface.legal_entity_detail');
    const step = page?.composition?.actions
        .flatMap((action) => action.steps)
        .find((candidate) => candidate.operation.targetId === operation);
    strict_1.default.ok(step, 'the company page offers no books-start Task');
    strict_1.default.deepEqual(step.bindings.map((binding) => binding.path.join('.')).sort(), [
        'arguments.date',
        'arguments.expectedPrior',
        'expectedRevision',
        'recordId',
    ]);
    // Putting an account: the same contract, its six arguments bound by its Task.
    const accountPut = 'northstar.app:operation.bookkeeping_account_put';
    const putDeclared = chunks
        .filter(([tag]) => tag.endsWith('projection-family.operation-catalog'))
        .flatMap(([, chunk]) => (chunk.operations ?? []))
        .find((candidate) => candidate.operationId === accountPut);
    strict_1.default.ok(putDeclared, 'account put is not in the released operation catalog');
    strict_1.default.equal(putDeclared.confirmation, 'humanRequired');
    strict_1.default.deepEqual(putDeclared.inputContract.closedArgumentKeys, [
        'arguments',
        'expectedRevision',
        'recordId',
    ]);
    const putStep = page?.composition?.actions
        .flatMap((action) => action.steps)
        .find((candidate) => candidate.operation.targetId === accountPut);
    strict_1.default.ok(putStep, 'the company page offers no account-put Task');
    strict_1.default.deepEqual(putStep.bindings.map((binding) => binding.path.join('.')).sort(), [
        'arguments.active',
        'arguments.code',
        'arguments.expectedActive',
        'arguments.expectedLabel',
        'arguments.kind',
        'arguments.label',
        'expectedRevision',
        'recordId',
    ]);
    // Setting up a chart: its three arguments bound by its Task.
    const chartStep = page?.composition?.actions
        .flatMap((action) => action.steps)
        .find((candidate) => candidate.operation.targetId ===
        'northstar.app:operation.bookkeeping_chart_setup');
    strict_1.default.ok(chartStep, 'the company page offers no chart-setup Task');
    strict_1.default.deepEqual(chartStep.bindings.map((binding) => binding.path.join('.')).sort(), [
        'arguments.jurisdiction',
        'arguments.starter',
        'arguments.version',
        'expectedRevision',
        'recordId',
    ]);
});
(0, node_test_1.default)('the released company get offers both company-scoped journal inquiries on the mandatory reader', () => {
    const chunks = releasedArtifacts().filter((a) => a.domainTag.endsWith('projection-family.query-catalog'));
    const manifest = chunks.find((a) => a.domainTag.includes('projection-manifest/'));
    strict_1.default.ok(manifest);
    strict_1.default.equal(JSON.parse(Buffer.from(manifest.canonicalBytesBase64, 'base64').toString())
        .requiredRuntimeCapability.minimumVersion, read_model_dependencies_js_1.RECORD_INQUIRY_QUERY_READER);
    const reports = chunks
        .flatMap((a) => JSON.parse(Buffer.from(a.canonicalBytesBase64, 'base64').toString())
        .queries ?? [])
        .filter((q) => q.readModel?.binding ===
        'northstar.ledger:read_model.journal_inquiry_v1');
    strict_1.default.equal(reports.length, 4);
    strict_1.default.deepEqual(reports.map((q) => q.queryId).sort(), [
        'northstar.app:query.bookkeeping_balance_sheet',
        'northstar.app:query.bookkeeping_gl_detail',
        'northstar.app:query.bookkeeping_income_statement',
        'northstar.app:query.bookkeeping_trial_balance',
    ]);
    for (const q of reports) {
        strict_1.default.equal(q.readModel.capability.targetId, 'northstar.ledger:capability.ledger_report_read');
        strict_1.default.equal(q.readModel.queries.inquiryOwner.targetId, 'northstar.app:query.legal_entity_get');
        strict_1.default.equal(q.permissionId, 'northstar.app:permission.bookkeeping_report_read');
        strict_1.default.equal(q.legalEntityScope.cardinality, 'exactlyOne');
    }
});
