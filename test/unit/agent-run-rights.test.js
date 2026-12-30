"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// AI-BASE-1: the AI may do everything until a person sets a limit.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const run_chats_js_1 = require("../../packages/operations-agent/src/run-chats.js");
const tools_js_1 = require("../../packages/operations-agent/src/tools.js");
const risk_js_1 = require("../../packages/operations-agent/src/risk.js");
const run_rights_js_1 = require("../../packages/operations-agent/src/run-rights.js");
const run_state_js_1 = require("../../packages/operations-agent/src/run-state.js");
const deed = (over = {}) => ({
    kinds: ['moneyMoving'],
    recordTypeIds: ['x:thing'],
    somebodyThere: false,
    amount: null,
    ...over,
});
const limit = (over = {}) => ({
    limitId: 'l1',
    kinds: ['moneyMoving'],
    recordTypeIds: 'all',
    how: 'ask',
    when: 'always',
    above: null,
    ...over,
});
const may = (limits, over) => (0, run_rights_js_1.aiMay)(limits, deed(over)).may;
const money = (amount, currency = 'CAD') => ({
    amount: { amount, currency },
});
(0, node_test_1.default)('without limits every kind of deed is done at once, also with nobody there', () => {
    for (const kind of risk_js_1.CONFIRMATION_CLASSES)
        for (const somebodyThere of [true, false])
            strict_1.default.deepEqual((0, run_rights_js_1.aiMay)(run_rights_js_1.NO_LIMITS, deed({ kinds: [kind], somebodyThere })), { may: 'do' });
});
(0, node_test_1.default)('one deed that changes many records is "many at once"', () => {
    const step = {
        kind: 'createUpdate',
        recordTypeIds: ['x:thing'],
        amount: null,
    };
    const limits = [limit({ kinds: ['bulk'] })];
    strict_1.default.equal((0, run_rights_js_1.planMay)(limits, true, [step]).may, 'do');
    strict_1.default.equal((0, run_rights_js_1.planMay)(limits, true, [{ ...step, bulk: true }]).may, 'ask');
});
(0, node_test_1.default)('a limit holds for its kinds and record types only', () => {
    strict_1.default.equal(may([limit()]), 'ask');
    strict_1.default.equal(may([limit()], { kinds: ['createUpdate'] }), 'do');
    // A plan that touches the kind among others is that kind too.
    strict_1.default.equal(may([limit()], { kinds: ['createUpdate', 'moneyMoving'] }), 'ask');
    strict_1.default.equal(may([limit({ kinds: 'all' })], { kinds: ['read'] }), 'ask');
    const other = limit({ recordTypeIds: ['x:other'] });
    strict_1.default.equal(may([other]), 'do');
    strict_1.default.equal(may([other], { recordTypeIds: ['x:thing', 'x:other'] }), 'ask');
    strict_1.default.equal(may([other], { recordTypeIds: [] }), 'ask');
});
(0, node_test_1.default)('a limit for when nobody is there', () => {
    const alone = limit({ when: 'nobodyThere' });
    strict_1.default.equal(may([alone]), 'ask');
    strict_1.default.equal(may([alone], { somebodyThere: true }), 'do');
});
(0, node_test_1.default)('a limit above an amount; what cannot be compared counts as above', () => {
    const above = [limit({ above: { currency: 'CAD', amount: 50000n } })];
    strict_1.default.equal(may(above, money(50000n)), 'do');
    strict_1.default.equal(may(above, money(50001n)), 'ask');
    strict_1.default.equal(may(above, money(-50001n)), 'ask');
    strict_1.default.equal(may(above, money(1n, 'USD')), 'ask');
    strict_1.default.equal(may(above, { amount: null }), 'ask');
});
(0, node_test_1.default)('never is stronger than ask, and the limits that decided are named', () => {
    strict_1.default.deepEqual((0, run_rights_js_1.aiMay)([
        limit(),
        limit({ limitId: 'l2', how: 'never' }),
        limit({ limitId: 'l3', how: 'never', kinds: ['read'] }),
    ], deed()), { may: 'never', limitIds: ['l2'] });
    strict_1.default.deepEqual((0, run_rights_js_1.aiMay)([limit(), limit({ limitId: 'l2' })], deed()), {
        may: 'ask',
        limitIds: ['l1', 'l2'],
    });
});
(0, node_test_1.default)('an amount as text becomes the smallest unit, and never looks smaller', () => {
    const cents = (text, currency = 'CAD') => (0, run_rights_js_1.deedAmount)(currency, text)?.amount ?? null;
    strict_1.default.equal(cents('5000.00'), 500000n);
    strict_1.default.equal(cents('5000'), 500000n);
    strict_1.default.equal(cents('-12.5'), -1250n);
    strict_1.default.equal(cents('5000.001'), 500001n);
    strict_1.default.equal(cents('-0.001'), -1n);
    strict_1.default.equal(cents('5000.000'), 500000n);
    for (const unknown of ['', '1,000.00', '1e3', null, 5])
        strict_1.default.equal(cents(unknown), null);
    strict_1.default.equal(cents('1.00', 'XYZ'), null);
    strict_1.default.equal(cents('1.00', null), null);
    const above = limit({ above: { currency: 'CAD', amount: 500000n } });
    const asks = (text) => may([above], { amount: (0, run_rights_js_1.deedAmount)('CAD', text) });
    strict_1.default.deepEqual([asks('5000.00'), asks('5000.01'), asks('-5000.01'), asks(null)], ['do', 'ask', 'ask', 'ask']);
});
(0, node_test_1.default)('neither the AI nor company code can reach the limits', () => {
    // What the model is offered in a kept chat is these tools, and no more.
    for (const { name } of [...tools_js_1.OPERATIONS_AGENT_TOOLS, ...run_chats_js_1.CHAT_TOOLS])
        strict_1.default.doesNotMatch(name, /limit/iu);
    // The doors of the store: who names them. An operation, a step, a function
    // for company code or a tool would stand in another file. The page of the
    // company reads them (`composition-root`); an owner's own two buttons write.
    const doors = /agent_limit_(?:add|lift)|AgentLimitsOfPerson|\.limitsOf\b/u;
    const named = ['packages', 'apps']
        .flatMap((root) => (0, node_fs_1.readdirSync)(root, { recursive: true, encoding: 'utf8' }).map((file) => `${root}/${file}`))
        .filter((file) => /\/src\/.*\.ts$/u.test(file) &&
        !file.includes('/node_modules/') &&
        doors.test((0, node_fs_1.readFileSync)(file, 'utf8')));
    strict_1.default.deepEqual(named.sort(), [
        'apps/api/src/composition-root.ts',
        'packages/postgres-provider/src/agent-limits.ts',
        'packages/postgres-provider/src/ai-limits-action.ts',
        'packages/postgres-provider/src/composed-application-runtime.ts',
        'packages/postgres-provider/src/serving-gateways.ts',
    ]);
    // Those two buttons are no step, no ticked row, no row of an import and
    // nothing a company rule may propose; and no code of the agent, of a workflow
    // or of a company's sandbox holds the buttons at all.
    const owners = Object.values(step_catalog_js_1.STEP_CATALOG).filter(({ button }) => typeof button === 'object' && button.ownerOnly);
    strict_1.default.deepEqual(owners.map((one) => [
        one.kind,
        one.family,
        one.ticked ?? one.onRow ?? one.proposable ?? null,
    ]), [
        ['addAiLimit', 'engine', null],
        ['liftAiLimit', 'engine', null],
        ['stopBulkJob', 'engine', null],
    ]);
    const buttons = /StepButtonGateway|stepButtons\b/u;
    for (const folder of [
        'packages/operations-agent/src',
        'packages/customization/src',
    ])
        for (const file of (0, node_fs_1.readdirSync)(folder, { encoding: 'utf8' }))
            if (file.endsWith('.ts'))
                strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)(`${folder}/${file}`, 'utf8'), buttons);
});
(0, node_test_1.default)('a sum: what is not known, or in another currency, asks; each size counts', () => {
    const above = limit({ above: { currency: 'CAD', amount: 500000n } });
    const cad = (amount, currency = 'CAD') => amount === null ? null : { currency, amount };
    const done = (amount, more = {}) => ({
        kinds: ['moneyMoving'],
        recordTypeIds: [],
        amount,
        cleared: () => false,
        ...more,
    });
    const says = (before, now = cad(100000n), one = above) => (0, run_rights_js_1.aiMay)([one], deed({ amount: now }), before).may;
    strict_1.default.equal(says([done(cad(400000n))]), 'do');
    strict_1.default.equal(says([done(cad(400001n))]), 'ask');
    strict_1.default.equal(says([done(cad(-400001n))]), 'ask');
    strict_1.default.equal(says([done(null)]), 'ask');
    strict_1.default.equal(says([done(cad(1n, 'USD'))]), 'ask');
    strict_1.default.equal(says([done(cad(400001n), { cleared: () => true })]), 'do');
    // Of another kind, it is not in this sum; of an unknown one, it is.
    strict_1.default.equal(says([done(cad(400001n), { kinds: ['createUpdate'] })]), 'do');
    strict_1.default.equal(says([done(cad(400001n), { kinds: [] })]), 'ask');
    const never = { ...above, how: 'never' };
    strict_1.default.equal(says([done(cad(400001n), { cleared: () => true })], undefined, never), 'never');
});
(0, node_test_1.default)('every deed counts of which nobody knows that it was not done', () => {
    const runId = 'r';
    const events = [
        { kind: 'began', runId, leadId: null, limit: null, mayWrite: true, at: 1 },
        { kind: 'taken', workerId: 'w', at: 1 },
    ];
    const step = (no, moves) => ({
        kind: 'stepBegan',
        no,
        tool: 'pay',
        input: String(no),
        writes: true,
        yes: null,
        fence: 1,
        at: 1,
        ...(moves === undefined ? {} : { moves }),
    });
    const moves = (amount) => ({
        kinds: ['moneyMoving'],
        recordTypeIds: [],
        currency: 'CAD',
        amount,
    });
    const ends = (no, how) => ({ kind: 'stepEnded', no, how, fence: 1, at: 1 });
    const run = (0, run_state_js_1.foldRun)([
        ...events,
        step(1, moves('1')),
        ends(1, 'done'),
        step(2, moves('20')),
        ends(2, 'refused'),
        // The person's own Undo.
        step(3, null),
        ends(3, 'done'),
        // Written down before there were sums.
        step(4),
        ends(4, 'done'),
        step(5, moves('300')),
        { kind: 'lookedUp', no: 5, found: 'unknown', fence: 1, at: 1 },
        { kind: 'settled', no: 5, at: 1 },
        step(6, moves('4000')),
    ]);
    strict_1.default.deepEqual((0, run_rights_js_1.doneIn)([run]).map(({ amount }) => amount?.amount ?? null), [1n, null, 300n, 4000n]);
    strict_1.default.equal((0, run_rights_js_1.doneIn)([run], { runId, no: 6 }).length, 3);
});
